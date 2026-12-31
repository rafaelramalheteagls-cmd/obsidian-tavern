import {Routes,bytes,type Session} from './host-routes.ts'
import {type EngineManager,engineBodyLimit,presetFileLimit,presetMigrationLimit} from './engine.ts'
import type {RegexConsent} from './regex-consent.ts'
import type {LocalDisplay} from './local-display.ts'

type Owner=Session&{regex:RegexConsent;display:LocalDisplay}

/** The phone session never ends, but a display decision always carries a time to ask again. */
const decisionMs=12*3600000

export function engineRoutes<S extends Owner>(engine:EngineManager,routes=new Routes<S>()){
  return routes
    .get('/engine',()=>engine.list())
    .get('/engine/editor',req=>engine.read(req.query))
    .get('/engine/regex',req=>engine.inspectRegex(req.query))
    .post('/engine/regex',{bodyLimit:engineBodyLimit},req=>engine.saveRegex(req.body))
    .post('/engine/regex/consent',{bodyLimit:4096,boundedJson:true},req=>req.session().regex.request(req.body))
    .post('/engine/regex/display',{bodyLimit:4096,boundedJson:true},async req=>{
      const owner=req.session()
      const controller=new AbortController()
      const cancel=()=>controller.abort()
      const now=Date.now(),expires=Math.min(owner.expires,now+decisionMs)
      const expiry=setTimeout(cancel,Math.max(0,expires-now))
      req.signal.addEventListener('abort',cancel,{once:true})
      if(req.signal.aborted)cancel()
      try{
        const result=await owner.display.request(req.body,controller.signal,()=>req.session()===owner)
        return 'granted' in result?{...result,expires}:result
      }finally{
        clearTimeout(expiry)
        req.signal.removeEventListener('abort',cancel)
      }
    })
    .post('/engine/regex/simulate',{bodyLimit:104*1024,boundedJson:true},req=>engine.simulateRegex(req.body,req.signal))
    .get('/engine/bindings',()=>engine.bindings())
    .post('/engine/create',req=>engine.create(req.body))
    .post('/engine/save',{bodyLimit:engineBodyLimit},req=>engine.save(req.body))
    .post('/engine/adjust',{bodyLimit:engineBodyLimit},req=>engine.adjust(req.body))
    .post('/engine/keep',req=>engine.keep(req.body))
    .post('/engine/duplicate',req=>engine.duplicate(req.body))
    .post('/engine/archive',req=>engine.archive(req.body))
    .post('/engine/restore',req=>engine.restore(req.body))
    .post('/engine/import',{bodyLimit:presetFileLimit,binary:true},req=>engine.stage(req.session().owner,bytes(req.body)))
    .post('/engine/import/sillytavern',{bodyLimit:presetMigrationLimit},req=>engine.importSillyTavern(req.body))
    .post('/engine/confirm',req=>engine.confirm(req.session().owner,req.body))
    .post('/engine/bind',req=>engine.bind(req.body))
    .post('/engine/preview',{bodyLimit:engineBodyLimit},req=>engine.preview(req.body))
}
