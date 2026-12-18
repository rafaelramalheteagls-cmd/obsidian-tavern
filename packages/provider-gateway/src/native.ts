import type { Completion, Finish } from '@tavern/core'
import type { RemoteProfile } from './index.ts'
import type { RequestPath } from './destination.ts'

/** Provider-neutral events a native adapter decodes from one JSON body or one SSE record. */
export type WireEvent =
  | {type:'model';id:string}
  | {type:'text';text:string}
  // Reasoning stays separate from visible text. An empty string marks redacted or omitted reasoning.
  | {type:'thinking';text:string}
  | {type:'usage';input?:number|null;output?:number|null}
  | {type:'stop';reason:Finish}
  | {type:'end'}

export type NativeBody = Record<string,unknown> & {messages:{role:string}[]}

/**
 * A protocol other than OpenAI-compatible Chat Completions. The gateway keeps destination checks,
 * permits, credentials, body limits, redaction and cancellation; an adapter only maps wire shapes.
 */
export interface NativeAdapter {
  readonly protocol:string
  readonly chatPath:RequestPath
  readonly modelsPath:RequestPath
  /** Authentication and version headers. The key is only sent to the approved destination. */
  headers(key:string|null,body?:object):Record<string,string>
  payload(p:RemoteProfile,r:Completion):NativeBody
  /** Throws an allowlisted gateway error code for provider error records. */
  decode(frame:Record<string,unknown>,stream:boolean):WireEvent[]
}
