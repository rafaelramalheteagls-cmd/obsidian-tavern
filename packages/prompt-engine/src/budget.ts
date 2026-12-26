import {projectRoles,type BudgetCategory,type BudgetConfig,type BudgetCost,type BudgetLedger,type BudgetAssessment,type Message,type Mode,type TokenEstimator} from '@tavern/core'

import {historyAdmission} from './history-admission.ts'
import {manualMemoryId} from './manual-memory.ts'

export const requestMessageLimit=2048
export const requestMessageUnits=32_000
export const exceedsMessageLimit=(messages:readonly Message[])=>
  messages.length>requestMessageLimit||messages.some(message=>message.content.length>requestMessageUnits)

export const strictBudget:BudgetConfig={
  policy:{kind:'strict',protect:2,priorities:[]},
  projection:{roles:['system','user','assistant'],system:'allow',consecutive:'allow',normalization:'exact',continuation:'allow'},
  reasoning:0,uncertainty:'estimated'
}
export type BudgetUnit={id:string;category:Exclude<BudgetCost,'overhead'>;optional?:BudgetCategory;group?:string;locked?:boolean;trace?:string}
type Item={message:Message;position:number;unit:BudgetUnit}
type Limits={contextLimit:number;inputCeiling?:number;output:number;maxOutput?:number;margin:number}

export function assessBudget(limits:Limits,reasoning:number,input:number,counts:Pick<BudgetAssessment,
  'requiredContentTokens'|'retainedBlocks'|'prunedBlocks'|'manualMemoryTokens'>):BudgetAssessment {
  const contextInputLimit=limits.contextLimit-limits.output-limits.margin-reasoning
  const ceiling=limits.inputCeiling??Infinity
  const blocker=limits.output<=0||limits.output>(limits.maxOutput??Infinity)||contextInputLimit<0?
    'output-reservation-overflow':input>Math.min(contextInputLimit,ceiling)?
      (ceiling<contextInputLimit?'input-ceiling-overflow':'context-overflow'):null
  return {blocker,contextInputLimit,...(limits.inputCeiling===undefined?{}:{configuredInputCeiling:limits.inputCeiling}),
    ...(limits.maxOutput===undefined?{}:{maximumOutput:limits.maxOutput}),...counts}
}

// Attribute causality only when the same policy and projection admit the counterfactual.
export function budgetDiagnostic(assessment:BudgetAssessment,otherBlockers=false){
  return !assessment.blocker?null:assessment.withoutManualMemory?.fits&&!otherBlockers?
    'manual-memory-overflow':assessment.blocker
}

export function allocateBudget(messages:readonly Message[],units:readonly BudgetUnit[],counter:TokenEstimator,
  limits:Limits,mode:Mode,config=strictBudget){
  const result=allocate(messages,units,counter,limits,mode,config)
  const assessment=result.ledger.assessment!
  if(assessment.blocker&&assessment.blocker!=='output-reservation-overflow'&&units.some(unit=>unit.id===manualMemoryId)){
    const other=allocate(messages.filter((_,i)=>units[i]?.id!==manualMemoryId),units.filter(unit=>unit.id!==manualMemoryId),
      counter,limits,mode,config)
    assessment.withoutManualMemory={input:other.ledger.input,fits:!other.ledger.overflow&&!other.diagnostics.length&&
      !!other.messages.length&&!exceedsMessageLimit(other.messages),
      retainedBlocks:other.ledger.assessment!.retainedBlocks,prunedBlocks:other.ledger.removed.length}
  }
  return result
}

function allocate(messages:readonly Message[],units:readonly BudgetUnit[],counter:TokenEstimator,
  limits:Limits,mode:Mode,config:BudgetConfig){
  const {policy,projection,reasoning,uncertainty}=config
  const inputLimit=Math.min(limits.inputCeiling??Infinity,limits.contextLimit-limits.output-limits.margin-reasoning)
  const indexed=messages.map((message,position)=>({message,position,unit:units[position]??{id:'message/'+position,category:'modules' as const}}))
  const removed:BudgetLedger['removed']=[]
  const groups=new Map<string,Item[]>()
  for(const entry of indexed){
    if(entry.unit.optional!=='history'||!entry.unit.group)continue
    const group=groups.get(entry.unit.group)??[]
    group.push(entry);groups.set(entry.unit.group,group)
  }
  const protectedGroups=new Set([...groups.keys()].slice(-policy.protect))
  if(config.longCampaign)for(const [group,entries] of groups)if(entries.some(item=>item.unit.locked))protectedGroups.add(group)
  // Example dialogues leave whole, the last one first.
  function optionalBatches(category:BudgetCategory){
    const items=indexed.filter(item=>item.unit.optional===category&&!item.unit.locked)
    if(category!=='examples')return items.map(item=>[item])
    const dialogues=new Map<string|number,Item[]>()
    for(const item of items){
      const key=item.unit.group??item.position
      dialogues.set(key,[...dialogues.get(key)??[],item])
    }
    return [...dialogues.values()].reverse()
  }
  const omitted=new Set<number>()
  const selected=()=>indexed.filter(item=>!omitted.has(item.position))
  function project(items:Item[]){
    const result:{message:Message;index:number[];locked:boolean}[]=[]
    const diagnostics=new Set<string>()
    const transformations:BudgetLedger['transformations']=[]
    let discourse=false
    if(mode==='continue'&&projection.continuation==='block')diagnostics.add('model-continue')
    for(const {message,position,unit} of items){
      const role=projectRoles([message],projection.normalization)[0]!.role
      if(role!==message.role)transformations.push({kind:'system-as-developer',positions:[position]})
      if(!projection.roles.includes(role))diagnostics.add('model-role')
      const instruction=role==='system'||role==='developer'
      if(instruction&&discourse&&projection.system==='leading-only')diagnostics.add('model-intermediate-system')
      if(!instruction)discourse=true
      const prev=result.at(-1)
      if(prev?.message.role===message.role){
        if(projection.consecutive==='block')diagnostics.add('model-consecutive')
        if(projection.consecutive==='merge'){
          if(prev.locked||unit.locked)diagnostics.add('model-protected-role')
          else{
            transformations.push({kind:'join-same-role',positions:[...prev.index,position]})
            prev.message={role:message.role,content:prev.message.content+'\n\n'+message.content};prev.index.push(position)
            continue
          }
        }
      }
      result.push({message,index:[position],locked:!!unit.locked})
    }
    return {result,diagnostics,transformations}
  }
  let projected=project(indexed)
  const input=()=>counter.input(projected.result.map(item=>item.message))
  let total=input()
  if(config.longCampaign){
    if(total>inputLimit||projected.result.length>requestMessageLimit){
      const admission=historyAdmission(projected.result,messages,counter,projection.consecutive==='merge',total)
      for(const [group,batch] of groups){
        if(admission.count<=requestMessageLimit&&admission.input()<=inputLimit)break
        if(protectedGroups.has(group))continue
        for(const {position,message,unit} of batch){
          omitted.add(position)
          admission.remove(position)
          removed.push({id:unit.id,reason:'oldest-eligible-turn',cost:counter.message(message),policy:policy.kind,
            category:'history',group})
        }
      }
      // The authoritative projection independently produces the final messages,
      // framing, role diagnostics and source positions. Never dispatch the tracker.
      if(omitted.size){projected=project(selected());total=input()}
    }
    if(projected.result.length>requestMessageLimit)projected.diagnostics.add('message-count-limit')
    if(projected.result.some(item=>item.message.content.length>requestMessageUnits))projected.diagnostics.add('message-length-limit')
  }else{
    const additive=counter.additive&&projection.consecutive!=='merge'
    const priorities=policy.kind==='history-priority'?['history'] as const:policy.kind==='adaptive'?policy.priorities:[]
    const reasons:Record<BudgetCategory,string>={history:'oldest-eligible-turn',lorebook:'optional-lorebook',
      examples:'optional-examples','optional-modules':'optional-module'}
    for(const category of priorities){
      if(total<=inputLimit)break
      const batches=category==='history'?[...groups].filter(([key])=>!protectedGroups.has(key)).map(([,items])=>items):
        optionalBatches(category)
      // Work in the declared order. Only the final projection can determine exact estimator and framing costs.
      for(const batch of batches){
        if(total<=inputLimit)break
        for(const {position,message,unit} of batch){
          omitted.add(position)
          const cost=counter.message(message)
          if(additive)total-=cost
          removed.push({id:unit.id,reason:reasons[category],cost,policy:policy.kind,category,...(unit.group?{group:unit.group}:{})})
        }
        if(!additive){projected=project(selected());total=input()}
      }
    }
    if(additive&&omitted.size){projected=project(selected());total=input()}
  }
  const cost:BudgetLedger['costs']={protocol:0,modules:0,character:0,persona:0,lorebook:0,state:0,history:0,overhead:0}
  const required=(unit:BudgetUnit)=>!unit.optional||unit.locked||protectedGroups.has(unit.group??'')||
    !!config.longCampaign&&unit.optional!=='history'
  let requiredContentTokens=0
  for(const item of projected.result){
    let remaining=counter.output(item.message.content)
    for(const [index,position] of item.index.entries()){
      const unit=indexed[position]!
      const share=index===item.index.length-1?remaining:Math.min(remaining,counter.output(unit.message.content))
      cost[unit.unit.category]+=share
      if(required(unit.unit))requiredContentTokens+=share
      remaining-=share
    }
  }
  cost.overhead=total-Object.values(cost).reduce((sum,value)=>sum+value,0)
  const outputReserved=limits.output>0&&limits.output<=(limits.maxOutput??Infinity)&&inputLimit>=0
  const retained=selected()
  const memory=retained.find(item=>item.unit.id===manualMemoryId)
  const assessment=assessBudget(limits,reasoning,total,{requiredContentTokens,retainedBlocks:retained.length,
    prunedBlocks:removed.length,manualMemoryTokens:memory?counter.message(memory.message):0})
  if(assessment.blocker||config.longCampaign)assessment.requiredInput=counter.input(project(retained.filter(item=>required(item.unit))).result.map(item=>item.message))
  const overflow=!outputReserved||total>inputLimit
  const chosen=projected.result.map(item=>item.message)
  const ledger:BudgetLedger={policy:policy.kind,contextLimit:limits.contextLimit,output:limits.output,margin:limits.margin,reasoning,
    input:total,remaining:inputLimit-total,inputLimit,compiled:counter.input(messages),projected:total,counter:counter.id,uncertainty,
    costs:cost,removed,excluded:[],transformations:projected.transformations,overflow,outputReserved,assessment}
  if(config.longCampaign){
    const present=new Set(indexed.flatMap(({unit})=>unit.category==='history'&&unit.group?[unit.group]:[]))
    const pruned=new Set(removed.flatMap(row=>row.category==='history'&&row.group?[row.group]:[]))
    ledger.historyTurns={total:present.size,included:present.size-pruned.size,removed:pruned.size,minimumRecent:policy.protect}
  }
  const positions=new Map<number,number>()
  projected.result.forEach((item,index)=>{for(const old of item.index)positions.set(old,index)})
  const source=(unit:BudgetUnit)=>({id:unit.id,trace:unit.trace??unit.id,category:unit.category,...(unit.group?{group:unit.group}:{})})
  return {messages:chosen,ledger,positions,diagnostics:[...projected.diagnostics],roles:projectRoles(chosen,projection.normalization).map(item=>item.role),
    projection:{
      ...(chosen.length!==retained.length?{canonical:retained.map(item=>item.message)}:{}),
      canonicalSources:retained.map(item=>[source(item.unit)]),
      projectedSources:projected.result.map(item=>item.index.map(index=>source(indexed[index]!.unit))),
      canonicalCosts:retained.map(item=>counter.message(item.message)),
      projectedCosts:chosen.map(message=>counter.message(message))
    }}
}

export function historyBudgetUnits(messages:readonly Message[],ids:readonly string[],longCampaign?:true,groupChat=false,
  /** The owner left messages out, so turns without a question or an answer are ordinary and may go too. */
  gaps=false):BudgetUnit[]{
  if(longCampaign){
    const units:BudgetUnit[]=messages.map((_,index)=>({id:ids[index]??'history/'+index,category:'history'}))
    // Only an unambiguous, complete user/assistant pair may be pruned. Keep orphaned
    // openings, incomplete turns, and unusual imported groups out of the pruning pool.
    let start=-1
    const endTurn=(end:number)=>{
      if(start<0)return
      const group=units[start]!.id
      // In a group several characters answer the same message.
      const complete=gaps||(groupChat?end>=start+2:end===start+2)&&messages[start+1]?.role==='assistant'
      for(let index=start;index<end;index++){
        const unit=units[index]!
        unit.group=group
        if(complete)unit.optional='history'
        if(index===messages.length-1&&messages[index]?.role==='user')unit.locked=true
      }
    }
    for(let index=0;index<messages.length;index++)if(messages[index]!.role==='user'||gaps&&start<0&&!ids[index]?.startsWith('opening/')){endTurn(index);start=index}
    endTurn(messages.length)
    return units
  }
  let current='prelude'
  return messages.map((message,index)=>{
    const id=ids[index]??'history/'+index
    if(message.role==='user')current=id
    // Pre-user openings and the current user block are protected. Never split a user/assistant unit.
    return {id,category:'history',...(current==='prelude'?{}:{optional:'history',group:current}),
      ...(message.role==='user'&&index===messages.length-1?{locked:true}:{})}
  })
}
