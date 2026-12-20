import type {Connection} from '@tavern/contracts'

// Platform services the host needs from the operating system. The desktop host implements them with
// DPAPI and files (vault.ts, access.ts); the Android app will implement them with the Keystore and app storage.

/** Provider API keys, bound to one profile id and destination and never sent to the UI. */
export interface CredentialVault{
  store(profile:Connection,key:string):Promise<void>
  remove(profile:Connection):Promise<void>
  /** The key for this exact profile id and destination; rejects with 'credential-unavailable'. */
  unlock(profile:Connection):Promise<string>
  has(profile:Connection):boolean
  /** Opaque text that changes whenever the stored key changes; throws when no key is stored. */
  fingerprint(profile:Connection):string
}

/** Tamper-resistant storage for the owner's remembered access grant (a scope, not a secret). */
export interface GrantStore{
  /** False when grants cannot be kept across restarts on this platform. */
  readonly durable:boolean
  /** The saved grant, or null when none; throws when it cannot be read or was altered. */
  load():Uint8Array|null
  save(data:Uint8Array):void
  clear():void
}

/** Small named documents in the data folder (preferences, connections, markers). Names are plain file names. */
export interface DocumentStore{
  /** UTF-8 text, or null when absent. */
  read(name:string):string|null
  /** Atomically replaces the document; owner-only. */
  write(name:string,text:string):void
  /** Creates the document; throws if it already exists. */
  create(name:string,text:string):void
  exists(name:string):boolean
  remove(name:string):void
}

export type SandboxFailure='timeout'|'cancelled'|'internal-failure'
/**
 * Runs one display regex batch (regex-transform.ts) away from the host thread. The payload is a JSON Work
 * batch; the result is the raw JSON reply text, which the host validates. Implementations must stop the
 * work when the deadline (a performance.now() time) passes or the signal aborts, refuse replies over
 * maxReplyBytes, give the batch no network, files or host state, and settle only once the work has stopped.
 */
export interface RegexSandbox{
  run(payload:string,options:{deadline:number;maxReplyBytes:number;signal?:AbortSignal|undefined}):Promise<{text:string}|SandboxFailure>
}
