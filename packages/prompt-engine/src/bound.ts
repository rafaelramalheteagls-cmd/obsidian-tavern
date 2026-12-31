import {compareDepth,guidanceRank,loreRank,noteRank,type DepthKey} from './depth-order.ts'
import {budgetOptionalModule,classifyOmpContinuation,fallback,ompTrackers,type BudgetConfig,type BudgetLedger,type Message,type Mode,type NexusRecoveryPlan,type OmpContract,type OmpContinuation,type PresetBinding,type PresetRevision,type PresetTrigger,type TokenEstimator,type NarrativePreferenceProfile} from '@tavern/core'
import {resolvePresetPlan} from './preset-plan.ts'
import {macroRuntime,type MacroEvent,type MacroIdentity} from './macros.ts'
import {ompContract,sameOmpShape} from './omp-contract.ts'
import {allocateBudget,budgetDiagnostic,exceedsMessageLimit,requestMessageLimit,historyBudgetUnits,type BudgetUnit} from './budget.ts'
import {withOriginal} from './examples.ts'
import {automaticMemoryId,recalled,manualMemoryId,manualMemoryMessage,type AutomaticMemoryInput,type ManualMemoryInput} from './manual-memory.ts'

export const contextSlots=['worldInfoBefore','personaDescription','charDescription','charPersonality','scenario',
  'worldInfoAfter','dialogueExamples','chatHistory'] as const
export type ContextSlot=(typeof contextSlots)[number]
export type ContextProjection={readonly state:'available'|'empty'|'unavailable'|'message-limit';readonly messages:readonly Message[]}
export type BoundDiagnostic={code:string;severity:'blocked'|'limited';module?:string}
export type BoundTrace={
  id:string;reason:string;cost:number;position:number|null;depth:number|null
  module?:string;definitionIndex?:number;sourceIndex?:number;source?:string;sourceRole?:Message['role']|null;effectiveRole?:Message['role']|null
  rawTokens?:number;expandedTokens?:number;evaluationIndex?:number;
  name?:string;category?:string;enabled?:boolean;selected?:boolean
  placement?:'relative'|'depth';injectionOrder?:number;boundary?:number;positions?:number[];rule?:string;forbidOverrides?:boolean
}
export type BoundResult={
  messages:Message[];trace:BoundTrace[];mode:Mode;trigger:PresetTrigger;status:'compiled'|'blocked'
  budget:{input:number;output:number;margin:number;contextLimit:number;counter:string}
  diagnostics:BoundDiagnostic[];preferences:NarrativePreferenceProfile;macroEvents:MacroEvent[];contracts:string[]
  rawTemplateTokens:number;expandedTemplateTokens:number;continueSeparator:string
  omp?:OmpContract;ompContinuation?:OmpContinuation
  ledger:BudgetLedger;projectedRoles:string[]
  projection?:ReturnType<typeof allocateBudget>['projection']
}
type Request={
  readonly revision:PresetRevision;readonly binding:PresetBinding;readonly mode:Mode;readonly group?:boolean
  readonly markers:Readonly<Record<ContextSlot,ContextProjection>>;readonly prefix:string
  readonly estimator?:TokenEstimator;readonly contextLimit:number;readonly output:number;readonly margin:number
  readonly inputCeiling?:number;readonly maxOutput?:number;readonly identity?:MacroIdentity
  readonly prefixContract?:OmpContract
  readonly trackerRepair?:NexusRecoveryPlan
  readonly historyIds?:readonly string[];readonly budgetConfig?:BudgetConfig
  readonly personaDepth?:{depth:number;message:Message}
  readonly authorNote?:{depth:number;message:Message}
  /** A request for this reply only. */
  readonly guidance?:{depth:number;message:Message}
  readonly runtimeLore?:ReadonlyMap<Message,string>
  /** Which example dialogue a message belongs to, so that the budget drops it whole. */
  readonly exampleGroups?:ReadonlyMap<Message,string>
  /** Card instructions that take the place of a preset prompt that allows it; null when too long. */
  readonly cardPrompts?:Readonly<Partial<Record<'main'|'jailbreak',string|null>>>
  // Runtime lorebook entries placed at a chat depth or beside the author's note, in emission order.
  readonly runtimeDepth?:readonly {readonly id:string;readonly position?:string;readonly message:Message;readonly depth:number}[]
  readonly manualMemory?:ManualMemoryInput
  /** Stands for the oldest messages, which `markers.chatHistory` then omits. `after` counts the opening lines before it. */
  readonly automaticMemory?:AutomaticMemoryInput&{readonly after:number}
  /** Group chats: who writes the next reply. It closes the history, before a continued reply. */
  readonly groupNudge?:string
  /** The owner left messages out of this history. */
  readonly historyGaps?:true
  /** What the host already found while projecting the context, such as a prompt rule it could not run. */
  readonly problems?:readonly BoundDiagnostic[]
  /** The continued reply as the model reads it, when prompt rules change it. `prefix` stays the accepted text. */
  readonly projectedPrefix?:string
}

/** Shared macro materialization and placement for the two preset activation strategies. */
export function compileBound(request:Request):BoundResult {
  const {revision,binding,mode,group,markers,prefix,contextLimit,output,margin}=request
  const activation=resolvePresetPlan(revision,binding,mode,group)
  const definitions=new Map(revision.modules.map((module,index)=>[module.id,{module,index}]))
  const trace:BoundTrace[]=activation.trace.map(item=>{
    const {module,index}=definitions.get(item.module)!
    return {id:item.module,module:item.module,reason:item.reason,cost:0,sourceIndex:item.index,definitionIndex:index,position:null,
      name:module.name,category:module.category,enabled:item.reason!=='disabled',selected:item.reason==='included',
      depth:module.placement?.position==='depth'?module.placement.depth:null,placement:module.placement?.position??'relative',
      source:module.marker?.slot??(module.kind==='separator'?'separator':'preset-template'),
      sourceRole:module.role??null,effectiveRole:null,injectionOrder:module.placement?.order??100,
      ...(module.forbidOverrides===undefined?{}:{forbidOverrides:module.forbidOverrides}),...(item.rule?{rule:item.rule}:{})}
  })
  const byId=new Map(trace.map(line=>[line.id,line]))
  const counter=request.estimator??fallback
  const diagnostics:BoundDiagnostic[]=[]
  const report=(code:string,severity:BoundDiagnostic['severity'],module?:string)=>{
    diagnostics.push({code,severity,...(module?{module}:{})})
  }
  function reject(line:BoundTrace,code:string){
    line.reason=code
    report(code,'blocked',line.module??line.id)
  }
  diagnostics.push(...request.problems??[])
  const runtime=macroRuntime(request.identity)
  let evaluated=0
  function expand(line:BoundTrace,template:string,identityOnly=false){
    line.rawTokens=counter.output(template)
    line.evaluationIndex=++evaluated
    try{
      const expanded=runtime.expand(line.id,template,identityOnly)
      line.expandedTokens=counter.output(expanded.text)
      if(expanded.operations&&!expanded.text.trim())line.reason='macro-only'
      return expanded.text
    }catch(error){
      reject(line,error instanceof Error?error.message:'malformed-macro')
      return null
    }
  }
  function modeText(key:'continue_nudge_prompt'|'impersonation_prompt'){
    const template=revision.source[key]
    if(template===undefined||template==='')return undefined
    const line:BoundTrace={id:'protocol/'+key,reason:'included',source:key,cost:0,position:null,depth:null,
      sourceRole:'system',effectiveRole:'system'}
    trace.push(line)
    if(typeof template!=='string'){reject(line,'unsupported-mode-control');return undefined}
    const content=expand(line,template,true)
    if(!content?.trim()){
      if(content!==null&&line.reason==='included')line.reason='empty'
      return undefined
    }
    return {line,content}
  }
  const impersonation=mode==='impersonate'?modeText('impersonation_prompt'):undefined
  const postfix=mode==='continue'?revision.source.continue_postfix:undefined
  if((mode==='continue'&&revision.source.continue_prefill!==undefined&&revision.source.continue_prefill!==false)||
    hasPrefill(mode==='impersonate'?revision.source.assistant_impersonation:revision.source.assistant_prefill)){
    report('unsupported-provider-prefill','blocked')
  }
  if(postfix!==undefined&&(typeof postfix!=='string'||!['',' ','\n','\n\n'].includes(postfix))){
    report('unsupported-continue-postfix','blocked')
  }
  if(mode==='continue'&&!prefix)report('missing-continue-prefix','blocked')
  const omp=ompContract(revision,activation,mode,prefix,request.prefixContract)
  const nativeContinuation=mode==='continue'&&binding.strategy==='native'&&omp?.sequence
  const ompContinuation=nativeContinuation&&prefix?classifyOmpContinuation(prefix,omp):undefined
  if(nativeContinuation&&request.prefixContract&&!sameOmpShape(request.prefixContract,omp))
    report('omp-continuation-contract-changed','blocked')
  if(ompContinuation==='structurally-complete')report('omp-continuation-complete','blocked')
  if(ompContinuation==='ambiguous')report('omp-continuation-ambiguous','blocked')
  const continueSeparator=!nativeContinuation&&mode==='continue'&&prefix&&!prefix.endsWith(' ')&&typeof postfix==='string'&&
    [' ','\n','\n\n'].includes(postfix)?postfix:''
  const sentPrefix=request.projectedPrefix??prefix
  if(prefix&&!sentPrefix)report('missing-continue-prefix','blocked')
  const wirePrefix=sentPrefix+continueSeparator
  const activeOutputs=new Map(activation.outputs.map(item=>[item.module,item.stage]))
  const relative:{line:BoundTrace;messages:readonly Message[]}[]=[]
  const depth:(DepthKey & {line:BoundTrace;message:Message})[]=[]
  const history=markers.chatHistory.messages
  const n=history.length+Number(!!prefix)
  const consumed=new Set<ContextSlot>()
  let anchor:BoundTrace|undefined
  for(const module of activation.ordered){
    const line=byId.get(module.id)!
    const placement=module.placement?.position??'relative'
    line.sourceRole=module.role??null
    line.effectiveRole=module.kind==='marker'?null:module.role??'system'
    line.placement=placement
    line.injectionOrder=module.placement?.order??100
    if(module.forbidOverrides!==undefined)line.forbidOverrides=module.forbidOverrides
    if(placement==='depth'){
      line.depth=module.placement?.depth??0
      line.boundary=Math.max(0,n-line.depth)
    }
    // Compatibility preserves source selection. Unsafe protocol combinations cannot dispatch.
    const stage=activeOutputs.get(module.id)
    if((mode==='impersonate'&&(module.tracker||module.diegetic||stage))||
      (mode==='continue'&&stage==='fresh')||(mode!=='continue'&&stage==='continuation')){
      reject(line,'unsupported-output-mode')
      continue
    }
    const template=module.template??''
    if(module.kind==='marker'){
      const slot=contextSlots.find(value=>value===module.marker?.slot)
      line.source=slot??'unknown-marker'
      if(!slot){reject(line,'unknown-context-marker');continue}
      if(consumed.has(slot)){reject(line,'duplicate-context-marker');continue}
      consumed.add(slot)
      if(placement==='depth'||template.trim()){reject(line,'unsupported-marker-placement');continue}
      if(slot==='chatHistory'){anchor=line;relative.push({line,messages:[]});continue}
      if(mode==='impersonate'&&slot!=='personaDescription'){line.reason='impersonate-context';continue}
      const projection=markers[slot]
      if(projection.state==='message-limit'){reject(line,request.budgetConfig?.longCampaign?'message-length-limit':'message-limit');continue}
      if(projection.state!=='available'){line.reason=projection.state;continue}
      if(projection.messages.length===1)line.effectiveRole=projection.messages[0]!.role
      relative.push({line,messages:projection.messages})
    }else{
      line.source='preset-template'
      const card=module.forbidOverrides===true||module.id!=='main'&&module.id!=='jailbreak'?undefined:request.cardPrompts?.[module.id]
      if(!template.trim()&&card===undefined){line.reason='empty';continue}
      // The preset's text always runs, because later prompts can read the variables it sets.
      let content=template.trim()?expand(line,template):''
      if(content===null)continue
      if(card===null){reject(line,'message-limit');continue}
      if(card!==undefined){
        content=withOriginal(card,content)
        line.source='card-instruction'
        line.expandedTokens=counter.output(content)
        line.reason=content?'included':'empty'
      }
      if(!content.trim())continue
      const message={role:module.role??'system',content} as const
      if(placement==='relative')relative.push({line,messages:[message]})
      else {
        if(line.depth!>n)line.reason='clamped'
        depth.push({line,message,boundary:line.boundary!,order:line.injectionOrder,componentRank:0,index:line.sourceIndex!})
      }
    }
  }
  for(const [placed,name,source,componentRank] of [[request.personaDepth,'context/persona-depth','personaDescription',2],
    [request.authorNote,'context/author-note','authorNote',noteRank],
    [request.guidance,'context/guidance','guidance',guidanceRank]] as const){
    if(!placed)continue
    const {message,depth:distance}=placed
    const boundary=Math.max(0,n-distance)
    let id:string=name
    while(definitions.has(id))id+='/context'
    const line:BoundTrace={id,source,effectiveRole:message.role,placement:'depth',
      depth:distance,boundary,reason:distance>n?'clamped':'included',cost:0,position:null}
    trace.push(line)
    depth.push({line,message,boundary,order:100,componentRank,index:0})
  }
  if(!anchor){
    anchor={id:'context/chatHistory',reason:'implicit-history',source:'chatHistory',cost:0,position:null,depth:null,placement:'relative'}
    trace.push(anchor);relative.push({line:anchor,messages:[]})
  }
  if(mode!=='impersonate'&&markers.chatHistory.state==='message-limit')
    reject(anchor,request.budgetConfig?.longCampaign?'message-length-limit':'message-limit')
  const nudge=mode==='continue'&&prefix&&!request.trackerRepair&&revision.source.continue_prefill!==true?modeText('continue_nudge_prompt'):undefined
  const missingTracker=ompTrackers.find(schema=>schema.id===request.trackerRepair?.category)
  const modeControl=request.trackerRepair?
    'The accepted narrative is locked. '+(missingTracker?
      'Return an <obs_nexus> block containing only the missing '+missingTracker.id+' <'+missingTracker.tag+'> records. Do not return any existing category.':
      'Return only the missing <obs_nexus> block with the required enabled categories in order.')+
    ' Use the recorded scene as evidence and use the supported Unknown or None form when warranted. Do not invent facts.'+
    ' Wrap each Continuity record separately. Do not repeat or extend the narrative, add commentary, or emit an opening World State.'+
    (request.trackerRepair.addClosing?' After the Nexus, include the required closing World State.':' Return no closing World State.'):
    mode==='continue'&&!nudge&&!activation.outputs.some(item=>item.stage==='continuation')?
    'Continue the final reply without repeating it.':mode==='impersonate'&&!impersonation&&!activation.ordered.some(module=>module.id==='obs-X01')?
      'Draft only the next message in the user persona’s voice.':null
  for(const [index,item] of (request.runtimeDepth??[]).entries()){
    if(definitions.has(item.id))report('duplicate-block','blocked')
    const line:BoundTrace={id:item.id,source:'worldInfoDepth',sourceRole:item.message.role,effectiveRole:item.message.role,
      reason:item.depth>n?'clamped':'included',position:null,depth:item.depth,cost:0,placement:'depth',
      boundary:Math.max(0,n-item.depth),injectionOrder:100}
    trace.push(line)
    depth.push({line,message:item.message,boundary:line.boundary!,order:100,componentRank:loreRank(item.position??'at-depth'),index})
  }
  // A depth boundary is measured in original turns plus the locked prefix. Injections never shift its index.
  depth.sort(compareDepth)
  const presetInjections=depth.filter(item=>item.componentRank===0||item.componentRank===2)
  if(binding.strategy==='compatibility'&&presetInjections.some((item,index)=>index>0&&presetInjections[index-1]?.boundary===item.boundary)){
    report('compatibility-depth-ties','limited')
  }
  const messages:Message[]=[]
  const units:BudgetUnit[]=[]
  const historyUnits=historyBudgetUnits(history,request.historyIds??[],request.budgetConfig?.longCampaign,request.groupNudge!==undefined,request.historyGaps)
  // Runtime lore keeps its own budget identity wherever it is placed: an entry before or after the examples
  // is cut, and counted, as lore, never as example dialogue.
  const loreIds=new Set(request.runtimeLore?.values()??[])
  function unit(line:BoundTrace):BudgetUnit{
    const module=line.module?definitions.get(line.module)?.module:undefined
    const slot=line.source
    if(line.id==='locked-prefix')return {id:line.id,category:'history',locked:true}
    if(!module&&loreIds.has(line.id))return {id:line.id,category:'lorebook',optional:'lorebook'}
    if(activeOutputs.has(line.id)||module?.tracker||module?.diegetic||module?.category==='generation-mode'||line.id.startsWith('protocol/'))
      return {id:line.id,category:'protocol'}
    if(slot==='card-instruction')return {id:line.id,category:'character'}
    if(slot==='personaDescription')return {id:line.id,category:'persona'}
    if(slot==='worldInfoBefore'||slot==='worldInfoAfter'||slot==='worldInfoDepth')return {id:line.id,category:'lorebook',optional:'lorebook'}
    if(slot==='dialogueExamples')return {id:line.id,category:'character',optional:'examples'}
    if(slot==='charDescription'||slot==='charPersonality'||slot==='scenario')return {id:line.id,category:'character'}
    const eligible=module?.budgetOptional===true&&budgetOptionalModule(revision,module)
    return {id:line.id,category:'modules',...(eligible?{optional:'optional-modules'}:{})}
  }
  function emit(line:BoundTrace,value:Message,budgetUnit=unit(line)){
    line.position??=messages.length
    ;(line.positions??=[]).push(messages.length)
    line.cost+=counter.message(value)
    messages.push(value)
    units.push({...budgetUnit,trace:line.id})
  }
  function emitGroup(){
    if(!request.groupNudge||mode==='impersonate'||request.trackerRepair)return
    let id='context/group'
    while(definitions.has(id))id+='/context'
    const line:BoundTrace={id,reason:'included',source:'group',cost:0,position:null,depth:null,sourceRole:'system',effectiveRole:'system'}
    trace.push(line);emit(line,{role:'system',content:request.groupNudge},{id,category:'protocol'})
  }
  function emitPrefix(){
    emitGroup()
    const line:BoundTrace={id:'locked-prefix',reason:'included',source:'continue-prefix',cost:0,position:null,depth:null,
      sourceRole:'assistant',effectiveRole:'assistant'}
    trace.push(line);emit(line,{role:'assistant',content:wirePrefix})
  }
  const memory=request.manualMemory&&manualMemoryMessage(request.manualMemory)
  if(request.manualMemory){
    let id=manualMemoryId
    while(definitions.has(id))id+='/context'
    const line:BoundTrace={id,source:'manual-memory',category:'state',reason:request.manualMemory.reason,cost:0,position:null,depth:null}
    trace.push(line)
    if(memory)emit(line,memory,{id:manualMemoryId,category:'state'})
  }
  const summary=request.automaticMemory
  const summaryAt=summary&&(summary.reason==='included'&&summary.leading?0:Math.min(summary.after,history.length))
  const old=recalled(summary)
  const oldAt=summary?.leading?0:history.at(-1)?.role==='user'?history.length-1:history.length
  function emitMemory(name:string,reason:string,message?:Message){
    let id=name
    while(definitions.has(id))id+='/context'
    const line:BoundTrace={id,source:'automatic-memory',category:'state',reason,cost:0,position:null,depth:null}
    trace.push(line)
    if(message)emit(line,message,{id:name,category:'state'})
  }
  for(const block of relative){
    if(block.line!==anchor){
      for(const message of block.messages){
        const id=request.runtimeLore?.get(message)
        const group=request.exampleGroups?.get(message)
        if(!id){emit(block.line,message,{...unit(block.line),...(group?{group}:{})});continue}
        if(definitions.has(id)){reject(block.line,'duplicate-block');continue}
        const line:BoundTrace={id,source:block.line.source!,effectiveRole:message.role,reason:'included',
          position:null,depth:null,cost:0}
        trace.push(line)
        emit(line,message)
        block.line.position??=line.position
        ;(block.line.positions??=[]).push(line.position!)
      }
      continue
    }
    let next=0
    for(let index=0;index<=n;index++){
      if(summary&&index===summaryAt)emitMemory(automaticMemoryId,summary.reason,summary.reason==='included'?summary.message:undefined)
      if(index===oldAt)for(const [id,message] of old)emitMemory(id,'included',message)
      while(depth[next]?.boundary===index){const entry=depth[next++]!;emit(entry.line,entry.message)}
      // A prompt rule can empty a message. Its slot still counts for depth, as in SillyTavern.
      if(index<history.length&&history[index]!.content)emit(anchor,history[index]!,historyUnits[index]!)
      else if(index===history.length&&prefix&&!nudge)emitPrefix()
    }
    if(!n&&anchor.reason==='included')anchor.reason=markers.chatHistory.state
  }
  // Whose turn it is comes last: a preset can put pages of instructions after the history, which would bury it.
  if(!prefix)emitGroup()
  if(nudge){emitPrefix();emit(nudge.line,{role:'system',content:nudge.content})}
  if(impersonation)emit(impersonation.line,{role:'system',content:impersonation.content})
  if(modeControl){
    const line:BoundTrace={id:'context/mode-control',reason:'included',source:'mode-control',cost:0,position:null,depth:null,
      sourceRole:'system',effectiveRole:'system'}
    trace.push(line);emit(line,{role:'system',content:modeControl})
  }
  const budget=allocateBudget(messages,units,counter,request,mode,request.budgetConfig)
  const input=budget.ledger.input
  for(const code of budget.diagnostics)report(code,'blocked')
  budget.ledger.excluded=trace.filter(line=>line.position===null&&line.reason!=='included')
    .map(line=>({id:line.id,reason:line.reason,cost:line.expandedTokens??0}))
  if(budget.ledger.removed.length||budget.ledger.transformations.length)for(const line of trace){
    if(!line.positions)continue
    const positions=[...new Set(line.positions.flatMap(position=>budget.positions.get(position)??[]))]
    line.position=positions[0]??null
    line.positions=positions
    if(!positions.length)line.reason='budget'
  }
  if(!budget.messages.length)report('empty-prompt','blocked')
  if(!request.budgetConfig?.longCampaign&&(messages.length>requestMessageLimit||exceedsMessageLimit(budget.messages)))
    report('message-limit','blocked')
  if(![contextLimit,output,margin].every(value=>Number.isSafeInteger(value)&&value>=0))report('invalid-budget','blocked')
  const assessment=budget.ledger.assessment!
  const cause=budgetDiagnostic(assessment,diagnostics.some(item=>item.severity==='blocked'))
  if(cause)report(cause,'blocked')
  const blocked=diagnostics.some(item=>item.severity==='blocked')
  if(blocked)for(const line of trace){line.position=null;delete line.positions}
  return {messages:blocked?[]:budget.messages,trace,mode,trigger:activation.trigger,status:blocked?'blocked':'compiled',
    ledger:budget.ledger,projectedRoles:blocked?[]:budget.roles,
    ...(blocked?{}:{projection:budget.projection}),
    budget:{input,output,margin,contextLimit,counter:counter.id},diagnostics,preferences:activation.preferences,
    macroEvents:runtime.events,contracts:[...activation.outputs.map(item=>item.module),
      ...activation.ordered.filter(item=>item.id==='obs-X01'||item.id==='obs-X02').map(item=>item.id),
      ...(nudge?[nudge.line.id]:[]),...(impersonation?[impersonation.line.id]:[])],
    rawTemplateTokens:trace.reduce((sum,line)=>sum+(line.rawTokens??0),0),
    expandedTemplateTokens:trace.reduce((sum,line)=>sum+(line.expandedTokens??0),0),continueSeparator,
    ...(omp?{omp}:{}),...(ompContinuation?{ompContinuation}:{})}
}
function hasPrefill(value:unknown){return value!==undefined&&value!==''}
