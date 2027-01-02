import {loreHistoryDiagnostics,runtimePlan} from './runtime-lore.ts'
import {nameKey} from '@tavern/world-engine'
import { fallback,ompTrackers,withoutTrackers,manualMemoryMetadata,type TokenEstimator,type EffectiveModel,type ModelPlanProvenance } from '@tavern/core'
import { activate } from '@tavern/lore-engine'
import {factsForReply,findPassages} from '@tavern/memory-engine'
import {namedLine} from '@tavern/chat-engine'
import { automaticMemoryId,factsId,passagesId,worldStateId,orchestrate,type WorldTelling,uncovered,type AutomaticMemoryInput,type MemoryOrigin,allocateBudget,guidanceId,authorNoteId,requestMessageUnits,budgetDiagnostic,compile,exceedsMessageLimit,historyBudgetUnits,manualMemoryId,strictBudget,withOriginal,type Block,type BudgetUnit } from '@tavern/prompt-engine'
import {boundPlan,modelArtifact,type PlanSettings} from './bound-planner.ts'
import {projectGuidance,projectNote} from './author-note.ts'
import {castOf,identityNames,isSample,projectIdentity,projectOpening,promptOpening} from './character-identity.ts'
import { hash, type Narrative } from './index.ts'

type Context=ReturnType<Narrative['context']>&{world?:WorldTelling}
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

/** The messages left out of a prompt for lack of space. */
function removedMessages(plan:PromptPlan):string[]{
  const rows='ledger' in plan&&plan.ledger?plan.ledger.removed.filter(row=>row.category==='history'):plan.trace.filter(row=>row.id.startsWith('turn/')&&row.reason==='budget')
  return rows.map(row=>row.id.replace(/^turn\//,''))
}
const recordKinds=new Map<string,readonly string[]>(ompTrackers.flatMap(schema=>'identity' in schema&&schema.identity?[[schema.tag,schema.identity]]:[]))
const recordBlock=new RegExp('<('+[...recordKinds.keys()].join('|')+')>\\r?\\n([\\s\\S]*?)</\\1>','g')
/**
 * The messages that lost a record to a rule of the preset. What they said has to be told again. A record that a newer message
 * still lists is no loss: then the newer one counts.
 */
export function changedMessages(history:Context['history'],plan:PromptPlan):string[]{
  const gone=new Set(removedMessages(plan)),text=plan.messages.map(row=>row.content).join('\n'),listed=new Set<string>()
  return history.toReversed().flatMap(row=>{
    if(row.role!=='assistant'||row.omitted||gone.has(row.id))return []
    const at=row.text.indexOf('<obs_'),end=row.text.lastIndexOf('</obs_'),whole=at<0||end<at||text.includes(row.text.slice(at,end))
    const records=[...row.text.matchAll(recordBlock)].map(([block,tag,body])=>({
      key:[tag,...recordKinds.get(tag!)!.map(field=>nameKey(new RegExp('^'+field+':(.*)$','m').exec(body!)?.[1]??''))].join('\n'),kept:whole||text.includes(block)}))
    const lost=records.some(record=>!record.kept&&!listed.has(record.key))||!whole&&!records.length
    for(const record of records)if(record.kept)listed.add(record.key)
    return lost?[row.id]:[]
  })
}

/**
 * A draft is written for the player, who does not know what trackers say of the thoughts of others. Messages that end
 * with them also lead the AI to write one more reply of the story instead of a message.
 */
function forDraft(context:Context):Context{
  if(context.mode!=='impersonate')return context
  const story=(text:string)=>withoutTrackers(text)||text
  return {...context,history:context.history.map(line=>{
    if(line.omitted)return line
    const said=line.said&&{...line.said,text:story(line.said.text)}
    return said?{...line,said,text:namedLine(said.name,said.text,requestMessageUnits)}:{...line,text:story(line.text)}
  }),...(context.loreInput?{loreInput:{...context.loreInput,ancestry:context.loreInput.ancestry.map(line=>typeof line==='string'?story(line):line)}}:{})}
}

export const plan=(...input:Parameters<typeof planWithOrigin>):PromptPlan=>planWithOrigin(...input).plan
/** The same plan, and beside it where its memory comes from. `context.world` tells the state of the story, where the chat asks for it. The origin is no part of the plan, so it changes neither the request nor its digest. */
export function planWithOrigin(context:Context,contextLimit=8192,output=512,estimator=fallback,settings?:PlanSettings,world=context.world):{plan:PromptPlan;origin:MemoryOrigin} {
  context=forDraft(context)
  const make=(context:Context)=>planOnce(context,contextLimit,output,estimator,settings,world),covered=(rows:readonly {sources:readonly string[]}[])=>rows.reduce((sum,row)=>sum+row.sources.length,0)
  const first=make(context),tighter=context.tighterMemory
  if(!tighter)return first
  // A message with no room goes out as its summary rather than not at all. That takes some room itself, so one more may need its own.
  // Where the summaries themselves had no room beside a message, that message gives way to its summary too.
  type Rows=readonly {id:string;sources:readonly string[];use?:string|undefined}[]
  const missing=({plan,origin}:typeof first,rows:Rows)=>{
    const told=new Set(origin.summaries.flatMap(row=>row.part?[]:[row.id]))
    return new Set([...removedMessages(plan),...(told.size?rows.flatMap(row=>told.has(row.id)||row.use==='never'?[]:row.sources):[])])
  }
  let best=first,rows:Rows=context.automaticMemory??[],lost=missing(first,rows),least=lost.size
  for(let tries=0;tries<2&&lost.size;tries++){
    const all=tighter.automaticMemory,more=all.findIndex((_,index)=>covered(all.slice(0,index+1))>covered(rows))
    if(more<0)break
    const next=all.slice(0,Math.max(more,all.findLastIndex(row=>row.sources.some(id=>lost.has(id))))+1),made=make({...context,automaticMemory:next,facts:tighter.facts})
    rows=next;lost=missing(made,rows)
    if(made.plan.dispatchEligible&&(!best.plan.dispatchEligible||lost.size<least)){best=made;least=lost.size}
  }
  return best
}
function planOnce(context:Context,contextLimit:number,output:number,estimator:TokenEstimator,settings:PlanSettings|undefined,world:WorldTelling|undefined):{plan:PromptPlan;origin:MemoryOrigin} {
  settings=settings?.resolve?.(context)??settings
  const config=settings?.budgetConfig
  const limit=Math.min((settings?.contextLimit??contextLimit)-(settings?.output??output)-(settings?.margin??128)-(config?.reasoning??0),
    settings?.inputCeiling??Infinity)
  return orchestrate(context,{limit,estimator:settings?.estimator??estimator,leading:config?.projection.system==='leading-only',
    search:{rank:factsForReply,find:findPassages},
    build:memory=>planWith(context,contextLimit,output,estimator,settings,memory),space:promptSpace,eligible:row=>row.dispatchEligible,
    ...(world?{world,removed:removedMessages,changed:(row:PromptPlan)=>changedMessages(context.history,row)}:{})})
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
  const cast=castOf(context,context.actor),sample=isSample(context)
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
  const lore = !sample?[]:activate(context.history.map(r=>r.text))
  const values:Record<string,string> = { ...actors, coins:String(context.coins) }
  const modules:Block[] = [
    {id:'identity',longPersona:!!persona?.revision.fields.description&&!persona.revision.placement,template:'Write as {{speaker}}.'+(custom||sample?' {{char}}: {{character}}':'')+(persona===null||!custom&&!sample&&!persona?'':' {{user}}: {{persona}}'),role:'system',place:'before',required:true},
    {id:'world',template:'Purse before this turn: {{coins}} coins.',role:'system',place:'before',required:true},
    {id:'voice',template:'Keep the scene grounded in the river valley.',role:'system',place:'depth',depth:1,order:20,priority:20},
    {id:'continue',template:'Continue the final reply without repeating it.',role:'system',place:'tail',modes:['continue'],required:true},
    {id:'draft',template:'Draft a message for {{user}}.',role:'system',place:'tail',modes:['impersonate'],required:true}
  ]
  if(context.group&&context.mode!=='impersonate')modules.push({id:'group',template:'',narrative:context.group.nudge,role:'system',place:'tail',required:true})
  const greeting=promptOpening(context,names)
  if(!sample)modules.splice(modules.findIndex(module=>module.id==='voice'),1)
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
    Math.min((actual?.contextLimit??contextLimit)-(actual?.output??output)-margin-(actual?.budgetConfig?.reasoning??0),settings?.inputCeiling??Infinity),projectOpening(context,names))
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
      if(id==='world'||id===manualMemoryId||id===automaticMemoryId||id===factsId||id===passagesId||id===worldStateId||id.startsWith('memory/'))return {id,category:'state'}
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


export type PromptPlan=ReturnType<typeof planWith>


export function isBoundPlan(value:PromptPlan):value is ReturnType<typeof boundPlan>{
  return 'binding' in value
}
