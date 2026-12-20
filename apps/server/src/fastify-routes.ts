import type {FastifyInstance,FastifyReply,FastifyRequest} from 'fastify'
import {ensure} from '@tavern/core'
import {readJson} from '@tavern/compatibility'
import {BinaryReply,StatusReply,type Route,type Routes,type Session} from './host-routes.ts'

// Desktop adapter: mounts host-neutral routes on the local Fastify server under the /api scope.
export async function mountRoutes<S extends Session>(api:FastifyInstance,routes:Routes<S>,session:(req:FastifyRequest)=>S){
  const bounded=routes.list.filter(route=>route.options.boundedJson)
  for(const route of routes.list)if(!route.options.boundedJson)mount(api,route,session)
  if(!bounded.length)return
  // Bounded JSON routes replace the host parser with the compatibility reader in their own scope.
  const limit=Math.max(...bounded.map(route=>route.options.bodyLimit??0))
  await api.register(async scope=>{
    scope.removeContentTypeParser('application/json')
    scope.addContentTypeParser('application/json',{parseAs:'buffer',bodyLimit:limit},(_req,bytes,done)=>{
      if(!Buffer.isBuffer(bytes))return done(Error('invalid-request'))
      let body
      try{body=readJson(bytes,limit)}catch{return done(Error('invalid-request'))}
      done(null,body)
    })
    for(const route of bounded)mount(scope,route,session)
  })
}

function mount<S extends Session>(api:FastifyInstance,route:Route<S>,session:(req:FastifyRequest)=>S){
  const handler=async(req:FastifyRequest,res:FastifyReply)=>{
    // Bounded routes accept their exact path only, without a query string.
    if(route.options.boundedJson)ensure(req.url==='/api'+route.path,'invalid-request')
    const controller=new AbortController()
    const cancel=()=>controller.abort()
    res.raw.once('close',cancel)
    if(res.raw.destroyed)cancel()
    try{
      const result=await route.handle({
        session:()=>session(req),body:req.body,query:req.query,
        params:(req.params??{}) as Record<string,string>,signal:controller.signal
      })
      if(result instanceof BinaryReply)
        return res.type(result.type).headers(result.headers).send(Buffer.from(result.body.buffer,result.body.byteOffset,result.body.byteLength))
      if(result instanceof StatusReply)return res.code(result.status).send(result.body)
      return result
    }finally{res.raw.off('close',cancel)}
  }
  const options=route.options.bodyLimit===undefined?{}:{bodyLimit:route.options.bodyLimit}
  if(route.method==='GET')api.get(route.path,handler)
  else api.post(route.path,options,handler)
}
