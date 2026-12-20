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
