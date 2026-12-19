import {spawn,type ChildProcessByStdio} from 'node:child_process'
import {fileURLToPath} from 'node:url'
import type {Readable,Writable} from 'node:stream'
import {addAbortListener} from 'node:events'
import {privateJsonText} from '@tavern/core'
import type {RegexDefinition} from '@tavern/compatibility'
import {expanded,inspectVisual,limits,type Context,type Exclusion,type Failure,type Outcome,type Reply,type Work} from './regex-profile.ts'

const entry=fileURLToPath(new URL('./regex-child.ts',import.meta.url))
const profileFile=fileURLToPath(new URL('./regex-profile.ts',import.meta.url))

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

function schedule(work:Work,deadline:number,signal?:AbortSignal,current?:()=>boolean):Promise<Reply|Failure>{
  if(busy&&pending.length>=limits.pending)return Promise.resolve('queue-full')
  const payload=Buffer.from(JSON.stringify(work))
  const maxOutput=work.expanded?expanded.output:limits.output
  const maxReply=work.expanded?expanded.replyBytes:131072
  if(payload.length>expanded.requestBytes)return Promise.resolve('budget-exceeded')
  return new Promise(resolve=>{
    let child:ChildProcessByStdio<Writable,Readable,null>|undefined,stopped:Failure|undefined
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
      if(child){
        // A signal request cannot release capacity. Wait for process and pipes to close.
        if(child.pid&&child.exitCode===null&&child.signalCode===null)child.kill('SIGKILL')
      }else{
        const index=pending.indexOf(start)
        if(index>=0)pending.splice(index,1)
        finish(reason)
      }
    }
    function start(){
      if(performance.now()>=deadline)return release('timeout')
      try{
        if(signal?.aborted||(current&&!current()))return release('cancelled')
        if(performance.now()>=deadline)return release('timeout')
        child=spawn(process.execPath,['--permission','--allow-fs-read='+entry,'--allow-fs-read='+profileFile,
          '--max-old-space-size=64','--max-semi-space-size=4','--regexp-interpret-all',
          '--disallow-code-generation-from-strings',entry],{
          env:{},shell:false,windowsHide:true,stdio:['pipe','pipe','ignore']
        })
      }catch{return release('internal-failure')}
      const chunks:Buffer[]=[]
      let bytes=0
      const failed=()=>stop('internal-failure')
      child.on('error',failed)
      child.stdin.on('error',failed)
      child.stdout.on('error',failed)
      child.stdout.on('data',(chunk:Buffer)=>{
        if(stopped)return
        if(performance.now()>=deadline)return stop('timeout')
        bytes+=chunk.length
        if(bytes>maxReply)return stop('internal-failure')
        chunks.push(chunk)
      })
      child.once('close',code=>{
        if(stopped)return release(stopped)
        if(performance.now()>=deadline)return release('timeout')
        if(code!==0)return release('internal-failure')
        let reply:Reply
        try{reply=JSON.parse(new TextDecoder('utf8',{fatal:true}).decode(Buffer.concat(chunks)))}
        catch{return release('internal-failure')}
        release(validReply(reply,work.rules.length,maxOutput)?reply:'internal-failure')
      })
      child.stdin.end(payload)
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
export async function warmRegexWorker(timeoutMs=30_000):Promise<boolean>{
  const reply=await schedule({input:'',rules:[]},performance.now()+timeoutMs)
  return typeof reply==='object'&&!('failure' in reply)
}

/** Restricted display worker. No preset lookup, activation or persisted consent. */
export async function runDisplay(request:Request):Promise<DisplayResult>{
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
  const result=await schedule({input,rules,...(v2?{expanded:true}:{})},deadline,signal,request.current)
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
