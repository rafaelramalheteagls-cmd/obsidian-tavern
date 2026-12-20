import type {FastifyInstance,FastifyReply,FastifyRequest} from 'fastify'
import {once} from 'node:events'
import {ensure} from '@tavern/core'
import {readJson} from '@tavern/compatibility'
import {BinaryReply,StatusReply,type EventSink,type Route,type Routes,type Session} from './host-routes.ts'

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
    // Only a caller that leaves before the reply ends cancels the work.
    const cancel=()=>{if(!res.raw.writableEnded)controller.abort()}
    res.raw.once('close',cancel)
    if(res.raw.destroyed)cancel()
    try{
      const request={
        session:()=>session(req),body:req.body,query:req.query,
        params:(req.params??{}) as Record<string,string>,signal:controller.signal
      }
      const result=route.stream?await route.stream(request,()=>ndjson(res)):await route.handle(request)
      if(route.stream&&res.sent)return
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

/** Takes over the raw response and writes one JSON event per line, waiting for drain with a 5 s stall limit. */
function ndjson(res:FastifyReply):EventSink{
  res.hijack()
  res.raw.writeHead(200,{'Content-Type':'application/x-ndjson','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'})
  res.raw.flushHeaders()
  const raw=res.raw
  return {
    get closed(){return raw.destroyed||raw.writableEnded},
    async write(event,signal){
      signal.throwIfAborted()
      if(raw.destroyed||raw.writableEnded)return
      if(raw.write(JSON.stringify(event)+'\n'))return
      const deadline=AbortSignal.timeout(5000)
      try{
        await once(raw,'drain',{signal:AbortSignal.any([signal,deadline])})
      }catch(error){
        if(deadline.aborted&&!signal.aborted)raw.destroy()
        throw error
      }
    },
    end(event){
      if(raw.destroyed||raw.writableEnded)return
      if(event===undefined)raw.end()
      else raw.end(JSON.stringify(event)+'\n')
    }
  }
}
