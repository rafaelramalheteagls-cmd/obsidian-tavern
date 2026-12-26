import type {RegexDefinition} from '@tavern/compatibility'
import type {PresetRevision} from '@tavern/core'
import type {BoundDiagnostic} from '@tavern/prompt-engine'
import {withCardRegex} from './card-regex.ts'
import type {Narrative} from './index.ts'
import type {RegexSandbox} from './platform.ts'
import {expanded,promptParts,type Rule} from './regex-profile.ts'
import {runPromptBatch} from './regex-service.ts'
import {savedProjection,scriptsOf} from './regex-studio.ts'

/** SillyTavern placements a prompt can contain: user input, AI output and lorebook entries. */
type Placement=1|2|5
type Names={user:string;char:string}
type PromptRule={rule:Rule;key:string;permanent:boolean;placement:readonly number[];min:number|null;max:number|null}

// A rule for neither display nor prompt alone rewrites the message itself in SillyTavern. Accepted text never
// changes here, so such a rule applies on the way out: first, before the prompt rules, at any depth.
const permanent=(source:RegexDefinition['source'])=>!source.markdownOnly&&!source.promptOnly
function changesPrompt(value:unknown){
  if(!value||typeof value!=='object')return false
  const rule=value as {disabled?:unknown;promptOnly?:unknown;markdownOnly?:unknown}
  return rule.disabled!==true&&(rule.promptOnly===true||rule.markdownOnly!==true)
}
export const hasPromptRules=(preset:PresetRevision|undefined)=>!!preset&&scriptsOf(preset).some(changesPrompt)

const controls:Record<string,string>={'\n':'\\n','\r':'\\r','\t':'\\t','\v':'\\v','\f':'\\f','\0':'\\0'}
const escaped=(text:string)=>text.replace(/[\n\r\t\v\f\0.^$*+?{}[\]\\/|()]/g,char=>controls[char]??'\\'+char)

function promptRule({source,pattern,flags='',index}:RegexDefinition,names:Names):PromptRule|undefined{
  const named=(text:string,change=(value:string)=>value)=>text.replace(/\{\{(user|char)\}\}/gi,(_,key:string)=>
    change(names[key.toLowerCase() as keyof Names]))
  if(![0,1,2].includes(source.substituteRegex??0)||/[^gimsu]/.test(flags)||new Set(flags).size!==flags.length)return
  const find=source.substituteRegex?named(pattern,source.substituteRegex===2?escaped:undefined):pattern
  const trim=(source.trimStrings??[]).map(text=>named(text)).filter(Boolean)
  const parts=promptParts(source.replaceString,names)
  if(source.substituteRegex&&/\{\{[a-z]/i.test(find)||trim.some(text=>text.includes('{{')||text.length>1024)||trim.length>32||!parts||
    find.length>expanded.pattern||source.replaceString.length>expanded.replacement)return
  const rule={pattern:find,flags,parts,trim}
  return {rule,key:index+JSON.stringify(rule),permanent:permanent(source),placement:source.placement,
    min:source.minDepth!=null&&source.minDepth>=-1?source.minDepth:null,max:source.maxDepth!=null&&source.maxDepth>=0?source.maxDepth:null}
}

// Results are a pure function of the rules and the text, so one process-local cache serves every chat. It holds
// text the process already has in memory, is never written, and is emptied before it can grow without bound.
const cacheLimit=32*1024*1024
const cache=new Map<string,Map<string,string>>(),refused=new Map<string,Set<string>>(),invalid=new Set<string>()
let cached=0
type Wanted=Map<string,{rules:Rule[];texts:Set<string>}>
let wanted:Wanted|undefined

export type PromptRegex={apply(text:string,placement:Placement,depth:number|null):string;diagnostics():BoundDiagnostic[]}
/**
 * The rules of this preset that change what the model reads. Planning is synchronous and rules only run in the
 * sandbox, so a text without a result yet is noted for `primePromptRegex` and blocks this plan.
 */
export function promptRegex(preset:PresetRevision,names:Names):PromptRegex|undefined{
  if(!hasPromptRules(preset))return
  const scripts=scriptsOf(preset),problems=new Set<string>()
  const {definitions}=savedProjection(preset),known=new Set(definitions.map(item=>item.index))
  if(scripts.some((script,index)=>changesPrompt(script)&&!known.has(index)))problems.add('prompt-regex-skipped')
  const rules=definitions.filter(item=>changesPrompt(item.source)).flatMap(item=>{
    const rule=promptRule(item,names)
    if(!rule)problems.add('prompt-regex-skipped')
    return rule??[]
  }).sort((a,b)=>Number(b.permanent)-Number(a.permanent))
  return {
    apply(text,placement,depth){
      if(!text)return text
      const active=rules.filter(({permanent,placement:places,min,max})=>places.includes(placement)&&(permanent?placement!==5:
        depth===null||!(min!==null&&depth<min)&&!(max!==null&&depth>max)))
      if(!active.length)return text
      const key=active.map(item=>item.key).join('\n')
      if(invalid.has(key))problems.add('prompt-regex-skipped')
      const result=cache.get(key)?.get(text)
      if(result!==undefined)return result
      if(refused.get(key)?.has(text)){problems.add('prompt-regex-failed');return text}
      problems.add('prompt-regex-pending')
      if(wanted){
        const batch=wanted.get(key)??{rules:active.map(item=>item.rule),texts:new Set<string>()}
        batch.texts.add(text)
        wanted.set(key,batch)
      }
      return text
    },
    diagnostics:()=>[...problems].map(code=>({code,severity:code==='prompt-regex-skipped'?'limited':'blocked'}))
  }
}

function refuse(key:string,texts:Iterable<string>){
  refused.set(key,new Set([...refused.get(key)??[],...texts]))
}
/** Payload for one sandbox run. Long histories take several. */
const batchUnits=192*1024
async function resolve(sandbox:RegexSandbox,batch:{rules:Rule[];texts:string[]},key:string,late=false):Promise<boolean>{
  const reply=await runPromptBatch(sandbox,batch)
  if(typeof reply==='string'){
    // One long text or one costly match must not fail the rest of the history.
    // A large batch may only need more time, so it is halved once; a rule that runs away would use up every try.
    if(batch.texts.length>1&&reply!=='internal-failure'&&!(late&&reply==='timeout')){
      late||=reply==='timeout'
      const half=Math.ceil(batch.texts.length/2)
      const first=await resolve(sandbox,{...batch,texts:batch.texts.slice(0,half)},key,late)
      if(!first&&late){refuse(key,batch.texts.slice(half));return false}
      return await resolve(sandbox,{...batch,texts:batch.texts.slice(half)},key,late)&&first
    }
    refuse(key,batch.texts)
    return false
  }
  const results=cache.get(key)??new Map<string,string>()
  cache.set(key,results)
  batch.texts.forEach((text,index)=>{
    const result=reply.texts[index]!
    results.set(text,result===text?text:result)
    if(result!==text)cached+=result.length
  })
  if(reply.invalid)invalid.add(key)
  return true
}

/**
 * Runs the rules a plan needs and keeps the results, so that the synchronous plan that follows finds them.
 * `plan` must have no effects: it runs until nothing is missing, and its errors belong to the real call.
 */
export async function primePromptRegex(sandbox:RegexSandbox,plan:()=>unknown){
  refused.clear()
  if(cached>cacheLimit){cache.clear();invalid.clear();cached=0}
  // Placing a changed text can call for another one, such as a lorebook entry its words now activate.
  for(let round=0;round<4;round++){
    const batch:Wanted=wanted=new Map()
    try{plan()}catch{/* The real call reports it. */}finally{wanted=undefined}
    if(!batch.size)return
    let running=true
    for(const [key,{rules,texts}] of batch){
      let group:string[]=[],units=0
      const flush=async()=>{
        if(group.length)running=await resolve(sandbox,{rules,texts:group},key)&&running
        group=[];units=0
      }
      for(const text of texts){
        if(!running){refuse(key,[text]);continue}
        if(units+text.length>batchUnits)await flush()
        group.push(text);units+=text.length
      }
      if(running)await flush()
      else refuse(key,group)
    }
  }
}

/** Whether the preset pinned to this branch has rules that need `primePromptRegex`. */
export function branchUsesPromptRegex(app:Narrative,branch:string){
  const {repo}=app,state=app.story(branch),story=Object.hasOwn(state.branches,branch)?state.branches[branch]!.story:undefined
  const configuration=story?state.sessionConfigurations[state.sessions[story]?.configuration??'']:undefined
  const preset=configuration?.preset&&repo.readPresets?.().presetRevisions[configuration.preset.revision]
  return !!preset&&hasPromptRules(withCardRegex(preset,app.allowedCardRegex(configuration).cardRegex))
}
