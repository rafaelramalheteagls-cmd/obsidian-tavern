import {LocalDisplay} from './local-display.ts'
import {RegexConsent} from './regex-consent.ts'
import {loreSources} from './runtime-lore.ts'
import {LorebookStudio} from './lorebooks.ts'
import Fastify, { type FastifyRequest } from 'fastify'
import staticFiles from '@fastify/static'
import { randomBytes } from 'node:crypto'
import { fileURLToPath } from 'node:url'
import {GrammarService} from './grammar.ts'
import { OwnerAccess } from './access.ts'
import { credentialChange,directRequest,resolveCandidate,action,createChat,id,pair,start,stop,workspaceDefaults,workspacePreferences,inspectComparison,manualMemoryEstimate,memoryShadowRequest,memoryCatalogRequest,
  type AttemptInspection,type ChatItem,type StreamItem,type View,type WorkspacePreferences } from '@tavern/contracts'
import { adoptChronicle,bindingMatches,ensureUnfiled,unfiledCampaign,ensure,matches,guardOf,manualMemoryAt,resolveManualMemory,validManualMemoryText,type Gateway,type Repository } from '@tavern/core'
import { retrieve } from '@tavern/memory-engine'
import { FakeGateway, ProductionGateway, type HttpTransport } from '@tavern/provider-gateway'
import { recover } from '@tavern/database'
import { Narrative,hash } from './index.ts'
import { generate } from './generation.ts'
import { plan } from './planner.ts'
import {gatewaySettings,profileSettings} from './bound-planner.ts'
import {prepareGeneration,requireDispatchable} from './prepare-generation.ts'
import { LiveReviews } from './live.ts'
import {ChronicleService} from './chronicles.ts'
import {nexusEvidence,parseOmp} from '@tavern/core'
import {CardTransfer} from './card-transfer.ts'
import {EngineManager} from './engine.ts'
import {PersonaService} from './personas.ts'
import {CharacterLibraryService} from './characters.ts'
import {CharacterAssets} from './character-assets.ts'
import { Profiles } from './profiles.ts'
import { DesktopVault } from './desktop-vault.ts'
import { DesktopGrantStore } from './desktop-grant-store.ts'
import { nodeTransport } from '@tavern/provider-gateway/node'
import type { AssetFiles,CredentialVault,DocumentStore,GrantStore,ImageCodec,IndexFiles,RegexSandbox } from './platform.ts'
import { desktopAssets } from './desktop-asset-files.ts'
import { sharpCodec } from './sharp-codec.ts'
import { DesktopIndexFiles } from './desktop-index-files.ts'
import { DesktopDocuments } from './desktop-documents.ts'
import { nodeRegexSandbox } from './regex-sandbox.ts'
import {ModelLibrary,modelSettings,type LocalTokenizer} from './models.ts'
import {inspectArtifact,type InspectorPlan,type InspectionTarget} from './inspection-artifact.ts'
import {ShadowMemory} from './memory-shadow.ts'
import {MemoryCatalog} from './memory-catalog.ts'
import {activationInspection,compareCompilation,comparisonOptions,InspectorHistory} from './inspector.ts'
import {chatView} from './chat-view.ts'
import {errorReply} from './http-errors.ts'
import {engineRoutes} from './routes-engine.ts'
import {libraryRoutes} from './routes-library.ts'
import {lorebookRoutes} from './routes-lorebooks.ts'
import {mountRoutes} from './fastify-routes.ts'
import {Routes,StatusReply,type EventSink,type HostRequest} from './host-routes.ts'
const secret = ()=>randomBytes(24).toString('hex')
type Session = { owner:string; csrf:string; expires:number; regex:RegexConsent; display:LocalDisplay }
export async function openLocal(repo:Repository, gateway:Gateway = new FakeGateway(), serveAssets=true, dataRoot?:string, onPaired?:()=>void,
  tokenizers:readonly LocalTokenizer[]=[],options:{welcome?:boolean;vault?:CredentialVault;grants?:GrantStore;documents?:DocumentStore;transport?:HttpTransport;regex?:RegexSandbox;images?:ImageCodec;indexes?:IndexFiles;assets?:AssetFiles}={}) {
  // Windows defaults live here; the Android host passes its own adapters.
  const regexSandbox=options.regex??nodeRegexSandbox
  const documents=options.documents??(dataRoot?new DesktopDocuments(dataRoot):undefined)
  const vault=options.vault??(dataRoot?new DesktopVault(dataRoot):undefined)
  const profiles=dataRoot&&documents&&vault ? new Profiles({documents,vault,transport:options.transport??nodeTransport}) : undefined
  const assets=options.assets?new CharacterAssets(options.assets,options.images??sharpCodec):dataRoot?desktopAssets(dataRoot,options.images):undefined
  const library=assets?CharacterLibraryService.open(repo,id=>assets.has(id)):null
  const personas=assets?PersonaService.open(repo,id=>assets.has(id)):null
  const usedAsset=(id:string)=>!!(library?.usesAsset(id)||personas?.usesAsset(id)||
    Object.values(repo.read().campaigns).some(campaign=>campaign.cover===id))
  const lorebooks=LorebookStudio.open(repo)
  const cards=assets&&library?new CardTransfer(library,assets,usedAsset,Date.now,lorebooks):null
  const engine=repo.readPresets&&repo.writePresets?new EngineManager(repo,Date.now,regexSandbox):null
  recover(repo)
  const initial=repo.read()
  const workspacePath=documents?'workspace-preferences.json':undefined
  function loadWorkspace(){
    try{
      const text=workspacePath?documents!.read(workspacePath):null
      return text===null?null:workspacePreferences.parse(JSON.parse(text))
    }catch{return null}
  }
  let workspace=loadWorkspace()
  function saveWorkspace(path:string,value:WorkspacePreferences){
    documents!.write(path,JSON.stringify(value))
    workspace=value
    return value
  }
  if(workspacePath&&documents&&!documents.exists(workspacePath)&&!documents.exists('connections.json')&&
    !Object.keys(initial.stories).length&&!Object.keys(initial.campaigns).length&&
    !Object.keys(repo.readPresets?.().presets??{}).length&&!Object.keys(repo.readLibrary?.().characters??{}).length&&
    !Object.keys(repo.readPersonas?.().personas??{}).length)
    saveWorkspace(workspacePath,{...workspaceDefaults,autoRepairNexus:true,...(options.welcome?{welcome:'pending' as const}:{})})
  const autoRepair=()=>workspace?.autoRepairNexus===true
  const indexes=options.indexes??(dataRoot?new DesktopIndexFiles(dataRoot):undefined)
  const shadow=indexes?new ShadowMemory(repo,indexes,()=>workspace?.memoryShadow===true):undefined
  const catalogMemoryEnabled=()=>workspace?.memoryShadow===true&&workspace?.memoryCatalog===true
  const memoryCatalog=indexes?new MemoryCatalog(repo,indexes,catalogMemoryEnabled):undefined
  const app = new Narrative(repo, Date.now,false,autoRepair)
  const models=dataRoot&&documents?new ModelLibrary(dataRoot,app,undefined,undefined,documents):undefined
  const chronicles=new ChronicleService(app,id=>!!assets?.has(id),id=>!!profiles?.catalog().profiles.some(p=>p.id===id))
  if(Object.values(initial.stories).some(story=>!initial.sessions[story.id]))
    repo.write(state=>{for(const story of Object.values(state.stories))adoptChronicle(state,story)})
  const live=profiles && dataRoot && vault ? new LiveReviews(dataRoot,profiles,app,gateway,Date.now,models,tokenizers,vault) : undefined
  const access=dataRoot && profiles && vault?new OwnerAccess(dataRoot,profiles,Date.now,options.grants??new DesktopGrantStore(dataRoot),vault):undefined
  const server = Fastify({logger:false,bodyLimit:48*1024,requestTimeout:15000})
  server.addContentTypeParser('application/octet-stream',{parseAs:'buffer'},(_req,body,done)=>done(null,body))
  let code = secret()
  const pairUntil = Date.now()+10*60*1000
  function pairing(){
    const regex=new RegexConsent(repo)
    return {regex,display:new LocalDisplay(repo,regex,regexSandbox)}
  }
  const sessions = new Map<string,Session>()
  const lastPlans = new Map<string, {branch:string;epoch:number;attempt:string;plan:InspectorPlan&{usage?:NonNullable<AttemptInspection['usage']>}}>()
  const inspectorHistory=new InspectorHistory()
  const diagnostics: Record<string,unknown>[]=[]
  function record(event:Record<string,unknown>) {
    if(!documents)return
    diagnostics.push(event)
    if(diagnostics.length>32) diagnostics.shift()
    try {
      documents.write('live-diagnostics.json',JSON.stringify(diagnostics,null,2))
    } catch { /* Local diagnostics must not affect generation. */ }
  }
  const active = new Map<string,{controller:AbortController;owner:string}>()
  let checkingConnection=0
  const grammar=dataRoot&&profiles&&live?new GrammarService(dataRoot,profiles,repo,gateway,
    ()=>!!active.size||live.awaitingApproval||!!checkingConnection,models,tokenizers,Date.now,vault):undefined
  const session = (req:FastifyRequest) => {
    const token=req.headers.cookie?.match(/(?:^|;\s*)ot=([a-f0-9]{48})(?:;|$)/)?.[1]
    const s=token && sessions.get(token)
    ensure(s && s.expires > Date.now(),'unauthorized')
    return s
  }
  server.setErrorHandler((err,_req,res)=>{
    const {status,body}=errorReply(err)
    res.code(status).send(body)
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
    // Host-neutral routes; mounted below, after the hooks of this scope.
    const routes=new Routes<Session>()
    if(lorebooks)await mountRoutes(api,lorebookRoutes<Session>(lorebooks),session)
    if(engine)await mountRoutes(api,engineRoutes<Session>(engine),session)
    if(workspacePath){
      routes.get('/workspace/preferences',async()=>workspace)
      routes.post('/workspace/preferences',async req=>{
        const next=workspacePreferences.parse(req.body)
        // Legacy full-preference writes omit fields they cannot manage.
        if(!next.appearance&&workspace?.appearance)next.appearance=workspace.appearance
        if(!next.writingDictionary&&workspace?.writingDictionary)next.writingDictionary=workspace.writingDictionary
        if(next.memoryShadow===undefined&&workspace?.memoryShadow!==undefined)next.memoryShadow=workspace.memoryShadow
        if(next.memoryCatalog===undefined&&workspace?.memoryCatalog!==undefined)next.memoryCatalog=workspace.memoryCatalog
        if(next.welcome===undefined&&workspace?.welcome!==undefined)next.welcome=workspace.welcome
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
      routes.post('/writing/grammar/review',async req=>grammar.review(req.session(),req.body))
      routes.post('/writing/grammar/cancel',async req=>grammar.cancel(req.session(),req.body))
      routes.post('/writing/grammar/confirm',async req=>{
        ensure(!req.signal.aborted,'forbidden')
        return await grammar.confirm(req.session(),req.body,req.signal)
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
      routes.get('/access/status',async req=>access.describe(req.session().owner))
      routes.get('/access',async req=>access.status(req.session().owner))
      routes.post('/access',async req=>{
        ensure(!active.size,'authorization-required')
        live.clear()
        return access.activate(req.session().owner,req.body)
      })
      routes.post('/access/revoke',async req=>{
        const owner=req.session().owner
        access.revoke();live.clear()
        for(const [id,task] of active)if(task.owner===owner){task.controller.abort();app.cancel(owner,id)}
        return {revoked:true}
      })
      routes.get('/connections',async()=>profiles.catalog())
      routes.post('/connections',async req=>{live.clear();lastPlans.clear();access.revoke('profile-changed');return profiles.save(req.body)})
      routes.post('/connections/select',async req=>{live.clear();lastPlans.clear();access.revoke('profile-changed');return profiles.select(id.parse(req.body))})
      routes.post('/connections/credential',{bodyLimit:8*1024},async req=>{
        const change=credentialChange.parse(req.body)
        const catalog=profiles.catalog()
        const profile=catalog.profiles.find(item=>item.id===change.profileId)
        ensure(profile&&profile.base===change.base&&profile.provisioned===change.provisioned,'stale')
        ensure(profile.base.startsWith('https:')&&(change.operation==='delete'||profile.auth!=='keyless'),'forbidden')
        if(catalog.selected===profile.id){
          ensure(!active.size,'authorization-required')
          live.clear();lastPlans.clear();access.revoke('credential-changed')
        }
        if(change.operation==='save')await vault!.store(profile,change.key)
        else await vault!.remove(profile)
        return profiles.catalog()
      })
      routes.post('/live/dismiss',async req=>{live.dismiss(req.session().owner,req.body);return {closed:true}})
      routes.post('/live/review',async req=>live.review(req.session().owner,req.body))
      routes.post('/live/models/review',async req=>live.models(req.session().owner,id.parse(req.body)))
      routes.post('/live/models/confirm',async req=>{
        const {gateway}=live.consume(req.session().owner,req.body,'models')
        checkingConnection++
        try{return await gateway.discoverModels(new AbortController().signal)}finally{checkingConnection--}
      })
      routes.post('/connections/test/review',async req=>live.test(req.session().owner,id.parse(req.body)))
      routes.post('/connections/test/confirm',async req=>{
        const {testConnection}=live.consume(req.session().owner,req.body,'test')
        ensure(testConnection,'authorization-required')
        checkingConnection++
        try{return await testConnection(new AbortController().signal)}finally{checkingConnection--}
      })
      routes.post('/connections/models',async req=>{
        ensure(req.body==='demo' && gateway instanceof FakeGateway,'authorization-required')
        return gateway.discoverModels(AbortSignal.timeout(1000))
      })
    }
    if(models){
      routes.get('/model-profiles',async()=>models.list())
      routes.post('/model-profiles',async req=>models.save(req.body))
      routes.post('/model-profiles/bind',async req=>{
        const result=models.bind(req.body)
        live?.clear()
        lastPlans.clear()
        access?.revoke('profile-changed')
        return {configuration:result}
      })
    }
    await mountRoutes(api,libraryRoutes<Session>({library,personas,assets,cards,usedAsset},app),session)
    routes.get('/chronicles',async()=>chronicles.list())
    routes.post('/campaigns',async req=>chronicles.campaign(req.body))
    routes.post('/campaigns/archive',async req=>{
      const result=chronicles.archive(req.body)
      for(const s of sessions.values())s.display.close()
      return result
    })
    routes.post('/sessions',async req=>chronicles.create(req.session().owner,req.body))
    routes.post('/sessions/import/sillytavern',{bodyLimit:17*1024*1024},async req=>
      chronicles.importSillyTavern(req.session().owner,req.body))
    routes.post('/sessions/update',async req=>{
      const result=chronicles.update(req.body)
      for(const s of sessions.values())s.display.invalidateSession(result.id)
      lastPlans.clear()
      return result
    })
    routes.post('/sessions/resume',async req=>chronicles.resume(req.body))
    routes.post('/sessions/manual-memory',{bodyLimit:64*1024},async req=>{
      const result=chronicles.saveMemory(req.body)
      lastPlans.delete(req.session().owner)
      return result
    })
    routes.post('/sessions/manual-memory/estimate',{bodyLimit:64*1024},async req=>{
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
    routes.get('/chats',async()=>{
      const s=repo.read()
      return Object.values(s.branches).map((b):ChatItem=>({
        branch:b.branch, title:s.sessions[b.story]?.title??s.stories[b.story]!.title, branchName:b.name,created:s.stories[b.story]!.created
      })).reverse().sort((a,b)=>b.created-a.created)
    })
    routes.post('/chats',async req=>({branch:app.createSession(req.session().owner,createChat.parse(req.body))}))
    routes.get('/roleplay/default',async()=>{
      const binding=repo.read().campaigns[unfiledCampaign]?.defaultPreset
      return binding?{binding,name:repo.readPresets?.().presetRevisions[binding.revision]?.name??binding.preset}:null
    })
    routes.post('/roleplay/default',async req=>{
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
    routes.get('/chats/:branch',async (req):Promise<View>=>chatView(app,repo,req.params.branch!,req.session().owner))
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
    routes.post('/inspect/memory-shadow/clear',async req=>{
      ensure(typeof req.body==='object'&&req.body!==null&&Object.keys(req.body).length===0,'invalid-request')
      if(!shadow||!memoryCatalog)return {cleared:false,shadowCleared:false,catalogCleared:false}
      let shadowCleared=false,catalogCleared=false
      try{shadow.clear();shadowCleared=true}catch{/* Report partial cleanup. */}
      try{memoryCatalog.clear();catalogCleared=true}catch{/* A locked file may need a later retry. */}
      return {cleared:shadowCleared&&catalogCleared,shadowCleared,catalogCleared}
    })
    routes.post('/inspect/memory-catalog',async req=>{
      const {branch,rebuild}=memoryCatalogRequest.parse(req.body)
      return memoryCatalog?.inspect(branch,rebuild===true)??null
    })
    routes.get('/inspect/memory-shadow-context/:branch',async req=>{
      return {...(shadow?.context(id.parse(req.params.branch!))??{context:null,indexGeneration:0}),catalogGeneration:memoryCatalog?.generation??0}
    })
    routes.post('/inspect/memory-shadow',async req=>{
      const {branch,query,strategy,rebuild}=memoryShadowRequest.parse(req.body)
      return shadow?.inspect(branch,query??'',strategy==='deterministic',rebuild===true)??
        {enabled:false,strategy:'hybrid',reason:'disabled',evidence:[],tokens:0,elapsedMs:0,window:256,context:null,indexGeneration:0}
    })
    routes.get('/inspect/:branch',async req=>localInspection(id.parse(req.params.branch!),req.session().owner))
    routes.post('/inspect/preview',async req=>{
      const command=start.parse(req.body)
      const {target,settings}=inspectionSettings()
      const prepared=prepareGeneration(app,req.session().owner,command,settings,target.connection?.id)
      return inspectArtifact(prepared.inspection,prepared.context,prepared.settings,target,'op-'+command.key)
    })
    routes.post('/inspect/activation',async req=>{
      const {target,settings}=inspectionSettings()
      return activationInspection(app,start.parse(req.body),settings,target)
    })
    routes.get('/inspect/options/:branch',async req=>comparisonOptions(app,models,id.parse(req.params.branch!)))
    routes.post('/inspect/compare',async req=>{
      const {target,settings}=inspectionSettings()
      return compareCompilation(app,req.session().owner,inspectComparison.parse(req.body),settings,target)
    })
    routes.get('/inspect/history/:branch',async req=>inspectorHistory.choices(app,id.parse(req.params.branch!)))
    routes.get('/inspect/history/:branch/:attempt',async req=>
      inspectorHistory.detail(app,id.parse(req.params.branch!),req.session().owner,id.parse(req.params.attempt!)))
    routes.get('/inspect/quick/:branch',async req=>{
      const result=localInspection(id.parse(req.params.branch!),req.session().owner)
      return {budget:result.budget,last:result.last,status:'status' in result?result.status:'compiled',
        messages:result.messages.length,diagnostics:'diagnostics' in result?result.diagnostics.length:0,
        ...('ledger' in result?{remaining:result.ledger.remaining,reasoning:result.ledger.reasoning}:{})}
    })
    routes.get('/budget/:branch',async req=>{
      const v=app.view(id.parse(req.params.branch!))
      const recent=lastPlans.get(req.session().owner)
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
    routes.post('/candidate',async req=>{
      const {key,attempt,decision}=resolveCandidate.parse(req.body)
      const item=repo.read().attempts[attempt]
      ensure(item && item.mode!=='impersonate' && !active.size,'invalid-request')
      const op=decision==='discard'?'discard':item.status==='partial'?'acceptPartial':'accept'
      app.execute(req.session().owner,{op,key,attempt})
      if(op==='accept'){
        shadow?.warm(item.branch)
        if(catalogMemoryEnabled())memoryCatalog?.enqueue(item.branch)
      }
      return {branch:item.branch}
    })
    routes.post('/action',async req=>{
      const cmd=action.parse(req.body)
      if(cmd.op==='repair-nexus')ensure(!active.size&&!cmd.text,'invalid-request')
      const result=app.execute(req.session().owner,cmd.op==='edit'?{...cmd,op:'edit'}:{...cmd,op:cmd.op})
      const branch=cmd.op==='edit'||cmd.op==='fork'||cmd.op==='repair-nexus'?result:cmd.guard.branch
      if(cmd.op==='rollback')shadow?.warm(result)
      shadow?.warm(branch)
      if(catalogMemoryEnabled()){
        if(cmd.op==='rollback')memoryCatalog?.enqueue(result)
        memoryCatalog?.enqueue(branch)
      }
      return {branch}
    })
    routes.post('/cancel',async req=>{
      const {attempt}=stop.parse(req.body)
      const owner=req.session().owner
      const status=app.cancel(owner,attempt)
      const running=active.get(attempt)
      if (running?.owner===owner) running.controller.abort()
      return {status}
    })
    routes.stream('/generate',(req,open)=>dispatch(req,open,false))
    if(live)routes.stream('/live/send',(req,open)=>dispatch(req,open,true))
    if(live && access)routes.stream('/live/direct',(req,open)=>dispatch(req,open,true,true))
    await mountRoutes(api,routes,session)
    async function dispatch(req:HostRequest<Session>,open:()=>EventSink,supervised:boolean,direct=false) {
      ensure(!grammar?.busy,'session-busy')
      const owner=req.session().owner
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
        return new StatusReply(409,{code:'duplicate'})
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
      if(prior) return new StatusReply(409,{code:'duplicate'})
      const controller=new AbortController()
      active.set(attempt,{controller,owner})
      // A caller that leaves mid-stream cancels the attempt; the host aborts req.signal only before the stream ends.
      const disconnect=()=>{
        controller.abort()
        app.cancel(owner,attempt)
      }
      req.signal.addEventListener('abort',disconnect,{once:true})
      if(req.signal.aborted)disconnect()
      const sink=open()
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
        await sink.write(event,controller.signal)
      }
      function finishResponse(event:Extract<StreamItem,{type:'end'}>){
        status=event.status
        sink.end(event)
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
        req.signal.removeEventListener('abort',disconnect)
        sink.end()
        const transport=approved?.gateway instanceof ProductionGateway?approved.gateway.transport:null
        deliverySummary??=summarize(status)
        inspectorHistory.record(attempt,{owner,transport:deliverySummary,
          ...(outcome?.visible!==undefined?{visibleResponse:outcome.visible}:{}),
          ...(usage?{usage}:{}),...(structure?{structure}:{}),...(observed?{inspection:{...observed,pro:{...observed.pro,kind:'retained'}}}:{})})
        if(transport?.attempts)trace('provider-dispatch-observed',{attempts:transport.attempts,httpStatus:transport.httpStatus})
        const {settings:_settings,returnedModel:_returnedModel,...metadata}=deliverySummary
        trace('terminal',{status,reasoning,transport:approved?metadata:transport,...(usage?{usage}:{})})
        if(approved?.limited && documents && profiles) {
          profiles.select('demo')
          documents.create('owner-validation-result.json',JSON.stringify({
            transport,reasoning,visibleChunks,status,durationMs:Math.round(performance.now()-started)
          }))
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
