import { destination,isWritingOperation,remoteRequest,type HttpTransport,type RequestPath,type Observe,type GrammarPermit,type Permit,type WritingOperation } from './destination.ts'
/** Resolves after `ms`, or rejects with the signal's reason once it aborts. */
function delay(ms:number,signal?:AbortSignal):Promise<void>{
  return new Promise((resolve,reject)=>{
    if(signal?.aborted)return reject(signal.reason)
    const abort=()=>{clearTimeout(timer);reject(signal!.reason)}
    const timer=setTimeout(()=>{signal?.removeEventListener('abort',abort);resolve()},ms)
    signal?.addEventListener('abort',abort,{once:true})
  })
}
import { ensure, fallback, modelIdPattern, keyShapedModelId, sha256Hex, projectRoles,type TokenEstimator, type Completion, type Finish, type Gateway, type ModelOffer, type Progress, type ProviderEvent, type ProviderDelivery } from '@tavern/core'
import { anthropic, anthropicRequest } from './anthropic.ts'
import { gemini, geminiRequest } from './gemini.ts'
import type { NativeAdapter } from './native.ts'

const cap = (model:string,maxChoices:number) => Object.freeze({model, maxChoices, contextLimit:8192, maxOutput:1024, streaming:true})
const errors = new Set(['unsupported','invalid-request','context-overflow','rate-limit','quota','permission',
  'busy','upstream','unprocessable','protocol','limit','interrupted','empty','reasoning-only','timeout','redirect','unsafe-response','authorization-required','credential-unavailable','destination','dns','tls','network'])
const safe = (err:unknown) => err instanceof Error && errors.has(err.message) ? err.message : 'protocol'
const failure = (code:string,retryAt:number|null=null):Progress=>({type:'failed',code,retryAt})
function check(r:Completion,c:Gateway['capabilities'],counter:TokenEstimator) {
  ensure(Object.keys(r).every(k=>['id','mode','model','messages','stream','output','reasoning','choices','temperature','seed','normalization'].includes(k))&&
    [undefined,'exact','system-as-developer'].includes(r.normalization), 'unsupported')
  ensure(r.model===c.model && r.reasoning==='disabled' && (!r.stream || c.streaming),'unsupported')
  ensure(Number.isInteger(r.choices??1) && (r.choices??1)>=1 && (r.choices??1)<=c.maxChoices,'unsupported')
  ensure(Number.isSafeInteger(r.output) && r.output>0 && r.output<=c.maxOutput,'invalid-request')
  ensure(r.temperature===undefined || (Number.isFinite(r.temperature) && r.temperature>=0 && r.temperature<=2),'invalid-request')
  ensure(r.seed===undefined || Number.isSafeInteger(r.seed),'invalid-request')
  ensure(r.messages.length>0 && r.messages.length<=2048 && r.messages.every(m=>
    ['system','user','assistant'].includes(m.role) && typeof m.content==='string' && m.content.length<=32000),'invalid-request')
  ensure(counter.input(r.messages)+r.output<=c.contextLimit,'context-overflow')
}

/** Upper bound for one reply, however steadily it streams. */
const replyCeiling=20*60*1000
abstract class Base implements Gateway {
  abstract readonly capabilities:Gateway['capabilities']
  abstract discoverModels(signal:AbortSignal):Promise<string[]>
  protected abstract run(r:Completion,signal:AbortSignal):AsyncGenerator<Progress>
  protected resetDelivery(_request:Completion){}
  estimator:TokenEstimator=fallback
  protected cooldown = 0
  private busy = false
  constructor(protected now:()=>number, private timeout:number) {}
  async *generate(r:Completion,signal:AbortSignal):AsyncGenerator<ProviderEvent> {
    let seq = 0
    const event = (p:Progress):ProviderEvent=>({...p,seq:++seq,version:1,id:r.id})
    this.resetDelivery(r)
    // The profile timeout bounds silence, not the whole reply: a slow model that keeps streaming text
    // or reasoning is not cut off, while a stalled one still ends. A fixed ceiling bounds any reply.
    const expiry = new AbortController()
    const deadline = expiry.signal
    const expire = () => expiry.abort()
    const first = AbortSignal.timeout(this.timeout)
    first.addEventListener('abort', expire, {once:true})
    if(first.aborted) expire()
    let idle:ReturnType<typeof setTimeout>|undefined
    const ceiling = setTimeout(expire, Math.max(this.timeout, replyCeiling))
    const extend = () => {
      if(deadline.aborted) return
      first.removeEventListener('abort', expire)
      clearTimeout(idle)
      idle = setTimeout(expire, this.timeout)
    }
    const scope = new AbortController()
    const combined = AbortSignal.any([signal, deadline, scope.signal])
    let acquired = false
    try {
      check(r,this.capabilities,this.estimator)
      combined.throwIfAborted()
      ensure(this.now()>=this.cooldown,'rate-limit')
      ensure(!this.busy,'busy')
      acquired = this.busy = true
      yield event({type:'started',estimate:this.estimator.input(r.messages)})
      combined.throwIfAborted()
      for await(const progress of this.run(r,combined)) {
        combined.throwIfAborted()
        extend()
        yield event(progress)
      }
      combined.throwIfAborted()
      yield event({type:'completed'})
    } catch(err) {
      const code = deadline.aborted?'timeout':safe(err)
      yield event(signal.aborted ? {type:'cancelled'} : failure(code,code==='rate-limit'?this.cooldown:null))
    } finally {
      first.removeEventListener('abort', expire)
      clearTimeout(idle)
      clearTimeout(ceiling)
      scope.abort()
      if (acquired) this.busy = false
    }
  }
}
const demoLines={
  en:{impersonate:'I step onto the ferry and ask about the crossing.',continue:' Beyond the reeds, a second light answers.',
    alternative:'Mira lowers the gangplank. “Take the long way with me. The river looks different past the bend.”',
    lantern:'Mira holds the blue lantern over the water. “One flash for the ferry, two for the far bank.”',
    greeting:'Mira ties a silver rope to the dock. “The last ferry leaves at dusk. Where are you headed?”'},
  pt:{impersonate:'Subo na balsa e pergunto sobre a travessia.',continue:' Além dos juncos, uma segunda luz responde.',
    alternative:'Mira baixa a prancha. “Vamos pelo caminho mais longo. O rio fica diferente depois da curva.”',
    lantern:'Mira ergue a lanterna azul sobre a água. “Um clarão para a balsa, dois para a outra margem.”',
    greeting:'Mira amarra uma corda prateada no cais. “A última balsa sai ao anoitecer. Para onde você vai?”'}
}
/** Scripted replies for tests and the practice commands. The app itself uses UnconnectedGateway. */
export class FakeGateway extends Base {
  readonly capabilities = cap('river-demo',1)
  /** The interface language; the host keeps it in step with the owner's choice so the demo answers in it. */
  language:()=>string=()=>'en'
  constructor(private delay=45) { super(()=>0,15000) }
  async discoverModels(signal:AbortSignal) { signal.throwIfAborted(); return [this.capabilities.model] }
  protected async *run(r:Completion, signal:AbortSignal):AsyncGenerator<Progress> {
    const last = r.messages.findLast(m=>m.role==='user')?.content ?? ''
    const lines = this.language()==='pt-BR' ? demoLines.pt : demoLines.en
    const text = r.mode==='impersonate' ? lines.impersonate : r.mode==='continue' ? lines.continue :
      r.mode==='alternative' || r.mode==='regenerate' ? lines.alternative :
      /lantern|lanterna/i.test(last) ? lines.lantern : lines.greeting
    for (const part of r.stream ? text.match(/.{1,5}/gs)! : [text]) {
      if(this.delay) await delay(this.delay,signal)
      yield {type:'textDelta',choice:0,text:part}
    }
    yield {type:'choiceEnd',choice:0,reason:'stop'}
  }
}

/** Stands in while no AI is connected. Prompts can still be previewed against its limits, but it never writes a reply. */
export class UnconnectedGateway extends Base {
  readonly capabilities = cap('none',1)
  constructor() { super(()=>0,15000) }
  async discoverModels():Promise<string[]> { return [] }
  protected async *run():AsyncGenerator<Progress> { throw Error('connection-required') }
}

function object(value:unknown): Record<string,unknown> {
  ensure(value && typeof value==='object' && !Array.isArray(value),'protocol')
  return value as Record<string,unknown>
}
const parse = (s:string) => object(JSON.parse(s))
const count = (x:unknown) => typeof x==='number' && x>=0 && Number.isSafeInteger(x) ? x : null
function reason(value:unknown):Finish {
  if(value==='length'||value==='stop') return value
  return value==='content_filter'?'filtered':value==='tool_calls'?'tool':'unknown'
}
type ResponseLimit=NonNullable<ProviderDelivery['responseLimit']>
type LimitObserved=(limit:ResponseLimit)=>void
const jsonBodyLimit=1024*1024
// Model lists are metadata, not narrative: OpenRouter alone lists hundreds of models in about 1 MB.
// Rows are projected to safe fields before anything leaves the gateway.
const inventoryBodyLimit=8*1024*1024
const inventoryRowLimit=4096
// SSE repeats an envelope around each token, including tokens that never become visible.
// The independent frame, event and choice-content ceilings still apply.
const sseBodyLimit=4*1024*1024
function withinLimit(ok:boolean,limit:ResponseLimit,observe?:LimitObserved):void {
  if(ok)return
  observe?.(limit)
  throw Error('limit')
}
async function* chunks(response:Response,observe?:LimitObserved,maxBytes=jsonBodyLimit) {
  ensure(response.body,'empty')
  const reader = response.body.getReader()
  const decoder = new TextDecoder('utf-8',{fatal:true})
  let bytes = 0
  try {
    while(true) {
      const {done,value} = await reader.read().catch(()=>{throw Error('interrupted')})
      if(done) break
      bytes += value.byteLength
      withinLimit(bytes<=maxBytes,'body-bytes',observe)
      yield decoder.decode(value,{stream:true})
    }
    yield decoder.decode()
  } finally { await reader.cancel().catch(()=>{}) }
}
async function json(response:Response,observe?:LimitObserved,maxBytes=jsonBodyLimit) {
  let raw = ''
  for await (const chunk of chunks(response,observe,maxBytes)) raw+=chunk
  ensure(raw.trim(),'empty')
  return parse(raw)
}
async function* frames(response:Response,stream:boolean,allowEOF:boolean,mark:Observe,
  end:(value:NonNullable<ProviderDelivery['termination']>)=>void,observe:LimitObserved) {
  if (!stream) { const value=await json(response,observe);end('json');yield value;return }
  let pending = '', events = 0
  for await(const piece of chunks(response,observe,sseBodyLimit)) {
    pending += piece
    let match
    while ((match=/\r?\n\r?\n/.exec(pending))) {
      const frame = pending.slice(0,match.index)
      pending = pending.slice(match.index+match[0].length)
      withinLimit(frame.length<=65536,'sse-frame',observe)
      withinLimit(++events<=8192,'sse-events',observe)
      const data = frame.split(/\r?\n/).filter(l=>l.startsWith('data:')).map(l=>l.slice(5).trimStart()).join('\n')
      if(!data) continue
      if(data.trim()==='[DONE]') { mark('doneMarker');end('done');return }
      const parsed=parse(data)
      mark('firstSse')
      yield parsed
    }
    withinLimit(pending.length<=65536,'sse-frame',observe)
  }
  end('eof')
  if(allowEOF && events && !pending.trim()) return
  throw Error(!events && !pending ? 'empty' : 'interrupted')
}

// Keep any possible split credential prefix private until it is disambiguated.
function redact(buffer:string, secret:string|null) {
  if(secret===null) return [buffer,''] as const
  ensure(!buffer.includes(secret),'unsafe-response')
  let n = Math.min(buffer.length,secret.length-1)
  while(n && !buffer.endsWith(secret.slice(0,n))) n--
  return [buffer.slice(0,buffer.length-n),buffer.slice(buffer.length-n)] as const
}

export type StreamPolicy = {terminal:'done'|'finish-eof';inline:'none'|'think'|'reasoning';fields:readonly string[]}
const standard:StreamPolicy={terminal:'done',inline:'none',fields:['reasoning_content','reasoning','reasoning_details','thinking']}

// Withhold partial delimiters across network events. Only the selected literal pair is special.
class InlineFilter {
  private buffer=''
  hidden=false
  seen=false
  constructor(private tag:StreamPolicy['inline']) {}
  feed(text:string) {
    if(this.tag==='none') return text
    this.buffer+=text
    let visible=''
    while(this.buffer) {
      const marker=(this.hidden?'</':'<')+this.tag+'>'
      const pos=this.buffer.indexOf(marker)
      if(pos>=0) {
        if(!this.hidden) visible+=this.buffer.slice(0,pos)
        this.seen=true
        this.hidden=!this.hidden
        this.buffer=this.buffer.slice(pos+marker.length)
        continue
      }
      let keep=Math.min(marker.length-1,this.buffer.length)
      while(keep && !this.buffer.endsWith(marker.slice(0,keep))) keep--
      if(!this.hidden) visible+=this.buffer.slice(0,this.buffer.length-keep)
      this.buffer=this.buffer.slice(this.buffer.length-keep)
      break
    }
    return visible
  }
  flush() {
    ensure(!this.hidden,'reasoning-only')
    return this.buffer
  }
}

type Path='/models'|'/chat/completions'
const safeModel=(id:string,key:string|null)=>modelIdPattern.test(id)&&!keyShapedModelId(id)&&(!key||!id.includes(key))
/**
 * OpenRouter's price format: US$ per token, as decimal text. Routers publish -1 because the price depends on the
 * model they pick, and some models charge per request instead; neither has a token price to compare.
 */
type Prices={input:number;output:number}
function listedPrices(value:unknown):Prices|undefined{
  if(!value||typeof value!=='object'||Array.isArray(value))return
  const pricing=object(value)
  const amount=(text:unknown)=>{
    const number=typeof text==='string'&&/^\d{1,6}(?:\.\d{1,20})?(?:e-\d{1,2})?$/i.test(text)?Number(text):NaN
    return number<=highestPrice?number:undefined
  }
  const input=amount(pricing.prompt),output=amount(pricing.completion)
  if(input===undefined||output===undefined||pricing.request!==undefined&&amount(pricing.request)!==0)return
  return {input,output}
}
/** US$ per million tokens. Nothing on sale costs near this, so a higher price is a misread one. */
const highestPrice=10000
/**
 * Most providers list US$ per token, as OpenRouter does; some list US$ per million tokens in the same fields.
 * The middle price of the list tells which: a token at US$ 0.001 would be US$ 1,000 per million.
 */
function perMillion(listed:readonly Prices[]){
  const paid=listed.flatMap(({input,output})=>[input,output]).filter(price=>price>0).sort((a,b)=>a-b)
  const factor=(paid[Math.floor(paid.length/2)]??0)>=.001?1:1e6
  const scaled=(price:number)=>Number((price*factor).toPrecision(6))
  return ({input,output}:Prices):Partial<Prices>=>Math.max(input,output)*factor>highestPrice?{}:{input:scaled(input),output:scaled(output)}
}
abstract class Compatible extends Base {
  protected mark:Observe|undefined
  protected transient=false
  /** A native protocol adapter, or undefined for OpenAI-compatible Chat Completions. */
  protected native:NativeAdapter|undefined
  private evidence:ProviderDelivery|undefined
  get delivery(){return this.evidence?{...this.evidence}:undefined}
  protected override resetDelivery(r:Completion){
    this.evidence={streaming:r.stream,attempts:0,httpStatus:null,stage:'preflight',termination:null}
  }
  protected observed(status:number|null){
    if(!this.evidence)return
    if(status===null){this.evidence.attempts++;this.evidence.stage='connect'}
    else {this.evidence.httpStatus=status;this.evidence.stage='body'}
  }
  protected waitingForHeaders(){if(this.evidence)this.evidence.stage='headers'}
  protected milestone(event:Parameters<Observe>[0]){
    if(this.evidence){
      if(event==='dnsStart')this.evidence.stage='dns'
      if(event==='tlsSecure')this.waitingForHeaders()
      if(event==='headers')this.evidence.stage='body'
    }
    this.mark?.(event)
  }
  protected abstract policy:StreamPolicy
  protected abstract open(path:Path,signal:AbortSignal,body?:object,test?:boolean,stream?:boolean):Promise<{response:Response;key:string|null}>
  protected abstract payload(r:Completion):object
  constructor(now:()=>number,private discoveryTimeout:number) { super(now,discoveryTimeout) }
  private async request(path:Path,signal:AbortSignal,body?:object,test=false,stream=false) {
    ensure(this.now()>=this.cooldown,'rate-limit')
    const {response,key}=await this.open(path,signal,body,test,stream)
    if (response.ok) return {response,key}
    const retry=response.headers.get('retry-after')??''
    const until=/^\d+$/.test(retry)?this.now()+Number(retry)*1000:Date.parse(retry)
    const retryAt=Number.isSafeInteger(until)&&until>this.now()?until:undefined
    if(this.evidence&&retryAt!==undefined)this.evidence.retryAt=retryAt
    if (response.status===429) {
      this.cooldown=Math.max(this.cooldown,retryAt??this.now()+30000)
      const err=await json(response).catch(()=>null)
      if(err?.error && object(err.error).type==='insufficient_quota') throw Error('quota')
      if(this.native&&err?.error&&this.native.error(err.error)==='quota') throw Error('quota')
      throw Error('rate-limit')
    }
    await response.body?.cancel()
    if(response.status>=300&&response.status<400) throw Error('redirect')
    throw Error([401,403].includes(response.status)?'permission':response.status===402?'quota':
      response.status===400||response.status===413?'invalid-request':response.status===422?'unprocessable':
      response.status===529||this.native&&response.status===503?'busy':'upstream')
  }
  private async readInventory<T>(signal:AbortSignal, project:(rows:unknown[],key:string|null)=>T) {
    const deadline=AbortSignal.timeout(this.discoveryTimeout)
    try {
      const {response:res,key}=await this.request('/models',AbortSignal.any([signal,deadline]))
      const body=await json(res,undefined,inventoryBodyLimit)
      const data=this.native?.models?this.native.models(object(body)):body.data
      ensure(Array.isArray(data)&&data.length<=inventoryRowLimit,'protocol')
      return project(data,key)
    } catch(e) { throw Error(signal.aborted?'cancelled':deadline.aborted?'timeout':safe(e)) }
  }
  async discoverModels(signal:AbortSignal) {
    // Rows whose id cannot be a model setting (OpenRouter's "~vendor/alias" entries, malformed rows) or that
    // echo the key are left out, as discoverInventory does, instead of failing the whole list.
    return (await this.discoverOffers(signal)).map(({id})=>id)
  }
  async discoverOffers(signal:AbortSignal):Promise<ModelOffer[]> {
    return this.readInventory(signal,(rows,key)=>{
      const offers=new Map<string,Prices|undefined>()
      for(const raw of rows){
        if(!raw||typeof raw!=='object'||Array.isArray(raw))continue
        const row=object(raw),id=row.id
        if(typeof id==='string'&&safeModel(id,key)&&!offers.has(id))offers.set(id,listedPrices(row.pricing))
      }
      const priced=perMillion([...offers.values()].filter(price=>price!==undefined))
      return [...offers].map(([id,price]):ModelOffer=>({id,...(price?priced(price):{})}))
    })
  }
  // Host validation uses safe public metadata. Narrative, note text and arbitrary provider fields stay on the wire.
  async discoverInventory(signal:AbortSignal){
    return this.readInventory(signal,(rows,key)=>{
      const models=rows.flatMap(raw=>{
        if(!raw||typeof raw!=='object'||Array.isArray(raw))return []
        const row=object(raw),id=row.id
        if(typeof id!=='string'||!safeModel(id,key))return []
        const record=(value:unknown)=>value&&typeof value==='object'&&!Array.isArray(value)?object(value):{}
        const limits=record(row.limits),anon=record(row.anonymous),reasoning=record(row.reasoning)
        const bounded=(value:unknown)=>typeof value==='number'&&Number.isSafeInteger(value)&&value>=0?value:undefined
        const advertisedEfforts=reasoning.supported_efforts
        const efforts=Array.isArray(advertisedEfforts)?['none','minimal','low','medium','high','xhigh','max']
          .filter(effort=>advertisedEfforts.includes(effort)):undefined
        const pricing=Object.fromEntries(Object.entries(record(row.pricing)).filter(([name,value])=>
          /^(?:(?:input|prompt|output|completion)(?:_cache_(?:hit|miss))?(?:_per_million(?:_tokens)?)?|cached_input|cache_read|cache_write|cache_hit|cache_miss|reasoning)$/.test(name)&&
          typeof value==='number'&&Number.isFinite(value)&&value>=0&&value<=1000000))
        const rates=Object.fromEntries(Object.entries(record(row.rate_limits)).filter(([name,value])=>
          /^(?:r(?:pm|ph|pd)|concurrency|(?:requests_)?per_(?:minute|hour|day)|max_concurrent(?:_requests)?|concurrent(?:_requests)?)$/.test(name)&&bounded(value)!==undefined))
        return [{id,compatibleId:modelIdPattern.test(id),unstable:typeof row.unstable==='boolean'?row.unstable:undefined,
          allowAnonymous:typeof row.allow_anonymous==='boolean'?row.allow_anonymous:undefined,
          context:bounded(limits.context_length??row.context_length??row.context_window??row.max_input_tokens),
          maxOutput:limits.max_tokens===null?null:bounded(limits.max_tokens??row.max_output_tokens??row.max_tokens),anonymousMaxOutput:bounded(anon.max_tokens),rateLimits:rates,
          ...(efforts?{reasoningEfforts:efforts}:{}),...(Object.keys(pricing).length?{pricing}:{})}]
      })
      return {rowsReceived:rows.length,rowsOmitted:rows.length-models.length,models}
    })
  }
  async testConnection(signal:AbortSignal) {
    const deadline=AbortSignal.timeout(this.discoveryTimeout)
    try {
      const {response}=await this.request('/models',AbortSignal.any([signal,deadline]),undefined,true)
      await response.body?.cancel()
      return {status:response.status}
    } catch(e) { throw Error(signal.aborted?'cancelled':deadline.aborted?'timeout':safe(e)) }
  }
  protected async *run(r:Completion, signal:AbortSignal):AsyncGenerator<Progress> {
    if(this.native){yield* this.runNative(r,signal,this.native);return}
    const evidence=this.evidence!
    const n=r.choices??1
    const reachedLimit:LimitObserved=limit=>{evidence.responseLimit=limit}
    const {response,key}=await this.request('/chat/completions',signal,this.payload(r))
    const states=Array.from({length:n},()=>({filter:new InlineFilter(this.policy.inline),pending:'',signalHold:'',wire:'',exposedSize:0,size:0,visible:false,thought:false,ended:false,finish:undefined as unknown}))
    for await(const frame of frames(response,r.stream,this.policy.terminal==='finish-eof',event=>this.milestone(event),
      end=>{evidence.termination=end},reachedLimit)) {
      ensure(!frame.error && Array.isArray(frame.choices),'protocol')
      if(!evidence.returnedModel&&typeof frame.model==='string'&&safeModel(frame.model,key))
        evidence.returnedModel=frame.model
      if(frame.usage) {
        const u=object(frame.usage)
        yield {type:'usage',usage:{source:'provider',input:count(u.prompt_tokens),output:count(u.completion_tokens),
          reasoning:count(u.completion_tokens_details ? object(u.completion_tokens_details).reasoning_tokens : null),
          total:count(u.total_tokens)}}
      }
      for(const raw of frame.choices) {
        const item=object(raw)
        const choice=count(item.index)
        ensure(choice!==null && choice<n,'protocol')
        const state=states[choice]!
        if(state.ended){
          // OpenRouter repeats an ended choice to carry usage: an empty delta and the same finish_reason again.
          // Anything with content, reasoning, tools or a different finish after the end is still a protocol error.
          const late=r.stream?item.delta:item.message
          const rest=late==null?{}:object(late)
          ensure((item.finish_reason==null||item.finish_reason===state.finish)&&(rest.content==null||rest.content==='')&&
            !rest.tool_calls&&!rest.signature&&!this.policy.fields.some(field=>rest[field]),'protocol')
          continue
        }
        // A terminal-only SSE record can carry finish_reason without a delta.
        const m=r.stream&&item.delta==null&&typeof item.finish_reason==='string'?{}:object(r.stream?item.delta:item.message)
        if (this.policy.fields.some(field=>m[field]) || m.signature) {
          state.thought=true
          // Expose only opted-in textual fields. Never expose signatures or structured state.
          const field=this.policy.fields.find(k=>(k==='reasoning'||k==='reasoning_content'||k==='thinking') && typeof m[k]==='string')
          if(this.transient && field && state.exposedSize<4096){
            const [exposed,hold]=redact(state.signalHold+(m[field] as string).slice(0,4096-state.exposedSize),key)
            state.signalHold=hold
            state.exposedSize+=exposed.length
            yield {type:'reasoningDelta',choice,exposed}
          } else yield {type:'reasoningDelta',choice}
        }
        if(m.content!==null && m.content!==undefined) {
          ensure(typeof m.content==='string','protocol')
          state.size+=m.content.length
          withinLimit(state.size<=32000,'content-length',reachedLimit)
          state.wire+=m.content
          const [text,hold]=redact(state.pending+state.filter.feed(m.content),key)
          // Inline <think> text is hidden, but each hidden chunk is still progress: without it a model that
          // thinks longer than the profile timeout would be ended while it is still sending.
          if(state.filter.seen && (!state.thought || !text)){state.thought=true;yield {type:'reasoningDelta',choice}}
          state.pending=hold
          if(text.trim()) state.visible=true
          if(text) yield {type:'textDelta',choice,text}
        }
        if(item.finish_reason!=null) {
          state.pending+=state.filter.flush()
          ensure(key===null||!state.pending.includes(key),'unsafe-response')
          if(state.pending) {
            if(state.pending.trim())state.visible=true
            yield {type:'textDelta',choice,text:state.pending}
          }
          if(!state.visible) yield {type:'choiceEnd',choice,reason:reason(item.finish_reason)}
          ensure(state.visible,state.thought?'reasoning-only':'empty')
          // Compare exact provider content with the extracted stream without storing a second response.
          if(n===1&&!state.filter.seen&&(key===null||!state.wire.includes(key)))
            evidence.wireVisibleSha256=sha256Hex(state.wire)
          if(r.stream && this.policy.terminal==='finish-eof') ensure(reason(item.finish_reason)!=='unknown','interrupted')
          state.ended=true
          state.finish=item.finish_reason
          yield {type:'choiceEnd',choice,reason:reason(item.finish_reason)}
        }
      }
    }
    ensure(states.some(c=>c.visible),'empty')
    ensure(states.every(c=>c.ended),'interrupted')
  }
  // One choice, decoded by the adapter. Limits, redaction and termination rules match the compatible path.
  private async *runNative(r:Completion,signal:AbortSignal,adapter:NativeAdapter):AsyncGenerator<Progress> {
    const evidence=this.evidence!
    const reachedLimit:LimitObserved=limit=>{evidence.responseLimit=limit}
    const {response,key}=await this.request('/chat/completions',signal,this.payload(r),false,r.stream)
    let pending='',signalHold='',wire='',size=0,exposedSize=0,visible=false,thought=false,ended=false,reported=false
    let stop:Finish='unknown'
    const used:{input:number|null;output:number|null;reasoning:number|null;cacheRead?:number|null;cacheWrite?:number|null}={input:null,output:null,reasoning:null}
    for await(const frame of frames(response,r.stream,true,event=>this.milestone(event),end=>{evidence.termination=end},reachedLimit)) {
      for(const item of adapter.decode(frame,r.stream)) {
        // After the end only metadata may arrive: late usage counts, a repeated model or finish is ignored, content is refused.
        if(ended) {
          ensure(item.type!=='text'&&item.type!=='thinking','protocol')
          if(item.type!=='usage')continue
        }
        if(item.type==='model') {
          if(!evidence.returnedModel&&safeModel(item.id,key))evidence.returnedModel=item.id
        } else if(item.type==='usage') {
          reported=true
          if(item.input!==undefined)used.input=item.input
          if(item.output!==undefined)used.output=item.output
          if(item.reasoning!==undefined)used.reasoning=item.reasoning
          if(item.cacheRead!==undefined)used.cacheRead=item.cacheRead
          if(item.cacheWrite!==undefined)used.cacheWrite=item.cacheWrite
        } else if(item.type==='thinking') {
          thought=true
          if(this.transient&&item.text&&exposedSize<4096) {
            const [exposed,hold]=redact(signalHold+item.text.slice(0,4096-exposedSize),key)
            signalHold=hold
            exposedSize+=exposed.length
            yield {type:'reasoningDelta',choice:0,exposed}
          } else yield {type:'reasoningDelta',choice:0}
        } else if(item.type==='text') {
          size+=item.text.length
          withinLimit(size<=32000,'content-length',reachedLimit)
          wire+=item.text
          const [text,hold]=redact(pending+item.text,key)
          pending=hold
          if(text.trim())visible=true
          if(text)yield {type:'textDelta',choice:0,text}
        } else if(item.type==='stop') stop=item.reason
        else ended=true
      }
    }
    ensure(ended,'interrupted')
    ensure(key===null||!pending.includes(key),'unsafe-response')
    if(pending) {
      if(pending.trim())visible=true
      yield {type:'textDelta',choice:0,text:pending}
    }
    if(reported)yield {type:'usage',usage:{source:'provider',input:used.input,output:used.output,reasoning:used.reasoning,
      total:used.input!==null&&used.output!==null?used.input+used.output:null,
      ...(used.cacheRead!==undefined?{cacheRead:used.cacheRead}:{}),...(used.cacheWrite!==undefined?{cacheWrite:used.cacheWrite}:{})}}
    if(!visible)yield {type:'choiceEnd',choice:0,reason:stop}
    ensure(visible,thought?'reasoning-only':'empty')
    if(key===null||!wire.includes(key))evidence.wireVisibleSha256=sha256Hex(wire)
    yield {type:'choiceEnd',choice:0,reason:stop}
  }
}

export { destination, isLoopbackBase, isWritingOperation, publicAddress, type GrammarPermit, type Permit, type Milestone, type HttpRequest, type HttpTransport } from './destination.ts'
export { anthropic, anthropicDecode, anthropicModel, anthropicRequest, anthropicVersion, anthropicSamplingVersion } from './anthropic.ts'
export { gemini, geminiDecode, geminiModel, geminiModels, geminiParameters, geminiRequest } from './gemini.ts'
export type { NativeAdapter, NativeBody, WireEvent } from './native.ts'

export type MockProfile = { base:string; approvedPort:number; syntheticKey:string; timeoutMs?:number; now?:()=>number; policy?:StreamPolicy }
export class LoopbackGateway extends Compatible {
  readonly capabilities = cap('mock-chat',2)
  protected policy:StreamPolicy
  readonly #base:string
  readonly #key:string
  constructor(p:MockProfile) {
    super(p.now??Date.now,p.timeoutMs??5000)
    ensure(Number.isInteger(p.approvedPort) && p.approvedPort>=1024 && p.approvedPort<=65535 &&
      p.base==='http://127.0.0.1:'+p.approvedPort+'/v1','unapproved-destination')
    ensure(/^synthetic-[a-zA-Z0-9-]{8,80}$/.test(p.syntheticKey),'synthetic-only')
    this.#base=p.base
    this.#key=p.syntheticKey
    this.policy=p.policy??standard
  }
  matches(base:string){return base===this.#base}
  wire(r:Completion) {
    return {model:r.model,stream:r.stream,max_tokens:r.output,temperature:r.temperature,seed:r.seed,n:r.choices??1,
      messages:projectRoles(r.messages,r.normalization)}
  }
  protected payload(r:Completion){return this.wire(r)}
  protected async open(path:Path,signal:AbortSignal,body?:object) {
    if(path==='/chat/completions'){this.observed(null);this.waitingForHeaders()}
    const response=await fetch(this.#base+path,{signal,redirect:'manual',method:body?'POST':'GET',
      headers:{Authorization:'Bearer '+this.#key,'Content-Type':'application/json'},
      ...(body?{body:JSON.stringify(body)}:{})
    }).catch(()=>{throw Error('upstream')})
    if(path==='/chat/completions')this.observed(response.status)
    return {response,key:this.#key}
  }
}

export type RemoteProfile = StreamPolicy & {
  auth?:'required'|'optional'|'keyless'
  protocol?:'openai-compatible'|'anthropic-messages'|'gemini-generate-content'|undefined
  promptCache?:boolean|undefined
  id:string; base:string; model:string; contextLimit:number; maxOutput:number; timeoutMs:number
  discovery:boolean; streaming:boolean; supported:readonly string[]
  temperature:number; top_p:number; top_k?:number|undefined; frequency_penalty:number; presence_penalty:number
  reasoning_effort?:string|undefined; custom:{min_p?:number|undefined;repetition_penalty?:number|undefined}
}
/** The adapter for a profile's protocol. OpenAI-compatible profiles, including every profile saved before protocols existed, have none. */
export function nativeAdapter(p:Pick<RemoteProfile,'protocol'>):NativeAdapter|undefined {
  return p.protocol==='anthropic-messages'?anthropic:p.protocol==='gemini-generate-content'?gemini:undefined
}
/** The endpoint path a chat request uses, for display. */
export const chatPath=(p:Pick<RemoteProfile,'protocol'|'model'>,stream=false)=>nativeAdapter(p)?.chatPath(p.model,stream)??'/chat/completions'
/** Conversation turns of a projected body with their wire roles, whatever the protocol calls them. */
export function wireTurns(p:Pick<RemoteProfile,'protocol'>,body:ReturnType<typeof projectRequest>):readonly {role:string}[] {
  const native=nativeAdapter(p)
  return native?native.turns(body):(body as ReturnType<typeof compatibleRequest>).messages
}
/** A projected body without its conversation: model, streaming and generation parameters under Tavern's names. */
export function wireParameters(p:Pick<RemoteProfile,'protocol'|'model'>,body:ReturnType<typeof projectRequest>,stream:boolean):Record<string,unknown> {
  const native=nativeAdapter(p)
  if(native?.parameters)return {model:p.model,stream,...native.parameters(body)}
  const {messages:_messages,...parameters}=body as ReturnType<typeof compatibleRequest>
  return parameters
}
export function projectRequest(p:RemoteProfile,r:Completion) {
  return p.protocol==='anthropic-messages'?anthropicRequest(p,r):p.protocol==='gemini-generate-content'?geminiRequest(p,r):compatibleRequest(p,r)
}
export function compatibleRequest(p:RemoteProfile,r:Completion) {
  ensure(r.model===p.model && r.seed===undefined && r.temperature===undefined && r.output<=p.maxOutput,'unsupported')
  const params:Record<string,string|number>={}
  const allowed={temperature:p.temperature,top_p:p.top_p,top_k:p.top_k,frequency_penalty:p.frequency_penalty,
    presence_penalty:p.presence_penalty,reasoning_effort:p.reasoning_effort,
    min_p:p.custom.min_p,repetition_penalty:p.custom.repetition_penalty}
  for(const [k,v] of Object.entries(allowed)) if(v!==undefined && p.supported.includes(k)) params[k]=v
  return {...params,model:p.model,stream:r.stream,max_tokens:r.output,
    messages:projectRoles(r.messages,r.normalization)}
}

// No browser-facing API creates permits. One operation consumes the host grant.
export class ProductionGateway extends Compatible {
  readonly capabilities:Gateway['capabilities']
  readonly responseTokens:number
  protected policy:StreamPolicy
  // Host diagnostics contain only dispatch count and status, never wire data.
  #attempts=0
  #httpStatus:number|null=null
  get transport(){return {attempts:this.#attempts,httpStatus:this.#httpStatus}}
  readonly #profile:RemoteProfile
  #permit:Permit|GrammarPermit|undefined
  readonly #grammar=new WeakMap<Completion,WritingOperation>()
  readonly #resolve:()=>string|null|Promise<string|null>
  readonly #transport:HttpTransport
  constructor(p:RemoteProfile,transport:HttpTransport,resolve:()=>string|null|Promise<string|null>,permit?:Permit|GrammarPermit,
    override:TokenEstimator=fallback,mark?:Observe) {
    super(Date.now,p.timeoutMs)
    destination(p.base)
    this.#profile=structuredClone(p)
    this.policy=this.#profile
    this.native=nativeAdapter(p)
    this.#resolve=resolve
    this.#transport=transport
    this.transient=permit?.operation==='chat'&&permit.transient===true
    this.#permit=permit?{...permit}:undefined
    this.capabilities=Object.freeze({model:p.model,contextLimit:p.contextLimit,maxOutput:p.maxOutput,streaming:p.streaming,maxChoices:1})
    this.responseTokens=p.maxOutput
    this.estimator=override
    this.mark=mark
  }
  // The grammar operation reuses completion framing, never a narrative Mode grant.
  grammar(request:Completion,signal:AbortSignal,operation:WritingOperation='writing-grammar'){
    const copy=structuredClone(request)
    this.#grammar.set(copy,operation)
    return super.generate(copy,signal)
  }
  protected payload(r:Completion){
    const operation=this.#permit?.operation,writing=this.#grammar.get(r)
    ensure(writing===(isWritingOperation(operation)?operation:undefined),'authorization-required')
    if(writing)ensure(!r.stream&&(r.choices??1)===1&&r.output<=1024&&!!this.#permit?.bodyHash,'authorization-required')
    return projectRequest(this.#profile,r)
  }
  protected async open(path:Path,signal:AbortSignal,body?:object,test=false,stream=false) {
    const p=this.#profile,grant=this.#permit
    ensure(grant && grant.expires>this.now() && grant.profileId===p.id && grant.model===p.model &&
      grant.base===p.base && (path==='/models'?(test?grant.operation==='test':p.discovery&&grant.operation==='models'):
        !!p.model&&(grant.operation==='chat'||isWritingOperation(grant.operation)&&!!grant.bodyHash)),'authorization-required')
    this.#permit=undefined
    if(grant.bodyHash) ensure(body && sha256Hex(JSON.stringify(body))===grant.bodyHash,'authorization-required')
    const key=p.auth==='keyless'&&!isWritingOperation(grant.operation)?null:await this.#resolve()
    ensure(key===null ? p.auth==='optional'||p.auth==='keyless' : /^[!-~]{8,1024}$/.test(key),'credential-unavailable')
    const native=this.native
    const wirePath=native?(path==='/models'?native.modelsPath:native.chatPath(p.model,stream)):path
    const response=await remoteRequest(this.#transport,p.base,wirePath,key,signal,body,status=>{
      if(status===null) this.#attempts++
      else this.#httpStatus=status
      if(path==='/chat/completions')this.observed(status)
    },path==='/chat/completions'||this.mark?event=>this.milestone(event):undefined,native?.headers(key,body))
    return {response,key}
  }
}
