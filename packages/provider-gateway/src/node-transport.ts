import { lookup } from 'node:dns/promises'
import { request } from 'node:https'
import { request as plainRequest } from 'node:http'
import { Readable } from 'node:stream'
import { publicAddress,type HttpRequest,type HttpTransport,type Observe } from './destination.ts'

/** Desktop transport: Node HTTPS pinned to a resolved public IPv4 address, or plain HTTP for loopback bases. */
export const nodeTransport:HttpTransport={
  async request({url,path,method,headers,body,signal,observe,mark}){
    if(url.protocol==='http:')return loopbackRequest(url,path,method,headers,signal,body,observe,mark)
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
        path:(url.pathname==='/'?'':url.pathname)+path,method,signal,
        headers:{host:url.hostname,...headers}},res=>{
          const status=res.statusCode??500
          observe?.(status)
          mark?.('headers')
          if(status>=300 && status<400){res.destroy();reject(Error('redirect'));return}
          const responseHeaders=new Headers()
          if(res.headers['retry-after']) responseHeaders.set('Retry-After',String(res.headers['retry-after']))
          if(status===204||status===205){res.destroy();reject(Error('empty'));return}
          const stream=Readable.toWeb(res) as ReadableStream<Uint8Array>
          if(mark) res.once('data',()=>mark('firstBodyByte'))
          resolve(new Response(stream,{status,headers:responseHeaders}))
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
      req.end(body)
    })
  }
}

function loopbackRequest(url:URL,path:string,method:string,headers:Readonly<Record<string,string>>,signal:AbortSignal,body?:string,
  observe?:(status:number|null)=>void,mark?:Observe){
  return new Promise<Response>((resolve,reject)=>{
    observe?.(null)
    mark?.('dnsResolved')
    const hostname=url.hostname==='[::1]'?'::1':url.hostname==='localhost'?'127.0.0.1':url.hostname
    const req=plainRequest({hostname,port:Number(url.port||80),agent:false,signal,
      path:(url.pathname==='/'?'':url.pathname)+path,method,headers:{...headers}},res=>{
        const status=res.statusCode??500
        observe?.(status)
        mark?.('headers')
        if(status>=300&&status<400){res.destroy();reject(Error('redirect'));return}
        if(status===204||status===205){res.destroy();reject(Error('empty'));return}
        const responseHeaders=new Headers()
        if(res.headers['retry-after'])responseHeaders.set('Retry-After',String(res.headers['retry-after']))
        if(mark)res.once('data',()=>mark('firstBodyByte'))
        resolve(new Response(Readable.toWeb(res) as ReadableStream<Uint8Array>,{status,headers:responseHeaders}))
      })
    req.once('socket',socket=>socket.once('connect',()=>mark?.('tcpConnected')))
    req.on('error',()=>reject(Error('network')))
    req.end(body)
  })
}
