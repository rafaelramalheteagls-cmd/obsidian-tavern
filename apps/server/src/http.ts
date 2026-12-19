import {scriptsOf} from './regex-studio.ts'
import {displayEligible,LocalDisplay} from './local-display.ts'
import {RegexConsent} from './regex-consent.ts'
import {loreSources} from './runtime-lore.ts'
import {LorebookStudio} from './lorebooks.ts'
import Fastify, { type FastifyRequest, type FastifyReply } from 'fastify'
import staticFiles from '@fastify/static'
import { randomBytes } from 'node:crypto'
import { fileURLToPath } from 'node:url'
import { once } from 'node:events'
import {GrammarService} from './grammar.ts'
import { OwnerAccess } from './access.ts'
import { credentialChange,directRequest,resolveCandidate,action,createChat,id,pair,start,stop,workspaceDefaults,workspacePreferences,inspectComparison,manualMemoryEstimate,memoryShadowRequest,memoryCatalogRequest,
  type AttemptInspection,type ChatItem,type StreamItem,type View,type WorkspacePreferences } from '@tavern/contracts'
import { adoptChronicle,bindingMatches,ensureUnfiled,unfiledCampaign,ensure,matches,guardOf,manualMemoryAt,resolveManualMemory,validManualMemoryText,type Gateway,type Repository } from '@tavern/core'
import {retryableTurn} from '@tavern/chat-engine'
import { retrieve } from '@tavern/memory-engine'
import { existsSync,readFileSync,renameSync,writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { FakeGateway, ProductionGateway } from '@tavern/provider-gateway'
import { recover } from '@tavern/database'
import { Narrative,hash } from './index.ts'
import { generate } from './generation.ts'
import { plan } from './planner.ts'
import {gatewaySettings,profileSettings} from './bound-planner.ts'
import {CompilationBlocked,prepareGeneration,requireDispatchable} from './prepare-generation.ts'

import { LiveReviews } from './live.ts'
import {ChronicleService,historicalSpeakers,manualMemoryView,summarizeSession} from './chronicles.ts'
import {identityNames,projectOpening} from './character-identity.ts'
import {project} from '@tavern/character-engine'
import {historicalOmp,ompSource} from './omp-history.ts'
import {classifyOmpContinuation,missingNexusPlan,nexusEvidence,parseOmp,rewrapNexusContinuity} from '@tavern/core'
import {ompContract,resolvePresetPlan,sameOmpShape} from '@tavern/prompt-engine'
import {CardTransfer} from './card-transfer.ts'
import {readJson} from '@tavern/compatibility'
import {EngineManager,engineErrors,engineBodyLimit,presetFileLimit} from './engine.ts'
import {PersonaService} from './personas.ts'
import {CharacterLibraryService} from './characters.ts'
import {CharacterAssets,assetLimit} from './character-assets.ts'
import {characterAssetId,playCharacter} from '@tavern/contracts'
import { Profiles } from './profiles.ts'
import { deleteCredential,storeCredential } from './vault.ts'
import {ModelLibrary,modelSettings,type LocalTokenizer} from './models.ts'
import {inspectArtifact,type InspectorPlan,type InspectionTarget} from './inspection-artifact.ts'
import {ShadowMemory} from './memory-shadow.ts'
import {MemoryCatalog} from './memory-catalog.ts'
import {activationInspection,compareCompilation,comparisonOptions,InspectorHistory} from './inspector.ts'
const secret = ()=>randomBytes(24).toString('hex')
type Session = { owner:string; csrf:string; expires:number; regex:RegexConsent; display:LocalDisplay }
export async function openLocal(repo:Repository, gateway:Gateway = new FakeGateway(), serveAssets=true, dataRoot?:string, onPaired?:()=>void,
  tokenizers:readonly LocalTokenizer[]=[]) {
  const profiles=dataRoot ? new Profiles(dataRoot) : undefined
  const assets=dataRoot?new CharacterAssets(dataRoot):undefined
  const library=assets?CharacterLibraryService.open(repo,id=>assets.has(id)):null
  const personas=assets?PersonaService.open(repo,id=>assets.has(id)):null
  const usedAsset=(id:string)=>!!(library?.usesAsset(id)||personas?.usesAsset(id)||
    Object.values(repo.read().campaigns).some(campaign=>campaign.cover===id))
  const lorebooks=LorebookStudio.open(repo)
  const cards=assets&&library?new CardTransfer(library,assets,usedAsset,Date.now,lorebooks):null
  const engine=repo.readPresets&&repo.writePresets?new EngineManager(repo):null
  recover(repo)
  const initial=repo.read()
  const workspacePath=dataRoot?join(dataRoot,'workspace-preferences.json'):undefined
  function loadWorkspace(){
    try{return workspacePath?workspacePreferences.parse(JSON.parse(readFileSync(workspacePath,'utf8'))):null}
    catch{return null}
  }
  let workspace=loadWorkspace()
  function saveWorkspace(path:string,value:WorkspacePreferences){
    const temporary=path+'.'+secret()
    writeFileSync(temporary,JSON.stringify(value),{flag:'wx',mode:0o600})
    renameSync(temporary,path)
    workspace=value
    return value
  }
  if(workspacePath&&dataRoot&&!existsSync(workspacePath)&&!existsSync(join(dataRoot,'connections.json'))&&
    !Object.keys(initial.stories).length&&!Object.keys(initial.campaigns).length&&
    !Object.keys(repo.readPresets?.().presets??{}).length&&!Object.keys(repo.readLibrary?.().characters??{}).length&&
    !Object.keys(repo.readPersonas?.().personas??{}).length)
    saveWorkspace(workspacePath,{...workspaceDefaults,autoRepairNexus:true})
  const autoRepair=()=>workspace?.autoRepairNexus===true
  const shadow=dataRoot?new ShadowMemory(repo,dataRoot,()=>workspace?.memoryShadow===true):undefined
  const catalogMemoryEnabled=()=>workspace?.memoryShadow===true&&workspace?.memoryCatalog===true
  const memoryCatalog=dataRoot?new MemoryCatalog(repo,dataRoot,catalogMemoryEnabled):undefined
  const app = new Narrative(repo, Date.now,false,autoRepair)
  const models=dataRoot?new ModelLibrary(dataRoot,app):undefined
  const chronicles=new ChronicleService(app,id=>!!assets?.has(id),id=>!!profiles?.catalog().profiles.some(p=>p.id===id))
  if(Object.values(initial.stories).some(story=>!initial.sessions[story.id]))
    repo.write(state=>{for(const story of Object.values(state.stories))adoptChronicle(state,story)})
  const live=profiles && dataRoot ? new LiveReviews(dataRoot,profiles,app,gateway,Date.now,models,tokenizers) : undefined
  const access=dataRoot && profiles?new OwnerAccess(dataRoot,profiles):undefined
  const server = Fastify({logger:false,bodyLimit:48*1024,requestTimeout:15000})
  server.addContentTypeParser('application/octet-stream',{parseAs:'buffer'},(_req,body,done)=>done(null,body))
  let code = secret()
  const pairUntil = Date.now()+10*60*1000
  function pairing(){
    const regex=new RegexConsent(repo)
    return {regex,display:new LocalDisplay(repo,regex)}
  }
  const sessions = new Map<string,Session>()
  const lastPlans = new Map<string, {branch:string;epoch:number;attempt:string;plan:InspectorPlan&{usage?:NonNullable<AttemptInspection['usage']>}}>()
  const inspectorHistory=new InspectorHistory()
  const diagnostics: Record<string,unknown>[]=[]
  function record(event:Record<string,unknown>) {
    if(!dataRoot)return
    diagnostics.push(event)
    if(diagnostics.length>32) diagnostics.shift()
    try {
      writeFileSync(join(dataRoot,'live-diagnostics.json'),JSON.stringify(diagnostics,null,2),{mode:0o600})
    } catch { /* Local diagnostics must not affect generation. */ }
  }
  const active = new Map<string,{controller:AbortController;owner:string}>()
  let checkingConnection=0
  const grammar=dataRoot&&profiles&&live?new GrammarService(dataRoot,profiles,repo,gateway,
    ()=>!!active.size||live.awaitingApproval||!!checkingConnection,models,tokenizers):undefined
  const session = (req:FastifyRequest) => {
    const token=req.headers.cookie?.match(/(?:^|;\s*)ot=([a-f0-9]{48})(?:;|$)/)?.[1]
    const s=token && sessions.get(token)
    ensure(s && s.expires > Date.now(),'unauthorized')
    return s
  }
  server.setErrorHandler((err,_req,res)=>{
    const message=err instanceof Error ? err.message : ''
    const code=['invalid-lore-input','lore-plan-limit','unknown-lorebook','unknown-lorebook-revision','invalid-lorebook-entry','invalid-lorebook-binding',
      'archived-lorebook','lorebook-file-size','lorebook-library-full','lorebook-stage-full','lorebook-stage-expired',
      'invalid-lorebook-target','lorebook-edit-redacted','lorebook-edit-metadata','no-embedded-lorebook','invalid-lorebook-dialect','compilation-blocked','no-prose','unsupported',...engineErrors,'card-json','card-json-size','card-json-complexity','card-json-key','card-json-duplicate','card-shape','card-lorebook','card-format','card-version','card-file-size','card-png','card-png-crc','card-png-metadata','card-png-duplicate','card-png-missing','card-v2-recovery','card-base64','card-animation','card-stage-full','card-stage-expired','card-target-mismatch','stale','key-conflict','unauthorized','forbidden','unknown-branch','context-overflow','invalid-balance','invalid-text','destination','delete-credential-first','authorization-required','credential-unavailable','credential-storage','model-required','budget-exhausted','operation-not-authorized','timeout','rate-limit','quota','permission','upstream','network','tls','dns','redirect','empty','protocol','unknown-character','unknown-character-revision','character-too-large','archived-character','unknown-collection','collection-name-taken','too-many-collections','asset-size','asset-dimensions','asset-in-use','asset-busy','unknown-asset','unsafe-asset-path','animated-image','invalid-image','persona-description-limit','message-limit','unknown-persona','unknown-persona-revision','archived-persona','campaign-unavailable','campaign-archived','session-busy','invalid-session','invalid-opening','invalid-character-binding','invalid-persona-binding','unknown-profile','invalid-campaign-character','chat-file-size','chat-jsonl','chat-size','chat-shape','chat-empty','invalid-import'].includes(message)?message:'invalid-request'
    res.code(typeof err==='object'&&err!==null&&'statusCode' in err&&err.statusCode===413?413:code==='unauthorized'?401:code==='forbidden'?403:['stale','key-conflict'].includes(code)?409:400).send({code,...(err instanceof CompilationBlocked?{inspection:err.inspection}:{})})
  })
  server.addHook('onRequest',async(req,res)=>{
    res.headers({
      'content-security-policy':"default-src 'self'; connect-src 'self'; img-src 'self'; frame-ancestors 'none'; base-uri 'none'; object-src 'none'; form-action 'none'",
      'cache-control':'no-store','x-content-type-options':'nosniff','referrer-policy':'no-referrer',
      'cross-origin-resource-policy':'same-origin'
    })
    const host = '127.0.0.1:'+req.raw.socket.localPort
    const origin = 'http://'+host
    ensure(req.headers.host===host && (!req.headers.origin || req.headers.origin===origin),'forbidden')
    if (req.method==='POST'){
      const type=req.headers['content-type']?.split(';')[0]
      const upload=['/api/character-assets','/api/cards/import/preview','/api/cards/import/recover-v2','/api/engine/import'].includes(req.url)&&type==='application/octet-stream'
      ensure(req.headers.origin===origin&&(type==='application/json'||upload),'forbidden')
    }
  })
  server.post('/api/pair',async(req,res)=>{
    const parsed=pair.parse(req.body)
    ensure(Date.now()<pairUntil && code && code===parsed.code,'unauthorized')
    code=''
    const token=secret()
    access?.pair(hash(token))
    sessions.set(token,{owner:hash(token),csrf:secret(),expires:Date.now()+12*3600000,...pairing()})
    res.header('set-cookie','ot='+token+'; Path=/; HttpOnly; SameSite=Strict; Max-Age=43200')
    onPaired?.()
    return {paired:true}
  })
  await server.register(async api=>{
    api.addHook('onRequest',async req=>{
      const s=session(req)
      if(req.method==='POST') ensure(req.headers['x-csrf']===s.csrf,'forbidden')
    })
    api.addHook('onSend',async req=>{
      if(req.method==='POST')for(const s of sessions.values())s.display.check()
    })
    api.get('/session',async req=>({csrf:session(req).csrf}))
    if(lorebooks){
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
    if(engine){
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
    if(workspacePath){
      api.get('/workspace/preferences',async()=>workspace)
      api.post('/workspace/preferences',async req=>{
        const next=workspacePreferences.parse(req.body)
        // Legacy full-preference writes omit fields they cannot manage.
        if(!next.appearance&&workspace?.appearance)next.appearance=workspace.appearance
        if(!next.writingDictionary&&workspace?.writingDictionary)next.writingDictionary=workspace.writingDictionary
        if(next.memoryShadow===undefined&&workspace?.memoryShadow!==undefined)next.memoryShadow=workspace.memoryShadow
        if(next.memoryCatalog===undefined&&workspace?.memoryCatalog!==undefined)next.memoryCatalog=workspace.memoryCatalog
        const saved=saveWorkspace(workspacePath,next)
        if(saved.memoryShadow!==true)shadow?.close()
        if(!catalogMemoryEnabled())memoryCatalog?.close()
        return saved
      })
    }
    api.post('/renew',async(req,res)=>{
      live?.clear()
      grammar?.close()
      const old=session(req)
      old.display.close()
      const token=secret(), csrf=secret()
      for(const [k,v] of sessions) if(v===old) sessions.delete(k)
      sessions.set(token,{owner:old.owner,csrf,expires:Date.now()+12*3600000,...pairing()})
      res.header('set-cookie','ot='+token+'; Path=/; HttpOnly; SameSite=Strict; Max-Age=43200')
      return {csrf}
    })
    if(grammar){
      api.post('/writing/grammar/review',async req=>grammar.review(session(req),req.body))
      api.post('/writing/grammar/cancel',async req=>grammar.cancel(session(req),req.body))
      api.post('/writing/grammar/confirm',async(req,res)=>{
        const connection=new AbortController()
        const disconnect=()=>connection.abort()
        res.raw.once('close',disconnect)
        try{
          ensure(!res.raw.destroyed,'forbidden')
          return await grammar.confirm(session(req),req.body,connection.signal)
        }finally{res.raw.removeListener('close',disconnect)}
      })
      api.addHook('preHandler',async req=>{
        const path=req.url.split('?')[0]!
        if(req.method!=='POST'||!['/api/live/review','/api/live/models/review','/api/live/models/confirm',
          '/api/connections/test/review','/api/connections/test/confirm','/api/connections','/api/connections/select',
          '/api/connections/credential','/api/generate','/api/live/direct','/api/live/send'].includes(path))return
        ensure(!grammar.busy,'session-busy')
        grammar.invalidate()
      })
    }
    if(profiles && live && access && dataRoot) {
      api.get('/access/status',async req=>access.describe(session(req).owner))
      api.get('/access',async req=>access.status(session(req).owner))
      api.post('/access',async req=>{
        ensure(!active.size,'authorization-required')
        live.clear()
        return access.activate(session(req).owner,req.body)
      })
      api.post('/access/revoke',async req=>{
        const owner=session(req).owner
        access.revoke();live.clear()
        for(const [id,task] of active)if(task.owner===owner){task.controller.abort();app.cancel(owner,id)}
        return {revoked:true}
      })
      api.get('/connections',async()=>profiles.catalog())
      api.post('/connections',async req=>{live.clear();lastPlans.clear();access.revoke('profile-changed');return profiles.save(req.body)})
      api.post('/connections/select',async req=>{live.clear();lastPlans.clear();access.revoke('profile-changed');return profiles.select(id.parse(req.body))})
      api.post('/connections/credential',{bodyLimit:8*1024},async req=>{
        const change=credentialChange.parse(req.body)
        const catalog=profiles.catalog()
        const profile=catalog.profiles.find(item=>item.id===change.profileId)
        ensure(profile&&profile.base===change.base&&profile.provisioned===change.provisioned,'stale')
        ensure(profile.base.startsWith('https:')&&(change.operation==='delete'||profile.auth!=='keyless'),'forbidden')
        if(catalog.selected===profile.id){
          ensure(!active.size,'authorization-required')
          live.clear();lastPlans.clear();access.revoke('credential-changed')
        }
        if(change.operation==='save')storeCredential(dataRoot,profile,change.key)
        else deleteCredential(dataRoot,profile)
        return profiles.catalog()
      })
      api.post('/live/dismiss',async req=>{live.dismiss(session(req).owner,req.body);return {closed:true}})
      api.post('/live/review',async req=>live.review(session(req).owner,req.body))
      api.post('/live/models/review',async req=>live.models(session(req).owner,id.parse(req.body)))
      api.post('/live/models/confirm',async req=>{
        const {gateway}=live.consume(session(req).owner,req.body,'models')
        checkingConnection++
        try{return await gateway.discoverModels(new AbortController().signal)}finally{checkingConnection--}
      })
      api.post('/connections/test/review',async req=>live.test(session(req).owner,id.parse(req.body)))
      api.post('/connections/test/confirm',async req=>{
        const {testConnection}=live.consume(session(req).owner,req.body,'test')
        ensure(testConnection,'authorization-required')
        checkingConnection++
        try{return await testConnection(new AbortController().signal)}finally{checkingConnection--}
      })
      api.post('/connections/models',async req=>{
        ensure(req.body==='demo' && gateway instanceof FakeGateway,'authorization-required')
        return gateway.discoverModels(AbortSignal.timeout(1000))
      })
    }
    if(models){
      api.get('/model-profiles',async()=>models.list())
      api.post('/model-profiles',async req=>models.save(req.body))
      api.post('/model-profiles/bind',async req=>{
        const result=models.bind(req.body)
        live?.clear()
        lastPlans.clear()
        access?.revoke('profile-changed')
        return {configuration:result}
      })
    }
    if(library&&assets){
      api.get('/characters',async()=>library.list())
      api.get<{Params:{id:string};Querystring:{revision?:string}}>('/characters/:id',async req=>
        library.editor(id.parse(req.params.id),req.query.revision===undefined?undefined:id.parse(req.query.revision)))
      api.post('/characters',{bodyLimit:3*1024*1024},async req=>library.save(req.body))
      api.post('/characters/selection',async req=>library.select(req.body))
      api.post('/characters/collections',async req=>library.collection(req.body))
      api.post('/characters/play',async req=>{
        const command=playCharacter.parse(req.body)
        const revision=library.forPlay(command.id)
        return {branch:app.createSession(session(req).owner,{key:command.key,
          title:revision.fields.name,characterRevision:revision.id})}
      })
    }
    if(personas){
      api.get('/personas',async()=>personas.list())
      api.get<{Params:{id:string};Querystring:{revision?:string}}>('/personas/:id',async req=>
        personas.editor(id.parse(req.params.id),req.query.revision===undefined?undefined:id.parse(req.query.revision)))
      api.post('/personas',{bodyLimit:256*1024},async req=>personas.save(req.body))
      api.post('/personas/import/sillytavern',{bodyLimit:256*1024},async req=>personas.importSillyTavern(req.body))
      api.post('/personas/action',async req=>personas.act(req.body))
      api.post('/personas/default',async req=>personas.setDefault(req.body))
    }
    if(assets&&(library||personas)){
      api.post('/character-assets',{bodyLimit:assetLimit},async req=>assets.upload(req.body as Buffer))
      api.get<{Params:{id:string}}>('/character-assets/:id',async(req,res)=>
        res.type('image/webp').send(assets.read(characterAssetId.parse(req.params.id))))
      api.post('/character-assets/remove',async req=>{
        assets.remove(characterAssetId.parse(req.body),usedAsset)
        return {removed:true}
      })
    }
    if(cards){
      api.post('/cards/import/preview',{bodyLimit:assetLimit},async req=>cards.preview(session(req).owner,req.body as Buffer))
      api.post('/cards/import/recover-v2',{bodyLimit:assetLimit},async req=>cards.preview(session(req).owner,req.body as Buffer,true))
      api.get<{Params:{ticket:string}}>('/cards/import/image/:ticket',async(req,res)=>
        res.type('image/webp').send(cards.image(session(req).owner,req.params.ticket)))
      api.post('/cards/import/confirm',async req=>cards.confirm(session(req).owner,req.body))
      api.post('/cards/cancel',async req=>cards.cancel(session(req).owner,req.body))
      api.post('/cards/export/preview',async req=>cards.reviewExport(session(req).owner,req.body))
      api.post('/cards/export/download',async(req,res)=>{
        const ready=cards.download(session(req).owner,req.body)
        return res.type(ready.type).header('content-disposition','attachment; filename="'+ready.preview.filename+'"').send(ready.body)
      })
    }
    api.get('/chronicles',async()=>chronicles.list())
    api.post('/campaigns',async req=>chronicles.campaign(req.body))
    api.post('/campaigns/archive',async req=>{
      const result=chronicles.archive(req.body)
      for(const s of sessions.values())s.display.close()
      return result
    })
    api.post('/sessions',async req=>chronicles.create(session(req).owner,req.body))
    api.post('/sessions/import/sillytavern',{bodyLimit:17*1024*1024},async req=>
      chronicles.importSillyTavern(session(req).owner,req.body))
    api.post('/sessions/update',async req=>{
      const result=chronicles.update(req.body)
      for(const s of sessions.values())s.display.invalidateSession(result.id)
      lastPlans.clear()
      return result
    })
    api.post('/sessions/resume',async req=>chronicles.resume(req.body))
    api.post('/sessions/manual-memory',{bodyLimit:64*1024},async req=>{
      const result=chronicles.saveMemory(req.body)
      lastPlans.delete(session(req).owner)
      return result
    })
    api.post('/sessions/manual-memory/estimate',{bodyLimit:64*1024},async req=>{
      const {guard,expectedConfiguration,text}=manualMemoryEstimate.parse(req.body)
      const view=app.view(guard.branch)
      ensure(matches(view.guard,guard)&&view.configuration?.id===expectedConfiguration,'stale')
      ensure(validManualMemoryText(text),'invalid-text')
      const {settings}=inspectionSettings()
      const context={...view,actor:'guide',operation:'normal' as const,mode:'normal' as const,compilation:undefined,
        base:guard.head,prefix:'',resumed:false,memories:[]}
      const estimator=(settings.resolve?.(context)??settings).estimator
      return {tokens:estimator.output(text)}
    })
    api.get('/chats',async()=>{
      const s=repo.read()
      return Object.values(s.branches).map((b):ChatItem=>({
        branch:b.branch, title:s.sessions[b.story]?.title??s.stories[b.story]!.title, branchName:b.name,created:s.stories[b.story]!.created
      })).reverse().sort((a,b)=>b.created-a.created)
    })
    api.post('/chats',async req=>({branch:app.createSession(session(req).owner,createChat.parse(req.body))}))
    api.get('/roleplay/default',async()=>{
      const binding=repo.read().campaigns[unfiledCampaign]?.defaultPreset
      return binding?{binding,name:repo.readPresets?.().presetRevisions[binding.revision]?.name??binding.preset}:null
    })
    api.post('/roleplay/default',async req=>{
      const branch=typeof req.body==='object'&&req.body!==null&&Object.keys(req.body).length===1&&
        'clear' in req.body&&req.body.clear===true?null:id.parse(req.body)
      return repo.write(state=>{
        const story=branch?state.branches[branch]?.story:undefined
        const selected=story?state.sessions[story]?.configuration:undefined
        const config=selected?state.sessionConfigurations[selected]:undefined
        const binding=config?.preset
        if(branch){
          const presets=repo.readPresets?.()
          ensure(binding&&presets?.presets[binding.preset]&&!presets.presets[binding.preset]!.archived&&
            bindingMatches(binding,presets.presetRevisions[binding.revision]),'invalid-preset-binding')
        }
        const defaults=branch?ensureUnfiled(state,Date.now()):state.campaigns[unfiledCampaign]
        if(!defaults)return {saved:true}
        defaults.defaultPreset=binding??null
        defaults.defaultModel=config?.model??null
        return {saved:true}
      })
    })
    api.get<{Params:{branch:string}}>('/chats/:branch',async(req):Promise<View>=>{
      const v=app.view(id.parse(req.params.branch))
      const state=repo.read()
      const a=Object.values(state.attempts).filter(a=>a.owner===session(req).owner && matches(a,v.guard) &&
        (a.status==='partial'||a.status==='ready') && a.mode!=='impersonate').sort((a,b)=>b.created-a.created)[0]
      const presets=repo.readPresets?.()
      const candidateOmp=historicalOmp(a,presets)
      const candidate=a?{attempt:a.id,text:state.candidates[a.id]!.text,partial:a.status==='partial',profile:a.profile,
        ...(candidateOmp?{omp:candidateOmp}:{})}:undefined
      const version=v.character
      const names=identityNames(v,project('guide'))
      const opening=projectOpening(v,names)
      const character=version?{name:version.fields.name,firstMessage:opening??'',
        avatar:version.fields.avatar,revision:version.number}:undefined
      const persona=v.persona?{name:v.persona.revision.fields.name,avatar:v.persona.revision.fields.avatar,
        revision:v.persona.revision.number,source:v.persona.source}:v.persona
      const info=summarizeSession(state,req.params.branch,opening??null)
      const memory=manualMemoryView(state,v.configuration,state.branches[v.guard.branch]!)
      const messages=historicalSpeakers(repo,state,v.history)
      const openingSpeaker=opening?{name:names.char,avatar:version?.fields.avatar??null}:undefined
      const hasDisplayRules=!!v.preset&&scriptsOf(v.preset).length>0
      // app.view returns the selected path after the root. Only locally accepted
      // completions with an exact candidate and committed snapshot may project.
      const selected=info&&!info.archived&&matches(state.branches[v.guard.branch]!,v.guard)&&
        v.history[0]?.parent===state.stories[info.id]?.root&&v.history.every(r=>r.story===info.id)
      const history=messages.map((message,index)=>{
        const revision=v.history[index]
        const source=ompSource(state,revision)
        const omp=source&&historicalOmp(source,presets)
        const original=revision?.derived&&revision.kind==='repair-nexus'?state.revisions[revision.derived]:undefined
        const repair=original?{automatic:revision?.automaticRepair===true,originalText:original.text}:undefined
        const eligible=revision&&!omp&&displayEligible(state,revision)
        const panelEligible=selected&&eligible&&revision.role==='assistant'&&source&&source.mode===revision.kind&&
          state.candidates[source.id]?.text===revision.text&&state.snapshots[revision.id]?.revision===revision.id
        return {...message,...(hasDisplayRules&&eligible?{displayEligible:true as const}:{}),
          ...(panelEligible?{panelEligible:true as const}:{}),...(omp?{omp}:{}),...(repair?{repair}:{})}
      })
      const tail=history.at(-1)
      const binding=v.configuration?.preset
      const current=tail?.role==='assistant'&&binding?.strategy==='native'&&v.preset?
        ompContract(v.preset,resolvePresetPlan(v.preset,binding,'continue'),'continue',tail.text,'omp' in tail?tail.omp:undefined):
        undefined
      const prior=tail&&'omp' in tail?tail.omp:undefined
      const retryTurn=a?undefined:retryableTurn(state,v.guard)
      const lastAttempt=tail&&v.history.at(-1)?.attempt
      const canRepair=prior&&tail&&lastAttempt&&state.attempts[lastAttempt]?.status==='accepted'&&rewrapNexusContinuity(tail.text,prior)
      const canComplete=prior&&tail&&lastAttempt&&current?.sequence&&sameOmpShape(prior,current)&&
        state.attempts[lastAttempt]?.status==='accepted'&&missingNexusPlan(tail.text,prior)
      const ompContinue=tail&&current?.sequence?(prior&&!sameOmpShape(prior,current)?'ambiguous':
        classifyOmpContinuation(tail.text,current)):undefined
      return {...(info?{session:{...info,...(openingSpeaker?{openingSpeaker}:{})}}:{}),
        ...(opening===null?{openingIssue:'message-limit' as const}:{}),
        ...(memory?{manualMemory:memory}:{}),
        ...(persona!==undefined?{persona}:{}),...(character?{character}:{}),...(candidate?{candidate}:{}),
        ...(ompContinue?{ompContinue}:{}),...(canRepair?{repairNexus:'continuity-wrappers' as const}:
          canComplete?{repairNexus:'missing-nexus' as const,...(canComplete.category?{repairCategory:canComplete.category}:{})}:{}),
        ...(v.configuration?.model!==undefined?{model:v.configuration.model}:{}),
        ...(retryTurn?{retryTurn}:{}),...(binding?{presetStatus:{name:v.preset?.name??binding.preset,
          strategy:binding.strategy,available:bindingMatches(binding,v.preset),...(hasDisplayRules?{hasDisplayRules:true}:{})}}:{}),
        guard:v.guard,coins:v.coins,history,alternatives:v.alternatives.map(r=>r.id)}
    })
    function inspectionSettings(){
      const catalog=profiles?.catalog()
      const connection=catalog?.profiles.find(item=>item.id===catalog.selected)
      const target:InspectionTarget={gateway,...(connection?{connection}:{})}
      const settings=modelSettings(connection?profileSettings(connection):gatewaySettings(gateway),models,connection,tokenizers)
      return {target,settings}
    }
    function localInspection(b:string,owner:string){
      const v=app.view(b)
      const recent=lastPlans.get(owner)
      if(recent?.branch===b&&recent.epoch===v.guard.epoch&&recent.plan.pro.context.configuration===(v.configuration?.id??null))
        return {...recent.plan,last:true,attempt:recent.attempt}
      const {target,settings}=inspectionSettings()
      const state=repo.read()
      const memory=resolveManualMemory(state,v.configuration,b,v.guard.head,'normal')
      const context={guard:guardOf(v.guard),story:v.story,coins:v.coins,actor:'guide',history:v.history,...loreSources(repo,state,v.configuration,v.story,v.history),character:v.character,persona:v.persona,
        preset:v.preset,configuration:v.configuration,operation:'normal' as const,mode:'normal' as const,compilation:undefined,
        ...(memory?{manualMemory:memory}:{}),
        memories:retrieve(state,v.guard.head,'guide'),base:v.guard.head,prefix:'',resumed:false}
      const resolved=settings.resolve?.(context)??settings
      const result=plan(context,resolved.contextLimit,resolved.output,resolved.estimator,resolved)
      return {...inspectArtifact(result,context,resolved,target,'preview'),last:false}
    }
    api.post('/inspect/memory-shadow/clear',async(req,res)=>{
      ensure(typeof req.body==='object'&&req.body!==null&&Object.keys(req.body).length===0,'invalid-request')
      res.header('cache-control','no-store')
      if(!shadow||!memoryCatalog)return {cleared:false,shadowCleared:false,catalogCleared:false}
      let shadowCleared=false,catalogCleared=false
      try{shadow.clear();shadowCleared=true}catch{/* Report partial cleanup. */}
      try{memoryCatalog.clear();catalogCleared=true}catch{/* A locked file may need a later retry. */}
      return {cleared:shadowCleared&&catalogCleared,shadowCleared,catalogCleared}
    })
    api.post('/inspect/memory-catalog',async(req,res)=>{
      const {branch,rebuild}=memoryCatalogRequest.parse(req.body)
      res.header('cache-control','no-store')
      return memoryCatalog?.inspect(branch,rebuild===true)??null
    })
    api.get<{Params:{branch:string}}>('/inspect/memory-shadow-context/:branch',async(req,res)=>{
      res.header('cache-control','no-store')
      return {...(shadow?.context(id.parse(req.params.branch))??{context:null,indexGeneration:0}),catalogGeneration:memoryCatalog?.generation??0}
    })
    api.post('/inspect/memory-shadow',async(req,res)=>{
      const {branch,query,strategy,rebuild}=memoryShadowRequest.parse(req.body)
      res.header('cache-control','no-store')
      return shadow?.inspect(branch,query??'',strategy==='deterministic',rebuild===true)??
        {enabled:false,strategy:'hybrid',reason:'disabled',evidence:[],tokens:0,elapsedMs:0,window:256,context:null,indexGeneration:0}
    })
    api.get<{Params:{branch:string}}>('/inspect/:branch',async req=>localInspection(id.parse(req.params.branch),session(req).owner))
    api.post('/inspect/preview',async req=>{
      const command=start.parse(req.body)
      const {target,settings}=inspectionSettings()
      const prepared=prepareGeneration(app,session(req).owner,command,settings,target.connection?.id)
      return inspectArtifact(prepared.inspection,prepared.context,prepared.settings,target,'op-'+command.key)
    })
    api.post('/inspect/activation',async req=>{
      const {target,settings}=inspectionSettings()
      return activationInspection(app,start.parse(req.body),settings,target)
    })
    api.get<{Params:{branch:string}}>('/inspect/options/:branch',async req=>comparisonOptions(app,models,id.parse(req.params.branch)))
    api.post('/inspect/compare',async req=>{
      const {target,settings}=inspectionSettings()
      return compareCompilation(app,session(req).owner,inspectComparison.parse(req.body),settings,target)
    })
    api.get<{Params:{branch:string}}>('/inspect/history/:branch',async req=>inspectorHistory.choices(app,id.parse(req.params.branch)))
    api.get<{Params:{branch:string;attempt:string}}>('/inspect/history/:branch/:attempt',async req=>
      inspectorHistory.detail(app,id.parse(req.params.branch),session(req).owner,id.parse(req.params.attempt)))
    api.get<{Params:{branch:string}}>('/inspect/quick/:branch',async req=>{
      const result=localInspection(id.parse(req.params.branch),session(req).owner)
      return {budget:result.budget,last:result.last,status:'status' in result?result.status:'compiled',
        messages:result.messages.length,diagnostics:'diagnostics' in result?result.diagnostics.length:0,
        ...('ledger' in result?{remaining:result.ledger.remaining,reasoning:result.ledger.reasoning}:{})}
    })
    api.get<{Params:{branch:string}}>('/budget/:branch',async req=>{
      const v=app.view(id.parse(req.params.branch))
      const recent=lastPlans.get(session(req).owner)
      if(recent?.branch===v.guard.branch&&recent.epoch===v.guard.epoch&&
        recent.plan.pro.context.configuration===(v.configuration?.id??null))return recent.plan.budget
      const catalog=profiles?.catalog()
      const selected=catalog?.profiles.find(p=>p.id===catalog.selected)
      const state=repo.read()
      const manualMemory=resolveManualMemory(state,v.configuration,v.guard.branch,v.guard.head,'normal')
      if(!v.configuration?.loreConsent&&!v.configuration?.model&&!v.configuration?.preset&&!selected?.modelProfile&&manualMemory?.reason!=='included')return null
      const settings=modelSettings(selected?profileSettings(selected):gatewaySettings(gateway),models,selected,tokenizers)
      return plan({guard:guardOf(v.guard),story:v.story,coins:v.coins,actor:'guide',history:v.history,...loreSources(repo,state,v.configuration,v.story,v.history),character:v.character,persona:v.persona,
        preset:v.preset,configuration:v.configuration,operation:'normal',mode:'normal',compilation:undefined,
        ...(manualMemory?{manualMemory}:{}),memories:retrieve(state,v.guard.head,'guide'),base:v.guard.head,prefix:'',resumed:false},
        settings.contextLimit,settings.output,settings.estimator,settings).budget
    })
    api.post('/candidate',async req=>{
      const {key,attempt,decision}=resolveCandidate.parse(req.body)
      const item=repo.read().attempts[attempt]
      ensure(item && item.mode!=='impersonate' && !active.size,'invalid-request')
      const op=decision==='discard'?'discard':item.status==='partial'?'acceptPartial':'accept'
      app.execute(session(req).owner,{op,key,attempt})
      if(op==='accept'){
        shadow?.warm(item.branch)
        if(catalogMemoryEnabled())memoryCatalog?.enqueue(item.branch)
      }
      return {branch:item.branch}
    })
    api.post('/action',async req=>{
      const cmd=action.parse(req.body)
      if(cmd.op==='repair-nexus')ensure(!active.size&&!cmd.text,'invalid-request')
      const result=app.execute(session(req).owner,cmd.op==='edit'?{...cmd,op:'edit'}:{...cmd,op:cmd.op})
      const branch=cmd.op==='edit'||cmd.op==='fork'||cmd.op==='repair-nexus'?result:cmd.guard.branch
      if(cmd.op==='rollback')shadow?.warm(result)
      shadow?.warm(branch)
      if(catalogMemoryEnabled()){
        if(cmd.op==='rollback')memoryCatalog?.enqueue(result)
        memoryCatalog?.enqueue(branch)
      }
      return {branch}
    })
    api.post('/cancel',async req=>{
      const {attempt}=stop.parse(req.body)
      const owner=session(req).owner
      const status=app.cancel(owner,attempt)
      const running=active.get(attempt)
      if (running?.owner===owner) running.controller.abort()
      return {status}
    })
    api.post('/generate',(req,res)=>dispatch(req,res,false))
    if(live) api.post('/live/send',(req,res)=>dispatch(req,res,true))
    if(live && access)api.post('/live/direct',(req,res)=>dispatch(req,res,true,true))
    async function dispatch(req:FastifyRequest,res:FastifyReply,supervised:boolean,direct=false) {
      ensure(!grammar?.busy,'session-busy')
      const owner=session(req).owner
      ensure(supervised || !profiles || profiles.catalog().selected==='demo','authorization-required')
      const requested=direct?directRequest.parse(req.body):null
      const operation=requested?.resume?'resume':requested?.command.mode
      const started=performance.now()
      const runId=operation?secret():undefined
      const trace=(event:string,details:Record<string,unknown>={})=>{
        if(runId)record({runId,operation,event,elapsedMs:Math.round(performance.now()-started),...details})
      }
      trace('requested')
      const approved=(()=>{
        try {
          if(supervised) ensure(!active.size,'authorization-required')
          if(!direct)return supervised?live!.consume(owner,req.body,'chat'):undefined
          const permit=live!.direct(owner,req.body,access!)
          trace('reserved',{estimatedTokens:permit.reservedTokens})
          return permit
        } catch(error) {
          if(direct){
            const code=error instanceof Error?error.message:''
            const classification=['authorization-required','operation-not-authorized','budget-exhausted','credential-unavailable','forbidden','stale','context-overflow','compilation-blocked'].includes(code)?code:'request-refused'
            trace('refused',{classification,reason:access!.describe(owner).reason})
          }
          throw error
        }
      })()
      const command=approved?.chat?.command??start.parse(req.body)
      const attempt='op-'+command.key
      const state=repo.read()
      const prior=state.receipts[attempt]
      const resume=approved?.chat?.resume
      const story=state.branches[command.guard.branch]?.story
      const configuration=story?state.sessions[story]?.configuration:undefined
      if(prior&&(state.attempts[attempt]?.compilation||state.attempts[attempt]?.modelPlan||state.attempts[attempt]?.lorePlan||state.attempts[attempt]?.manualMemoryPlan)){
        ensure(state.attempts[attempt]?.owner===owner,'key-conflict')
        return res.code(409).send({code:'duplicate'})
      }
      if(!prior)ensure(![...active.values()].some(run=>run.owner===owner),'session-busy')
      const sessionConfiguration=configuration?state.sessionConfigurations[configuration]:undefined
      const characterRevision=sessionConfiguration?sessionConfiguration.characterRevision:story?state.stories[story]?.characterRevision:null
      const enabledMemory=manualMemoryAt(state,sessionConfiguration,command.guard.branch)?.enabled
      const prepared=approved?.prepared??(()=>{
        if(prior||!command.inspectionDigest&&!characterRevision&&!sessionConfiguration?.preset&&!sessionConfiguration?.model&&!enabledMemory&&!sessionConfiguration?.loreConsent)return undefined
        const staged=prepareGeneration(app,owner,command,modelSettings(gatewaySettings(gateway),models,undefined,tokenizers))
        return {...staged,inspection:inspectArtifact(staged.inspection,staged.context,staged.settings,{gateway},attempt)}
      })()
      if(prepared)requireDispatchable(prepared.inspection,command.inspectionDigest)
      const acceptedId=app.execute(owner,prepared?.command??{...command,op:'begin',...(approved?{profile:approved.profile}:{})})
      for(const s of sessions.values())s.display.check()
      ensure(acceptedId===attempt,'invalid-request')
      if(prior) return res.code(409).send({code:'duplicate'})
      const controller=new AbortController()
      active.set(attempt,{controller,owner})
      const disconnect=()=>{
        if(!res.raw.writableEnded) {
          controller.abort()
          app.cancel(owner,attempt)
        }
      }
      res.raw.once('close',disconnect)
      res.hijack()
      res.raw.writeHead(200,{'Content-Type':'application/x-ndjson','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'})
      res.raw.flushHeaders()
      let reasoning=false,visibleChunks=0,status='disconnected'
      let observed:InspectorPlan|undefined
      let usage:AttemptInspection['usage']
      let outcome:Awaited<ReturnType<typeof generate>>|undefined
      let deliverySummary:NonNullable<AttemptInspection['transport']>|undefined
      let structure:AttemptInspection['structure']
      const attemptGateway=approved?.gateway??gateway
      function summarize(terminal:string):NonNullable<AttemptInspection['transport']>{
        const delivery=observed?attemptGateway.delivery:undefined
        const artifact=observed?.pro.request
        const contract=observed?.pro.omp
        const visible=outcome?.visible
        const raw=command.completeTrackers?repo.read().candidates[attempt]?.text:visible!==undefined&&contract?.mode==='continue'?
          (repo.read().attempts[attempt]?.prefix??'')+visible:visible
        const parsed=contract&&visible?.trim()&&raw!==undefined?parseOmp(raw,contract):undefined
        if(parsed)structure={structure:parsed.structure,diagnostics:parsed.diagnostics.slice(0,64),uncertainty:parsed.uncertainty}
        return {gateway:!!observed,elapsedMs:Math.round(performance.now()-started),status:terminal,
          ...(delivery?{attempts:delivery.attempts,httpStatus:delivery.httpStatus,termination:delivery.termination,
            timeoutStage:terminal==='timeout'?delivery.stage:null}:{}),
          ...(delivery?.returnedModel?{returnedModel:delivery.returnedModel}:{}),
          ...(delivery?.retryAt!==undefined?{retryAt:delivery.retryAt}:{}),
          ...(delivery?.wireVisibleSha256?{wireVisibleSha256:delivery.wireVisibleSha256}:{}),
          ...(delivery?.responseLimit?{responseLimit:delivery.responseLimit}:{}),
          ...(typeof artifact?.parameters.stream==='boolean'?{streaming:artifact.parameters.stream}:{}),
          ...(delivery?.attempts&&artifact?.bodyHash?{requestFingerprint:artifact.bodyHash,settings:artifact.parameters}:{}),
          ...(observed?{compilationFingerprint:observed.digest,canonicalFingerprint:hash(observed.pro.canonical??observed.messages)}:{}),
          ...(outcome?{finishReason:outcome.finishReason,visible:!!visible?.trim(),partial:outcome.status==='partial',
            completed:outcome.completed,...(approved?{reasoning}:{})}:{}),
          ...(parsed&&contract&&raw!==undefined?{nexus:nexusEvidence(raw,contract,parsed,outcome!.completed&&outcome!.finishReason==='stop')}:{})}
      }
      const send=async(event:StreamItem)=>{
        controller.signal.throwIfAborted()
        if(event.type==='phase' && event.phase==='reasoning')reasoning=true
        if(event.type==='text' && event.text.trim())visibleChunks++
        if(res.raw.destroyed||res.raw.writableEnded)return
        if(res.raw.write(JSON.stringify(event)+'\n'))return
        const deadline=AbortSignal.timeout(5000)
        try{
          await once(res.raw,'drain',{signal:AbortSignal.any([controller.signal,deadline])})
        }catch(error){
          if(deadline.aborted&&!controller.signal.aborted)res.raw.destroy()
          throw error
        }
      }
      function finishResponse(event:Extract<StreamItem,{type:'end'}>){
        status=event.status
        if(!res.raw.destroyed&&!res.raw.writableEnded)res.raw.end(JSON.stringify(event)+'\n')
      }
      try {
        if(approved) await send({type:'phase',phase:'connecting'})
        const inspection=prepared?.inspection
        if(!command.completeTrackers&&inspection&&'omp' in inspection&&inspection.omp)
          await send({type:'omp',contract:inspection.omp,prefix:repo.read().attempts[attempt]!.prefix})
        const retain=direct && command.mode!=='impersonate'
        const result=outcome=await generate(retain?new Narrative(repo,Date.now,true,autoRepair):app,attemptGateway,owner,attempt,controller.signal,
          text=>send({type:'text',text}),!(direct && command.mode==='alternative'),
          approved?.chat?{digest:approved.chat.digest,exposed:text=>send({type:'exposed',text}),phase:phase=>send({type:'phase',phase})}:undefined,
          prepared?.inspection,prepared?.settings.estimator,(compiled,context)=>{
            observed=prepared?.inspection??inspectArtifact(compiled,context,gatewaySettings(gateway),{gateway},attempt)
          })
        if('accounting' in result)usage=result.accounting
        if(resume && (result.status==='ready'||result.status==='partial')) app.execute(owner,{op:'discard',attempt:resume,key:'drop-'+command.key})
        const compiled='compiled' in result ? result.compiled : undefined
        if(result.status==='accepted'){
          shadow?.warm(command.guard.branch)
          if(catalogMemoryEnabled())memoryCatalog?.enqueue(command.guard.branch)
        }
        if(compiled && observed && result.status==='accepted') {
          const epoch=app.view(command.guard.branch).guard.epoch
          lastPlans.delete(owner)
          if(JSON.stringify(observed).length<=512*1024){
            lastPlans.set(owner,{branch:command.guard.branch,epoch,attempt,plan:{...observed,pro:{...observed.pro,kind:'retained'},...(usage?{usage}:{})}})
            if(lastPlans.size>12)lastPlans.delete(lastPlans.keys().next().value!)
          }
        }
        const terminal=approved && 'error' in result && result.error?result.error:result.status
        deliverySummary=summarize(terminal)
        finishResponse({type:'end',status:terminal,hasInspection:!!compiled,...(approved?{transport:deliverySummary}:{})})
      } catch (err) {
        const cancelled=app.cancel(owner,attempt)
        status=controller.signal.aborted?cancelled:err instanceof Error && err.message==='context-overflow'?'context-overflow':'failed'
        deliverySummary=summarize(status)
        finishResponse({type:'end',status,...(approved?{transport:deliverySummary}:{})})
      } finally {
        active.delete(attempt)
        res.raw.removeListener('close',disconnect)
        if(!res.raw.destroyed&&!res.raw.writableEnded)res.raw.end()
        const transport=approved?.gateway instanceof ProductionGateway?approved.gateway.transport:null
        deliverySummary??=summarize(status)
        inspectorHistory.record(attempt,{owner,transport:deliverySummary,
          ...(outcome?.visible!==undefined?{visibleResponse:outcome.visible}:{}),
          ...(usage?{usage}:{}),...(structure?{structure}:{}),...(observed?{inspection:{...observed,pro:{...observed.pro,kind:'retained'}}}:{})})
        if(transport?.attempts)trace('provider-dispatch-observed',{attempts:transport.attempts,httpStatus:transport.httpStatus})
        const {settings:_settings,returnedModel:_returnedModel,...metadata}=deliverySummary
        trace('terminal',{status,reasoning,transport:approved?metadata:transport,...(usage?{usage}:{})})
        if(approved?.limited && dataRoot && profiles) {
          profiles.select('demo')
          writeFileSync(join(dataRoot,'owner-validation-result.json'),JSON.stringify({
            transport,reasoning,visibleChunks,status,durationMs:Math.round(performance.now()-started)
          }),{flag:'wx',mode:0o600})
        }
      }
    }
  },{prefix:'/api'})
  if(serveAssets) await server.register(staticFiles,{root:fileURLToPath(new URL('../../web/dist/',import.meta.url)),dotfiles:'deny'})
  const origin=await server.listen({host:'127.0.0.1',port:0})
  let closing:Promise<void>|undefined
  async function close(){
    grammar?.close()
    for(const {controller} of active.values()) controller.abort()
    for(const s of sessions.values())s.display.close()
    await server.close()
    lastPlans.clear()
    sessions.clear()
    shadow?.close()
    memoryCatalog?.close()
    repo.close()
  }
  return {origin,link:origin+'/#pair='+code,close:()=>closing??=close()}
}
