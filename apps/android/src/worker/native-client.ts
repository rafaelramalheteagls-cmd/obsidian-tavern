import type {HostAnswer,HostCall,NativeHttpEvent,NativeMethod} from '../protocol.ts'

/** Native plugin access from the worker: each call is relayed by the page, which owns the Capacitor bridge. */
export interface Native{
  call(method:NativeMethod,args:Record<string,unknown>):Promise<unknown>
  /** Receives the events of one native HTTP request until the returned function is called. */
  listen(id:string,listener:(event:NativeHttpEvent)=>void):()=>void
}

export function nativeRelay(post:(answer:HostAnswer)=>void){
  let next=1
  const waiting=new Map<number,{resolve:(value:unknown)=>void;reject:(error:Error)=>void}>()
  const listeners=new Map<string,(event:NativeHttpEvent)=>void>()
  const native:Native={
    call(method,args){
      const id=next++
      return new Promise((resolve,reject)=>{
        waiting.set(id,{resolve,reject})
        post({kind:'native',id,method,args})
      })
    },
    listen(id,listener){
      listeners.set(id,listener)
      return ()=>{listeners.delete(id)}
    }
  }
  /** Handles a page message meant for the relay; false for anything else. */
  function receive(message:HostCall){
    if(message.kind==='native-reply'){
      const call=waiting.get(message.id)
      waiting.delete(message.id)
      if(message.error!==undefined)call?.reject(Error(message.error))
      else call?.resolve(message.value)
      return true
    }
    if(message.kind==='native-event'){
      listeners.get(message.event.id)?.(message.event)
      return true
    }
    return false
  }
  return {native,receive}
}
