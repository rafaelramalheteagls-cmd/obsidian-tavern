import {publicAddress,type HttpTransport} from '@tavern/provider-gateway'
import type {NativeHttpEvent} from '../protocol.ts'
import type {Native} from './native-client.ts'

const decode=(base64:string)=>Uint8Array.from(atob(base64),c=>c.charCodeAt(0))

/**
 * Android provider transport over the native plugin. The worker resolves the host natively, picks a public
 * IPv4 address with the shared publicAddress() rule, and the plugin connects only to that address with TLS
 * verified for the original host name. No redirects; the body streams in as the plugin reads it.
 * Local backends (http loopback) do not exist on the phone and are refused.
 */
export function nativeTransport(native:Native,newId:()=>string=()=>crypto.randomUUID()):HttpTransport{
  return {
    async request({url,path,method,headers,body,signal,observe,mark}){
      if(url.protocol!=='https:')throw Error('network')
      signal.throwIfAborted()
      mark?.('dnsStart')
      const addresses=await new Promise<string[]>((resolve,reject)=>{
        const abort=()=>reject(Error('interrupted'))
        signal.addEventListener('abort',abort,{once:true})
        native.call('resolve',{host:url.hostname}).then(value=>resolve((value as {addresses:string[]}).addresses),()=>reject(Error('dns')))
          .finally(()=>signal.removeEventListener('abort',abort))
      })
      mark?.('dnsResolved')
      const address=publicAddress(addresses)
      signal.throwIfAborted()
      const id=newId()
      observe?.(null)
      return new Promise<Response>((resolve,reject)=>{
        let stream:ReadableStreamDefaultController<Uint8Array>|undefined,settled=false,done=false,first=true
        const stop=(error:Error)=>{
          if(done)return
          done=true
          unlisten()
          signal.removeEventListener('abort',abort)
          if(!settled){settled=true;reject(error)}
          else try{stream?.error(error)}catch{/* already closed */}
        }
        const abort=()=>{
          void native.call('cancel',{id}).catch(()=>{})
          stop(Error('interrupted'))
        }
        const unlisten=native.listen(id,(event:NativeHttpEvent)=>{
          if(done)return
          if(event.kind==='head'){
            observe?.(event.status)
            mark?.('headers')
            if(event.status>=300&&event.status<400)return stop(Error('redirect'))
            if(event.status===204||event.status===205)return stop(Error('empty'))
            settled=true
            const responseHeaders=new Headers()
            if(event.retryAfter)responseHeaders.set('Retry-After',event.retryAfter)
            resolve(new Response(new ReadableStream<Uint8Array>({
              start:controller=>{stream=controller},
              cancel:()=>{if(!done){done=true;unlisten();signal.removeEventListener('abort',abort);void native.call('cancel',{id}).catch(()=>{})}}
            }),{status:event.status,headers:responseHeaders}))
          }else if(event.kind==='chunk'){
            if(first){first=false;mark?.('firstBodyByte')}
            stream?.enqueue(decode(event.data))
          }else if(event.kind==='end'){
            done=true
            unlisten()
            signal.removeEventListener('abort',abort)
            stream?.close()
          }else stop(Error(event.code==='tls'||event.code==='dns'||event.code==='interrupted'?event.code:'network'))
        })
        signal.addEventListener('abort',abort,{once:true})
        native.call('request',{id,host:url.hostname,address,path:(url.pathname==='/'?'':url.pathname)+path,method,headers:{...headers},
          ...(body===undefined?{}:{body})}).catch(()=>stop(Error('network')))
      })
    }
  }
}
