import type {EngineDraft,EngineEditor,EngineModule} from '@tavern/contracts'
import {structuralModule} from './EngineModules.tsx'

export type Switches=ReadonlyMap<string,boolean>
export type Section={id:string;title:string|null;modules:EngineModule[]}

const decorated=/[━─═=~•▬—–_*-]{2,}/u
/** A prompt with no text and a line around its name is how SillyTavern presets write a heading. */
const heading=(module:EngineModule)=>module.kind==='separator'||
  module.kind==='template'&&!module.template?.trim()&&decorated.test(module.name)
/** "━━ 03 · NARRATIVE STYLE ━━" reads "Narrative style". */
export function headingTitle(name:string){
  const plain=name.replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N})\]!?]+$/gu,'').replace(/^\d{1,2}[A-Z]?\s*[·.:-]\s*/u,'').trim()||name
  return plain===plain.toLocaleUpperCase()?plain[0]+plain.slice(1).toLocaleLowerCase():plain
}

/** The parts every reply needs in place: the chat itself, the cards, and the protocol of the Obsidian preset. */
export const fixedPart=(editor:EngineEditor,module:EngineModule)=>module.kind==='marker'||structuralModule(editor,module)

/** The modules in the order of the preset, under its own headings, and the fixed parts apart. */
export function presetSections(editor:EngineEditor,order:string){
  const modules=new Map(editor.draft.modules.map(module=>[module.id,module]))
  const sections:Section[]=[],fixed:EngineModule[]=[]
  let current:Section={id:'',title:null,modules:[]}
  for(const row of editor.draft.orders.find(scope=>scope.id===order)?.entries??[]){
    const module=modules.get(row.module)
    if(!module)continue
    if(heading(module)){
      sections.push(current)
      current={id:module.id,title:headingTitle(module.name),modules:[]}
    }else (fixedPart(editor,module)?fixed:current.modules).push(module)
  }
  sections.push(current)
  return {sections:sections.filter(section=>section.modules.length),fixed}
}

/**
 * What one press changes. Two modules that exclude each other never stay on together, because the preset would
 * silently ignore one of them, and a module that needs another turns it on.
 */
export function pressSwitch(draft:EngineDraft,on:Switches,id:string,enabled:boolean,native=true):{module:string;enabled:boolean}[]{
  const next=new Map(on)
  const byId=new Map(draft.modules.map(module=>[module.id,module]))
  function turnOn(module:string){
    if(next.get(module)&&module!==id)return
    next.set(module,true)
    for(const edge of byId.get(module)?.dependencies??[])if(edge.kind==='requires')turnOn(edge.module)
    if(!native)return
    for(const rule of draft.conflicts){
      if(rule.kind==='rank'){
        if(rule.shortestFirst.includes(module))for(const other of rule.shortestFirst)if(other!==module)next.set(other,false)
      }else if(rule.kind==='prefer'){
        if(rule.winner===module)for(const other of rule.suppress)next.set(other,false)
        else if(rule.suppress.includes(module))next.set(rule.winner,false)
      }else if(rule.suppress.includes(module))turnOn(rule.required)
    }
  }
  if(enabled)turnOn(id)
  else next.set(id,false)
  return [...next].filter(([module,value])=>on.get(module)!==value).map(([module,value])=>({module,enabled:value}))
}

/** Why a module that is on does nothing now: another one is missing, or takes its place. */
export function idleReason(draft:EngineDraft,on:Switches,module:EngineModule,native=true):{kind:'needs'|'loses';module:string}|undefined{
  if(!on.get(module.id))return
  const missing=module.dependencies.find(edge=>edge.kind==='requires'&&!on.get(edge.module))
  if(missing)return {kind:'needs',module:missing.module}
  if(!native)return
  for(const rule of draft.conflicts){
    if(rule.kind==='requires-active'){
      if(rule.suppress.includes(module.id)&&!on.get(rule.required))return {kind:'needs',module:rule.required}
    }else if(rule.kind==='prefer'){
      if(rule.suppress.includes(module.id)&&on.get(rule.winner))return {kind:'loses',module:rule.winner}
    }else if(rule.shortestFirst.includes(module.id)){
      const first=rule.shortestFirst.find(id=>on.get(id))
      if(first&&first!==module.id)return {kind:'loses',module:first}
    }
  }
}
