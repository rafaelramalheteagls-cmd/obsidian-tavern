import { ensure } from '@tavern/core'
import { isIPv4 } from 'node:net'
import { lookup } from 'node:dns/promises'
import { request } from 'node:https'
import { request as plainRequest } from 'node:http'

/** Local backends (KoboldCpp, Ollama, LM Studio, llama.cpp) the owner points at on this computer. */
const loopbackBase=/^http:\/\/(?:localhost|127\.0\.0\.1|\[::1\])(?::[1-9]\d{0,4})?(?:\/[a-zA-Z0-9_.-]+)*$/
export function isLoopbackBase(base:string){
  if(!loopbackBase.test(base))return false
  const port=Number(new URL(base).port||80)
  return port>0&&port<=65535
}
import { Readable } from 'node:stream'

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
const bearer=(key:string|null):Record<string,string>=>key===null?{}:{Authorization:'Bearer '+key}
/** Native protocols pass their own authentication headers; the default is an OpenAI-style bearer key. */
export async function remoteRequest(base:string,path:RequestPath,key:string|null,signal:AbortSignal,body?:object,observe?:(status:number|null)=>void,mark?:Observe,auth=bearer(key)) {
  const url=destination(base)
  signal.throwIfAborted()
  if(url.protocol==='http:')return loopbackRequest(url,path,auth,signal,body,observe,mark)
  mark?.('dnsStart')
  // DNS itself may outlive cancellation. Never open a socket after the deadline.
  const addresses=await new Promise<Awaited<ReturnType<typeof lookup>>[]>((resolve,reject)=>{
    const abort=()=>reject(Error('interrupted'))
    signal.addEventListener('abort',abort,{once:true})
    lookup(url.hostname,{all:true,family:4}).then(resolve,()=>reject(Error('dns')))
      .finally(()=>signal.removeEventListener('abort',abort))
  })
  mark?.('dnsResolved')
  const ip=publicAddress(addresses.map(a=>a.address))
  signal.throwIfAborted()
  return new Promise<Response>((resolve,reject)=>{
    observe?.(null)
    const req=request({hostname:ip,port:443,servername:url.hostname,agent:false,rejectUnauthorized:true,
      path:(url.pathname==='/'?'':url.pathname)+path,method:body?'POST':'GET',signal,
      headers:{host:url.hostname,...auth,'Content-Type':'application/json','Accept-Encoding':'identity'}},res=>{
        const status=res.statusCode??500
        observe?.(status)
        mark?.('headers')
        if(status>=300 && status<400){res.destroy();reject(Error('redirect'));return}
        const headers=new Headers()
        if(res.headers['retry-after']) headers.set('Retry-After',String(res.headers['retry-after']))
        if(status===204||status===205){res.destroy();reject(Error('empty'));return}
        const stream=Readable.toWeb(res) as ReadableStream<Uint8Array>
        if(mark) res.once('data',()=>mark('firstBodyByte'))
        resolve(new Response(stream,{status,headers}))
      })
    if(mark) {
      req.once('socket',socket=>{
        socket.once('connect',()=>mark('tcpConnected'))
        socket.once('secureConnect',()=>mark('tlsSecure'))
      })
      req.once('finish',()=>mark('bodyWritten'))
    }
    req.on('error',(err:NodeJS.ErrnoException)=>{
      const tls=/^(ERR_TLS_|ERR_SSL_|CERT_|DEPTH_|UNABLE_TO_|SELF_SIGNED_)/.test(err?.code??'')
      reject(Error(tls?'tls':'network'))
    })
    req.end(body?JSON.stringify(body):undefined)
  })
}

function loopbackRequest(url:URL,path:string,auth:Record<string,string>,signal:AbortSignal,body?:object,observe?:(status:number|null)=>void,mark?:Observe){
  return new Promise<Response>((resolve,reject)=>{
    observe?.(null)
    mark?.('dnsResolved')
    const hostname=url.hostname==='[::1]'?'::1':url.hostname==='localhost'?'127.0.0.1':url.hostname
    const req=plainRequest({hostname,port:Number(url.port||80),agent:false,signal,
      path:(url.pathname==='/'?'':url.pathname)+path,method:body?'POST':'GET',
      headers:{...auth,'Content-Type':'application/json','Accept-Encoding':'identity'}},res=>{
        const status=res.statusCode??500
        observe?.(status)
        mark?.('headers')
        if(status>=300&&status<400){res.destroy();reject(Error('redirect'));return}
        if(status===204||status===205){res.destroy();reject(Error('empty'));return}
        const headers=new Headers()
        if(res.headers['retry-after'])headers.set('Retry-After',String(res.headers['retry-after']))
        if(mark)res.once('data',()=>mark('firstBodyByte'))
        resolve(new Response(Readable.toWeb(res) as ReadableStream<Uint8Array>,{status,headers}))
      })
    req.once('socket',socket=>socket.once('connect',()=>mark?.('tcpConnected')))
    req.on('error',()=>reject(Error('network')))
    req.end(body?JSON.stringify(body):undefined)
  })
}
