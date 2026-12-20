import { ensure } from '@tavern/core'

/** Local backends (KoboldCpp, Ollama, LM Studio, llama.cpp) the owner points at on this computer. */
const loopbackBase=/^http:\/\/(?:localhost|127\.0\.0\.1|\[::1\])(?::[1-9]\d{0,4})?(?:\/[a-zA-Z0-9_.-]+)*$/
export function isLoopbackBase(base:string){
  if(!loopbackBase.test(base))return false
  const port=Number(new URL(base).port||80)
  return port>0&&port<=65535
}

export function destination(base:string) {
  if(isLoopbackBase(base))return new URL(base)
  // Require a canonical ASCII origin and simple path. No URL rewriting after approval.
  ensure(/^https:\/\/(?:[a-z0-9][a-z0-9-]{0,61}[a-z0-9]?\.)+[a-z]{2,24}(?:\/[a-zA-Z0-9_-]+)*$/.test(base),'destination')
  const url=new URL(base)
  ensure(url.origin+(url.pathname==='/'?'':url.pathname)===base &&
    !/(?:\.local|\.localhost|\.internal|\.home|\.lan)$/.test(url.hostname) &&
    !/\/(?:models|completions)$/.test(url.pathname),'destination')
  return url
}
const isIPv4=(ip:string)=>/^(?:(?:25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)\.){3}(?:25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)$/.test(ip)
export function publicAddress(addresses:string[]) {
  ensure(addresses.length>0 && addresses.every(ip=>{
    if(!isIPv4(ip)) return false
    const [a,b,c]=ip.split('.').map(Number) as [number,number,number,number]
    return a>0 && a<224 && ![10,127].includes(a) && !(a===100 && b>=64 && b<=127)
      && !(a===169 && b===254) && !(a===172 && b>=16 && b<=31)
      && !(a===192 && (b===168 || (b===0 && [0,2].includes(c)) || (b===88 && c===99)))
      && !(a===198 && (b===18 || b===19 || (b===51 && c===100)))
      && !(a===203 && b===0 && c===113) && ip!=='168.63.129.16'
  }),'destination')
  return addresses[0]!
}
export type Milestone='dnsStart'|'dnsResolved'|'tcpConnected'|'tlsSecure'|'bodyWritten'|'headers'|'firstBodyByte'|'firstSse'|'doneMarker'
export type Observe=(event:Milestone)=>void
type DestinationGrant={base:string;profileId:string;model:string;expires:number}
export type Permit = Readonly<DestinationGrant & {operation:'models'|'test'|'chat';bodyHash?:string;transient?:boolean}>
const writingOperations=['writing-grammar','writing-context-grammar','writing-learning','writing-natural','writing-translation'] as const
export type WritingOperation=typeof writingOperations[number]
export function isWritingOperation(operation:unknown):operation is WritingOperation{
  return writingOperations.some(value=>value===operation)
}
export type GrammarPermit = Readonly<DestinationGrant & {operation:WritingOperation;bodyHash:string;transient?:false}>
export type RequestPath='/models'|'/chat/completions'|'/messages'|'/models?limit=1000'|'/models?pageSize=1000'|
  `/models/${string}:generateContent`|`/models/${string}:streamGenerateContent?alt=sse`
export type HttpRequest={
  /** A destination already checked by destination(). */
  url:URL;path:string;method:'GET'|'POST';headers:Readonly<Record<string,string>>;body?:string
  signal:AbortSignal;observe?:((status:number|null)=>void)|undefined;mark?:Observe|undefined
}
/**
 * Opens one provider request. Implementations (Node on desktop, a native plugin on Android) must:
 * resolve the host and connect only to a public address (publicAddress) unless the base is loopback;
 * verify TLS for the original host name; never follow redirects; never open a socket after `signal` aborts;
 * stream the body as it arrives; and reject with 'dns', 'tls', 'network', 'redirect', 'empty' or 'interrupted'.
 * `mark('dnsResolved')` runs after resolution and before any connection: if it throws, nothing is sent.
 */
export interface HttpTransport{request(request:HttpRequest):Promise<Response>}

const bearer=(key:string|null):Record<string,string>=>key===null?{}:{Authorization:'Bearer '+key}
/** Native protocols pass their own authentication headers; the default is an OpenAI-style bearer key. */
export async function remoteRequest(transport:HttpTransport,base:string,path:RequestPath,key:string|null,signal:AbortSignal,body?:object,
  observe?:(status:number|null)=>void,mark?:Observe,auth=bearer(key)) {
  const url=destination(base)
  signal.throwIfAborted()
  return transport.request({url,path,method:body?'POST':'GET',signal,observe,mark,
    headers:{...auth,'Content-Type':'application/json','Accept-Encoding':'identity'},
    ...(body?{body:JSON.stringify(body)}:{})})
}
