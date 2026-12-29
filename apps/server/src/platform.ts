import type {Connection,FileSource} from '@tavern/contracts'
import type {SqlDatabase} from '@tavern/database'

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
  /**
   * The saved grant, or null when none. Rejects with 'grant-timeout' when the system was too slow, and otherwise when it
   * cannot be read or was altered.
   */
  load():Promise<Uint8Array|null>
  /**
   * Returns at once and writes later; only the newest one is kept. The earlier grant is gone right away, so that a crash
   * in between forgets a grant and never brings back one with more left.
   */
  save(data:Uint8Array):void
  /** Gone when it returns. A write that is still under way does not bring it back. */
  clear():void
  /** When nothing is being written any more. Never rejects. */
  settled():Promise<void>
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

export type ImageFormat='png'|'jpeg'|'webp'
/** Image decoding and encoding: sharp on desktop, Canvas/ImageDecoder in the Android WebView. */
export interface ImageCodec{
  /**
   * Decodes one still image whose signature already matched `format`, and re-encodes it as WebP.
   * It must refuse a different real format or a malformed image ('invalid-image'), either side over
   * maxInputDimension before decoding the pixels ('asset-dimensions'), and more than one frame ('animated-image');
   * apply the EXIF orientation; and fit the result inside maxDimension without enlarging it.
   */
  normalize(input:Uint8Array,options:{format:ImageFormat;maxInputDimension:number;maxDimension:number}):Promise<Uint8Array>
  /** Encodes a stored WebP asset, or a plain square placeholder, as PNG for card export. */
  png(input:Uint8Array|{size:number;background:string}):Promise<Uint8Array>
}

/**
 * Derived SQLite index files (memory catalog, shadow memory) in the data folder. Names are plain file names.
 * Opened connections must report SQLite failures as Errors with a numeric `errcode` (the SQLite result code),
 * as node:sqlite does, so callers can tell a damaged index (rebuilt) from other failures.
 */
export interface IndexFiles{
  /** Whether the index exists and its total size with -journal/-wal/-shm. Throws `unsafe` when any of them is not a regular, single-link file. */
  stat(name:string,unsafe:string):{exists:boolean;bytes:number}
  /** Opens the index, creating it when absent, with foreign keys enforced. */
  open(name:string):SqlDatabase
  /** Deletes the index and its sidecar files; absent files are ignored. */
  remove(name:string):void
}

/**
 * Content-addressed character images. Ids are already validated 64-hex SHA-256 names; the host checks
 * every read against its id. Implementations must refuse ('unsafe-asset-path') anything but a regular,
 * single-link file in a real folder, and store new assets atomically.
 */
export interface AssetFiles{
  /** Size in bytes, or null when absent. */
  size(id:string):number|null
  read(id:string):Uint8Array
  /** Stores the bytes when the id is absent; returns whether it created them. */
  create(id:string,bytes:Uint8Array):boolean
  remove(id:string):void
}

/** A folder where the app keeps copies of the library. Failures throw; nothing is overwritten. */
export interface BackupFolder{
  /** Where copies go until the owner picks another place. */
  readonly usual:string
  /** Set when the usual place is inside the app: copies move from there to the folder the owner picks. */
  readonly inside?:boolean
  /** What the owner calls a picked folder. Only where the system has a screen to pick one. */
  name?(folder:string):string
  /** Creates the folder when absent and proves it can be written. Returns its normal form. */
  check(folder:string):string|Promise<string>
  /** The owner now uses this folder; access to others can be given back. */
  settled?(folder:string):void|Promise<void>
  list(folder:string):BackupFile[]|Promise<BackupFile[]>
  /** Writes under a temporary name and gives the file its name only after `check` accepted what was written. */
  write(folder:string,name:string,file:Blob,check:(written:Blob|FileSource)=>Promise<void>):Promise<void>
  open(folder:string,name:string):Promise<Blob|FileSource>
  remove(folder:string,name:string):void|Promise<void>
}
export type BackupFile={name:string;bytes:number}
