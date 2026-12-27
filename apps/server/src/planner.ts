import {loreHistoryDiagnostics,runtimePlan} from './runtime-lore.ts'
import { fallback,knowersStated,manualMemoryMetadata,type TokenEstimator,type EffectiveModel,type ModelPlanProvenance } from '@tavern/core'
import { project } from '@tavern/character-engine'
import { activate } from '@tavern/lore-engine'
import {factsForReply,findPassages} from '@tavern/memory-engine'
import { automaticMemoryId,automaticMemoryMessage,factsId,factsMessage,passagesId,passagesMessage,requestMessageUnits,type AutomaticMemoryInput,allocateBudget,guidanceId,authorNoteId,budgetDiagnostic,compile,exceedsMessageLimit,historyBudgetUnits,manualMemoryId,strictBudget,withOriginal,type Block,type BudgetUnit } from '@tavern/prompt-engine'
import {boundPlan,uncovered,modelArtifact,type PlanSettings} from './bound-planner.ts'
import {projectGuidance,projectNote} from './author-note.ts'
import {identityNames,projectIdentity,promptOpening} from './character-identity.ts'
import { hash, type Narrative } from './index.ts'

type Context=ReturnType<Narrative['context']>
/** Summaries take at most this share of the prompt, so that recent messages keep most of it. */
export const summaryShare=.25
/** With a large preset the messages and the memory share what is left, and summaries take at most this part of it. */
const summaryRoomShare=.4,leastSummarySpace=2000

/** The tokens summaries may take, where `room` is what the preset, character and other instructions leave of the prompt. */
export const summarySpace=(limit:number,room:number)=>Math.min(limit*summaryShare,Math.max(room*summaryRoomShare,leastSummarySpace))

/** Exact passages of old messages take little: they add a detail to the summaries, never a second history. */
const passageShare=.05,passageCount=3

/** Facts are single sentences. This is room for dozens of them, and a longer list gives way in the order of `factsForReply`. */
const factShare=.08,factRoomShare=.1,sceneMessages=4
/** Joining messages can cost a few tokens more than each of them alone. */
const detailMargin=16

const newestAsked=(context:Context)=>context.history.findLast(row=>row.role==='user'&&!row.omitted)

/** What still matters from the whole story, also from summaries that no longer fit. */
function withFacts(context:Context,summary:AutomaticMemoryInput,space:number,estimator:TokenEstimator):AutomaticMemoryInput{
  if(summary.reason!=='included'||!context.facts?.length)return summary
  const places=new Map(context.history.map((row,index)=>[row.id,index+1])),place=(source:string)=>places.get(source)??0
  const ranked=factsForReply(context.facts,context.history.slice(-sceneMessages).map(row=>row.text).join('\n'),newestAsked(context)?.text??'',place)
  const message=(count:number)=>factsMessage(ranked.slice(0,count).sort((a,b)=>place(a.source)-place(b.source))
    .map(({text,knows,source})=>'[message '+place(source)+'] '+text+(knows==='*'||!knowersStated(knows)?'':' (known by: '+knows.join(', ')+')')))
  let least=0
  for(let most=ranked.length;least<most;){
    const count=Math.ceil((least+most)/2),facts=message(count)
    if(facts.content.length<=requestMessageUnits&&estimator.message(facts)<=space)least=count
    else most=count-1
  }
  return least?{...summary,facts:message(least)}:summary
}

/** Passages of the messages that summaries stand for, found by the words of the newest message. The owner's `never` holds for them too. */
function withPassages(context:Context,summary:AutomaticMemoryInput,space:number,estimator:TokenEstimator):AutomaticMemoryInput{
  if(summary.reason!=='included')return summary
  const newest=newestAsked(context)
  let at=0
  const old=context.automaticMemory!.flatMap(row=>{
    const start=at
    at+=row.sources.length
    return row.use==='never'?[]:context.history.slice(start,at).map((message,index)=>({message,number:start+index+1}))
  })
  const found=newest?findPassages(old.map(row=>row.message),newest.text,passageCount):[]
  for(;found.length;found.pop()){
    const passages=passagesMessage([...found].sort((a,b)=>a.index-b.index).map(({index,text})=>{
      const {message,number}=old[index]!
      return '[message '+number+', '+(message.role==='user'?'from the user':'from the story')+'] '+text
    }))
    if(passages.content.length<=requestMessageUnits&&estimator.message(passages)<=space)return {...summary,passages}
  }
  return summary
}

/** The summaries that fit their space: first those the owner always sends, then the newest. The messages of those left out stay out too: they are the oldest. */
function summaryBlock(context:Context,space:number,estimator:TokenEstimator,leading:boolean):AutomaticMemoryInput{
  const sent=(context.automaticMemory??[]).filter(row=>row.use!=='never')
  if(!sent.length)return {reason:'off'}
  const dropped=new Set<typeof sent[number]>()
  for(const next of [...sent.filter(row=>!row.use),...sent.filter(row=>row.use)]){
    const message=automaticMemoryMessage(sent.filter(row=>!dropped.has(row)).map(row=>row.text))
    dropped.add(next)
    if(message.content.length<=requestMessageUnits&&estimator.message(message)<=space)return {reason:'included',message,leading}
  }
  return {reason:'budget'}
}

/** What a prompt says about its space: the messages cost `history`, and `cut` of them were left out. */
export function promptSpace(plan:PromptPlan){
  const ledger='ledger' in plan?plan.ledger:undefined,turns=plan.trace.filter(row=>row.id.startsWith('turn/'))
  const limit=ledger?ledger.inputLimit:'budgetAssessment' in plan?
    Math.min(plan.budgetAssessment.contextInputLimit,plan.budgetAssessment.configuredInputCeiling??Infinity):
    plan.budget.contextLimit-plan.budget.output-plan.budget.margin
  const removed=ledger?ledger.removed.filter(row=>row.category==='history'):turns.filter(row=>row.reason==='budget')
  return {limit,input:plan.budget.input,cut:removed.length,
    removed:removed.reduce((sum,row)=>sum+row.cost,0),
    history:ledger?ledger.costs.history:turns.reduce((sum,row)=>sum+(row.position===null?0:row.cost),0)}
}

export function plan(context:Context, contextLimit=8192,output=512,estimator=fallback,settings?:PlanSettings) {
  settings=settings?.resolve?.(context)??settings
  if(!context.automaticMemory?.length)return planWith(context,contextLimit,output,estimator,settings)
  const config=settings?.budgetConfig
  const limit=Math.min((settings?.contextLimit??contextLimit)-(settings?.output??output)-(settings?.margin??128)-(config?.reasoning??0),
    settings?.inputCeiling??Infinity)
  const counter=settings?.estimator??estimator
  // The same prompt without any memory shows what the instructions take.
  const bare=promptSpace(planWith(context,contextLimit,output,estimator,settings,{reason:'off'}))
  const room=limit-(bare.input-bare.history)
  const summary=summaryBlock(context,summarySpace(limit,room),counter,config?.projection.system==='leading-only')
  const result=planWith(context,contextLimit,output,estimator,settings,summary)
  // Details take only what the messages leave free, facts before passages: no summary has the recent messages.
  // Where messages are left out anyway, because summaries are far behind, facts keep a small part.
  const {input,cut}=promptSpace(result),free=limit-input-detailMargin
  const facts=withFacts(context,summary,Math.min(limit*factShare,cut?Math.max(free,room*factRoomShare):free),counter)
  const left=free-(facts.reason==='included'&&facts.facts?counter.message(facts.facts):0)
  const passages=withPassages(context,facts,Math.min(limit*passageShare,left),counter)
  for(const detailed of new Set([passages,facts]))if(detailed!==summary){
    const richer=planWith(context,contextLimit,output,estimator,settings,detailed)
    if(richer.dispatchEligible&&(cut||!promptSpace(richer).cut))return richer
  }
  if(summary.reason==='budget'||result.dispatchEligible)return result
  // Memory never costs the owner a reply that would go out without it.
  const original=planWith(context,contextLimit,output,estimator,settings,{reason:'budget'})
  return original.dispatchEligible?original:result
}

/** Plans a prompt. The app's own trimming keeps the two latest exchanges, or only the last one when both do not fit. */
function planWith(context:Context,contextLimit:number,output:number,estimator:TokenEstimator,settings?:PlanSettings,summary?:AutomaticMemoryInput) {
  const result=planKeeping(context,contextLimit,output,estimator,settings,summary)
  const trim=context.configuration?.model?.longCampaign,ledger='ledger' in result?result.ledger:undefined
  if(!trim?.auto||trim.protect<2||!ledger?.historyTurns||!['context-overflow','input-ceiling-overflow'].includes(ledger.assessment?.blocker??''))return result
  return planKeeping(context,contextLimit,output,estimator,settings,summary,1)
}
function planKeeping(context:Context,contextLimit:number,output:number,estimator:TokenEstimator,settings?:PlanSettings,summary?:AutomaticMemoryInput,protect?:number) {
  const longCampaign=context.configuration?.model?.longCampaign
  // The app's own default gives way to any policy that already says what to leave out.
  const ownPolicy=longCampaign?.auto&&settings?.budgetConfig&&settings.budgetConfig.policy.kind!=='strict'&&settings.effective?.sources.budget!=='session'
  if(longCampaign&&!ownPolicy&&!settings?.previewBudgetOverride){
    const base=settings??{contextLimit,output,estimator,generation:{}}
    settings={...base,budgetConfig:{...(base.budgetConfig??strictBudget),policy:{kind:'history-priority',protect:protect??longCampaign.protect,priorities:[]},longCampaign:true}}
  }
  if(context.configuration?.preset)return boundPlan(context,settings??{contextLimit,output,estimator,generation:{}},summary)
  const history=uncovered(context,context.history,summary)
  const cast=project(context.actor)
  const names=identityNames(context,cast)
  const actors:Record<string,string> = {...cast}
  const custom=context.character
  if(custom){
    actors.char=names.char
    actors.character=''
    if(context.actor==='guide') actors.speaker=custom.fields.name
    actors.version=custom.id+'/'+actors.version
  }
  const persona=context.persona
  if(persona!==undefined){
    actors.user=names.user
    actors.persona=persona?.revision.placement?'':persona?.revision.fields.description??''
    if(context.actor==='traveler')actors.speaker=actors.user
    actors.version=actors.version!.replace(/traveler-1$/,persona?.revision.id??'no-persona')
  }
  const lore = custom?[]:activate(context.history.map(r=>r.text))
  const values:Record<string,string> = { ...actors, coins:String(context.coins) }
  const modules:Block[] = [
    {id:'identity',longPersona:!!persona?.revision.fields.description&&!persona.revision.placement,template:persona===null?'Write as {{speaker}}. {{char}}: {{character}}':'Write as {{speaker}}. {{char}}: {{character}} {{user}}: {{persona}}',role:'system',place:'before',required:true},
    {id:'world',template:'Purse before this turn: {{coins}} coins.',role:'system',place:'before',required:true},
    {id:'voice',template:'Keep the scene grounded in the river valley.',role:'system',place:'depth',depth:1,order:20,priority:20},
    {id:'continue',template:'Continue the final reply without repeating it.',role:'system',place:'tail',modes:['continue'],required:true},
    {id:'draft',template:'Draft a message for {{user}}.',role:'system',place:'tail',modes:['impersonate'],required:true}
  ]
  if(context.group&&context.mode!=='impersonate')modules.push({id:'group',template:'',narrative:context.group.nudge,role:'system',place:'tail',required:true})
  const greeting=promptOpening(context,names)
  if(custom){
    const fields=custom.fields
    // Only named prompt fields may cross this boundary. JSON metadata and notes stay local.
    const blocks=[
      {field:'description',role:'system',place:'before',priority:60},
      {field:'personality',role:'system',place:'before',priority:55},
      {field:'scenario',role:'system',place:'before',priority:50},
      {field:'systemPrompt',role:'system',place:'before',priority:65},
      {field:'exampleDialogue',role:'system',place:'before',priority:35},
      {field:'firstMessage',role:'assistant',place:'before',priority:30},
      {field:'postHistoryInstructions',role:'system',place:'tail',priority:65}
    ] as const
    for(const block of blocks){
      const raw=fields[block.field]
      const id='card/'+block.field
      if(block.field==='systemPrompt'||block.field==='postHistoryInstructions'){
        const content=raw.trim()?projectIdentity(withOriginal(raw,''),names):undefined
        if(content!==null&&!content?.trim())continue
        modules.push({id,template:'',narrative:content,role:block.role,place:block.place,priority:block.priority})
      }else{
        const content=block.field==='firstMessage'?
          (!context.configuration||context.configuration.opening.kind==='original'?greeting:undefined):
          raw.trim()?projectIdentity(raw,names):undefined
        if(content!==null&&!content?.trim())continue
        modules.push({id,template:'',narrative:content,role:block.role,place:block.place,priority:block.priority})
      }
    }
    modules.splice(modules.findIndex(module=>module.id==='voice'),1)
  }
  const opening=context.configuration?.opening
  if(opening&&'text' in opening&&greeting!==undefined){
    modules.push({id:'session/opening',template:'',narrative:greeting,role:'assistant',place:'before',priority:30})
  }
  if(persona){
    const {placement,fields}=persona.revision
    if(placement?.mode==='depth'&&fields.description.trim()){
      values.personadepth=fields.description
      modules.push({id:'persona/description',template:'{{personadepth}}',role:placement.role,
        place:'depth',depth:placement.depth,required:true,component:'persona',longPersona:true})
    }
    // Local notes, tags, and avatar references are outside the model projection.
    for(const field of ['background','appearance','personality'] as const){
      const content=persona.revision.fields[field]
      if(!content.trim())continue
      const key='persona'+field
      values[key]=content
      modules.push({id:'persona/'+field,template:'{{'+key+'}}',role:'system',place:'before',priority:45})
    }
  }
  const note=projectNote(context,names)
  if(note)modules.push({id:authorNoteId,template:'',narrative:note.message.content,role:note.message.role,
    place:'depth',depth:note.depth,required:true,component:'note'})
  const guidance=projectGuidance(context,names)
  if(guidance)modules.push({id:guidanceId,template:'',narrative:guidance.content,role:guidance.role,place:'depth',depth:0,required:true,component:'guidance'})
  for (const entry of lore) {
    values.lore = entry.text
    modules.push({id:'lore/'+entry.id,template:'{{lore}}',role:'system',place:'before',priority:40,enabled:entry.reason==='included'})
  }
  context.memories.slice(-32).forEach((m,index)=>{
    const key = 'memory'+String.fromCharCode(97+Math.floor(index/26),97+index%26)
    values[key] = m.text
    modules.push({id:'memory/'+m.id,template:'{{'+key+'}}',role:'system',place:'before',priority:30})
  })
  const specialized=!!(settings?.effective||settings?.budgetConfig||settings?.problems?.length)
  const actual=specialized?settings!:undefined
  const memory=context.manualMemory
  const provenance=manualMemoryMetadata(memory)
  const margin=actual?.margin??128
  const runtime=runtimePlan(context,actual?.estimator??estimator,
    Math.min((actual?.contextLimit??contextLimit)-(actual?.output??output)-margin-(actual?.budgetConfig?.reasoning??0),settings?.inputCeiling??Infinity))
  const length=history.length+Number(!!context.prefix)
  // Adaptive trimming can remove whole turns. Only target boundaries guaranteed to survive it.
  const policy=actual?.budgetConfig?.policy
  const mayTrim=!actual?.budgetConfig?.longCampaign&&policy&&(policy.kind==='history-priority'||policy.kind==='adaptive'&&policy.priorities.includes('history'))
  const protectedDepth=mayTrim?Math.min(length,policy.protect+Number(!!context.prefix)):length
  const loreNotices=loreHistoryDiagnostics(context,runtime?.historyLimited)
  const literal=runtime?.blocks.filter(item=>!mayTrim||item.placement.position!=='at-depth'||(item.placement.depth??0)<=protectedDepth)
    .map(({id,placement,content})=>({id,...placement,content}))
  const result = compile({...(literal?{lore:literal}:{}),modules,order:modules.map(m=>m.id),values,history,mode:context.mode,
    prefix:context.prefix,contextLimit:actual?.contextLimit??contextLimit,output:actual?.output??output,
    estimator:actual?.estimator??estimator,margin,retainAll:specialized,
    ...(memory?{manualMemory:memory}:{}),...(summary?{automaticMemory:summary}:{}),inspectOverflow:true,
    ...(settings?.inputCeiling===undefined?{}:{inputCeiling:settings.inputCeiling,
      inputCeilingPruning:runtime?'always':'with-manual-memory'}),
    ...(settings?.maxOutput===undefined?{}:{maxOutput:settings.maxOutput})})
  if(actual){
    const historyUnits=historyBudgetUnits(history.map(row=>({role:row.role,content:row.text})),history.map(row=>'turn/'+row.id),
      actual.budgetConfig?.longCampaign,!!context.group,context.history.some(row=>row.omitted))
    const rows=new Map(historyUnits.map(row=>[row.id,row]))
    const units:BudgetUnit[]=result.trace.filter(row=>row.position!==null).sort((a,b)=>a.position!-b.position!).map(row=>{
      const id=row.id
      if(id==='locked-prefix')return {id,category:'history',locked:true}
      if(id===authorNoteId||id===guidanceId)return {id,category:'modules'}
      if(id==='identity')return {id,category:'character'}
      if(id==='world'||id===manualMemoryId||id===automaticMemoryId||id===factsId||id===passagesId||id.startsWith('memory/'))return {id,category:'state'}
      if(id.startsWith('lore/'))return {id,category:'lorebook',optional:'lorebook'}
      if(id.startsWith('persona/'))return {id,category:'persona'}
      if(id.startsWith('card/')||id==='session/opening')return {id,category:'character',
        ...(id==='card/exampleDialogue'?{optional:'examples'}:{})}
      return rows.get(id)??(id==='continue'||id==='draft'||id==='group'?{id,category:'protocol'}:{id,category:'modules',optional:'optional-modules'})
    })
    const allocation=allocateBudget(result.messages,units,actual.estimator,{...result.budget,
      ...(actual.maxOutput===undefined?{}:{maxOutput:actual.maxOutput}),...(actual.inputCeiling===undefined?{}:{inputCeiling:actual.inputCeiling})},
      context.mode,actual.budgetConfig)
    allocation.ledger.excluded=result.trace.filter(row=>row.position===null)
      .map(({id,reason,cost})=>({id,reason,cost}))
    const sizeDiagnostic=actual.budgetConfig?.longCampaign?
      (result.messageLimit&&!allocation.diagnostics.includes('message-length-limit')?'message-length-limit':null):
      (result.messageLimit||exceedsMessageLimit(allocation.messages)?'message-limit':null)
    const structural=[...allocation.diagnostics,...(actual.problems??[]),...(sizeDiagnostic?[sizeDiagnostic]:[])]
    const cause=budgetDiagnostic(allocation.ledger.assessment!,!!structural.length)
    const blockers=[...structural,...(cause?[cause]:[])].map(code=>({code,severity:'blocked' as const}))
    for(const row of result.trace)if(row.position!==null){
      const projected=allocation.positions.get(row.position)
      row.position=projected??null
      if(projected===undefined)row.reason='budget'
    }
    const diagnostics=[...blockers,...loreNotices]
    const messages=blockers.length?[]:allocation.messages
    const activation=runtime?.finish(result.trace,!!blockers.length)
    const digest=hash(['model-3.6',actors.version,context.guard,context.base,context.configuration?.id,context.mode,
      actual.generation,actual.effective,messages,allocation.ledger,allocation.roles,diagnostics,...(activation?[activation]:[]),...(memory?[provenance]:[])])
    return {...result,budgetAssessment:allocation.ledger.assessment!,...activation,...provenance,messages,assets:actors.version,lore:lore.map(({id,reason})=>({id,reason})),
      ledger:allocation.ledger,projectedRoles:blockers.length?[]:allocation.roles,
      ...(blockers.length?{}:{projection:allocation.projection}),
      budget:{...result.budget,input:allocation.ledger.input},digest,status:blockers.length?'blocked' as const:'compiled' as const,
      diagnostics,dispatchEligible:!blockers.length,policy:'model-3.6',
      ...modelArtifact(actual,allocation.ledger,digest,context.configuration?.id??'')}
  }
  const {budgetBlocked,messageLimit,...native}=result
  const cause=budgetDiagnostic(native.budgetAssessment,messageLimit)
  const blocked=budgetBlocked||messageLimit
  const activation=runtime?.finish(result.trace,blocked)
  return {...native,...activation,...provenance,policy:'native-1',assets:actors.version,lore:lore.map(({id,reason})=>({id,reason})),
    dispatchEligible:!blocked,status:blocked?'blocked' as const:'compiled' as const,
    diagnostics:[...(messageLimit?[{code:'message-limit',severity:'blocked' as const}]:[]),
      ...(cause?[{code:cause,severity:'blocked' as const}]:[]),...loreNotices],
    effectiveModel:undefined as EffectiveModel|undefined,modelPlan:undefined as ModelPlanProvenance|undefined,
    digest:hash(['native-1',actors.version,context.guard,result,...(activation?[activation]:[]),...(context.configuration?[context.configuration.id]:[]),
      ...(memory?[context.base,provenance]:[]),...(loreNotices.length?[loreNotices]:[])])}
}


export type PromptPlan=ReturnType<typeof plan>


export function isBoundPlan(value:PromptPlan):value is ReturnType<typeof boundPlan>{
  return 'binding' in value
}
