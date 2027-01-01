import {Drafts} from './drafts.ts'
import {labelChat,listChats,startAgain} from './chat-list.ts'
import {storyMap} from './story-map.ts'
import {LocalDisplay} from './local-display.ts'
import {installBundledPreset} from './bundled-preset.ts'
import {DisplayPermissions} from './display-permissions.ts'
import {RegexConsent} from './regex-consent.ts'
import {loreSources} from './runtime-lore.ts'
import {LorebookStudio} from './lorebooks.ts'
import {GrammarService} from './grammar.ts'
import {CharacterDrafts} from './character-draft.ts'
import {Translations} from './translate.ts'
import {MemoryWriter} from './memory-writer.ts'
import { OwnerAccess } from './access.ts'
import { storyChoiceSave,worldStateSave,automaticMemorySave,memoryFactSave,memoryFactSearch,memorySummaryRedo,memorySummarySave,sessionResume,credentialChange,directRequest,resolveCandidate,action,createChat,id,pair,start,stop,workspaceDefaults,workspacePreferences,inspectComparison,manualMemoryEstimate,memoryShadowRequest,memoryCatalogRequest,backupPartLimit,
  type AttemptInspection,type StreamItem,type View,type WorkspacePreferences } from '@tavern/contracts'
import { adoptChronicle,bindingMatches,ensureUnfiled,unfiledCampaign,ensure,matches,guardOf,manualMemoryAt,overviewState,resolveManualMemory,validManualMemoryText,type Gateway,type Repository } from '@tavern/core'
import { retrieve } from '@tavern/memory-engine'
import { FakeGateway, ProductionGateway, UnconnectedGateway, type HttpTransport } from '@tavern/provider-gateway'
import { Narrative,hash } from './index.ts'
import { generate } from './generation.ts'
import { plan } from './planner.ts'
import {gatewaySettings,profileSettings} from './bound-planner.ts'
import {branchUsesPromptRegex,hasPromptRules,primePromptRegex} from './prompt-regex.ts'
import {prepareGeneration,primeGeneration,requireDispatchable} from './prepare-generation.ts'
import { LiveReviews } from './live.ts'
import {ChronicleService} from './chronicles.ts'
import {nexusEvidence,parseOmp} from '@tavern/core'
import { recover } from '@tavern/database/portable'
import {CardTransfer} from './card-transfer.ts'
import {EngineManager} from './engine.ts'
import {PersonaService} from './personas.ts'
import {CharacterLibraryService} from './characters.ts'
import {CharacterAssets} from './character-assets.ts'
import { Profiles } from './profiles.ts'
import type { BackupFolder,CredentialVault,DocumentStore,GrantStore,IndexFiles,RegexSandbox } from './platform.ts'
import {ModelLibrary,modelSettings,type LocalTokenizer} from './models.ts'
import {inspectArtifact,type InspectorPlan,type InspectionTarget} from './inspection-artifact.ts'
import {ShadowMemory} from './memory-shadow.ts'
import {MemoryCatalog} from './memory-catalog.ts'
import {WorldEngine} from './world-engine.ts'
import {WorldShadow} from './world-shadow.ts'
import {storyList} from './story-list.ts'
import {choicesOf,repliesOf,droppedChoices} from './story-choices.ts'
import {ContextExposure} from './context-exposure.ts'
import {activationInspection,compareCompilation,comparisonOptions,InspectorHistory} from './inspector.ts'
import {activeNote} from './author-note.ts'
import {chatView} from './chat-view.ts'
import {exportChat} from './chat-export.ts'
import {searchMessages} from './message-search.ts'
import {errorReply,storageProblem} from './http-errors.ts'
import {LibraryBackup,hasBackup} from './backup.ts'
import {AutomaticBackups} from './automatic-backup.ts'
import {canRemove,removeChat,removeFromLibrary} from './removal.ts'
import {engineRoutes} from './routes-engine.ts'
import {libraryRoutes} from './routes-library.ts'
import {lorebookRoutes} from './routes-lorebooks.ts'
import {BinaryReply,Routes,StatusReply,bytes,type EventSink,type HostRequest} from './host-routes.ts'
import {dispatch as dispatchRoute,type DispatchRequest} from './host-dispatch.ts'
import {randomHex} from './web.ts'

// Host composition shared by Windows and Android: services, route tables and sessions, with no transport.
// The desktop server (http.ts) mounts the tables on Fastify; the Android app dispatches to them in process.

const secret=()=>randomHex(24)
/** A paired owner session. The desktop server keeps its CSRF token beside it. */
export type HostSession={owner:string;expires:number;regex:RegexConsent;display:LocalDisplay}
/** Platform services. Features whose services are missing are not offered, as with a data-free test host. */
export type HostPlatform={
  /** Names the data root; owner access binds grants to it. */
  root?:string|undefined
  documents?:DocumentStore|undefined
  vault?:CredentialVault|undefined
  grants?:GrantStore|undefined
  transport:HttpTransport
  regex:RegexSandbox
  assets?:CharacterAssets|undefined
  indexes?:IndexFiles|undefined
  /** Without it the app makes no copies by itself. */
  backups?:BackupFolder|undefined
  /** zlib inflate for compressed PNG card chunks; without it those chunks are not read. */
  inflate?:((bytes:Uint8Array,limit:number)=>Uint8Array)|undefined
  /** Asynchronous zlib inflate, for hosts without a synchronous one (Android); bounded by `limit`. */
  inflateAsync?:((bytes:Uint8Array,limit:number)=>Promise<Uint8Array>)|undefined
}
export type HostOptions={gateway?:Gateway;tokenizers?:readonly LocalTokenizer[];welcome?:boolean;
  /** The preset file that comes with the app, when this build has one. */
  bundledPreset?:string|undefined}
/** POST routes that end a pending grammar review before they run. */
const grammarGuarded=['/characters/draft','/sessions/automatic-memory/redo','/live/review','/live/models/review','/live/models/confirm','/connections/test/review','/connections/test/confirm',
  '/connections','/connections/select','/connections/credential','/generate','/live/direct','/live/send']

export function createHost(repo:Repository,platform:HostPlatform,{gateway=new FakeGateway(),tokenizers=[],welcome=false,bundledPreset}:HostOptions={}){
  const {root:dataRoot,documents,vault,assets,indexes}=platform
  const regexSandbox=platform.regex
  const profiles=dataRoot&&documents&&vault ? new Profiles({documents,vault,transport:platform.transport}) : undefined
  const library=assets?CharacterLibraryService.open(repo,id=>assets.has(id)):null
  const personas=assets?PersonaService.open(repo,id=>assets.has(id)):null
  const behindChats=(id:string):boolean=>workspace?.backdrop?.image===id
  const usedAsset=(id:string)=>!!(library?.usesAsset(id)||personas?.usesAsset(id)||
    Object.values(repo.read().campaigns).some(campaign=>campaign.cover===id)||
    Object.values(repo.read().sessions).some(session=>session.background===id)||behindChats(id))
  /** Deletes a chat image nothing uses any more. A file that is busy now only takes up space. */
  const dropImage=(id:string|null|undefined)=>{
    if(id&&id!=='none'&&assets?.has(id))try{assets.remove(id,usedAsset)}catch{/* Still used, or left on disk. */}
  }
  const lorebooks=LorebookStudio.open(repo)
  const cards=assets&&library?new CardTransfer(library,assets,usedAsset,Date.now,lorebooks,platform.inflate,platform.inflateAsync):null
  const engine=repo.readPresets&&repo.writePresets?new EngineManager(repo,Date.now,regexSandbox):null
  const initial=recover(repo)
  const workspacePath=documents?'workspace-preferences.json':undefined
  function loadWorkspace(){
    try{
      const text=workspacePath?documents!.read(workspacePath):null
      return text===null?null:workspacePreferences.parse(JSON.parse(text))
    }catch{return null}
  }
  let workspace=loadWorkspace()
  // Scripted replies follow the interface language.
  if(gateway instanceof FakeGateway)gateway.language=()=>workspace?.language??'en'
  function saveWorkspace(path:string,value:WorkspacePreferences){
    documents!.write(path,JSON.stringify(value))
    workspace=value
    return value
  }
  if(workspacePath&&documents&&!documents.exists(workspacePath)&&!documents.exists('connections.json')&&
    !Object.keys(initial.stories).length&&!Object.keys(initial.campaigns).length&&
    !Object.keys(repo.readPresets?.().presets??{}).length&&!Object.keys(repo.readLibrary?.().characters??{}).length&&
    !Object.keys(repo.readPersonas?.().personas??{}).length)
    saveWorkspace(workspacePath,{...workspaceDefaults,autoRepairNexus:true,...(welcome?{welcome:'pending' as const,interfaceMode:'simple' as const}:{})})
  // After the check for a fresh install, which expects an empty library.
  installBundledPreset(repo,documents,bundledPreset)
  const autoRepair=()=>workspace?.autoRepairNexus===true
  const shadow=indexes?new ShadowMemory(repo,indexes,()=>workspace?.memoryShadow===true):undefined
  const catalogMemoryEnabled=()=>workspace?.memoryShadow===true&&workspace?.memoryCatalog===true
  const memoryCatalog=indexes?new MemoryCatalog(repo,indexes,catalogMemoryEnabled):undefined
  const permissions=new DisplayPermissions(documents)
  const worldEngine=new WorldEngine(repo,()=>workspace?.worldShadow===true)
  const app = new Narrative(repo, Date.now,false,autoRepair,permissions,worldEngine)
  const world=new WorldShadow(app,repo,worldEngine,()=>workspace?.worldShadow===true)
  const exposure=new ContextExposure(repo,world,()=>workspace?.contextExposure===true)
  const models=dataRoot&&documents?new ModelLibrary(documents,app):undefined
  const chronicles=new ChronicleService(app,id=>!!assets?.has(id),id=>!!profiles?.catalog().profiles.some(p=>p.id===id))
  if(Object.values(initial.stories).some(story=>!initial.sessions[story.id]))
    repo.write(state=>{for(const story of Object.values(state.stories))adoptChronicle(state,story)})
  const live=profiles && dataRoot && vault ? new LiveReviews(dataRoot,profiles,app,gateway,Date.now,models,tokenizers,vault) : undefined
  const access=dataRoot && profiles && vault && platform.grants?new OwnerAccess(dataRoot,profiles,Date.now,platform.grants,vault):undefined
  function pairing(){
    const regex=new RegexConsent(repo)
    return {regex,display:new LocalDisplay(repo,regex,regexSandbox,permissions)}
  }
  const sessions = new Set<HostSession>()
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
  const active = new Map<string,{controller:AbortController;owner:string;keep?:()=>void}>()
  let checkingConnection=0
  const auxiliary=profiles&&access&&vault?{profiles,access,models,tokenizers,vault}:undefined
  const drafts=auxiliary?new CharacterDrafts(auxiliary,()=>!!active.size):undefined
  const translations=auxiliary?new Translations(auxiliary,()=>!!active.size,(branch,owner)=>chatView(app,repo,branch,owner)):undefined
  const memoryWriter=auxiliary?new MemoryWriter(app,auxiliary,()=>!!active.size,record):undefined
  const grammar=dataRoot&&profiles&&live?new GrammarService(dataRoot,profiles,repo,gateway,
    ()=>!!active.size||live.awaitingApproval||!!checkingConnection||!!drafts?.busy,models,tokenizers,Date.now,vault):undefined
  const tables:Routes<HostSession>[]=[]
  const routes=new Routes<HostSession>()
  if(lorebooks)tables.push(lorebookRoutes<HostSession>(lorebooks))
  if(engine)tables.push(engineRoutes<HostSession>(engine))
  if(workspacePath){
    routes.get('/workspace/preferences',async()=>workspace)
    routes.post('/workspace/preferences',async req=>{
      const next=workspacePreferences.parse(req.body)
      // Legacy full-preference writes omit fields they cannot manage.
      if(!next.appearance&&workspace?.appearance)next.appearance=workspace.appearance
      if(!next.writingDictionary&&workspace?.writingDictionary)next.writingDictionary=workspace.writingDictionary
      if(next.memoryShadow===undefined&&workspace?.memoryShadow!==undefined)next.memoryShadow=workspace.memoryShadow
      if(next.memoryCatalog===undefined&&workspace?.memoryCatalog!==undefined)next.memoryCatalog=workspace.memoryCatalog
      if(next.worldShadow===undefined&&workspace?.worldShadow!==undefined)next.worldShadow=workspace.worldShadow
      if(next.contextExposure===undefined&&workspace?.contextExposure!==undefined)next.contextExposure=workspace.contextExposure
      if(next.translateTo===undefined&&workspace?.translateTo!==undefined)next.translateTo=workspace.translateTo
      if(next.quickReplies===undefined&&workspace?.quickReplies)next.quickReplies=workspace.quickReplies
      if(next.writingBar===undefined&&workspace?.writingBar!==undefined)next.writingBar=workspace.writingBar
      if(next.backdrop===undefined&&workspace?.backdrop)next.backdrop=workspace.backdrop
      if(next.messageStyle===undefined&&workspace?.messageStyle)next.messageStyle=workspace.messageStyle
      if(next.replyAlert===undefined&&workspace?.replyAlert!==undefined)next.replyAlert=workspace.replyAlert
      if(next.speech===undefined&&workspace?.speech)next.speech=workspace.speech
      const replaced=workspace?.backdrop?.image
      if(next.welcome===undefined&&workspace?.welcome!==undefined)next.welcome=workspace.welcome
      const saved=saveWorkspace(workspacePath,next)
      if(replaced!==saved.backdrop?.image)dropImage(replaced)
      if(saved.memoryShadow!==true)shadow?.close()
      if(saved.worldShadow!==true)worldEngine.clear()
      if(!catalogMemoryEnabled())memoryCatalog?.close()
      return saved
    })
  }
  if(grammar){
    routes.post('/writing/grammar/review',async req=>grammar.review(req.session(),req.body))
    routes.post('/writing/grammar/cancel',async req=>grammar.cancel(req.session(),req.body))
    routes.post('/writing/grammar/confirm',async req=>{
      ensure(!req.signal.aborted,'forbidden')
      return await grammar.confirm(req.session(),req.body,req.signal)
    })
  }
  if(translations)routes.post('/sessions/translate',async req=>{
    // On a local server a summary in the background gives way to the owner, and starts over afterwards.
    memoryWriter?.giveWay()
    try{return await translations.create(req.session().owner,req.body,req.signal)}
    finally{memoryWriter?.start()}
  })
  if(drafts)routes.post('/characters/draft',async req=>drafts.create(req.session().owner,req.body,req.signal))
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
      access.revoke();live.clear();drafts?.close();memoryWriter?.close();translations?.close()
      for(const [id,task] of active)if(task.owner===owner){task.controller.abort();app.cancel(owner,id)}
      return {revoked:true}
    })
    routes.get('/connections',async()=>profiles.catalog())
    // Encrypting a key takes time. Changes to connections wait for each other, so that a key is never
    // saved for a destination that was changed, or after its deletion, while it was being encrypted.
    let connectionChange:Promise<unknown>=Promise.resolve()
    const inTurn=<T>(change:()=>T|Promise<T>)=>{
      const turn=connectionChange.then(change)
      connectionChange=turn.catch(()=>{})
      return turn
    }
    routes.post('/connections',req=>inTurn(()=>{live.clear();lastPlans.clear();memoryWriter?.close();translations?.close();access.revoke('profile-changed');return profiles.save(req.body)}))
    routes.post('/connections/select',req=>inTurn(()=>{live.clear();lastPlans.clear();memoryWriter?.close();translations?.close();access.revoke('profile-changed');return profiles.select(id.parse(req.body))}))
    routes.post('/connections/credential',{bodyLimit:8*1024},req=>inTurn(async()=>{
      const change=credentialChange.parse(req.body)
      const catalog=profiles.catalog()
      const profile=catalog.profiles.find(item=>item.id===change.profileId)
      ensure(profile&&profile.base===change.base&&profile.provisioned===change.provisioned,'stale')
      ensure(profile.base.startsWith('https:')&&(change.operation==='delete'||profile.auth!=='keyless'),'forbidden')
      if(catalog.selected===profile.id){
        ensure(!active.size,'authorization-required')
        live.clear();lastPlans.clear();memoryWriter?.close();translations?.close();access.revoke('credential-changed')
      }
      if(change.operation==='save')await vault!.store(profile,change.key)
      else await vault!.remove(profile)
      return profiles.catalog()
    }))
    routes.post('/live/dismiss',async req=>{live.dismiss(req.session().owner,req.body);return {closed:true}})
    routes.post('/live/review',async req=>{
      await live.prime(regexSandbox,req.session().owner,req.body)
      return live.review(req.session().owner,req.body)
    })
    routes.post('/live/models/review',async req=>live.models(req.session().owner,id.parse(req.body)))
    routes.post('/live/models/confirm',async req=>{
      const {gateway}=live.consume(req.session().owner,req.body,'models')
      checkingConnection++
      const {signal}=new AbortController()
      try{return await gateway.discoverOffers?.(signal)??(await gateway.discoverModels(signal)).map(model=>({id:model}))}finally{checkingConnection--}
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
      memoryWriter?.close()
      translations?.close()
      access?.revoke('profile-changed')
      return {configuration:result}
    })
  }
  tables.push(libraryRoutes<HostSession>({library,personas,assets,cards,lorebooks,usedAsset},app))
  if(canRemove(repo)){
    routes.post('/library/remove',async req=>removeFromLibrary(repo,assets,req.body,Date.now(),behindChats))
    routes.post('/sessions/remove',async req=>{
      memoryWriter?.cancel()
      const session=removeChat(repo,assets,req.body,behindChats)
      for(const item of sessions)item.display.invalidateSession(session)
      // Reviews, retained prompts and local indexes can hold text of the chat.
      live?.clear();lastPlans.clear();inspectorHistory.clear();grammar?.invalidate()
      for(const index of [shadow,memoryCatalog])try{index?.clear()}catch{/* Derived from the chats; rebuilt when next used. */}
      return {removed:true}
    })
  }
  let automatic:AutomaticBackups|undefined
  if(documents&&assets&&hasBackup(repo)){
    const backup=new LibraryBackup(repo,documents,assets)
    routes.post('/backup/start',async()=>backup.start())
    routes.get('/backup/part/:ticket/:index',async req=>new BinaryReply('application/json',backup.part(req.params.ticket!,req.params.index!)))
    routes.post('/backup/finish',async req=>{backup.finish(String(req.body));return {closed:true}})
    routes.post('/backup/restore/start',{bodyLimit:8*1024*1024},async req=>backup.begin(req.body))
    routes.post('/backup/restore/part',{bodyLimit:backupPartLimit,binary:true},async req=>{backup.receive(bytes(req.body));return {received:true}})
    routes.post('/backup/restore/cancel',async req=>{backup.cancel(req.body);return {closed:true}})
    const working=()=>!!(active.size||checkingConnection||drafts?.busy||grammar?.busy)
    if(platform.backups)automatic=new AutomaticBackups(backup,id=>assets.read(id),platform.backups,documents,working)
    async function commit(ticket:unknown){
      // A reply in progress would be saved into a library that no longer has its chat.
      ensure(!working(),'session-busy')
      memoryWriter?.close()
      const replace=()=>{
        ensure(!working(),'session-busy')
        return backup.commit(ticket)
      }
      const {counts,workspace:restored}=automatic?await automatic.beforeRestore(replace):replace()
      worldEngine.clear()
      recover(repo)
      // The interface settings come along, but the welcome guide does not start again.
      if(restored&&workspacePath)saveWorkspace(workspacePath,{...restored,welcome:'done'})
      installBundledPreset(repo,documents,bundledPreset,true)
      live?.clear();lastPlans.clear();inspectorHistory.clear();grammar?.invalidate()
      for(const index of [shadow,memoryCatalog])try{index?.clear()}catch{/* Derived from the chats; rebuilt when next used. */}
      // Decisions about display rules were made for the previous library.
      permissions.clear()
      for(const session of sessions){session.display.close();Object.assign(session,pairing())}
      for(const owner of new Set([...sessions].map(session=>session.owner)))adoptPending(owner)
      return {counts}
    }
    routes.post('/backup/restore/commit',async req=>commit(req.body))
    routes.get('/backup/automatic',async()=>await automatic?.status()??null)
    if(automatic){
      const copies=automatic
      routes.post('/backup/automatic',async req=>copies.configure(req.body))
      routes.post('/backup/automatic/move',async()=>copies.move())
      routes.post('/backup/automatic/run',async()=>copies.copyNow())
      routes.post('/backup/automatic/restore',async req=>{
        ensure(!working(),'session-busy')
        const ticket=await copies.stage(req.body)
        try{return await commit(ticket)}catch(error){backup.cancel(ticket);throw error}
      })
      copies.start()
    }
  }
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
  routes.post('/sessions/world-state',async req=>{
    const result=chronicles.saveWorldState(req.body),{branch}=worldStateSave.parse(req.body),state=app.story(branch)
    lastPlans.delete(req.session().owner)
    // The reading starts now, so that the next request finds it done.
    worldEngine.follow(state,app.view(branch,state))
    return result
  })
  const storyNow=async(branch:string)=>{
    const state=app.story(branch),view=app.view(branch,state),read=await worldEngine.read(state,view)
    ensure(world.live(view.guard),'stale')
    return {state,view,read}
  }
  const listNow=async(branch:string)=>{
    const {state,view,read}=await storyNow(branch)
    return {...(repliesOf(view).length?{open:true}:{}),...storyList(read,undefined,droppedChoices(state,view))}
  }
  // Works in every chat. Looking at it changes and sends nothing.
  routes.get('/sessions/story/:branch',async req=>{
    return listNow(id.parse(req.params.branch!))
  })
  routes.post('/sessions/story',{bodyLimit:16*1024},async req=>{
    const input=storyChoiceSave.parse(req.body),before=await storyNow(input.branch)
    app.decideStory(before.view.guard,choicesOf(before.state,before.view,before.read,input))
    lastPlans.delete(req.session().owner)
    return listNow(input.branch)
  })
  routes.post('/sessions/resume',async req=>chronicles.resume(req.body))
  routes.get('/sessions/automatic-memory/:branch',async req=>memoryWriter?.status(id.parse(req.params.branch!),req.session().owner)??null)
  if(memoryWriter){
    routes.post('/sessions/automatic-memory',async req=>{
      const result=chronicles.saveAutomaticMemory(req.body),{branch,enabled}=automaticMemorySave.parse(req.body)
      lastPlans.delete(req.session().owner)
      if(enabled)memoryWriter.retry(branch)
      else{memoryWriter.cancel();memoryWriter.start()}
      return result
    })
    routes.get('/sessions/automatic-memory/:branch/summaries',async req=>memoryWriter.list(id.parse(req.params.branch!)))
    routes.post('/sessions/automatic-memory/summary',{bodyLimit:64*1024},async req=>{
      const {branch,summary,text,use}=memorySummarySave.parse(req.body)
      ensure(app.reviseSummary(branch,{replaces:summary,text,use})==='published','stale')
      if(use==='never')memoryWriter.summaryHidden(summary)
      lastPlans.delete(req.session().owner)
      return memoryWriter.list(branch)
    })
    routes.get('/sessions/automatic-memory/:branch/facts',async req=>app.facts(id.parse(req.params.branch!)))
    routes.post('/sessions/automatic-memory/fact',{bodyLimit:16*1024},async req=>{
      const {branch,...choice}=memoryFactSave.parse(req.body)
      ensure(app.chooseFact(branch,choice)==='published','stale')
      return app.facts(branch)
    })
    routes.get('/sessions/automatic-memory/:branch/search',async req=>memoryWriter.searchStatus(id.parse(req.params.branch!),req.session().owner))
    routes.post('/sessions/automatic-memory/search',async req=>{
      const {branch,requests}=memoryFactSearch.parse(req.body)
      return memoryWriter.search(branch,req.session().owner,requests)
    })
    routes.post('/sessions/automatic-memory/search/stop',async req=>
      memoryWriter.stopSearch(sessionResume.pick({branch:true}).parse(req.body).branch,req.session().owner))
    routes.post('/sessions/automatic-memory/redo',async req=>{
      const {branch,summary}=memorySummaryRedo.parse(req.body)
      return memoryWriter.redo(req.session().owner,branch,summary,req.signal)
    })
    routes.post('/sessions/automatic-memory/retry',async req=>{
      const {branch}=sessionResume.pick({branch:true}).parse(req.body)
      memoryWriter.retry(branch)
      return memoryWriter.status(branch,req.session().owner)
    })
  }
  routes.post('/sessions/manual-memory',{bodyLimit:64*1024},async req=>{
    const result=chronicles.saveMemory(req.body)
    lastPlans.delete(req.session().owner)
    return result
  })
  routes.post('/sessions/author-note',{bodyLimit:64*1024},async req=>{
    const result=chronicles.saveNote(req.body)
    lastPlans.clear()
    return result
  })
  routes.post('/sessions/scenario',{bodyLimit:128*1024},async req=>{
    const result=chronicles.saveScenario(req.body)
    lastPlans.clear()
    return result
  })
  routes.post('/sessions/group',async req=>{
    const result=chronicles.saveGroup(req.body)
    lastPlans.clear()
    return result
  })
  routes.post('/sessions/persona',async req=>{
    const result=chronicles.savePersona(req.body)
    lastPlans.clear()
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
  // Tells the page whether scripted replies stand in for an AI.
  routes.get('/replies',async()=>({scripted:!(gateway instanceof UnconnectedGateway)}))
  routes.get('/chats',async()=>listChats(repo))
  const unsent=new Drafts(repo,documents)
  routes.get('/drafts/:branch',async req=>{
    const branch=req.params.branch!
    return unsent.read(branch,()=>app.view(branch).history)
  })
  routes.post('/drafts',async req=>unsent.save(req.body))
  routes.post('/chats/label',async req=>{
    // A new branch name moves its epoch, which a reply in progress depends on.
    ensure(!active.size,'session-busy')
    const {replaced,...changed}=labelChat(repo,req.body,id=>!!assets?.has(id))
    dropImage(replaced)
    return changed
  })
  routes.post('/chats/again',async req=>startAgain(app,req.session().owner,req.body,(session,pins)=>lorebooks?.carry(session,pins)))
  routes.post('/chats',async req=>({branch:app.createSession(req.session().owner,createChat.parse(req.body))}))
  routes.get('/roleplay/default',async()=>{
    const binding=overviewState(repo).campaigns[unfiledCampaign]?.defaultPreset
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
  routes.post('/messages/search',async req=>searchMessages(repo,req.body))
  routes.get('/chats/:branch/export/:format',async req=>new BinaryReply('application/octet-stream',
    new TextEncoder().encode(exportChat(repo,req.params.branch!,req.params.format!))))
  routes.get('/chats/:branch/map',async req=>storyMap(repo,req.params.branch))
  routes.get('/chats/:branch',async (req):Promise<View>=>chatView(app,repo,req.params.branch!,req.session().owner,
    // The page reads a chat when it opens and after every change to it, so the engine needs no reading of its own.
    (state,view)=>worldEngine.follow(state,view)))
  function inspectionSettings(){
    const catalog=profiles?.catalog()
    const connection=catalog?.profiles.find(item=>item.id===catalog.selected)
    const target:InspectionTarget={gateway,...(connection?{connection}:{})}
    const settings=modelSettings(connection?profileSettings(connection):gatewaySettings(gateway),models,connection,tokenizers)
    return {target,settings}
  }
  function localInspection(b:string,owner:string){
    const state=app.story(b),v=app.view(b,state)
    const recent=lastPlans.get(owner)
    if(recent?.branch===b&&recent.epoch===v.guard.epoch&&recent.plan.pro.context.configuration===(v.configuration?.id??null))
      return {...recent.plan,last:true,attempt:recent.attempt}
    const {target,settings}=inspectionSettings()
    const memory=resolveManualMemory(state,v.configuration,b,v.guard.head)
    const scene=app.nextScene(v,state)
    const world=worldEngine.telling(state,v,v.sent)
    const context={...(world?{world}:{}),guard:guardOf(v.guard),story:v.story,coins:v.coins,actor:'guide',...loreSources(repo,state,scene.configuration,v.story,v.sent),...scene,persona:v.persona,
      preset:v.preset,operation:'normal' as const,mode:'normal' as const,compilation:undefined,
      ...(memory?{manualMemory:memory}:{}),
      ...app.summaries(state,v.configuration,v.sent),memories:retrieve(state,v.guard.head,'guide'),base:v.guard.head,prefix:'',resumed:false}
    const resolved=settings.resolve?.(context)??settings
    const result=plan(context,resolved.contextLimit,resolved.output,resolved.estimator,resolved)
    return {...inspectArtifact(result,context,resolved,target,'preview'),last:false}
  }
  routes.post('/inspect/world',async req=>world.inspect(req.body))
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
  /** Previews of the current branch plan without a command. */
  async function primed<T>(branch:string,plan:()=>T){
    await worldEngine.ready(app,branch)
    if(branchUsesPromptRegex(app,branch))await primePromptRegex(regexSandbox,plan)
    return plan()
  }
  routes.get('/inspect/:branch',async req=>{
    const branch=id.parse(req.params.branch!),{owner}=req.session()
    return primed(branch,()=>localInspection(branch,owner))
  })
  routes.post('/inspect/preview',async req=>{
    const command=start.parse(req.body)
    const {target,settings}=inspectionSettings()
    const input=[req.session().owner,command,settings,target.connection?.id] as const
    await primeGeneration(regexSandbox,app,...input)
    const prepared=prepareGeneration(app,...input)
    return inspectArtifact(prepared.inspection,prepared.context,prepared.settings,target,'op-'+command.key)
  })
  /** A reading of its own: it prepares the request once more and sends, stores and changes nothing. */
  routes.post('/inspect/exposure',async req=>{
    const command=start.parse(req.body)
    if(!exposure.on())return {status:'disabled'}
    const {target,settings}=inspectionSettings()
    const input=[req.session().owner,command,settings,target.connection?.id] as const
    await primeGeneration(regexSandbox,app,...input)
    return exposure.inspect(command.guard,prepareGeneration(app,...input),target)
  })
  routes.post('/inspect/activation',async req=>{
    const {target,settings}=inspectionSettings()
    return activationInspection(app,start.parse(req.body),settings,target)
  })
  routes.get('/inspect/options/:branch',async req=>comparisonOptions(app,models,id.parse(req.params.branch!)))
  routes.post('/inspect/compare',async req=>{
    const {target,settings}=inspectionSettings()
    const {owner}=req.session(),input=inspectComparison.parse(req.body)
    // Each side can choose its own preset, so either may bring rules the branch does not have.
    const compare=()=>compareCompilation(app,owner,input,settings,target)
    if(Object.values(repo.readPresets?.().presetRevisions??{}).some(hasPromptRules)||permissions.hasCards())await primePromptRegex(regexSandbox,compare)
    return compare()
  })
  routes.get('/inspect/history/:branch',async req=>inspectorHistory.choices(app,id.parse(req.params.branch!)))
  routes.get('/inspect/history/:branch/:attempt',async req=>
    inspectorHistory.detail(app,id.parse(req.params.branch!),req.session().owner,id.parse(req.params.attempt!)))
  routes.get('/inspect/quick/:branch',async req=>{
    const branch=id.parse(req.params.branch!),{owner}=req.session()
    const result=await primed(branch,()=>localInspection(branch,owner))
    return {budget:result.budget,last:result.last,status:'status' in result?result.status:'compiled',
      messages:result.messages.length,diagnostics:'diagnostics' in result?result.diagnostics.length:0,
      ...('ledger' in result?{remaining:result.ledger.remaining,reasoning:result.ledger.reasoning}:{})}
  })
  routes.get('/budget/:branch',async req=>{
    const branch=id.parse(req.params.branch!),state=app.story(branch),v=app.view(branch,state)
    const recent=lastPlans.get(req.session().owner)
    if(recent?.branch===v.guard.branch&&recent.epoch===v.guard.epoch&&
      recent.plan.pro.context.configuration===(v.configuration?.id??null))return recent.plan.budget
    const catalog=profiles?.catalog()
    const selected=catalog?.profiles.find(p=>p.id===catalog.selected)
    const manualMemory=resolveManualMemory(state,v.configuration,v.guard.branch,v.guard.head)
    if(!v.configuration?.loreConsent&&!v.configuration?.model&&!v.configuration?.preset&&!selected?.modelProfile&&manualMemory?.reason!=='included'&&!activeNote(v.configuration)&&!v.configuration?.worldState&&!v.configuration?.group)return null
    const settings=modelSettings(selected?profileSettings(selected):gatewaySettings(gateway),models,selected,tokenizers)
    const scene=app.nextScene(v,state)
    return (await primed(v.guard.branch,()=>{
      const world=worldEngine.telling(state,v,v.sent)
      return plan({...(world?{world}:{}),guard:guardOf(v.guard),story:v.story,coins:v.coins,actor:'guide',...loreSources(repo,state,scene.configuration,v.story,v.sent),...scene,persona:v.persona,
      preset:v.preset,operation:'normal',mode:'normal',compilation:undefined,
      ...(manualMemory?{manualMemory}:{}),...app.summaries(state,v.configuration,v.sent),memories:retrieve(state,v.guard.head,'guide'),base:v.guard.head,prefix:'',resumed:false},
      settings.contextLimit,settings.output,settings.estimator,settings)
    })).budget
  })
  routes.post('/candidate',async req=>{
    const {key,attempt,decision}=resolveCandidate.parse(req.body)
    const item=app.attemptStory(attempt).attempts[attempt]
    ensure(item && item.mode!=='impersonate' && !active.size,'invalid-request')
    const op=decision==='discard'?'discard':item.status==='partial'?'acceptPartial':'accept'
    app.execute(req.session().owner,{op,key,attempt})
    if(op==='accept'){
      shadow?.warm(item.branch)
      if(catalogMemoryEnabled())memoryCatalog?.enqueue(item.branch)
    }
    return {branch:item.branch}
  })
  routes.post('/action',{bodyLimit:256*1024},async req=>{
    const cmd=action.parse(req.body)
    if(cmd.op==='repair-nexus')ensure(!active.size&&!cmd.text,'invalid-request')
    const result=app.execute(req.session().owner,cmd.op==='edit'?{...cmd,op:'edit'}:{...cmd,op:cmd.op})
    const branch=cmd.op==='edit'||cmd.op==='fork'||cmd.op==='repair-nexus'?result:cmd.guard.branch
    if(cmd.op==='correct'||cmd.op==='hide'||cmd.op==='unhide'||cmd.op==='remove'||cmd.op==='restore'){
      // A summary being written may have read the message.
      memoryWriter?.cancel(branch)
      memoryWriter?.start()
    }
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
    const running=active.get(attempt)
    // Kept in the same step: nothing that arrives later can be added to it.
    try{if(running?.owner===owner)running.keep?.()}
    finally{if(running?.owner===owner)running.controller.abort()}
    return {status:app.cancel(owner,attempt)}
  })
  routes.stream('/generate',(req,open)=>dispatch(req,open,false))
  if(live)routes.stream('/live/send',(req,open)=>dispatch(req,open,true))
  if(live && access)routes.stream('/live/direct',(req,open)=>dispatch(req,open,true,true))
  tables.push(routes)
  async function dispatch(req:HostRequest<HostSession>,open:()=>EventSink,supervised:boolean,direct=false) {
    // Before any check: everything from the checks to the accepted command must stay in one synchronous step.
    if(!supervised){
      const command=start.safeParse(req.body)
      if(command.success)await primeGeneration(regexSandbox,app,req.session().owner,command.data,modelSettings(gatewaySettings(gateway),models,undefined,tokenizers))
    }else await live!.prime(regexSandbox,req.session().owner,req.body)
    ensure(!grammar?.busy&&!drafts?.busy,'session-busy')
    const owner=req.session().owner
    ensure(supervised || !profiles || profiles.catalog().selected==='demo','authorization-required')
    ensure(supervised || !(gateway instanceof UnconnectedGateway),'connection-required')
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
    const state=app.story(command.guard.branch,[attempt])
    const prior=state.receipts[attempt]
    const resume=approved?.chat?.resume
    const story=state.branches[command.guard.branch]?.story
    const configuration=story?state.sessions[story]?.configuration:undefined
    if(prior&&(state.attempts[attempt]?.compilation||state.attempts[attempt]?.modelPlan||state.attempts[attempt]?.lorePlan||state.attempts[attempt]?.manualMemoryPlan||state.attempts[attempt]?.worldPlan)){
      ensure(state.attempts[attempt]?.owner===owner,'key-conflict')
      return new StatusReply(409,{code:'duplicate'})
    }
    if(!prior)ensure(![...active.values()].some(run=>run.owner===owner),'session-busy')
    const sessionConfiguration=configuration?state.sessionConfigurations[configuration]:undefined
    const characterRevision=sessionConfiguration?sessionConfiguration.characterRevision:story?state.stories[story]?.characterRevision:null
    const enabledMemory=manualMemoryAt(state,sessionConfiguration,command.guard.branch)?.enabled
    const prepared=approved?.prepared??(()=>{
      if(prior||!command.inspectionDigest&&!characterRevision&&!sessionConfiguration?.preset&&!sessionConfiguration?.model&&!enabledMemory&&!sessionConfiguration?.worldState&&!sessionConfiguration?.loreConsent)return undefined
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
    memoryWriter?.giveWay()
    translations?.giveWay()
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
      const raw=command.completeTrackers?app.attemptStory(attempt).candidates[attempt]?.text:visible!==undefined&&contract?.mode==='continue'?
        (app.attemptStory(attempt).attempts[attempt]?.prefix??'')+visible:visible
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
      if(sessionConfiguration?.group&&command.mode==='normal'){
        const scene=app.attemptStory(attempt),{speaker}=scene.attempts[attempt]!
        if(speaker)await send({type:'round',speaker,next:app.waiting(scene,command.guard.branch,sessionConfiguration).filter(member=>member!==speaker)})
      }
      const inspection=prepared?.inspection
      if(!command.completeTrackers&&inspection&&'omp' in inspection&&inspection.omp)
        await send({type:'omp',contract:inspection.omp,prefix:app.attemptStory(attempt).attempts[attempt]!.prefix})
      const retain=direct && command.mode!=='impersonate'
      const result=outcome=await generate(retain?new Narrative(repo,Date.now,true,autoRepair,permissions):app,attemptGateway,owner,attempt,controller.signal,
        text=>send({type:'text',text}),!(direct && command.mode==='alternative'),
        approved?.chat?{digest:approved.chat.digest,exposed:text=>send({type:'exposed',text}),phase:phase=>send({type:'phase',phase})}:undefined,
        prepared?.inspection,prepared?.settings.estimator,(compiled,context)=>{
          observed=prepared?.inspection??inspectArtifact(compiled,context,gatewaySettings(gateway),{gateway},attempt)
        },keep=>{active.get(attempt)!.keep=keep})
      if('accounting' in result)usage=result.accounting
      if(resume && (result.status==='ready'||result.status==='partial')) app.execute(owner,{op:'discard',attempt:resume,key:'drop-'+command.key})
      const compiled='compiled' in result ? result.compiled : undefined
      if(result.status==='accepted'){
        shadow?.warm(command.guard.branch)
        if(catalogMemoryEnabled())memoryCatalog?.enqueue(command.guard.branch)
        // Before the reply ends for the page, which then asks for the state of the memory.
        if(compiled&&approved)memoryWriter?.observe(owner,command.guard.branch,compiled,result.visible,prepared?.settings.estimator)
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
      if(terminal==='rate-limit')memoryWriter?.limited(deliverySummary.retryAt)
      finishResponse({type:'end',status:terminal,hasInspection:!!compiled,...(approved?{transport:deliverySummary}:{})})
    } catch (err) {
      let cancelled='failed',storage=storageProblem(err)
      // A database that failed while saving the reply may refuse this too. The page must still be told how it ended.
      try{cancelled=app.cancel(owner,attempt)}catch(error){storage??=storageProblem(error)}
      status=storage??(controller.signal.aborted?cancelled:err instanceof Error && err.message==='context-overflow'?'context-overflow':'failed')
      deliverySummary=summarize(status)
      finishResponse({type:'end',status,...(approved?{transport:deliverySummary}:{})})
    } finally {
      active.delete(attempt)
      memoryWriter?.start()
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
  function beforePost(path:string){
    if(!grammar||!grammarGuarded.includes(path))return
    ensure(!grammar.busy,'session-busy')
    grammar.invalidate()
  }
  function afterPost(){
    for(const s of sessions)s.display.check()
  }
  // A desktop restart pairs a new owner (it is derived from the pairing secret), which hid an alternative or
  // partial reply left from before and kept it blocking that session's lorebook changes. The new owner takes
  // over pending replies whose owner has no open session, so they show again for accept or discard. Nothing is
  // accepted or discarded here, and replies of a live session are never taken.
  function adoptPending(owner:string){
    const live=new Set([...sessions].map(session=>session.owner))
    const orphaned=(attempt:{owner:string;status:string})=>attempt.owner!==owner&&!live.has(attempt.owner)&&
      (attempt.status==='ready'||attempt.status==='partial')
    if(!Object.values(repo.read().attempts).some(orphaned))return
    repo.write(state=>{for(const attempt of Object.values(state.attempts))if(orphaned(attempt))attempt.owner=owner})
  }
  function openSession(owner:string,expires:number){
    const session={owner,expires,...pairing()}
    sessions.add(session)
    return session
  }
  return {
    tables,
    /** Opens the first owner session; `owner` is derived from the pairing secret. */
    pair(owner:string,expires=Infinity){
      // What the owner may do is known when `ready` resolves. Until then nothing is allowed.
      void access?.pair(owner)
      adoptPending(owner)
      return openSession(owner,expires)
    },
    /** After pairing: resolves when a remembered grant was read. */
    ready:async()=>{await access?.settled()},
    /** Replaces a session, ending its reviews, grammar run and display work. */
    renew(old:HostSession,expires=Infinity){
      live?.clear()
      grammar?.close()
      drafts?.close()
      memoryWriter?.close()
      translations?.close()
      old.display.close()
      sessions.delete(old)
      return openSession(old.owner,expires)
    },
    /** Runs before every POST handler; `path` excludes the /api prefix and query. */
    beforePost,
    /** Runs after every POST reply so display work sees the change. */
    afterPost,
    /** In-process call for hosts without an HTTP server. */
    async dispatch(request:DispatchRequest<HostSession>){
      if(request.method==='POST')beforePost(request.path)
      try{return await dispatchRoute(tables,request)}
      finally{if(request.method==='POST')afterPost()}
    },
    /** Stops work, waits for `drain` (the transport closing), then releases services and the repository. */
    async close(drain?:()=>Promise<void>){
      grammar?.close()
      drafts?.close()
      memoryWriter?.close()
      worldEngine.close()
      translations?.close()
      for(const {controller} of active.values()) controller.abort()
      for(const s of sessions)s.display.close()
      await automatic?.close()
      await drain?.()
      // A grant that is not written in time is asked for again.
      let late:ReturnType<typeof setTimeout>|undefined
      await Promise.race([access?.settled(),new Promise(done=>{late=setTimeout(done,5000)})])
      clearTimeout(late)
      lastPlans.clear()
      sessions.clear()
      shadow?.close()
      memoryCatalog?.close()
      repo.close()
    }
  }
}
export type Host=ReturnType<typeof createHost>
