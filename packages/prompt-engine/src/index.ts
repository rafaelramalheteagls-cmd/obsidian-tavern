import {compareDepth,guidanceRank,loreRank,noteRank,type DepthRank} from './depth-order.ts'
import { ensure, fallback, type TokenEstimator, type Mode, type Message, type Revision } from '@tavern/core'
import {assessBudget,exceedsMessageLimit,requestMessageUnits} from './budget.ts'
import {automaticMemoryId,recalled,manualMemoryId,manualMemoryMessage,type AutomaticMemoryInput,type ManualMemoryInput} from './manual-memory.ts'

export type Block = {
  id:string; template:string; role:Message['role']; place:'before'|'depth'|'tail'
  required?:boolean; priority?:number; order?:number; depth?:number; modes?:Mode[]; enabled?:boolean; component?:'persona'|'note'|'guidance'; longPersona?:boolean
  /** Preprojected narrative data; null means it exceeded the message limit. */
  narrative?:string|null
}
export type Request = {
  estimator?:TokenEstimator; modules:readonly Block[]; order:readonly string[]; values:Readonly<Record<string,string>>
  history:readonly Revision[]; mode:Mode; prefix:string; contextLimit:number; output:number; margin:number
  lore?:readonly (Message & {id:string;position:string;depth:number|null})[]
  retainAll?:boolean
  manualMemory?:ManualMemoryInput
  automaticMemory?:AutomaticMemoryInput
  inputCeiling?:number
  inputCeilingPruning?:'always'|'with-manual-memory'
  maxOutput?:number
  inspectOverflow?:boolean
}
type Unit = Message & {id:string; place:Block['place']|'history'; index:number; depth:number; order:number; priority:number; required:boolean; componentRank?:DepthRank}
type Trace = {id:string; reason:string; cost:number; position:number|null; depth:number|null}

export function expand(template:string, values:Request['values'], longPersona=false) {
  ensure(template.length <= 4096,'template-limit')
  let count = 0
  const pattern = /\{\{([a-z]+)\}\}/g
  ensure(!/[{}]/.test(template.replace(pattern,'')),'unsupported-macro')
  const output = template.replace(pattern,(_,key:string)=>{
    ensure(++count <= 64 && Object.hasOwn(values,key),'unsupported-macro')
    return values[key]!
  })
  ensure(output.length <= (longPersona?32_000:8192),longPersona?'message-limit':'template-limit')
  return output
}
export function compile(r:Request) {
  const result=compileLegacy(r)
  if(!r.retainAll&&result.budgetAssessment.blocker&&result.budgetAssessment.blocker!=='output-reservation-overflow'&&
    result.budgetAssessment.manualMemoryTokens){
    const {manualMemory:_,...withoutMemory}=r
    const other=compileLegacy({...withoutMemory,inspectOverflow:true})
    result.budgetAssessment.withoutManualMemory={input:other.budget.input,fits:!other.budgetBlocked&&!other.messageLimit,
      retainedBlocks:other.budgetAssessment.retainedBlocks,prunedBlocks:other.budgetAssessment.prunedBlocks}
  }
  return result
}

function compileLegacy(r:Request) {
  ensure([r.contextLimit,r.output,r.margin].every(n=>Number.isSafeInteger(n) && n>=0) && r.output>0,'invalid-budget')
  const counter=r.estimator??fallback
  // This is a policy, not the result of evaluating a previous plan. Reevaluate it
  // for the request being compiled, including a counterfactual without the note.
  const pruneToCeiling=r.inputCeilingPruning!=='with-manual-memory'||r.manualMemory?.reason==='included'
  const remaining = Math.min(r.contextLimit-r.output-r.margin,pruneToCeiling?r.inputCeiling??Infinity:Infinity)
  const definitions = new Map(r.modules.map(m=>[m.id,m]))
  ensure(definitions.size === r.modules.length && definitions.size <= 128 &&
    r.order.length === definitions.size && new Set(r.order).size === definitions.size,'invalid-order')
  const trace = new Map<string,Trace>()
  let oversizedNarrative=false
  const units: Unit[] = []
  function add(u:Unit) {
    ensure(!trace.has(u.id),'duplicate-block')
    trace.set(u.id,{id:u.id,cost:counter.message(u),reason:'included',position:null,depth:u.place==='depth'?u.depth:null})
    units.push(u)
  }
  const memory=r.manualMemory&&manualMemoryMessage(r.manualMemory)
  if(memory)add({...memory,id:manualMemoryId,place:'before',index:-1,depth:0,order:0,priority:0,required:true})
  else if(r.manualMemory)trace.set(manualMemoryId,{id:manualMemoryId,reason:r.manualMemory.reason,cost:0,position:null,depth:null})
  function inject(position:string){
    r.lore?.forEach((block,index)=>{
      if(block.position!==position)return
      add({role:block.role,content:block.content,id:block.id,place:block.depth===null?'before':'depth',
        index,depth:block.depth??0,order:100,priority:10,required:false,componentRank:loreRank(position)})
    })
  }
  inject('before-character')
  const lastCard=r.order.findLastIndex(id=>id==='identity'||id.startsWith('card/')&&id!=='card/firstMessage'&&id!=='card/postHistoryInstructions')
  // Example-message entries wrap the examples module; without one they follow the after-character entries.
  const examples=r.order.includes('card/exampleDialogue')&&definitions.get('card/exampleDialogue')?.enabled!==false
  const afterCharacter=()=>{
    inject('after-character')
    if(!examples){inject('examples-start');inject('examples-end')}
  }
  r.order.forEach((id,index)=>{
    if(index===lastCard+1)afterCharacter()
    if(examples&&id==='card/exampleDialogue')inject('examples-start')
    const m = definitions.get(id)
    ensure(m,'missing-module')
    const reason = m.enabled === false ? 'disabled' : m.modes?.length && !m.modes.includes(r.mode) ? 'mode' : ''
    if (reason) {
      trace.set(id,{id,reason,cost:0,position:null,depth:null})
      return
    }
    ensure(Number.isSafeInteger(m.depth ?? 0) && (m.depth ?? 0)>=0,'invalid-depth')
    if(m.narrative!==undefined){
      ensure(m.template==='','invalid-module')
      if(m.narrative===null||m.narrative.length>requestMessageUnits){
        oversizedNarrative=true
        trace.set(id,{id,reason:'message-limit',cost:0,position:null,depth:null})
        if(examples&&id==='card/exampleDialogue')inject('examples-end')
        return
      }
    }
    add({id,role:m.role,content:m.narrative??expand(m.template,r.values,m.longPersona),index,place:m.place,
      required:m.required ?? false,priority:m.priority ?? 0,order:m.order ?? 100,depth:m.depth ?? 0,
      componentRank:m.component==='persona'?2:m.component==='note'?noteRank:m.component==='guidance'?guidanceRank:0})
    if(examples&&id==='card/exampleDialogue')inject('examples-end')
  })
  if(lastCard===r.order.length-1)afterCharacter()
  for(const position of ['at-depth','authors-note-start','authors-note-end'])inject(position)
  r.history.forEach((m,index)=>add({id:'turn/'+m.id,role:m.role,content:m.text,index,place:'history',
    required:index === r.history.length-1,priority:50,order:0,depth:0}))
  if (r.prefix) add({id:'locked-prefix',role:'assistant',content:r.prefix,place:'history',index:r.history.length,
    required:true,priority:100,depth:0,order:0})

  // Closes the blocks before the history, after an opening message.
  const summary=r.automaticMemory
  if(summary?.reason==='included'){
    add({role:summary.message.role,content:summary.message.content,id:automaticMemoryId,place:'before',index:r.order.length,depth:0,order:0,priority:0,required:true})
    if(summary.leading)units.unshift(units.pop()!)
  }
  else if(summary)trace.set(automaticMemoryId,{id:automaticMemoryId,reason:summary.reason,cost:0,position:null,depth:null})
  const newest=!r.prefix&&r.history.at(-1)?.role==='user',summarized=Number(summary?.reason==='included')
  recalled(summary).forEach(([id,message],index)=>{
    add({role:message.role,content:message.content,id,place:summary!.leading?'before':'depth',
      index:r.order.length+1+index,depth:Number(newest),order:0,priority:0,required:true})
    if(summary!.leading)units.splice(summarized+index,0,units.pop()!)
  })

  let cost = counter.input(units)
  const omitted = new Set<string>()
  const optional = units.filter(u=>!u.required).sort((a,b)=>a.priority-b.priority || a.index-b.index)
  for (const unit of optional) {
    if (r.retainAll||cost<=remaining) break
    omitted.add(unit.id)
    trace.get(unit.id)!.reason = 'budget'
    // Only the built-in estimator guarantees additive per-message costs.
    cost = counter===fallback ? cost-trace.get(unit.id)!.cost : counter.input(units.filter(x=>!omitted.has(x.id)))
  }
  ensure(memory||r.retainAll||r.inspectOverflow||cost<=remaining,'context-overflow')
  const group = (place:Unit['place'])=>units.filter(u=>u.place===place && !omitted.has(u.id))
  const history = group('history')
  const injections = group('depth').map(unit=>({unit,boundary:Math.max(0,history.length-unit.depth),
    order:unit.order,componentRank:unit.componentRank??0,index:unit.index})).sort(compareDepth)
  const ordered = group('before')
  let next=0
  for (let i=0;i<=history.length;i++) {
    while (injections[next]?.boundary===i) {
      const {unit}=injections[next++]!
      if (unit.depth>history.length) trace.get(unit.id)!.reason='clamped'
      ordered.push(unit)
    }
    if (history[i]) ordered.push(history[i]!)
  }
  ordered.push(...group('tail'))
  const budgetAssessment=assessBudget(r,0,cost,{requiredContentTokens:ordered.filter(u=>u.required)
    .reduce((sum,u)=>sum+counter.output(u.content),0),retainedBlocks:ordered.length,prunedBlocks:omitted.size,
    manualMemoryTokens:memory?counter.message(memory):0})
  if(!r.retainAll&&budgetAssessment.blocker)budgetAssessment.requiredInput=counter.input(ordered.filter(u=>u.required))
  const budgetBlocked=!r.retainAll&&!!budgetAssessment.blocker
  const messageLimit=oversizedNarrative||!r.retainAll&&exceedsMessageLimit(ordered)
  const blocked=budgetBlocked||!r.retainAll&&messageLimit
  const messages = ordered.map(({id,role,content},position)=>{
    if(!blocked)trace.get(id)!.position = position
    return {role,content}
  })
  ensure(counter.input(messages) === cost,'ledger-mismatch')
  return {messages:blocked?[]:messages,trace:[...trace.values()],mode:r.mode,budgetAssessment,budgetBlocked,messageLimit,
    budget:{input:cost,contextLimit:r.contextLimit,output:r.output,margin:r.margin,counter:counter.id}}
}


export {automaticMemoryId,automaticMemoryMessage,factsId,factsMessage,passagesId,passagesMessage,worldStateId,worldStateMessage,type AutomaticMemoryInput} from './manual-memory.ts'
export {orchestrate,summaryShare,summarySpace,uncovered,type ContextSources,type MemoryOrigin,type WorldNeed,type WorldTelling} from './orchestrator.ts'
export {resolvePresetPlan} from './preset-plan.ts'
export {unsupportedTemplates} from './import-check.ts'
export {ompContract,sameOmpShape} from './omp-contract.ts'
export {allocateBudget,budgetDiagnostic,exceedsMessageLimit,historyBudgetUnits,strictBudget,type BudgetUnit} from './budget.ts'
export {requestMessageUnits} from './budget.ts'


export {compileBound,contextSlots} from './bound.ts'
export {exampleDialogues,withOriginal} from './examples.ts'
export {manualMemoryId} from './manual-memory.ts'
export const authorNoteId='context/author-note'
export const guidanceId='context/guidance'
export type {BoundResult,BoundTrace,BoundDiagnostic,ContextProjection,ContextSlot} from './bound.ts'
