import type {Start} from '@tavern/contracts'
import {activeRules} from '@tavern/world-engine'
import {ensure,matches,type CompilationProvenance,type ManualMemoryPlan,type ModelPlanProvenance,type WorldPlan} from '@tavern/core'
import {Narrative,hash,type Command} from './index.ts'
import {planWithOrigin,type PromptPlan} from './planner.ts'
import type {PlanSettings} from './bound-planner.ts'
import type {RegexSandbox} from './platform.ts'
import {branchUsesPromptRegex,primePromptRegex} from './prompt-regex.ts'

export class CompilationBlocked extends Error {
  constructor(readonly inspection:PromptPlan){super('compilation-blocked')}
}
export function requireDispatchable(inspection:PromptPlan,expected?:string){
  if('dispatchEligible' in inspection&&!inspection.dispatchEligible)throw new CompilationBlocked(inspection)
  ensure(!expected||expected===inspection.digest,'stale')
}
export function memoryPayload(plan:PromptPlan){
  return hash([plan.mode,plan.budget.output,plan.messages])
}

/** Call before `prepareGeneration` with the same input, so the preset's prompt rules have their results ready. */
export async function primeGeneration(sandbox:RegexSandbox,app:Narrative,...input:Parameters<typeof prepareGeneration> extends [unknown,...infer Rest]?Rest:never){
  await app.worlds?.ready(app,input[1].guard.branch)
  if(branchUsesPromptRegex(app,input[1].guard.branch))await primePromptRegex(sandbox,()=>prepareGeneration(app,...input))
}

export function prepareGeneration(app:Narrative,owner:string,command:Start,settings:PlanSettings,
  profile?:string,resume?:string){
  const repo=app.repo
  const snapshot=app.story(command.guard.branch,['op-'+command.key])
  ensure(!Object.hasOwn(snapshot.receipts,'op-'+command.key),'stale')
  const draft=new Narrative({
    read:()=>snapshot,write:mutate=>mutate(snapshot),
    ...(repo.readLorebooks?{readLorebooks:()=>repo.readLorebooks!()}:{}),
    ...(repo.readLibrary?{readLibrary:()=>repo.readLibrary!()}:{}),
    ...(repo.readPersonas?{readPersonas:()=>repo.readPersonas!()}:{}),
    ...(repo.readPresets?{readPresets:()=>repo.readPresets!()}:{}),close(){}
  },()=>0,false,undefined,app.cardPermissions)
  const branch=snapshot.branches[command.guard.branch]
  const configuration=branch&&snapshot.sessions[branch.story]?.configuration
  ensure(branch&&matches(branch,command.guard)&&(!command.configuration||command.configuration===configuration),'stale')
  const consent=configuration&&snapshot.sessionConfigurations[configuration]?.loreConsent
  if(consent)ensure(command.configuration===configuration,'stale')
  if(resume){
    const attempt=snapshot.attempts[resume]
    ensure(attempt&&(!consent&&!attempt.lorePlan||attempt.configuration===configuration)&&attempt.profile===profile&&attempt.mode!=='impersonate'&&matches(attempt,command.guard)&&
      command.mode==='continue'&&!command.completeTrackers,'stale')
  }
  // Explicitly capture the current configuration even if a legacy client omitted it.
  let lorePlan:import('@tavern/core').LoreProvenance|undefined
  let worldPlan:WorldPlan|undefined
  const create=(compilation?:CompilationProvenance,modelPlan?:ModelPlanProvenance,manualMemoryPlan?:ManualMemoryPlan):Command=>resume?{op:'resume',key:command.key,attempt:resume,guard:command.guard,
    ...(worldPlan?{worldPlan}:{}),...(lorePlan?{lorePlan}:{}),...(manualMemoryPlan?{manualMemoryPlan}:{}),
    ...(configuration?{configuration}:{}),...(compilation?{compilation}:{}),...(modelPlan?{modelPlan}:{})}:{
    op:'begin',key:command.key,guard:command.guard,mode:command.mode,text:command.text,...(command.retryTurn?{retryTurn:command.retryTurn}:{}),...(command.speaker?{speaker:command.speaker}:{}),...(command.guidance?{guidance:command.guidance}:{}),
    ...(worldPlan?{worldPlan}:{}),...(lorePlan?{lorePlan}:{}),...(manualMemoryPlan?{manualMemoryPlan}:{}),
    ...(command.completeTrackers?{completeTrackers:true}:{}),
    ...(profile?{profile}:{}),...(configuration?{configuration}:{}),...(compilation?{compilation}:{}),...(modelPlan?{modelPlan}:{})
  }
  const attempt=draft.execute(owner,create())
  const bare=draft.context(owner,attempt)
  // Completing trackers and writing for the player do without, like the rest of the memory.
  const world=!bare.configuration?.worldState||command.completeTrackers||command.mode==='impersonate'?undefined:
    app.worlds?.telling(snapshot,draft.view(command.guard.branch,snapshot),bare.history)
  const context={...bare,...(world?{world}:{})}
  const effective=settings.resolve?.(context)??settings
  const {plan:inspection,origin}=planWithOrigin(context,effective.contextLimit,effective.output,effective.estimator,effective)
  const memoryPlan=context.manualMemory?.reason==='included'?{digest:inspection.digest,payload:memoryPayload(inspection)}:undefined
  if(inspection.runtimeLore)lorePlan={digest:inspection.digest,payload:hash([memoryPayload(inspection),inspection.runtimeLore]),runtime:inspection.runtimeLore}
  if(origin.world)worldPlan={digest:inspection.digest,rules:activeRules,lines:origin.world.map(({text,sources})=>({text,sources:[...sources]}))}
  if(worldPlan||lorePlan||'provenance' in inspection||inspection.modelPlan||memoryPlan)for(const message of inspection.messages)Object.freeze(message)
  Object.freeze(inspection.messages)
  Object.freeze(inspection.budget)
  Object.freeze(inspection)
  return {inspection,settings:effective,context,command:create('provenance' in inspection?inspection.provenance:undefined,
    'modelPlan' in inspection?inspection.modelPlan:undefined,memoryPlan)}
}
