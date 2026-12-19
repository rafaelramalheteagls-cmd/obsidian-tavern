import type {FastifyInstance,FastifyRequest} from 'fastify'
import type {LorebookStudio} from './lorebooks.ts'

export function lorebookRoutes(api:FastifyInstance,lorebooks:LorebookStudio,session:(req:FastifyRequest)=>{owner:string}){
  const bodyLimit=3*1024*1024
  api.get('/lorebooks',async()=>lorebooks.catalog())
  api.post('/lorebooks/simulate',{bodyLimit:64*1024},async req=>lorebooks.simulate(req.body))
  api.get('/lorebooks/editor',async req=>lorebooks.read(req.query))
  api.post('/lorebooks/save',{bodyLimit},async req=>lorebooks.save(req.body))
  api.post('/lorebooks/revert',async req=>lorebooks.revert(req.body))
  api.post('/lorebooks/archive',async req=>lorebooks.archive(req.body))
  api.post('/lorebooks/import',{bodyLimit},async req=>lorebooks.stage(session(req).owner,req.body))
  api.post('/lorebooks/extract',async req=>lorebooks.extract(session(req).owner,req.body))
  api.post('/lorebooks/confirm',async req=>lorebooks.confirm(session(req).owner,req.body))
  api.post('/lorebooks/export',async req=>lorebooks.export(req.body))
  api.get('/lorebooks/binding',async req=>lorebooks.binding(req.query))
  api.post('/lorebooks/binding',async req=>lorebooks.bind(req.body))
}
