import type {FastifyInstance,FastifyRequest} from 'fastify'
import {ensure} from '@tavern/core'
import {readJson} from '@tavern/compatibility'
import {type EngineManager,engineBodyLimit,presetFileLimit} from './engine.ts'
import type {RegexConsent} from './regex-consent.ts'
import type {LocalDisplay} from './local-display.ts'

type Owner={owner:string;expires:number;regex:RegexConsent;display:LocalDisplay}

export async function engineRoutes(api:FastifyInstance,engine:EngineManager,session:(req:FastifyRequest)=>Owner){
  api.get('/engine',async()=>engine.list())
  api.get('/engine/editor',async req=>engine.read(req.query))
  api.get('/engine/regex',async req=>engine.inspectRegex(req.query))
  api.post('/engine/regex',{bodyLimit:engineBodyLimit},async req=>engine.saveRegex(req.body))
  await api.register(async simulation=>{
    const bodyLimit=104*1024
    simulation.removeContentTypeParser('application/json')
    simulation.addContentTypeParser('application/json',{parseAs:'buffer',bodyLimit},(_req,bytes,done)=>{
      if(!Buffer.isBuffer(bytes))return done(Error('invalid-request'))
      let body
      try{body=readJson(bytes,bodyLimit)}catch{return done(Error('invalid-request'))}
      done(null,body)
    })
    simulation.post('/engine/regex/consent',{bodyLimit:4096},async req=>{
      ensure(req.url==='/api/engine/regex/consent','invalid-request')
      return session(req).regex.request(req.body)
    })
    simulation.post('/engine/regex/display',{bodyLimit:4096},async(req,res)=>{
      ensure(req.url==='/api/engine/regex/display','invalid-request')
      const owner=session(req)
      const controller=new AbortController()
      const cancel=()=>controller.abort()
      const expiry=setTimeout(cancel,Math.max(0,owner.expires-Date.now()))
      res.raw.once('close',cancel)
      if(res.raw.destroyed)cancel()
      try{
        const result=await owner.display.request(req.body,controller.signal,()=>session(req)===owner)
        return 'granted' in result?{...result,expires:owner.expires}:result
      }finally{
        clearTimeout(expiry)
        res.raw.off('close',cancel)
      }
    })
    simulation.post('/engine/regex/simulate',{bodyLimit},async(req,res)=>{
      ensure(req.url==='/api/engine/regex/simulate','invalid-request')
      const controller=new AbortController()
      const cancel=()=>controller.abort()
      res.raw.once('close',cancel)
      if(res.raw.destroyed)cancel()
      try{return await engine.simulateRegex(req.body,controller.signal)}
      finally{res.raw.off('close',cancel)}
    })
  })
  api.get('/engine/bindings',async()=>engine.bindings())
  api.post('/engine/create',async req=>engine.create(req.body))
  api.post('/engine/save',{bodyLimit:engineBodyLimit},async req=>engine.save(req.body))
  api.post('/engine/duplicate',async req=>engine.duplicate(req.body))
  api.post('/engine/archive',async req=>engine.archive(req.body))
  api.post('/engine/restore',async req=>engine.restore(req.body))
  api.post('/engine/import',{bodyLimit:presetFileLimit},async req=>engine.stage(session(req).owner,req.body as Buffer))
  api.post('/engine/confirm',async req=>engine.confirm(session(req).owner,req.body))
  api.post('/engine/bind',async req=>engine.bind(req.body))
  api.post('/engine/preview',{bodyLimit:engineBodyLimit},async req=>engine.preview(req.body))
}
