import {privateJsonText} from '@tavern/core'
import type {RegexDefinition} from '@tavern/compatibility'
import type {RegexSandbox} from './platform.ts'
import {expanded,inspectVisual,limits,promptLimits,type PromptReply,type PromptWork,type Context,type Exclusion,type Failure,type Outcome,type Reply,type Work} from './regex-profile.ts'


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

function display(sandbox:RegexSandbox,work:Work,deadline:number,signal?:AbortSignal,current?:()=>boolean):Promise<Reply|Failure>{
  if(busy&&pending.length>=limits.pending)return Promise.resolve('queue-full')
  return schedule(sandbox,work,work.expanded?expanded.replyBytes:131072,
    reply=>validReply(reply,work.rules.length,work.expanded?expanded.output:limits.output),deadline,signal,current)
}

function schedule<T extends Reply|PromptReply>(sandbox:RegexSandbox,work:Work|PromptWork,maxReplyBytes:number,valid:(reply:T)=>boolean,
  deadline:number,signal?:AbortSignal,current?:()=>boolean,first=false):Promise<T|Failure>{
  const payload=JSON.stringify(work)
  if(new TextEncoder().encode(payload).length>expanded.requestBytes)return Promise.resolve('budget-exceeded')
  return new Promise(resolve=>{
    // While queued, the deadline and signal remove the job. Once started, the sandbox enforces them.
    const timer=setTimeout(()=>dequeue('timeout'),Math.max(1,Math.ceil(deadline-performance.now())))
    const abort=()=>dequeue('cancelled')
    signal?.addEventListener('abort',abort,{once:true})
    if(signal?.aborted)queueMicrotask(abort)
    function settle(){
      clearTimeout(timer)
      signal?.removeEventListener('abort',abort)
    }
    function dequeue(reason:Failure){
      const index=pending.indexOf(start)
      if(index<0)return
      pending.splice(index,1)
      settle()
      resolve(reason)
    }
    function release(result:T|Failure){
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
        let reply:T
        try{reply=JSON.parse(result.text)}
        catch{return release('internal-failure')}
        release(valid(reply)?reply:'internal-failure')
      },()=>release('internal-failure'))
    }
    if(busy)pending[first?'unshift':'push'](start)
    else {busy=true;start()}
  })
}

/**
 * Starts one empty worker job outside any display deadline. Each display job spawns a fresh,
 * restricted Node process, and the first launch on a cold machine can take longer than the
 * 2 s display budget. Warming loads the runtime and worker files without running any rule.
 */
export async function warmRegexWorker(timeoutMs:number,sandbox:RegexSandbox):Promise<boolean>{
  const reply=await display(sandbox,{input:'',rules:[]},performance.now()+timeoutMs)
  return typeof reply==='object'&&!('failure' in reply)
}

/** One prompt batch. It goes before waiting display work, because a reply waits for it. */
export async function runPromptBatch(sandbox:RegexSandbox,work:PromptWork):Promise<Exclude<PromptReply,{failure:string}>|Failure>{
  if(work.texts.length>promptLimits.texts)return 'budget-exceeded'
  const reply=await schedule<PromptReply>(sandbox,work,expanded.replyBytes,value=>!!value&&typeof value==='object'&&('failure' in value?
    Object.keys(value).length===1&&(value.failure==='budget-exceeded'||value.failure==='internal-failure'):
    Object.keys(value).length===2&&typeof value.invalid==='boolean'&&Array.isArray(value.texts)&&value.texts.length===work.texts.length&&
      value.texts.every(text=>typeof text==='string'&&text.length<=promptLimits.output)),
  performance.now()+promptLimits.deadlineMs,undefined,undefined,true)
  return typeof reply==='string'?reply:'failure' in reply?reply.failure:reply
}

/** Restricted display worker. No preset lookup, activation or persisted consent. */
export async function runDisplay(request:Request,sandbox:RegexSandbox):Promise<DisplayResult>{
  const started=performance.now()
  const {profile,input,definitions,signal,deadlineMs=limits.deadlineMs,depth,operation,placement}=request
  const fail=(status:Failure):DisplayResult=>({status,text:input,trace:[]})
  const v2=profile==='synthetic-display-v2'
  if((!v2&&profile!=='synthetic-display-v1')||!Number.isSafeInteger(depth)||depth<0||
    (placement!==1&&placement!==2)||(operation!=='display'&&operation!=='edit')||
    !Number.isInteger(deadlineMs)||deadlineMs<1||deadlineMs>limits.deadlineMs)return fail('invalid-request')
  if(signal?.aborted)return fail('cancelled')
  const allowed=v2?expanded:limits
  if(input.length>allowed.input||definitions.length>allowed.scripts)return fail('budget-exceeded')

  const rules:Work['rules']=[],trace:Decision[]=[],eligible:Decision[]=[]
  const seen=new Set<string>()
  let previous=-1,oversized=false,patterns=0,replacements=0,whole=0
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
      // Rules for the message itself run before the ones that only show it, as in SillyTavern.
      const at=v2&&!source.markdownOnly?whole++:rules.length
      rules.splice(at,0,inspected)
      eligible.splice(at,0,entry)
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
  const result=await display(sandbox,{input,rules,...(v2?{expanded:true}:{})},deadline,signal,request.current)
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
