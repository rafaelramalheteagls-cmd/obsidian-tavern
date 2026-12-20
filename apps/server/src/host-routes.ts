// Host-neutral routes: handlers see a plain request and return JSON or a binary reply.
// The desktop host mounts them on Fastify (fastify-routes.ts); an in-app dispatcher can call them directly.

export type Session={owner:string;expires:number}

export type HostRequest<S extends Session=Session>={
  /** The paired owner session; throws 'unauthorized' when absent or expired. */
  session:()=>S
  body:unknown
  query:unknown
  params:Readonly<Record<string,string>>
  /** Aborted when the caller goes away (closed connection, cancelled view). */
  signal:AbortSignal
}

/** A non-JSON reply, such as an image or a downloaded card. */
export class BinaryReply{
  constructor(readonly type:string,readonly body:Uint8Array,readonly headers:Readonly<Record<string,string>>={}){}
}
/** A JSON reply with a status other than 200. */
export class StatusReply{
  constructor(readonly status:number,readonly body:unknown){}
}

export type RouteOptions={
  /** Largest accepted request body in bytes; the host default applies when omitted. */
  bodyLimit?:number
  /** The body is raw bytes (uploads) instead of JSON. */
  binary?:boolean
  /** Parse JSON with the bounded compatibility reader instead of the host parser. */
  boundedJson?:boolean
}

/** One-way event channel for a streaming reply (NDJSON on desktop, an in-app listener on Android). */
export interface EventSink{
  /** Sends one event and resolves once the receiver can take more; rejects when `signal` aborts or the receiver stalls. */
  write(event:unknown,signal:AbortSignal):Promise<void>
  /** Sends an optional final event and closes the channel. */
  end(event?:unknown):void
  /** True once the channel is ended or the receiver went away. */
  readonly closed:boolean
}

export type Handler<S extends Session>=(req:HostRequest<S>)=>unknown
/** Checks first (may throw or return a StatusReply), then calls `open` to start streaming events. */
export type StreamHandler<S extends Session>=(req:HostRequest<S>,open:()=>EventSink)=>Promise<unknown>
export type Route<S extends Session=Session>={method:'GET'|'POST';path:string;options:RouteOptions;handle:Handler<S>;stream?:StreamHandler<S>}

export class Routes<S extends Session=Session>{
  readonly list:Route<S>[]=[]
  get(path:string,handle:Handler<S>){
    this.list.push({method:'GET',path,options:{},handle})
    return this
  }
  post(path:string,handle:Handler<S>):this
  post(path:string,options:RouteOptions,handle:Handler<S>):this
  post(path:string,a:RouteOptions|Handler<S>,b?:Handler<S>){
    const [options,handle]=typeof a==='function'?[{},a]:[a,b!]
    this.list.push({method:'POST',path,options,handle})
    return this
  }
  /** A POST route whose reply is a stream of events. */
  stream(path:string,stream:StreamHandler<S>){
    this.list.push({method:'POST',path,options:{},stream,handle:()=>{throw Error('stream-route')}})
    return this
  }
}

/** Uploaded bytes from a binary route. */
export function bytes(body:unknown):Uint8Array{
  if(!(body instanceof Uint8Array))throw Error('invalid-request')
  return body
}
