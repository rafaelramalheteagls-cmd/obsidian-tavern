import {randomUUID,utf8} from './web.ts'
import {engineAdjust,engineArchive,engineBind,engineConfirm,engineCreate,engineKeep,enginePlan,engineRestore,engineRevision,engineSave,
  type EngineBindings,type EngineDraft,type EngineEditor,type EngineImport,type EnginePreview} from '@tavern/contracts'
import {bindingMatches,ensure,overviewState,storyState,type Json,type ModuleRevision,type Preset,type PresetBinding,type PresetRevision,type Repository,withPresetChanges} from '@tavern/core'
import {inactiveImport,obsidianSourceCategories} from '@tavern/compatibility'
import {sillyTavernPresetImport,type SillyTavernPresetReceipt} from '@tavern/contracts'
import {regexSave,regexSimulation,type RegexSimulationResult} from '@tavern/contracts'
import {runDisplay} from './regex-service.ts'
import type {RegexSandbox} from './platform.ts'
import {inspectRules,patchRules,savedProjection,scriptsOf} from './regex-studio.ts'
import {resolvePresetPlan,unsupportedTemplates} from '@tavern/prompt-engine'
import {importDigest,PresetLibrary} from './presets.ts'

export const presetFileLimit=1024*1024
export const engineBodyLimit=2*1024*1024
// One preset file as JSON text plus the global regex rules.
export const presetMigrationLimit=6*1024*1024
const importLifetime=5*60*1000
const shapeCodes=['preset-limit','duplicate-module','invalid-module','invalid-marker','invalid-role','invalid-trigger',
  'invalid-placement','duplicate-dependency','invalid-dependency','dependency-cycle','duplicate-order','invalid-order',
  'invalid-dependency-order','duplicate-rule','invalid-conflict','invalid-output-contract','invalid-optional-module']
export const engineErrors=[...shapeCodes,'invalid-regex-patch','unknown-preset','archived-preset','preset-stage-expired','preset-stage-full',
  'preset-source-shape','preset-file-size','regex-count','invalid-preset-binding','module-removal','scope-change','invalid-schema-reference','unsupported-macro','preset-changed']

function snapshot(revision:PresetRevision,name:string):EngineDraft{
  return {name,modules:revision.modules.map(({revision:_revision,source:_source,...module})=>({
    ...module,dependencies:[...module.dependencies],...(module.triggers?{triggers:[...module.triggers]}:{})
  } as EngineDraft['modules'][number])),
  orders:revision.orders.map(order=>({id:order.id,entries:order.entries.map(({module,enabled})=>({module,enabled}))})),
  conflicts:revision.conflicts.map(rule=>rule.kind==='rank'?{...rule,shortestFirst:[...rule.shortestFirst]}:{...rule,suppress:[...rule.suppress]})}
}

function applyDraft(before:PresetRevision,draft:EngineDraft):PresetRevision{
  ensure(before.orders.length===draft.orders.length&&before.orders.every((scope,index)=>scope.id===draft.orders[index]?.id),'scope-change')
  const edited=new Map(draft.modules.map(module=>[module.id,module]))
  ensure(before.modules.every(module=>edited.has(module.id)),'module-removal')
  const originals=new Map(before.modules.map(module=>[module.id,module]))
  const verified=new Map(before.modules.flatMap(module=>[module.tracker,module.diegetic].flatMap(ref=>ref?[[ref.id,ref.tag] as const]:[])))
  const assigned=new Set<string>()
  const modules=draft.modules.map(module=>{
    for(const [prefix,ref] of [['obs-T',module.tracker],['obs-D',module.diegetic]] as const){
      if(!ref)continue
      ensure(ref.id.startsWith(prefix)&&verified.get(ref.id)===ref.tag&&!assigned.has(ref.id),'invalid-schema-reference')
      assigned.add(ref.id)
    }
    return {...module,revision:before.id,source:originals.get(module.id)?.source??{}} as ModuleRevision
  })
  return {...before,modules,conflicts:draft.conflicts,orders:draft.orders.map((order,index)=>{
    const original=before.orders[index]!
    const rows=new Map(original.entries.map(entry=>[entry.module,entry.source]))
    return {...original,entries:order.entries.map(entry=>({...entry,source:rows.get(entry.module)??{}}))}
  })}
}

function offParts(revision:PresetRevision):SillyTavernPresetReceipt['off']{
  const {modules,controls}=inactiveImport(revision)
  return {modules:modules.map(({name,macros})=>({name,macros})),controls:Object.keys(controls)}
}

export class EngineManager {
  private readonly library:PresetLibrary
  private pending=new Map<string,{ticket:string;expires:number;revision:PresetRevision}>()
  constructor(private repo:Repository,private now:()=>number,private sandbox:RegexSandbox){this.library=new PresetLibrary(repo,randomUUID,now)}
  private state(){return this.repo.readPresets!()}
  private find(input:unknown){
    const {preset,revision}=engineRevision.parse(input)
    const state=this.state()
    const head=Object.hasOwn(state.presets,preset)?state.presets[preset]:undefined
    const item=Object.hasOwn(state.presetRevisions,revision)?state.presetRevisions[revision]:undefined
    ensure(head&&item?.preset===preset,'unknown-preset')
    return {head,item,state}
  }
  private current(input:unknown,allowArchived=false){
    const {head,item}=this.find(input)
    ensure(!head.deleted,'unknown-preset')
    ensure(head.revision===item.id,'stale')
    ensure(allowArchived||!head.archived,'archived-preset')
    return {head,item}
  }
  inspectRegex(input:unknown){
    return inspectRules(this.find(input).item)
  }
  async simulateRegex(body:unknown,signal:AbortSignal):Promise<RegexSimulationResult>{
    const {base,selection,input,depth,operation,placement}=regexSimulation.parse(body)
    const {item}=this.current(base)
    // Studio's inspection DTO collapses absent fields and trim contents. Use the
    // full saved projection and never silently drop opaque rows from a batch.
    const {definitions,diagnostics}=savedProjection(item)
    ensure(!diagnostics.some(d=>d.code==='filtered-source'||d.code==='invalid-container'),'invalid-request')
    const selected=selection==='all'?definitions:definitions.filter(d=>d.identity[1]===selection.id)
    ensure(selection==='all'?selected.length>0&&selected.length===scriptsOf(item).length:selected.length===1,'invalid-request')
    const result=await runDisplay({profile:'synthetic-display-v2',input,definitions:selected,depth,operation,placement,signal},this.sandbox)
    this.current(base)
    return {status:result.status,text:result.text,trace:result.trace.map(({index,reason,matches})=>({index,reason,matches}))}
  }
  saveRegex(input:unknown){
    const patch=regexSave.parse(input)
    const {head,item}=this.current(patch.base)
    const regexStudio=patchRules(item,patch)
    return this.publish(head.name,{...item,regexStudio},head,item)
  }
  list(){
    const state=this.state()
    return Object.values(state.presets).filter(p=>!p.deleted).map(p=>{
      const revision=state.presetRevisions[p.revision]!
      return {...p,archived:!!p.archived,number:revision.number,...(revision.provenance?{format:revision.provenance.dialect}:{})}
    })
  }
  read(input:unknown):EngineEditor{
    const {head,item,state}=this.find(input)
    // Also those that are off: they are the ones somebody could turn on.
    const unsupported=unsupportedTemplates({...item,orders:item.orders.map(order=>({...order,
      entries:order.entries.map(row=>({...row,enabled:true}))}))}).modules
    return {...(unsupported.length?{unsupported:Object.fromEntries(unsupported.map(({module,macros})=>[module.id,[...macros]]))}:{}),base:{preset:head.id,revision:item.id},draft:snapshot(item,item.name??head.name),number:item.number,
      head:head.revision,archived:!!head.archived,...(item.provenance?{source:item.provenance.dialect}:{}),
      verified:item.provenance?obsidianSourceCategories(item.modules):{},
      history:Object.values(state.presetRevisions).filter(revision=>revision.preset===head.id)
        .sort((a,b)=>b.number-a.number).map(revision=>({id:revision.id,number:revision.number,name:revision.name??head.name}))}
  }
  private publish(name:string,revision:PresetRevision,head?:Preset,prior?:PresetRevision,archived?:boolean){
    const id=randomUUID(),preset=head?.id??randomUUID()
    const saved=this.library.save(name,{...revision,id,preset,prior:prior?.id??null,number:prior?prior.number+1:1,
      modules:revision.modules.map(module=>({...module,revision:id}))},archived)
    return this.read({preset:saved.id,revision:id})
  }
  create(input:unknown){
    const {name}=engineCreate.parse(input)
    const id=randomUUID()
    return this.publish(name,{id:'draft',preset:'draft',number:1,prior:null,conflicts:[],outputs:[],source:{},
      modules:[{id,name,category:'foundation',kind:'template',role:'system',revision:'draft',dependencies:[],source:{}}],
      orders:[{id:'default',entries:[{module:id,enabled:false,source:{}}],source:{}}]})
  }
  save(input:unknown){
    const {base,draft}=engineSave.parse(input)
    const {head,item}=this.current(base)
    return this.publish(draft.name,applyDraft(item,draft),head,item)
  }
  /** The chat with this configuration and the preset it uses, while it can still be changed. */
  private chosen(id:string,expected:string){
    const story=storyState(this.repo,id),session=story.sessions[id]
    ensure(session&&session.configuration===expected,'stale')
    this.library.changeable(story,session)
    const binding=story.sessionConfigurations[expected]?.preset
    ensure(binding,'invalid-preset-binding')
    const {head,item,state}=this.find({preset:binding.preset,revision:binding.revision})
    ensure(bindingMatches(binding,item),'invalid-preset-binding')
    return {binding,head,item,latest:state.presetRevisions[head.revision]!}
  }
  /**
   * Turns modules on and off, or changes their text, for one chat. The changes stay with the chat: the preset, its
   * revisions and the other chats are not touched, and nothing of the preset is copied.
   */
  adjust(input:unknown){
    const {session,expected,switches,texts}=engineAdjust.parse(input)
    const {binding,item}=this.chosen(session,expected)
    const modules=new Map(item.modules.filter(module=>module.kind!=='separator').map(module=>[module.id,module]))
    ensure([...switches,...texts].every(row=>modules.has(row.module))&&
      texts.every(row=>modules.get(row.module)!.kind==='template'),'invalid-module')
    const saved=new Map(item.orders.find(order=>order.id===binding.order)!.entries.map(row=>[row.module,row.enabled]))
    // Only what differs from the revision is kept, in one order, so that equal choices are equal.
    const different=<T>(before:Readonly<Record<string,T>>|undefined,rows:(readonly [string,T])[],own:(id:string)=>T|undefined)=>{
      const kept=[...new Map([...Object.entries(before??{}),...rows])].filter(([id,value])=>value!==own(id)).sort(([a],[b])=>a<b?-1:1)
      return kept.length?Object.fromEntries(kept):undefined
    }
    const on=different(binding.changes?.switches,switches.map(row=>[row.module,row.enabled] as const),id=>saved.get(id))
    const written=different(binding.changes?.texts,texts.map(row=>[row.module,row.template] as const),id=>modules.get(id)?.template??'')
    const {changes:_before,...base}=binding
    const next:PresetBinding={...base,...(on||written?{changes:{...(on?{switches:on}:{}),...(written?{texts:written}:{})}}:{})}
    ensure(bindingMatches(next,item),'preset-limit')
    const effective=withPresetChanges(item,next)
    const enabled=new Set(effective.orders.find(order=>order.id===binding.order)!.entries.filter(row=>row.enabled).map(row=>row.module))
    const touched=new Set([...switches,...texts].map(row=>row.module))
    ensure(!unsupportedTemplates(effective).modules.some(({module})=>touched.has(module.id)&&enabled.has(module.id)),'unsupported-macro')
    this.library.bindSession(session,expected,next)
    return {saved:true}
  }
  /**
   * Writes the changes of a chat into its preset, as its newest revision, which the chat then uses. The other texts
   * are those of the library, so when they are not the ones the chat has, it is asked first.
   */
  keep(input:unknown){
    const {session,expected,replace}=engineKeep.parse(input)
    const {binding,head,item,latest}=this.chosen(session,expected)
    ensure(!head.deleted&&!head.archived,'archived-preset')
    ensure(latest.orders.some(order=>order.id===binding.order),'invalid-preset-binding')
    const content=(revision:PresetRevision)=>JSON.stringify([revision.modules.map(({revision:_id,...module})=>module),
      revision.conflicts,revision.orders.map(order=>order.entries.map(row=>row.module))])
    ensure(replace||latest===item||content(latest)===content(item),'preset-changed')
    const switches=Object.fromEntries(withPresetChanges(item,binding).orders.find(order=>order.id===binding.order)!.entries
      .map(row=>[row.module,row.enabled]))
    const next=withPresetChanges(latest,{order:binding.order,changes:{switches,...(binding.changes?.texts?{texts:binding.changes.texts}:{})}})
    const revision=this.publish(head.name,next,head,latest).base.revision
    this.library.bindSession(session,expected,{preset:binding.preset,revision,order:binding.order,strategy:binding.strategy})
    return {revision}
  }
  duplicate(input:unknown){
    const {head,item}=this.find(input)
    return this.publish((item.name??head.name).slice(0,115)+' (2)',item)
  }
  archive(input:unknown){
    const {base,archived}=engineArchive.parse(input)
    const {head,item}=this.current(base,true)
    return (!!head.archived===archived)?this.read(base):this.publish(head.name,item,head,item,archived)
  }
  restore(input:unknown){
    const {base,source}=engineRestore.parse(input)
    const {head,item}=this.current(base)
    const historical=this.find({preset:head.id,revision:source}).item
    return this.publish(historical.name??head.name,historical,head,item)
  }
  stage(owner:string,bytes:Uint8Array):EngineImport{
    for(const [key,value] of this.pending)if(value.expires<=this.now())this.pending.delete(key)
    this.pending.delete(owner)
    ensure(this.pending.size<8,'preset-stage-full')
    const revision=this.library.stage(bytes)
    const ticket=randomUUID()
    const names=new Map<string,number>()
    let category='—'
    for(const module of revision.modules){
      if(module.kind==='separator'){category=module.name;names.set(category,0)}
      else names.set(category,(names.get(category)??0)+1)
    }
    const settings:EngineImport['settings']={}
    for(const key of ['temperature','top_p','top_k','min_p','frequency_penalty','presence_penalty','openai_max_context','openai_max_tokens','stream_openai','continue_prefill']){
      const value=revision.source[key]
      if(typeof value==='number'||typeof value==='boolean')settings[key]=value
    }
    const text=revision.modules.map(module=>module.template??'').join('\n')
    const macros=[...new Set([...text.matchAll(/\{\{\s*([a-z_]+)(?=\s*(?:::|\}\}))/gi)].map(match=>match[1]!.toLowerCase()))].sort()
    const extension=revision.source.extensions
    const scripts=extension&&typeof extension==='object'&&!Array.isArray(extension)&&Array.isArray(extension.regex_scripts)?extension.regex_scripts.length:0
    this.pending.set(owner,{ticket,expires:this.now()+importLifetime,revision})
    const provenance=revision.provenance!
    return {ticket,format:(provenance.dialect==='sillytavern'?'SillyTavern ':'Obsidian ST ')+provenance.version,off:offParts(revision),hash:provenance.sha256,modules:revision.modules.length,
      separators:revision.modules.filter(module=>module.kind==='separator').length,
      categories:[...names].map(([name,count])=>({name,count})),settings,macros,scripts,warnings:provenance.warnings,
      orders:revision.orders.map(order=>({id:order.id,enabled:order.entries.filter(entry=>entry.enabled).length,total:order.entries.length})),
      trackers:revision.modules.flatMap(module=>module.tracker?[{id:module.id,name:module.name,tag:module.tracker.tag}]:[]),
      diegetic:revision.modules.flatMap(module=>module.diegetic?[{id:module.id,name:module.name,tag:module.diegetic.tag}]:[])}
  }
  confirm(owner:string,input:unknown){
    const {ticket,name}=engineConfirm.parse(input)
    const stage=this.pending.get(owner)
    ensure(stage?.ticket===ticket&&stage.expires>this.now(),'preset-stage-expired')
    const saved=this.library.save(name,stage.revision)
    this.pending.delete(owner)
    return this.read({preset:saved.id,revision:saved.revision})
  }
  /** One preset of a SillyTavern folder. The same content is never saved twice. */
  importSillyTavern(input:unknown):SillyTavernPresetReceipt{
    const {name,text,rules}=sillyTavernPresetImport.parse(input)
    const bytes=utf8(text),globals=rules as Json[]
    ensure(bytes.length<=presetFileLimit,'preset-file-size')
    const state=this.state(),digest=importDigest(bytes,globals)
    const kept=Object.values(state.presets).filter(preset=>!preset.deleted)
    const same=kept.find(preset=>state.presetRevisions[preset.revision]?.provenance?.sha256===digest)
    const revision=same?state.presetRevisions[same.revision]!:this.library.stage(bytes,globals)
    if(!same)this.library.save(name,revision)
    return {repeated:!!same,sameName:!same&&kept.some(preset=>preset.name===name),modules:revision.modules.length,
      rules:scriptsOf(revision).length,filtered:!!revision.provenance?.warnings.includes('private-material-filtered'),off:offParts(revision)}
  }
  bindings():EngineBindings{
    const state=overviewState(this.repo),presets=this.state()
    const label=(binding:EngineBindings['sessions'][number]['binding'])=>{
      const revision=binding&&presets.presetRevisions[binding.revision]
      const name=revision&&(revision.name??presets.presets[revision.preset]?.name)
      return revision&&name?{presetName:name,revisionNumber:revision.number}:{}
    }
    return {
      campaigns:Object.values(state.campaigns).map(c=>({id:c.id,name:c.title,expected:String(c.updated),archived:c.archived,binding:c.defaultPreset??null,...label(c.defaultPreset??null)})),
      sessions:Object.values(state.sessions).map(s=>({id:s.id,name:s.title,campaign:state.campaigns[s.campaign]?.title??'',
        expected:s.configuration,archived:!!state.campaigns[s.campaign]?.archived,binding:state.sessionConfigurations[s.configuration]?.preset??null,...label(state.sessionConfigurations[s.configuration]?.preset??null)}))
    }
  }
  bind(input:unknown){
    const {binding,expected,kind,target}=engineBind.parse(input)
    if(binding){
      const {head,item}=this.find({preset:binding.preset,revision:binding.revision})
      ensure(!head.archived,'archived-preset')
      ensure(bindingMatches(binding,item),'invalid-preset-binding')
    }
    if(kind==='session')this.library.bindSession(target,expected,binding)
    else this.repo.write(state=>{
      const campaign=state.campaigns[target]
      ensure(campaign&&!campaign.archived,'campaign-unavailable')
      ensure(String(campaign.updated)===expected,'stale')
      campaign.defaultPreset=binding
      campaign.updated=Math.max(campaign.updated+1,this.now())
    })
    return this.bindings()
  }
  preview(input:unknown):EnginePreview{
    const {base,draft,order,strategy,mode,group}=enginePlan.parse(input)
    const {head,item}=this.find(base)
    if(draft)ensure(head.revision===item.id&&!head.archived,'stale')
    const result=resolvePresetPlan(draft?applyDraft(item,draft):item,{...base,order,strategy},mode,group)
    return {status:'activation-only',dispatchEligible:false,trigger:result.trigger,ordered:result.ordered.map(module=>module.id),trace:result.trace.map(({revision:_rev,...decision})=>decision),
      review:result.preferences.reviewGroups}
  }
}
