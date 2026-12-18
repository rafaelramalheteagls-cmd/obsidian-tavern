import { ensure, type Completion, type Finish } from '@tavern/core'
import type { RemoteProfile } from './index.ts'
import type { NativeAdapter, NativeBody, WireEvent } from './native.ts'

// Anthropic Messages API: https://platform.claude.com/docs/en/api/messages/create
export const anthropicVersion='2026-10-21'
// Sampling parameters are removed in 2026-10-21. Older models that still accept them use the previous version.
export const anthropicSamplingVersion='2023-06-01'

type Block={type:'text';text:string;cache_control?:{type:'ephemeral'}}
type Turn={role:'user'|'assistant';content:Block[]}

/**
 * Capabilities inferred from the model ID. Unknown and future models get the conservative answer:
 * no assistant prefill and no sampling parameters.
 */
export function anthropicModel(model:string) {
  const id=model.replace(/^anthropic\//,'')
  // Claude 2/3.x and the Claude 4, 4.1 and 4.5 generations accept a final assistant message (prefill).
  const prefill=/^claude-(?:instant|2|3)(?:[-.]|$)/.test(id)||/^claude-(?:opus|sonnet|haiku)-4(?:-[15])?(?:-\d{8})?$/.test(id)
  // Claude 4.6 rejects prefill but still accepts temperature, top_p and top_k. Claude 4.7+ and Mythos do not.
  const sampling=prefill||/^claude-(?:opus|sonnet|haiku)-4-6(?:-\d{8})?$/.test(id)
  return {prefill,sampling}
}

const continuation=(partial:string)=>
  'Your previous reply was cut off. It ended with:\n\n'+partial+'\n\nContinue from exactly where it stopped, without repeating any of it.'

export function anthropicRequest(p:RemoteProfile,r:Completion):NativeBody {
  ensure(r.model===p.model && r.seed===undefined && r.temperature===undefined && r.output<=p.maxOutput,'unsupported')
  const caps=anthropicModel(p.model)
  const system:Block[]=[], turns:Turn[]=[]
  const push=(role:Turn['role'],text:string)=>{
    if(!text.trim())return
    const last=turns.at(-1)
    // Anthropic merges consecutive same-role turns; merging here keeps each source as its own block, in order.
    if(last?.role===role)last.content.push({type:'text',text})
    else turns.push({role,content:[{type:'text',text}]})
  }
  let leading=true
  for(const m of r.messages) {
    if(leading&&m.role==='system'){if(m.content.trim())system.push({type:'text',text:m.content});continue}
    leading=false
    // Mid-conversation system turns are model-gated on the API, so they travel as user-role instructions in place.
    push(m.role==='assistant'?'assistant':'user',m.content)
  }
  const last=turns.at(-1)
  if(last?.role==='assistant') {
    if(caps.prefill&&r.mode==='continue') {
      // Prefill must not end with whitespace.
      const block=last.content.at(-1)!
      block.text=block.text.trimEnd()
    } else if(r.mode==='continue') {
      // Newer models reject prefill: ask for a continuation instead, as the API guide recommends.
      const partial=last.content.at(-1)!
      last.content.pop()
      if(!last.content.length)turns.pop()
      push('user',continuation(partial.text))
    } else if(!caps.prefill) push('user','Continue.')
    else last.content.at(-1)!.text=last.content.at(-1)!.text.trimEnd()
  }
  // The conversation must open with a user turn.
  if(turns[0]?.role==='assistant'||!turns.length&&system.length)turns.unshift({role:'user',content:[{type:'text',text:'[Start]'}]})
  // Prompt caching: the stable system prefix and the conversation so far. Short prompts are simply not cached.
  if(system.length)system.at(-1)!.cache_control={type:'ephemeral'}
  if(turns.length)turns.at(-1)!.content.at(-1)!.cache_control={type:'ephemeral'}

  const params:Record<string,unknown>={}
  if(caps.sampling) {
    if(p.supported.includes('temperature'))params.temperature=Math.min(1,Math.max(0,p.temperature))
    if(p.supported.includes('top_p'))params.top_p=p.top_p
    if(p.supported.includes('top_k')&&p.top_k!==undefined)params.top_k=p.top_k
  }
  if(p.supported.includes('reasoning_effort')&&p.reasoning_effort)params.output_config={effort:p.reasoning_effort}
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
  const total=input===null?null:input+(count(v.cache_creation_input_tokens)??0)+(count(v.cache_read_input_tokens)??0)
  return [{type:'usage',...(v.input_tokens===undefined?{}:{input:total}),...(v.output_tokens===undefined?{}:{output:count(v.output_tokens)})}]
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
  chatPath:'/messages',
  modelsPath:'/models?limit=1000',
  headers:(key,body)=>({...(key===null?{}:{'x-api-key':key}),
    'anthropic-version':sampled(body)?anthropicSamplingVersion:anthropicVersion}),
  payload:anthropicRequest,
  decode:anthropicDecode,
}
