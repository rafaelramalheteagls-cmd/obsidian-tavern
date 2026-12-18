import { ensure, type Completion, type Finish } from '@tavern/core'
import type { RemoteProfile } from './index.ts'
import type { RequestPath } from './destination.ts'
import type { NativeAdapter, NativeBody, WireEvent } from './native.ts'

// Gemini API generateContent: https://ai.google.dev/api/generate-content
type Part={text:string}
type Content={role:'user'|'model';parts:Part[]}

// Thinking levels per model, from the Gemini thinking guide. Other models keep their own default.
const levels:readonly [RegExp,readonly string[]][]=[
  [/^gemini-3-pro(?:-preview)?$/,['low','high']],
  [/^gemini-3\.1-pro(?:-preview)?$/,['low','medium','high']],
  [/^gemini-3-flash(?:-preview)?$/,['minimal','low','medium','high']],
  [/^gemini-3\.(?:1|5)-flash-lite$/,['minimal','low','medium','high']],
  [/^gemini-3\.6-flash$/,['minimal','low','medium','high']],
  [/^gemini-3\.8-flash$/,['low','medium','high']],
  [/^gemini-4-carbon$/,['low','medium','high']],
  [/^gemini-(?:4-neon|4-hydrogen)$/,['low','medium','high','xhigh']],
  [/^gemini-helium$/,['minimal','low','medium','high','xhigh']],
]
// Gemini 3.5 Flash and later, and Gemini 4, ignore temperature, Top P and Top K; earlier models accept them.
const samplingModels=/^gemini-(?:1\.5|2\.0|2\.5|3|3\.1)-/
// Gemma models served by the Gemini API do not accept a system instruction.
const gemmaModels=/^gemma-/
const modelId=/^[a-zA-Z0-9][a-zA-Z0-9._-]{0,127}$/

/** The model ID as it appears in a request path, without the "models/" resource prefix. */
export function geminiModelId(model:string) {
  const id=model.replace(/^models\//,'')
  ensure(modelId.test(id),'unsupported')
  return id
}
/** Capabilities inferred from the model ID. Unknown models get no sampling and no thinking level. */
export function geminiModel(model:string) {
  const id=model.replace(/^(?:models|google)\//,'')
  return {sampling:samplingModels.test(id),system:!gemmaModels.test(id),
    levels:levels.find(([pattern])=>pattern.test(id))?.[1]??[]}
}

const continuation=(partial:string)=>
  'Your previous reply was cut off. It ended with:\n\n'+partial+'\n\nContinue from exactly where it stopped, without repeating any of it.'

function merged(turns:readonly Content[]) {
  const out:Content[]=[]
  for(const turn of turns) {
    const last=out.at(-1)
    if(last?.role===turn.role)last.parts.push(...turn.parts)
    else out.push({role:turn.role,parts:[...turn.parts]})
  }
  return out
}

export function geminiRequest(p:RemoteProfile,r:Completion):NativeBody {
  ensure(r.model===p.model && r.seed===undefined && r.temperature===undefined && r.output<=p.maxOutput,'unsupported')
  geminiModelId(p.model)
  const caps=geminiModel(p.model)
  const system:Part[]=[]
  let turns:Content[]=[]
  let leading=caps.system
  for(const m of r.messages) {
    if(leading&&m.role==='system'){if(m.content.trim())system.push({text:m.content});continue}
    leading=false
    // Gemini has no system role inside contents: later instructions travel as user text at the same position.
    if(m.content.trim())turns.push({role:m.role==='assistant'?'model':'user',parts:[{text:m.content}]})
  }
  turns=merged(turns)
  const last=turns.at(-1)
  if(last?.role==='model') {
    const tail=last.parts.at(-1)!
    if(r.mode==='continue') {
      // A final model turn is not a reliable prefill: ask for a continuation of the partial reply instead.
      last.parts.pop()
      if(!last.parts.length)turns.pop()
      turns.push({role:'user',parts:[{text:continuation(tail.text)}]})
    } else turns.push({role:'user',parts:[{text:'Continue.'}]})
    turns=merged(turns)
  }
  // The conversation opens with a user turn.
  if(turns[0]?.role!=='user')turns.unshift({role:'user',parts:[{text:'[Start]'}]})

  const config:Record<string,unknown>={maxOutputTokens:r.output}
  if(caps.sampling) {
    if(p.supported.includes('temperature'))config.temperature=Math.min(2,Math.max(0,p.temperature))
    if(p.supported.includes('top_p'))config.topP=p.top_p
    if(p.supported.includes('top_k')&&p.top_k!==undefined)config.topK=p.top_k
  }
  const level=p.supported.includes('reasoning_effort')?p.reasoning_effort:undefined
  if(level&&caps.levels.includes(level))config.thinkingConfig={thinkingLevel:level}
  return {...(system.length?{systemInstruction:{parts:system}}:{}),contents:turns,generationConfig:config}
}

const count=(x:unknown)=>typeof x==='number' && x>=0 && Number.isSafeInteger(x) ? x : null
function record(value:unknown):Record<string,unknown> {
  ensure(value && typeof value==='object' && !Array.isArray(value),'protocol')
  return value as Record<string,unknown>
}

export function geminiStop(value:unknown):Finish {
  switch(value) {
    case 'STOP': return 'stop'
    case 'MAX_TOKENS': return 'length'
    case 'SAFETY': case 'RECITATION': case 'LANGUAGE': case 'BLOCKLIST': case 'PROHIBITED_CONTENT': case 'SPII':
    case 'IMAGE_SAFETY': case 'IMAGE_PROHIBITED_CONTENT': case 'IMAGE_RECITATION': return 'filtered'
    case 'MALFORMED_FUNCTION_CALL': case 'UNEXPECTED_TOOL_CALL': case 'TOO_MANY_TOOL_CALLS': return 'tool'
    default: return 'unknown'
  }
}
// Errors: https://ai.google.dev/gemini-api/docs/troubleshooting. Bodies carry a numeric code with a status name,
// or a snake_case code.
function daily(details:unknown) {
  if(!Array.isArray(details))return false
  return details.some(detail=>{
    const violations=detail&&typeof detail==='object'?(detail as Record<string,unknown>).violations:undefined
    return Array.isArray(violations)&&violations.some(v=>{
      const item=v&&typeof v==='object'?v as Record<string,unknown>:{}
      return [item.quotaId,item.quotaMetric].some(text=>typeof text==='string'&&/per_?day/i.test(text))
    })
  })
}
export function geminiError(error:unknown):string {
  const e=error&&typeof error==='object'?error as Record<string,unknown>:{}
  const name=String(typeof e.status==='string'?e.status:e.code).toLowerCase()
  switch(name) {
    // Per-minute limits and daily quotas share one status and message; the violated quota tells them apart.
    case 'resource_exhausted': case '429': return daily(e.details)?'quota':'rate-limit'
    case 'quota_exceeded': case 'payment_required': case '402': return 'quota'
    case 'rate_limit_exceeded': case 'too_many_requests': return 'rate-limit'
    case 'unavailable': case 'service_unavailable': case '503': return 'busy'
    case 'unauthenticated': case 'authentication': case 'permission_denied': case '401': case '403': return 'permission'
    case 'invalid_argument': case 'failed_precondition': case 'invalid_request': case 'parameter_unknown':
    case 'not_found': case 'model_not_found': case 'out_of_range': case '400': case '404': return 'invalid-request'
    case 'deadline_exceeded': case '504': return 'timeout'
    default: return 'upstream'
  }
}
function usage(u:unknown):WireEvent[] {
  if(!u||typeof u!=='object')return []
  const v=u as Record<string,unknown>
  // promptTokenCount already includes cached tokens. Output tokens are billed with thinking included.
  const candidates=count(v.candidatesTokenCount),thoughts=count(v.thoughtsTokenCount)
  const output=v.candidatesTokenCount===undefined&&v.thoughtsTokenCount===undefined?undefined:
    candidates===null&&thoughts===null?null:(candidates??0)+(thoughts??0)
  return [{type:'usage',...(v.promptTokenCount===undefined?{}:{input:count(v.promptTokenCount)}),
    ...(output===undefined?{}:{output}),...(v.thoughtsTokenCount===undefined?{}:{reasoning:thoughts}),
    ...(v.cachedContentTokenCount===undefined?{}:{cacheRead:count(v.cachedContentTokenCount)})}]
}

/** One generateContent response, or one streamed chunk of it. A finish reason ends the reply. */
export function geminiDecode(frame:Record<string,unknown>,stream:boolean):WireEvent[] {
  if(frame.error!==undefined)throw Error(geminiError(frame.error))
  const events:WireEvent[]=[]
  if(typeof frame.modelVersion==='string')events.push({type:'model',id:frame.modelVersion})
  const candidates=frame.candidates===undefined?[]:frame.candidates
  ensure(Array.isArray(candidates),'protocol')
  let finish:unknown
  const first=candidates[0]===undefined?undefined:record(candidates[0])
  if(first) {
    const content=first.content===undefined?{}:record(first.content)
    const parts=content.parts===undefined?[]:content.parts
    ensure(Array.isArray(parts),'protocol')
    for(const raw of parts) {
      const part=record(raw)
      // Thought summaries stay apart from the reply; signatures and tool parts never reach the reader.
      if(part.thought===true)events.push({type:'thinking',text:typeof part.text==='string'?part.text:''})
      else if(typeof part.text==='string'){if(part.text)events.push({type:'text',text:part.text})}
    }
    finish=first.finishReason
  }
  events.push(...usage(frame.usageMetadata))
  const blocked=frame.promptFeedback&&typeof frame.promptFeedback==='object'&&
    (frame.promptFeedback as Record<string,unknown>).blockReason!==undefined
  if(blocked)events.push({type:'stop',reason:'filtered'},{type:'end'})
  else if(finish!==undefined&&finish!==null)events.push({type:'stop',reason:geminiStop(finish)},{type:'end'})
  else ensure(stream,'protocol')
  return events
}

/** Generation settings under Tavern's parameter names, for review, the Inspector and profile fingerprints. */
export function geminiParameters(body:NativeBody):Record<string,unknown> {
  const config=body.generationConfig&&typeof body.generationConfig==='object'?body.generationConfig as Record<string,unknown>:{}
  const thinking=config.thinkingConfig&&typeof config.thinkingConfig==='object'?config.thinkingConfig as Record<string,unknown>:{}
  const named={max_tokens:config.maxOutputTokens,temperature:config.temperature,top_p:config.topP,top_k:config.topK,
    reasoning_effort:thinking.thinkingLevel,...(body.systemInstruction===undefined?{}:{systemInstruction:body.systemInstruction})}
  return Object.fromEntries(Object.entries(named).filter(([,value])=>value!==undefined))
}

/** Model rows in the shape shared inventory parsing reads. Only models that generate content are listed. */
export function geminiModels(body:Record<string,unknown>):unknown[] {
  ensure(body.models===undefined||Array.isArray(body.models),'protocol')
  return (body.models as unknown[]|undefined??[]).flatMap(raw=>{
    if(!raw||typeof raw!=='object'||Array.isArray(raw))return []
    const row=raw as Record<string,unknown>
    const methods=row.supportedGenerationMethods
    if(typeof row.name!=='string'||!Array.isArray(methods)||!methods.includes('generateContent'))return []
    return [{id:row.name.replace(/^models\//,''),max_input_tokens:row.inputTokenLimit,max_output_tokens:row.outputTokenLimit}]
  })
}

export const gemini:NativeAdapter={
  protocol:'gemini-generate-content',
  chatPath:(model,stream):RequestPath=>stream?`/models/${geminiModelId(model)}:streamGenerateContent?alt=sse`:
    `/models/${geminiModelId(model)}:generateContent`,
  modelsPath:'/models?pageSize=1000',
  headers:key=>key===null?{}:{'x-goog-api-key':key},
  payload:geminiRequest,
  turns:body=>Array.isArray(body.contents)?body.contents as {role:string}[]:[],
  decode:geminiDecode,
  error:geminiError,
  parameters:geminiParameters,
  models:geminiModels,
}
