import {loreHistoryDiagnostics,runtimePlan} from './runtime-lore.ts'
import type {Connection} from '@tavern/contracts'
import {ensure,fallback,type BudgetConfig,type BudgetLedger,type EffectiveModel,type Gateway,type JsonRecord,type Message,type ModelPlanProvenance,type ModelProfileReference,type TokenEstimator} from '@tavern/core'
import {project} from '@tavern/character-engine'
import {activate,loreSearchLineLimit} from '@tavern/lore-engine'
import {namedLine} from '@tavern/chat-engine'
import {compileBound,exampleDialogues,requestMessageUnits,type AutomaticMemoryInput,type ContextProjection} from '@tavern/prompt-engine'
import {projectRequest,wireParameters} from '@tavern/provider-gateway'
import {hash,type Narrative} from './index.ts'
import {manualMemoryMetadata} from '@tavern/core'
import {promptRegex,type PromptRegex} from './prompt-regex.ts'
import {withCardRegex} from './card-regex.ts'
import {projectGuidance,projectNote} from './author-note.ts'
import {identityNames,projectIdentity,promptOpening} from './character-identity.ts'

/** How many of the oldest messages the summaries stand for. They always start at the beginning. */
const coveredMessages=(context:Pick<Inputs,'automaticMemory'>)=>
  context.automaticMemory?.reduce((sum,row)=>sum+row.sources.length,0)??0

/** The history to send: without the messages the owner left out and those that summaries stand for, unless there was no room for any summary. */
export const uncovered=<T extends {omitted?:true}>(context:Pick<Inputs,'automaticMemory'>,history:T[],summary?:AutomaticMemoryInput)=>
  (!summary||summary.reason==='budget'?history:history.slice(coveredMessages(context))).filter(row=>!row.omitted)

export type PlanSettings={
  readonly contextLimit:number;readonly output:number;readonly estimator:TokenEstimator
  readonly generation:JsonRecord;readonly model?:ModelProfileReference;readonly inputCeiling?:number;readonly maxOutput?:number
  readonly margin?:number;readonly budgetConfig?:BudgetConfig;readonly effective?:EffectiveModel;readonly wireProfile?:Connection
  readonly problems?:readonly string[];readonly resolve?:(context:Inputs)=>PlanSettings
  readonly previewBudgetOverride?:true
}
export function modelArtifact(settings:PlanSettings,ledger:BudgetLedger,digest:string,configuration:string){
  const result:{effectiveModel?:EffectiveModel;modelPlan?:ModelPlanProvenance}={}
  if(settings.effective){
    result.effectiveModel=settings.effective
    result.modelPlan={profile:settings.effective.profile,configuration,digest,effective:settings.effective,budget:ledger}
  }
  return result
}
export function gatewaySettings(gateway:Gateway):PlanSettings {
  const {model,contextLimit,maxOutput,streaming}=gateway.capabilities
  const output=gateway.responseTokens??512
  const generation={model,contextLimit,output,stream:streaming,reasoning:'disabled'}
  return {contextLimit,maxOutput,output,estimator:gateway.estimator??fallback,generation,
    model:{id:model,fingerprint:hash(generation)}}
}
export function profileSettings(profile:Connection):PlanSettings {
  const settings=wireParameters(profile,projectRequest(profile,{id:'settings',mode:'normal',model:profile.model,
    messages:[],stream:profile.streaming,output:profile.maxOutput,reasoning:'disabled'}),profile.streaming)
  const generation={...settings,contextLimit:profile.contextLimit,reasoning:'disabled',
    ...(profile.inputCeiling===undefined?{}:{inputCeiling:profile.inputCeiling})}
  return {contextLimit:profile.contextLimit,maxOutput:profile.maxOutput,output:profile.maxOutput,estimator:fallback,
    ...(profile.inputCeiling===undefined?{}:{inputCeiling:profile.inputCeiling}),generation,
    model:{id:profile.id,fingerprint:hash([profile.id,profile.base,generation,profile.terminal,profile.inline,profile.fields,profile.timeoutMs])}}
}
function source(messages:readonly Message[],unavailable=false):ContextProjection {
  return {state:messages.length?'available':unavailable?'unavailable':'empty',messages}
}
function text(value:string|undefined):Message[]{
  return value?.trim()?[{role:'system',content:value}]:[]
}
const oversized:ContextProjection={state:'message-limit',messages:[]}
function narrativeSource(value:string|null|undefined,unavailable=false){
  return value===null?oversized:source(text(value),unavailable)
}
type Inputs=ReturnType<Narrative['context']>

/**
 * The context as the model reads it once the preset's prompt rules have run. Stored messages, the continued reply
 * and everything that validates them keep the accepted text. Depth counts from the newest message, as in SillyTavern:
 * 0 is the last one, and -1 a reply being continued.
 */
function regexContext(original:Inputs):{context:Inputs;projectedPrefix?:string;regex?:PromptRegex}{
  const {preset,history,prefix,loreInput}=original
  const regex=preset&&promptRegex(withCardRegex(preset,original.cardRegex),identityNames(original,project(original.actor)))
  if(!regex)return {context:original}
  const place=(role:Message['role'])=>role==='user'?1:2
  const plain=history.map(line=>line.said?.text??line.text)
  // Messages the owner left out do not count.
  const depths=new Map(history.filter(line=>!line.omitted).reverse().map((line,index)=>[line,index]))
  const sent=plain.map((text,index)=>depths.has(history[index]!)?regex.apply(text,place(history[index]!.role),depths.get(history[index]!)!):text)
  const projectedPrefix=prefix?regex.apply(prefix,2,-1):prefix
  // Lorebook keys are searched in the text the model will read. Structured replies keep their own reviewed projection.
  const present=(texts:string[])=>texts.filter((_text,index)=>!history[index]!.omitted)
  const lines=prefix?[...present(plain),prefix]:present(plain),shown=prefix?[...present(sent),projectedPrefix]:present(sent)
  const ancestry=loreInput?.ancestry.map((line,index,all)=>{
    const at=lines.length-all.length+index
    if(typeof line!=='string'||line!==lines[at])return line
    return shown[at]!.length>loreSearchLineLimit?null:shown[at]!
  })
  return {regex,projectedPrefix,context:{...original,
    history:history.map((line,index)=>sent[index]===plain[index]?line:{...line,text:line.said&&sent[index]?
      namedLine(line.said.name,sent[index],requestMessageUnits):sent[index]!}),
    ...(loreInput&&ancestry?{loreInput:{...loreInput,ancestry}}:{})}}
}

/** Project only model-visible fields from the immutable records already selected by Narrative. */
export function boundPlan(original:Inputs,settings:PlanSettings,summary?:AutomaticMemoryInput){
  const {context,projectedPrefix,regex}=regexContext(original)
  const {configuration,preset,character,persona,history,prefix,mode,actor}=context
  const binding=configuration?.preset
  ensure(binding&&preset&&configuration,'invalid-preset-binding')
  const cast=project(actor)
  const names=identityNames(context,cast)
  const knownPersona=persona?.revision.fields
  const placement=persona?.revision.placement
  const personaText=knownPersona?[placement?'':knownPersona.name,placement?'':knownPersona.description,knownPersona.background,
    knownPersona.appearance,knownPersona.personality].filter(value=>value.trim()).join('\n'):
    persona===undefined?cast.user+': '+cast.persona:undefined
  const fields=character?.fields
  const opening=mode==='impersonate'?undefined:promptOpening(context,names)
  const greeting=opening&&regex?regex.apply(opening,2,history.length):opening
  const narrative=(value:string|undefined,limit=requestMessageUnits)=>
    !value?.trim()||mode==='impersonate'?undefined:projectIdentity(value,names,limit)
  // Lorebooks and prompt rules above read the whole history; only the messages sent leave the covered ones out.
  const sentHistory=uncovered(context,history,summary)
  const accepted:Message[]=sentHistory.map(item=>({role:item.role,content:item.text}))
  if(greeting?.trim())accepted.unshift({role:'assistant',content:greeting})
  // The existing built-in lore provider is eligible only for the demo cast on this lineage.
  const lore=fields||mode==='impersonate'?[]:activate(history.map(item=>item.text))
  const runtime=runtimePlan(context,settings.estimator,
    Math.min(settings.contextLimit-settings.output-(settings.margin??128)-(settings.budgetConfig?.reasoning??0),settings.inputCeiling??Infinity))
  const blocks=(runtime?.blocks??[]).flatMap(block=>{
    const content=regex?.apply(block.content,5,block.placement.position==='at-depth'?block.placement.depth??4:null)??block.content
    return content?[{...block,content}]:[]
  })
  const ids=new Map<Message,string>()
  function runtimeLore(position:string){
    return blocks.filter(block=>block.placement.position===position).map(({id,placement,content})=>{
      const message={role:placement.role,content}
      ids.set(message,id)
      return message
    })
  }
  function world(position:string,legacy:Message[],unavailable:boolean){
    legacy.push(...runtimeLore(position))
    return source(legacy,unavailable)
  }
  // Example-message entries wrap the examples marker, so presets place them with the examples.
  const exampleText=narrative(fields?.exampleDialogue,8*requestMessageUnits)
  const heading=preset.source.new_example_chat_prompt
  const dialogues=exampleDialogues(exampleText??'',names,projectIdentity(typeof heading==='string'?heading:'[Example Chat]',names)??'')
  const exampleGroups=new Map(dialogues.flatMap((dialogue,index)=>dialogue.map(message=>[message,'example/'+index] as const)))
  const examples=[...runtimeLore('examples-start'),...dialogues.flat(),...runtimeLore('examples-end')]
  const description=narrative(fields?.description,requestMessageUnits-(names.char.length+2))
  const runtimeDepth=blocks.filter(block=>block.placement.depth!==null)
    .map(({id,placement,content})=>({id,position:placement.position,depth:placement.depth??0,message:{role:placement.role,content}}))
  const markers={
    worldInfoBefore:world('before-character',lore.filter(item=>item.reason==='included').flatMap(item=>text(item.text)),!!fields),
    personaDescription:source(text(personaText)),
    charDescription:narrativeSource(description===null?null:fields?names.char+(description?.trim()?': '+description:''):cast.char+': '+cast.character),
    charPersonality:narrativeSource(narrative(fields?.personality),!fields),scenario:narrativeSource(narrative(fields?.scenario),!fields),
    worldInfoAfter:world('after-character',[],true),dialogueExamples:exampleText===null?oversized:source(examples,!fields&&!examples.length),
    chatHistory:greeting===null?{state:'message-limit' as const,messages:accepted}:source(accepted)
  }
  const note=projectNote(context,names),guidance=projectGuidance(context,names)
  const problems=regex?.diagnostics()
  const main=narrative(fields?.systemPrompt),jailbreak=narrative(fields?.postHistoryInstructions)
  const cardPrompts={...(main===undefined?{}:{main}),...(jailbreak===undefined?{}:{jailbreak})}
  const result=compileBound({...(problems?.length?{problems}:{}),...(projectedPrefix===undefined?{}:{projectedPrefix}),...(context.group?{groupNudge:context.group.nudge}:{}),...(history.some(line=>line.omitted)?{historyGaps:true}:{}),...(note?{authorNote:note}:{}),...(guidance?{guidance:{depth:0,message:guidance}}:{}),runtimeLore:ids,exampleGroups,cardPrompts,...(runtimeDepth.length?{runtimeDepth}:{}),
    ...(placement?.mode==='depth'&&knownPersona?.description.trim()?
      {personaDepth:{depth:placement.depth,message:{role:placement.role,content:knownPersona.description}}}:{}),revision:preset,binding,mode,markers,prefix,identity:{...names,
    persona:knownPersona?.description.trim()??(persona===undefined?cast.persona:'')},estimator:settings.estimator,contextLimit:settings.contextLimit,
    output:settings.output,margin:settings.margin??128,...(settings.maxOutput===undefined?{}:{maxOutput:settings.maxOutput}),
    ...(settings.inputCeiling===undefined?{}:{inputCeiling:settings.inputCeiling}),
    ...(settings.budgetConfig?{budgetConfig:settings.budgetConfig}:{}),
    historyIds:[...(greeting?.trim()?['opening/'+configuration.id]:[]),...sentHistory.map(item=>item.id)],
    ...(summary?{automaticMemory:{...summary,after:Number(!!greeting?.trim())}}:{}),
    ...(context.manualMemory?{manualMemory:context.manualMemory}:{}),
    ...(context.prefixContract?{prefixContract:context.prefixContract}:{}),
    ...(context.trackerRepair?{trackerRepair:context.trackerRepair}:{})})
  const pinned={story:context.story,base:context.base,...context.guard,operation:context.operation,
    configuration:configuration.id,character:character?.id??null,persona:persona?.revision.id??null}
  const effectiveSettings:JsonRecord={...settings.generation,contextLimit:settings.contextLimit,output:settings.output,counter:settings.estimator.id,
    ...(settings.inputCeiling===undefined?{}:{inputCeiling:settings.inputCeiling})}
  result.diagnostics.push(...loreHistoryDiagnostics(context,runtime?.historyLimited))
  for(const code of settings.problems??[])result.diagnostics.push({code,severity:'blocked'})
  const eligible=result.status==='compiled'&&!settings.problems?.length
  const messages=eligible?result.messages:[]
  const policy='preset-3.7'
  const memory=manualMemoryMetadata(context.manualMemory)
  const activation=runtime?.finish(result.trace.filter(row=>!row.module),!eligible)
  const digest=hash([policy,pinned,binding,context.coins,mode,result.trigger,effectiveSettings,settings.model??null,
    messages,result.diagnostics,result.trace,result.macroEvents,result.contracts,result.continueSeparator,result.omp??null,
    result.ompContinuation??null,history.map(item=>item.id),hash(prefix),result.ledger,result.projectedRoles,settings.effective??null,
    ...(activation?[activation]:[]),...(context.manualMemory?[memory]:[])])
  return {...result,...activation,...memory,messages,status:eligible?'compiled' as const:'blocked' as const,dispatchEligible:eligible,digest,policy,binding,
    ...modelArtifact(settings,result.ledger,digest,configuration.id),
    lore:lore.map(({id,reason})=>({id,reason})),assets:cast.version,
    provenance:{binding,policy,trigger:result.trigger,effectiveSettings,...(settings.model?{model:settings.model}:{}),planDigest:digest,context:pinned,
      ...(result.omp?{omp:result.omp}:{})}}
}
