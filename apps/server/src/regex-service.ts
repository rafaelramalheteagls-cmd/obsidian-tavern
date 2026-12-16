import {Worker} from 'node:worker_threads'
import {addAbortListener} from 'node:events'
import {privateJsonText} from '@tavern/core'
import type {RegexDefinition} from '@tavern/compatibility'
import {inspectVisual,limits,type Context,type Exclusion,type Failure,type Outcome,type Reply,type Work} from './regex-profile.ts'

type Request=Context & {
  profile:'synthetic-display-v1'
  input:string
  definitions:readonly RegexDefinition[]
  signal?:AbortSignal
  deadlineMs?:number
}
type Decision={
  identity:RegexDefinition['identity'];index:number;matches:number
  reason:Exclusion|Failure|Outcome['reason']
}
export type DisplayResult={status:'ok'|Failure;text:string;trace:Decision[]}

// One process-local lane. A queued closure retains only the bounded snapshot.
const pending:(()=>void)[]=[]
let busy=false

function validReply(reply:Reply,count:number){
  if(!reply||typeof reply!=='object')return false
  if('failure' in reply)return reply.failure==='budget-exceeded'||reply.failure==='internal-failure'
  if(typeof reply.text!=='string'||reply.text.length>limits.output||
    !Array.isArray(reply.outcomes)||reply.outcomes.length!==count)return false
  let total=0
  for(const item of reply.outcomes){
    if(!item||!Number.isSafeInteger(item.matches)||item.matches<0)return false
    if(item.matches?item.reason!=='applied':item.reason!=='no-match'&&item.reason!=='unsupported-syntax')return false
    total+=item.matches
  }
  return total<=limits.matches
}

function schedule(work:Work,deadline:number,signal?:AbortSignal):Promise<Reply|Failure>{
  if(busy&&pending.length>=limits.pending)return Promise.resolve('queue-full')
  return new Promise(resolve=>{
    let worker:Worker|undefined,reply:Reply|undefined,stopped:Failure|undefined
    const timer=setTimeout(()=>stop('timeout'),Math.max(1,Math.ceil(deadline-performance.now())))
    const listener=signal&&addAbortListener(signal,()=>stop('cancelled'))
    function finish(result:Reply|Failure){
      clearTimeout(timer)
      listener?.[Symbol.dispose]()
      resolve(result)
    }
    function release(result:Reply|Failure){
      finish(result)
      const next=pending.shift()
      if(next)next()
      else busy=false
    }
    function stop(reason:Failure){
      if(stopped)return
      stopped=reason
      if(worker){
        // Capacity is returned exclusively by exit, including on abort and error.
        // A termination rejection must never free a possibly live slot.
        void worker.terminate().catch(()=>{stopped='internal-failure'})
      }else{
        const index=pending.indexOf(start)
        if(index>=0)pending.splice(index,1)
        finish(reason)
      }
    }
    function start(){
      if(performance.now()>=deadline)return release('timeout')
      try{
        worker=new Worker(new URL('./regex-worker.ts',import.meta.url),{
          workerData:work,env:{},execArgv:[],argv:[],stdout:true,stderr:true,
          resourceLimits:{maxOldGenerationSizeMb:32,maxYoungGenerationSizeMb:8,stackSizeMb:4}
        })
      }catch{return release('internal-failure')}
      worker.once('error',()=>stop('internal-failure'))
      worker.once('messageerror',()=>stop('internal-failure'))
      worker.on('message',(value:Reply)=>{
        if(stopped)return
        if(performance.now()>=deadline)return stop('timeout')
        if(reply||!validReply(value,work.rules.length))return stop('internal-failure')
        reply=value
      })
      worker.once('exit',code=>{
        if(stopped)return release(stopped)
        if(performance.now()>=deadline)return release('timeout')
        release(code===0&&reply?reply:'internal-failure')
      })
    }
    if(busy)pending.push(start)
    else {busy=true;start()}
  })
}

/** Internal synthetic harness only. No preset lookup, activation or persisted consent. */
export async function runDisplay(request:Request):Promise<DisplayResult>{
  const started=performance.now()
  const {profile,input,definitions,signal,deadlineMs=limits.deadlineMs,depth,operation,placement}=request
  const fail=(status:Failure):DisplayResult=>({status,text:input,trace:[]})
  if(profile!=='synthetic-display-v1'||!Number.isSafeInteger(depth)||depth<0||
    (placement!==1&&placement!==2)||(operation!=='display'&&operation!=='edit')||
    !Number.isInteger(deadlineMs)||deadlineMs<1||deadlineMs>limits.deadlineMs)return fail('invalid-request')
  if(signal?.aborted)return fail('cancelled')
  if(input.length>limits.input||definitions.length>limits.scripts)return fail('budget-exceeded')

  const rules:Work['rules']=[],trace:Decision[]=[],eligible:Decision[]=[]
  const seen=new Set<string>()
  let previous=-1,oversized=false
  for(const definition of definitions){
    const {index,identity:[preset,id],source}=definition
    if(!Number.isSafeInteger(index)||index<=previous||index>=1024||definition.executable!==false||
      !preset||preset.length>256||!id||id.length>256||id!==source.id||seen.has(id)||
      privateJsonText(preset)||privateJsonText(id)||id==='[redacted]'||
      (trace.length&&preset!==trace[0]!.identity[0])||/[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/u.test(preset+id))
      return fail('invalid-request')
    previous=index
    seen.add(id)
    const inspected=inspectVisual(definition,request)
    const entry:Decision={identity:[preset,id],index,matches:0,
      reason:typeof inspected==='string'?inspected:'internal-failure'}
    trace.push(entry)
    if(inspected==='budget-exceeded')oversized=true
    if(typeof inspected!=='string'){
      rules.push(inspected)
      eligible.push(entry)
    }
  }
  const rollback=(status:Failure):DisplayResult=>{
    for(const entry of eligible)entry.reason=status
    return {status,text:input,trace}
  }
  if(oversized)return rollback('budget-exceeded')
  const deadline=started+deadlineMs
  if(performance.now()>=deadline)return rollback('timeout')
  if(!rules.length)return {status:'ok',text:input,trace}
  const result=await schedule({input,rules},deadline,signal)
  if(typeof result==='string')return rollback(result)
  if(signal?.aborted)return rollback('cancelled')
  if(performance.now()>=deadline)return rollback('timeout')
  if('failure' in result)return rollback(result.failure)
  result.outcomes.forEach(({reason,matches},i)=>{
    const entry=eligible[i]!
    entry.reason=reason
    entry.matches=matches
  })
  return {status:'ok',text:result.text,trace}
}
