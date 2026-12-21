import {ensure} from '@tavern/core'
import type {EventSink,Route,Routes,Session} from './host-routes.ts'

// In-process dispatcher for hosts without an HTTP server (the Android app):
// matches a method and path against a route table and calls the handler directly.

export type DispatchRequest<S extends Session>={
  method:'GET'|'POST';path:string;session:()=>S;body?:unknown;query?:unknown;signal?:AbortSignal
  /** Opens the event channel for streaming routes. */
  open?:()=>EventSink
}

function match<S extends Session>(route:Route<S>,method:string,path:string){
  if(route.method!==method)return null
  const pattern=route.path.split('/'),actual=path.split('/')
  if(pattern.length!==actual.length)return null
  const params:Record<string,string>={}
  for(const [index,part] of pattern.entries()){
    const value=actual[index]!
    if(part.startsWith(':')){
      if(!value)return null
      params[part.slice(1)]=decodeURIComponent(value)
    }else if(part!==value)return null
  }
  return params
}

/** The route for a method and path (without query), with its path parameters, or null. */
export function findRoute<S extends Session>(routes:Routes<S>|readonly Routes<S>[],method:string,path:string){
  for(const route of (Array.isArray(routes)?routes:[routes]).flatMap(table=>table.list)){
    const params=match(route,method,path)
    if(params)return {route,params}
  }
  return null
}

export async function dispatch<S extends Session>(routes:Routes<S>|readonly Routes<S>[],request:DispatchRequest<S>){
  const found=findRoute(routes,request.method,request.path)
  if(found){
    const {route,params}=found
    if(route.options.binary)ensure(request.body instanceof Uint8Array,'invalid-request')
    const host={session:request.session,body:request.body,query:request.query??{},params,
      signal:request.signal??new AbortController().signal}
    if(route.stream){
      ensure(request.open,'invalid-request')
      return route.stream(host,request.open)
    }
    return route.handle(host)
  }
  throw Error('not-found')
}
