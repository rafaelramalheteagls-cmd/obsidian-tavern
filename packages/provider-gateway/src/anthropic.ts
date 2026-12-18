import { ensure, type Completion, type Finish } from '@tavern/core'
import type { RemoteProfile } from './index.ts'
import type { NativeAdapter, NativeBody, WireEvent } from './native.ts'

// Anthropic Messages API: https://platform.claude.com/docs/en/api/messages/create
export const anthropicVersion='2026-10-21'
// Sampling parameters are removed in 2026-10-21. Older models that still accept them use the previous version.
export const anthropicSamplingVersion='2023-06-01'

type Block={type:'text';text:string;cache_control?:{type:'ephemeral'}}
type Turn={role:'user'|'assistant'|'system';content:Block[]}

// Model lists follow the Anthropic docs (Mid-conversation system messages, Effort, Using the Messages API).
const dated='(?:-\\d{8})?$'
const family=(pattern:string)=>new RegExp('^claude-(?:'+pattern+')'+dated)
const prefillModels=family('(?:opus|sonnet|haiku)-4(?:-[15])?')
const legacyModels=/^claude-(?:instant|2|3)(?:[-.]|$)/
const samplingModels=family('(?:opus|sonnet|haiku)-4-6')
const effortModels=family('fable-5(?:-[12])?|mythos-(?:5(?:-[12])?|preview)|opus-5(?:-5)?|sonnet-5(?:-5)?|haiku-5-5|opus-4-[5-8]|sonnet-4-6')
const systemModels=family('fable-5(?:-[12])?|mythos-5(?:-[12])?|opus-5(?:-5)?|sonnet-5-5|haiku-5-5|opus-4-8')
/**
 * Capabilities inferred from the model ID. Unknown and future models get the conservative answer:
 * no prefill, no sampling, no effort and no mid-conversation system role.
 */
export function anthropicModel(model:string) {
  const id=model.replace(/^anthropic\//,'')
  // Claude 2/3.x and Claude 4, 4.1 and 4.5 accept a final assistant message (prefill).
  const prefill=legacyModels.test(id)||prefillModels.test(id)
  // Claude 4.6 rejects prefill but still accepts temperature, top_p and top_k. Claude 4.7+ and Mythos do not.
  const sampling=prefill||samplingModels.test(id)
  return {prefill,sampling,effort:effortModels.test(id),system:systemModels.test(id)}
}

const continuation=(partial:string)=>
  'Your previous reply was cut off. It ended with:\n\n'+partial+'\n\nContinue from exactly where it stopped, without repeating any of it.'

function merged(turns:readonly Turn[]) {
  const out:Turn[]=[]
  for(const turn of turns) {
    const last=out.at(-1)
    if(last?.role===turn.role)last.content.push(...turn.content)
    else out.push({role:turn.role,content:[...turn.content]})
  }
  return out
}

export function anthropicRequest(p:RemoteProfile,r:Completion):NativeBody {
  ensure(r.model===p.model && r.seed===undefined && r.temperature===undefined && r.output<=p.maxOutput,'unsupported')
  const caps=anthropicModel(p.model)
  const system:Block[]=[]
  let turns:Turn[]=[]
  let leading=true
  for(const m of r.messages) {
    if(leading&&m.role==='system'){if(m.content.trim())system.push({type:'text',text:m.content});continue}
    leading=false
    if(m.content.trim())turns.push({role:m.role,content:[{type:'text',text:m.content}]})
  }
  turns=merged(turns)
  const last=turns.at(-1)
  if(last?.role==='assistant') {
    const tail=last.content.at(-1)!
    if(caps.prefill) tail.text=tail.text.trimEnd() // Prefill must not end with whitespace.
    else if(r.mode==='continue') {
      // Newer models reject prefill: ask for a continuation of the partial reply, as the API guide recommends.
      last.content.pop()
      if(!last.content.length)turns.pop()
      turns.push({role:'user',content:[{type:'text',text:continuation(tail.text)}]})
    } else turns.push({role:'user',content:[{type:'text',text:'Continue.'}]})
  }
  // A system turn is native only where the model accepts one: right after a user turn, followed by an
  // assistant turn or the end. Elsewhere it travels as user content at the same position.
  turns=merged(turns.map((turn,i)=>turn.role!=='system'||caps.system&&turns[i-1]?.role==='user'&&
    (i===turns.length-1||turns[i+1]?.role==='assistant')?turn:{role:'user',content:turn.content}))
  // The conversation must open with a user turn.
  if(turns[0]?.role==='assistant'||!turns.length&&system.length)turns.unshift({role:'user',content:[{type:'text',text:'[Start]'}]})
  // Prompt caching: the stable system prefix and the conversation up to its latest user or assistant turn.
  if(p.promptCache!==false) {
    if(system.length)system.at(-1)!.cache_control={type:'ephemeral'}
    const latest=turns.findLast(turn=>turn.role!=='system')
    if(latest)latest.content.at(-1)!.cache_control={type:'ephemeral'}
  }

  const params:Record<string,unknown>={}
  if(caps.sampling) {
    if(p.supported.includes('temperature'))params.temperature=Math.min(1,Math.max(0,p.temperature))
    if(p.supported.includes('top_p'))params.top_p=p.top_p
    if(p.supported.includes('top_k')&&p.top_k!==undefined)params.top_k=p.top_k
  }
  if(caps.effort&&p.supported.includes('reasoning_effort')&&p.reasoning_effort)params.output_config={effort:p.reasoning_effort}
  return {model:p.model,stream:r.stream,max_tokens:r.output,...params,...(system.length?{system}:{}),messages:turns}
}

function record(value:unknown):Record<string,unknown> {
  ensure(value && typeof value==='object' && !Array.isArray(value),'protocol')
  return value as Record<string,unknown>
}
const count=(x:unknown)=>typeof x==='number' && x>=0 && Number.isSafeInteger(x) ? x : null
const text=(x:unknown)=>{ensure(typeof x==='string','protocol');return x as string}

export function anthropicStop(value:unknown):Finish {
  return value==='end_turn'||value==='stop_sequence'?'stop':
    value==='max_tokens'||value==='model_context_window_exceeded'?'length':
    value==='refusal'?'filtered':value==='tool_use'?'tool':'unknown'
}
// Error types are documented at https://platform.claude.com/docs/en/api/errors
export function anthropicError(error:unknown):string {
  const e=error&&typeof error==='object'?error as Record<string,unknown>:{}
  const details=e.details&&typeof e.details==='object'?e.details as Record<string,unknown>:{}
  if(details.error_code==='enforced_spend_limit_reached')return 'quota'
  switch(e.type) {
    case 'overloaded_error': return 'busy'
    case 'rate_limit_error': return 'rate-limit'
    case 'billing_error': return 'quota'
    case 'authentication_error': case 'permission_error': return 'permission'
    case 'invalid_request_error': case 'request_too_large': return 'invalid-request'
    case 'timeout_error': return 'timeout'
    default: return 'upstream'
  }
}
function usage(u:unknown):WireEvent[] {
  if(!u||typeof u!=='object')return []
  const v=u as Record<string,unknown>
  const input=count(v.input_tokens)
  // Total input is uncached input plus cache writes and reads.
  const cacheWrite=count(v.cache_creation_input_tokens),cacheRead=count(v.cache_read_input_tokens)
  const total=input===null?null:input+(cacheWrite??0)+(cacheRead??0)
  return [{type:'usage',...(v.input_tokens===undefined?{}:{input:total}),...(v.output_tokens===undefined?{}:{output:count(v.output_tokens)}),
    ...(v.cache_read_input_tokens===undefined?{}:{cacheRead}),...(v.cache_creation_input_tokens===undefined?{}:{cacheWrite})}]
}
function block(b:Record<string,unknown>):WireEvent[] {
  if(b.type==='text')return text(b.text)?[{type:'text',text:b.text as string}]:[]
  if(b.type==='thinking')return [{type:'thinking',text:typeof b.thinking==='string'?b.thinking:''}]
  if(b.type==='redacted_thinking')return [{type:'thinking',text:''}]
  // Tool, citation and server-tool blocks are not part of a role-play reply.
  return []
}

export function anthropicDecode(frame:Record<string,unknown>,stream:boolean):WireEvent[] {
  if(frame.type==='error')throw Error(anthropicError(frame.error))
  if(!stream) {
    ensure(frame.type==='message' && Array.isArray(frame.content),'protocol')
    return [...(typeof frame.model==='string'?[{type:'model',id:frame.model} as const]:[]),
      ...frame.content.flatMap(raw=>block(record(raw))),...usage(frame.usage),
      {type:'stop',reason:anthropicStop(frame.stop_reason)},{type:'end'}]
  }
  switch(frame.type) {
    case 'message_start': {
      const message=record(frame.message)
      return [...(typeof message.model==='string'?[{type:'model',id:message.model} as const]:[]),...usage(message.usage)]
    }
    case 'content_block_start': return block(record(frame.content_block))
    case 'content_block_delta': {
      const delta=record(frame.delta)
      if(delta.type==='text_delta')return [{type:'text',text:text(delta.text)}]
      if(delta.type==='thinking_delta')return [{type:'thinking',text:text(delta.thinking)}]
      // signature_delta and tool input deltas never reach the reader.
      return []
    }
    case 'message_delta': {
      const delta=record(frame.delta)
      return [...usage(frame.usage),...(delta.stop_reason==null?[]:[{type:'stop',reason:anthropicStop(delta.stop_reason)} as const])]
    }
    case 'message_stop': return [{type:'end'}]
    default:
      // ping, content_block_stop and future event types are ignored, as the versioning policy asks.
      ensure(typeof frame.type==='string','protocol')
      return []
  }
}

const sampled=(body?:object)=>!!body&&['temperature','top_p','top_k'].some(k=>k in body)
export const anthropic:NativeAdapter={
  protocol:'anthropic-messages',
  chatPath:()=>'/messages',
  modelsPath:'/models?limit=1000',
  headers:(key,body)=>({...(key===null?{}:{'x-api-key':key}),
    'anthropic-version':sampled(body)?anthropicSamplingVersion:anthropicVersion}),
  payload:anthropicRequest,
  turns:body=>Array.isArray(body.messages)?body.messages as {role:string}[]:[],
  decode:anthropicDecode,
  error:anthropicError,
}
