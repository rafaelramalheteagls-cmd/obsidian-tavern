// The synchronous SQLite surface the repository needs. The desktop node:sqlite connection satisfies it;
// the Android host wraps the WASM SQLite build (OPFS, in a worker) behind the same calls.
export type SqlValue=null|number|bigint|string|Uint8Array
export type SqlRow=Record<string,SqlValue>
export interface SqlStatement{
  run(...params:SqlValue[]):{changes:number|bigint}
  get(...params:SqlValue[]):SqlRow|undefined
  all(...params:SqlValue[]):SqlRow[]
  /** Steps through the rows one at a time, so a caller can stop early without reading them all. */
  iterate(...params:SqlValue[]):Iterable<SqlRow>
}
/**
 * One open connection. Statements run synchronously and in order; `exec` runs one or more statements
 * without results. Implementations must honor BEGIN / BEGIN IMMEDIATE / COMMIT / ROLLBACK as SQLite does,
 * enforce foreign keys, and make a committed transaction durable before `exec('COMMIT')` returns.
 */
export interface SqlDatabase{
  exec(sql:string):void
  prepare(sql:string):SqlStatement
  close():void
}
