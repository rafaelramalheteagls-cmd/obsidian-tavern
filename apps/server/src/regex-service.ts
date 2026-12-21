import {addAbortListener} from 'node:events'
import {privateJsonText} from '@tavern/core'
import type {RegexDefinition} from '@tavern/compatibility'
import type {RegexSandbox} from './platform.ts'
import {nodeRegexSandbox} from './regex-sandbox.ts'
import {expanded,inspectVisual,limits,type Context,type Exclusion,type Failure,type Outcome,type Reply,type Work} from './regex-profile.ts'


type Request=Context & {
  profile:'synthetic-display-v1'|'synthetic-display-v2'
  input:string
  definitions:readonly RegexDefinition[]
  signal?:AbortSignal
  deadlineMs?:number
  current?:()=>boolean
}
type Decision={
  identity:RegexDefinition['identity'];index:number;matches:number
  reason:Exclusion|Failure|Outcome['reason']
}
export type DisplayResult={status:'ok'|Failure;text:string;trace:Decision[]}

// One process-local lane. A queued closure retains only the bounded snapshot.
const pending:(()=>void)[]=[]
let busy=false

function validReply(reply:Reply,count:number,maxOutput:number){
  if(!reply||typeof reply!=='object')return false
  if('failure' in reply)return Object.keys(reply).length===1&&
    (reply.failure==='budget-exceeded'||reply.failure==='internal-failure')
  if(Object.keys(reply).length!==2)return false
  if(typeof reply.text!=='string'||reply.text.length>maxOutput||
    !Array.isArray(reply.outcomes)||reply.outcomes.length!==count)return false
  let total=0
  for(const item of reply.outcomes){
    if(!item||!Number.isSafeInteger(item.matches)||item.matches<0)return false
    if(Object.keys(item).length!==2)return false
    if(item.matches?item.reason!=='applied':!['no-match','unsupported-syntax','unsupported-replacement'].includes(item.reason))return false
    total+=item.matches
  }
  return total<=limits.matches
}

function schedule(sandbox:RegexSandbox,work:Work,deadline:number,signal?:AbortSignal,current?:()=>boolean):Promise<Reply|Failure>{
  if(busy&&pending.length>=limits.pending)return Promise.resolve('queue-full')
  const payload=JSON.stringify(work)
  const maxOutput=work.expanded?expanded.output:limits.output
  const maxReplyBytes=work.expanded?expanded.replyBytes:131072
  if(Buffer.byteLength(payload)>expanded.requestBytes)return Promise.resolve('budget-exceeded')
  return new Promise(resolve=>{
    // While queued, the deadline and signal remove the job. Once started, the sandbox enforces them.
    const timer=setTimeout(()=>dequeue('timeout'),Math.max(1,Math.ceil(deadline-performance.now())))
    const listener=signal&&addAbortListener(signal,()=>dequeue('cancelled'))
    function settle(){
      clearTimeout(timer)
      listener?.[Symbol.dispose]()
    }
    function dequeue(reason:Failure){
      const index=pending.indexOf(start)
      if(index<0)return
      pending.splice(index,1)
      settle()
      resolve(reason)
    }
    function release(result:Reply|Failure){
      resolve(result)
      const next=pending.shift()
      if(next)next()
      else busy=false
    }
    function start(){
      settle()
      if(performance.now()>=deadline)return release('timeout')
      try{if(signal?.aborted||(current&&!current()))return release('cancelled')}
      catch{return release('cancelled')}
      let running:ReturnType<RegexSandbox['run']>
      try{running=sandbox.run(payload,{deadline,maxReplyBytes,signal})}
      catch{return release('internal-failure')}
      running.then(result=>{
        if(typeof result==='string')return release(result)
        if(performance.now()>=deadline)return release('timeout')
        // The sandbox enforces the limit too. Recheck here so a faulty adapter cannot hand the host an oversized reply.
        if(typeof result?.text!=='string'||result.text.length>maxReplyBytes||
          new TextEncoder().encode(result.text).length>maxReplyBytes)return release('internal-failure')
        let reply:Reply
        try{reply=JSON.parse(result.text)}
        catch{return release('internal-failure')}
        release(validReply(reply,work.rules.length,maxOutput)?reply:'internal-failure')
      },()=>release('internal-failure'))
    }
    if(busy)pending.push(start)
    else {busy=true;start()}
  })
}

/**
 * Starts one empty worker job outside any display deadline. Each display job spawns a fresh,
 * restricted Node process, and the first launch on a cold machine can take longer than the
 * 2 s display budget. Warming loads the runtime and worker files without running any rule.
 */
export async function warmRegexWorker(timeoutMs=30_000,sandbox:RegexSandbox=nodeRegexSandbox):Promise<boolean>{
  const reply=await schedule(sandbox,{input:'',rules:[]},performance.now()+timeoutMs)
  return typeof reply==='object'&&!('failure' in reply)
}

/** Restricted display worker. No preset lookup, activation or persisted consent. */
export async function runDisplay(request:Request,sandbox:RegexSandbox=nodeRegexSandbox):Promise<DisplayResult>{
  const started=performance.now()
  const {profile,input,definitions,signal,deadlineMs=limits.deadlineMs,depth,operation,placement}=request
  const fail=(status:Failure):DisplayResult=>({status,text:input,trace:[]})
  const v2=profile==='synthetic-display-v2'
  if((!v2&&profile!=='synthetic-display-v1')||!Number.isSafeInteger(depth)||depth<0||
    (placement!==1&&placement!==2)||(operation!=='display'&&operation!=='edit')||
    !Number.isInteger(deadlineMs)||deadlineMs<1||deadlineMs>limits.deadlineMs)return fail('invalid-request')
  if(signal?.aborted)return fail('cancelled')
  if(input.length>limits.input||definitions.length>(v2?expanded:limits).scripts)return fail('budget-exceeded')

  const rules:Work['rules']=[],trace:Decision[]=[],eligible:Decision[]=[]
  const seen=new Set<string>()
  let previous=-1,oversized=false,patterns=0,replacements=0
  for(const definition of definitions){
    const {index,identity:[preset,id],source}=definition
    if(!Number.isSafeInteger(index)||index<=previous||index>=1024||definition.executable!==false||
      !preset||preset.length>256||!id||id.length>256||id!==source.id||seen.has(id)||
      privateJsonText(preset)||privateJsonText(id)||id==='[redacted]'||
      (trace.length&&preset!==trace[0]!.identity[0])||/[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/u.test(preset+id))
      return fail('invalid-request')
    previous=index
    seen.add(id)
    const inspected=inspectVisual(definition,request,v2)
    const entry:Decision={identity:[preset,id],index,matches:0,
      reason:typeof inspected==='string'?inspected:'internal-failure'}
    trace.push(entry)
    if(inspected==='budget-exceeded')oversized=true
    if(typeof inspected!=='string'){
      patterns+=inspected.pattern.length
      replacements+=source.replaceString.length
      rules.push(inspected)
      eligible.push(entry)
    }
  }
  const rollback=(status:Failure):DisplayResult=>{
    for(const entry of eligible)entry.reason=status
    return {status,text:input,trace}
  }
  if(oversized||patterns>expanded.patterns||replacements>expanded.replacements)return rollback('budget-exceeded')
  const deadline=started+deadlineMs
  if(performance.now()>=deadline)return rollback('timeout')
  if(!rules.length)return {status:'ok',text:input,trace}
  const result=await schedule(sandbox,{input,rules,...(v2?{expanded:true}:{})},deadline,signal,request.current)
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
