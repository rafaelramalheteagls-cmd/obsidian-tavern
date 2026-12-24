import {Routes,type Session} from './host-routes.ts'
import type {LorebookStudio} from './lorebooks.ts'

export function lorebookRoutes<S extends Session>(lorebooks:LorebookStudio,routes=new Routes<S>()){
  const bodyLimit=3*1024*1024
  return routes
    .get('/lorebooks',()=>lorebooks.catalog())
    .post('/lorebooks/simulate',{bodyLimit:64*1024},req=>lorebooks.simulate(req.body))
    .get('/lorebooks/editor',req=>lorebooks.read(req.query))
    .post('/lorebooks/save',{bodyLimit},req=>lorebooks.save(req.body))
    .post('/lorebooks/revert',req=>lorebooks.revert(req.body))
    .post('/lorebooks/archive',req=>lorebooks.archive(req.body))
    .post('/lorebooks/import',{bodyLimit},req=>lorebooks.stage(req.session().owner,req.body))
    .post('/lorebooks/extract',req=>lorebooks.extract(req.session().owner,req.body))
    .post('/lorebooks/confirm',req=>lorebooks.confirm(req.session().owner,req.body))
    .post('/lorebooks/export',req=>lorebooks.export(req.body))
    .get('/lorebooks/choices',req=>lorebooks.choices(req.query))
    .post('/lorebooks/choices',req=>lorebooks.use(req.body))
    .get('/lorebooks/binding',req=>lorebooks.binding(req.query))
    .post('/lorebooks/binding',req=>lorebooks.bind(req.body))
}
