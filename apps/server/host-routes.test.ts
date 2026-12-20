import {afterEach,describe,expect,it} from 'vitest'
import Fastify,{type FastifyInstance} from 'fastify'
import {ensure} from '@tavern/core'
import {BinaryReply,Routes,StatusReply,bytes,type EventSink} from './src/host-routes.ts'
import {mountRoutes} from './src/fastify-routes.ts'
import {dispatch} from './src/host-dispatch.ts'
import {errorReply} from './src/http-errors.ts'

type S={owner:string;expires:number}
const owner:S={owner:'owner-a',expires:Number.MAX_SAFE_INTEGER}

type Seen={signal?:AbortSignal;aborted?:boolean}
function table(seen:Seen={}){
  return new Routes<S>()
    .get('/items/:id',req=>({id:req.params.id,query:req.query,owner:req.session().owner}))
    .post('/items',req=>({saved:req.body}))
    .post('/upload',{binary:true,bodyLimit:16},req=>({size:bytes(req.body).length}))
    .get('/image',()=>new BinaryReply('image/webp',new Uint8Array([1,2,3]),{'content-disposition':'attachment; filename="a.webp"'}))
    .post('/conflict',()=>new StatusReply(409,{code:'duplicate'}))
    .post('/strict',{boundedJson:true,bodyLimit:64},req=>({strict:req.body}))
    .post('/slow',async req=>{
      seen.signal=req.signal
      return {aborted:req.signal.aborted}
    })
    .stream('/events',async(req,open)=>{
      const body=req.body as {n:number;conflict?:boolean;hold?:boolean}
      if(body.conflict)return new StatusReply(409,{code:'duplicate'})
      const sink=open()
      for(let i=0;i<body.n;i++)await sink.write({type:'text',i},req.signal)
      if(body.hold){
        await new Promise(resolve=>req.signal.addEventListener('abort',resolve,{once:true}))
        seen.aborted=true
        sink.end()
        return
      }
      sink.end({type:'end'})
      seen.aborted=req.signal.aborted
    })
}
function memorySink(){
  const events:unknown[]=[]
  let closed=false
  const sink:EventSink={get closed(){return closed},async write(event){events.push(event)},end(event){if(event!==undefined)events.push(event);closed=true}}
  return {sink,events}
}

describe('in-app dispatcher',()=>{
  it('runs handlers without an HTTP server, with path parameters and the session',async()=>{
    const routes=table()
    expect(await dispatch(routes,{method:'GET',path:'/items/a%20b',query:{revision:'1'},session:()=>owner}))
      .toEqual({id:'a b',query:{revision:'1'},owner:'owner-a'})
    expect(await dispatch(routes,{method:'POST',path:'/items',body:{x:1},session:()=>owner})).toEqual({saved:{x:1}})
    expect(await dispatch(routes,{method:'POST',path:'/upload',body:new Uint8Array(5),session:()=>owner})).toEqual({size:5})
    const image=await dispatch(routes,{method:'GET',path:'/image',session:()=>owner})
    expect(image).toBeInstanceOf(BinaryReply)
  })
  it('refuses unknown paths, wrong methods, empty parameters and non-binary uploads',async()=>{
    const routes=table()
    const call=(method:'GET'|'POST',path:string,body?:unknown)=>dispatch(routes,{method,path,body,session:()=>owner})
    await expect(call('GET','/missing')).rejects.toThrow('not-found')
    await expect(call('GET','/items')).rejects.toThrow('not-found')
    await expect(call('GET','/items/')).rejects.toThrow('not-found')
    await expect(call('POST','/items/a')).rejects.toThrow('not-found')
    await expect(call('POST','/upload','text')).rejects.toThrow('invalid-request')
  })
  it('streams events to the in-app channel, or replies before opening it',async()=>{
    const routes=table()
    const {sink,events}=memorySink()
    await dispatch(routes,{method:'POST',path:'/events',body:{n:2},session:()=>owner,open:()=>sink})
    expect(events).toEqual([{type:'text',i:0},{type:'text',i:1},{type:'end'}])
    expect(sink.closed).toBe(true)
    const unused=memorySink()
    const reply=await dispatch(routes,{method:'POST',path:'/events',body:{n:2,conflict:true},session:()=>owner,open:()=>unused.sink})
    expect(reply).toEqual(new StatusReply(409,{code:'duplicate'}))
    expect(unused.events).toEqual([])
    await expect(dispatch(routes,{method:'POST',path:'/events',body:{n:1},session:()=>owner})).rejects.toThrow('invalid-request')
  })
  it('propagates the session check',async()=>{
    const routes=table()
    await expect(dispatch(routes,{method:'GET',path:'/items/a',session:()=>{ensure(false,'unauthorized');return owner}}))
      .rejects.toThrow('unauthorized')
  })
})

describe('Fastify adapter',()=>{
  let server:FastifyInstance
  afterEach(async()=>{await server.close()})
  async function serve(seen:Seen={}){
    server=Fastify({logger:false})
    server.addContentTypeParser('application/octet-stream',{parseAs:'buffer'},(_req,body,done)=>done(null,body))
    server.setErrorHandler((err,_req,res)=>{const {status,body}=errorReply(err);res.code(status).send(body)})
    await server.register(async api=>{await mountRoutes(api,table(seen),()=>owner)},{prefix:'/api'})
    return server
  }
  it('serves JSON, binary and status replies',async()=>{
    await serve()
    expect((await server.inject({method:'GET',url:'/api/items/z?revision=2'})).json()).toEqual({id:'z',query:{revision:'2'},owner:'owner-a'})
    const image=await server.inject({method:'GET',url:'/api/image'})
    expect(image.headers['content-type']).toBe('image/webp')
    expect(image.headers['content-disposition']).toBe('attachment; filename="a.webp"')
    expect([...image.rawPayload]).toEqual([1,2,3])
    const conflict=await server.inject({method:'POST',url:'/api/conflict',payload:{}})
    expect(conflict.statusCode).toBe(409)
    expect(conflict.json()).toEqual({code:'duplicate'})
  })
  it('passes uploads as bytes and enforces body limits',async()=>{
    await serve()
    const upload=(size:number)=>server.inject({method:'POST',url:'/api/upload',headers:{'content-type':'application/octet-stream'},payload:Buffer.alloc(size)})
    expect((await upload(8)).json()).toEqual({size:8})
    expect((await upload(32)).statusCode).toBe(413)
  })
  it('parses bounded JSON with the compatibility reader and refuses a query string',async()=>{
    await serve()
    const strict=(url:string,payload:string)=>server.inject({method:'POST',url,headers:{'content-type':'application/json'},payload})
    expect((await strict('/api/strict','{"a":1}')).json()).toEqual({strict:{a:1}})
    expect((await strict('/api/strict?x=1','{"a":1}')).statusCode).toBe(400)
    expect((await strict('/api/strict','{"a":1,"a":2}')).statusCode).toBe(400)
    expect((await strict('/api/strict','{"a":"'+'x'.repeat(80)+'"}')).statusCode).toBe(413)
    // Other routes keep the host JSON parser.
    expect((await strict('/api/items','{"a":1,"a":2}')).json()).toEqual({saved:{a:2}})
  })
  it('streams NDJSON and keeps the signal open after a normal end',async()=>{
    const seen:Seen={}
    await serve(seen)
    const reply=await server.inject({method:'POST',url:'/api/events',payload:{n:3}})
    expect(reply.headers['content-type']).toBe('application/x-ndjson')
    expect(reply.body.trim().split('\n').map(line=>JSON.parse(line)))
      .toEqual([{type:'text',i:0},{type:'text',i:1},{type:'text',i:2},{type:'end'}])
    expect(seen.aborted).toBe(false)
    const conflict=await server.inject({method:'POST',url:'/api/events',payload:{n:3,conflict:true}})
    expect(conflict.statusCode).toBe(409)
    expect(conflict.json()).toEqual({code:'duplicate'})
  })
  it('aborts a stream when the caller disconnects mid-stream',async()=>{
    const seen:Seen={}
    await serve(seen)
    const origin=await server.listen({host:'127.0.0.1',port:0})
    const controller=new AbortController()
    const response=await fetch(origin+'/api/events',{method:'POST',headers:{'content-type':'application/json'},
      body:JSON.stringify({n:1,hold:true}),signal:controller.signal})
    const reader=response.body!.getReader()
    expect(new TextDecoder().decode((await reader.read()).value)).toBe('{"type":"text","i":0}\n')
    controller.abort()
    await expect.poll(()=>seen.aborted).toBe(true)
  })
  it('gives handlers a signal that stays open for a live request',async()=>{
    const seen:{signal?:AbortSignal}={}
    await serve(seen)
    expect((await server.inject({method:'POST',url:'/api/slow',payload:{}})).json()).toEqual({aborted:false})
    expect(seen.signal).toBeInstanceOf(AbortSignal)
  })
})
