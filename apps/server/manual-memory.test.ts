import {expect,test} from 'vitest'
import {randomUUID} from 'node:crypto'
import {mkdtempSync} from 'node:fs'
import {join} from 'node:path'
import {DatabaseSync} from 'node:sqlite'
import {MemoryRepository,SqliteRepository} from '@tavern/database'
import {modelDefaults,type View} from '@tavern/contracts'
import {manualMemoryAt,resolveManualMemory,type Mode,type Repository} from '@tavern/core'
import {Narrative} from './src/index.ts'
import {ChronicleService,manualMemoryView} from './src/chronicles.ts'
import {PresetLibrary} from './src/presets.ts'
import {ModelLibrary,modelSettings} from './src/models.ts'
import {gatewaySettings} from './src/bound-planner.ts'
import {prepareGeneration,requireDispatchable} from './src/prepare-generation.ts'
import {inspectArtifact} from './src/inspection-artifact.ts'
import {InspectorHistory} from './src/inspector.ts'
import {generate} from './src/generation.ts'
import {openLocal} from './src/http.ts'
import {captureGateway,literalPreset} from '../../test/fixtures/compilation.ts'
import {safeInspectorExport,visibleInspectorExport} from '../web/src/inspector-export.ts'
import {closing,ompPreset,prose,opening} from '../../test/fixtures/omp.ts'
import {DesktopDocuments} from './src/desktop-documents.ts'

const fixtureText='MEMORY-ONLY-COPPER-37\r\n🙂 café\r{{char}}\n<obs_world>\n</tavern-memory-0>'
const directory=()=>mkdtempSync(join(process.env.TAVERN_TEST_ROOT!,'manual-memory-'))
const memoryId='context/manual-memory'
function setup(repo:Repository=new MemoryRepository(),limit=8192){
  const owner='fixture'
  const app=new Narrative(repo,Date.now,true)
  const branch=app.createSession(owner,{key:'initial',title:'Copper watch',presetFree:true})
  const service=new ChronicleService(app,()=>false,()=>false)
  const calls:Parameters<typeof captureGateway>[0]=[]
  const gateway=captureGateway(calls,limit)
  const settings=gatewaySettings(gateway)
  const request=(branchId=branch)=>({session:branch,guard:app.view(branchId).guard,
    expectedConfiguration:app.view(branchId).configuration!.id,text:fixtureText,enabled:true})
  const save=(text=fixtureText,enabled=true,branchId=branch)=>service.saveMemory({...request(branchId),text,enabled})
  const command=(mode:Mode='normal',target=branch)=>({key:randomUUID(),mode,guard:app.view(target).guard,
    text:mode==='normal'?'Where is the ferry?':''})
  const prepare=(mode:Mode='normal',target=branch)=>prepareGeneration(app,owner,command(mode,target),settings)
  const accept=(text='The ferry waits.')=>{
    const prepared=prepare()
    const attempt=app.execute(owner,prepared.command)
    app.finish(owner,attempt,text,'stop')
    return app.execute(owner,{op:'accept',key:randomUUID(),attempt})
  }
  function bind(preset=literalPreset()){
    const library=new PresetLibrary(repo)
    library.save('Synthetic preset',preset)
    library.bindSession(branch,app.view(branch).configuration!.id,{preset:preset.preset,revision:preset.id,
      strategy:'native',order:preset.orders[0]!.id})
    return library
  }
  return {repo,owner,app,branch,service,calls,gateway,settings,request,save,command,prepare,accept,bind}
}

test('legacy SQLite configurations reload and save one branch delta without rewriting history',()=>{
  const storage=directory(),file=join(storage,'stories.sqlite')
  const h=setup(new SqliteRepository(file))
  h.repo.close()
  const repo=new SqliteRepository(file)
  const app=new Narrative(repo,Date.now)
  const service=new ChronicleService(app,()=>false,()=>false)
  try{
    const config=app.view(h.branch).configuration!
    expect(config.manualMemory).toBeUndefined()
    const request={session:h.branch,guard:app.view(h.branch).guard,expectedConfiguration:config.id,
      text:'🙂'.repeat(4000),enabled:true}
    for(const text of ['🙂'.repeat(4001),'broken\ud800','\udfff','  ']){
      expect(()=>service.saveMemory({...request,text})).toThrow('invalid-text')
    }
    const first=service.saveMemory(request)
    expect(first.memory.text.length).toBe(8000)
    const stale=new ChronicleService(app,()=>false,()=>false)
    expect(()=>stale.saveMemory({...request,text:'Other window'})).toThrow('stale')
    const second=service.saveMemory({...request,expectedConfiguration:first.configuration.id,text:fixtureText})
    const presets=new PresetLibrary(repo),preset=literalPreset()
    presets.save('Fixture',preset)
    const bound=presets.bindSession(h.branch,second.configuration.id,{preset:preset.preset,revision:preset.id,
      strategy:'native',order:'main'})
    const models=new ModelLibrary(new DesktopDocuments(storage),app)
    const model=models.save({id:randomUUID(),expected:null,fields:{...modelDefaults(),model:'synthetic-model',name:'Synthetic model',scope:'offline'}})
    models.bind({branch:h.branch,configuration:bound,model:{profile:{id:model.id,revision:model.revision}}})
    const before=repo.read()
    expect(app.view(h.branch).configuration?.manualMemory).toBeUndefined()
    expect(manualMemoryAt(before,app.view(h.branch).configuration,h.branch)).toMatchObject({text:fixtureText,revision:second.configuration.id})
    expect(JSON.stringify(service.list())).not.toContain('MEMORY-ONLY-COPPER-37')
    const current=app.view(h.branch).configuration!.id
    const disabled=service.saveMemory({...request,expectedConfiguration:current,text:fixtureText,enabled:false})
    expect(disabled.memory).toMatchObject({enabled:false,anchor:second.memory.anchor,text:fixtureText})
    const cleared=service.saveMemory({...request,expectedConfiguration:disabled.configuration.id,text:'',enabled:false})
    expect(cleared.memory.text).toBe('')
    expect(repo.read().sessionConfigurations[second.configuration.id]?.manualMemory?.text).toBe(fixtureText)
    expect(repo.read().sessionConfigurations[first.configuration.id]?.manualMemory?.text).toBe(request.text)
    expect(repo.read().sessionConfigurations[config.id]).toEqual(config)
    expect(()=>repo.write(state=>{
      const revision=state.sessionConfigurations[cleared.configuration.id]!
      revision.manualMemory!.text='Rewritten'
    })).toThrow('immutable')
  }finally{repo.close()}
  const reloaded=new SqliteRepository(file)
  try{
    const state=reloaded.read()
    const versions=Object.values(state.sessionConfigurations)
    expect(versions.filter(item=>item.manualMemory?.text===fixtureText)).toHaveLength(2)
    expect(state.sessionConfigurations[state.sessions[h.branch]!.configuration]?.manualMemory).toMatchObject({text:'',enabled:false})
  }finally{reloaded.close()}
})

test('SQLite startup rejects unknown or out-of-scope memory records',()=>{
  const file=join(directory(),'stories.sqlite'),h=setup(new SqliteRepository(file))
  const saved=h.save(),config=h.repo.read().sessionConfigurations[saved.configuration.id]!
  const other=h.app.createSession(h.owner,{key:'wrong-scope',title:'Other story'})
  const outside=h.app.view(other).guard.head
  h.repo.close()
  for(const change of [{unexpected:true},{branch:other},{anchor:outside},{text:'\ud800'}]){
    const db=new DatabaseSync(file)
    try{
      const invalid={...config,manualMemory:{...config.manualMemory,...change}}
      db.prepare('UPDATE sessionConfigurations SET data=? WHERE id=?').run(JSON.stringify(invalid),config.id)
    }finally{db.close()}
    expect(()=>new SqliteRepository(file)).toThrow('invalid-manual-memory')
  }
})

test('lineage follows the actual operation base and starts a fork with a copy, and keeps the entries of branches and sessions apart',()=>{
  const h=setup()
  const root=h.app.view(h.branch).guard.head
  const head=h.accept(),saved=h.save()
  const oldRequest=h.request()
  expect(h.prepare().inspection.manualMemory).toMatchObject({reason:'included',anchor:head})
  for(const mode of ['continue','regenerate','alternative','impersonate'] as const){
    const staged=h.prepare(mode)
    // A draft comes after the last message, so it has the memory saved there. The others replace that message.
    const draft=mode==='impersonate'
    expect(staged.inspection.manualMemory).toMatchObject({reason:draft?'included':'anchor-excluded'})
    expect(staged.inspection.messages.some(item=>item.content.includes(fixtureText))).toBe(draft)
    if(mode==='continue')expect(staged.context.prefix).toBe('The ferry waits.')
  }
  const fork=h.app.execute(h.owner,{op:'fork',key:randomUUID(),guard:h.app.view(h.branch).guard,target:head})
  // A copy, with its own revision. The branch it came from has the one it had.
  expect(h.prepare('normal',fork).inspection.manualMemory).toMatchObject({reason:'included',anchor:head})
  expect(h.prepare('normal',fork).inspection.messages.filter(item=>item.content.includes(fixtureText))).toHaveLength(1)
  expect(h.prepare().inspection.manualMemory).toMatchObject({reason:'included',revision:saved.configuration.id})
  const forkMemory=h.save('FORK-ONLY-72',true,fork)
  expect(h.prepare().inspection.messages.some(item=>item.content.includes('FORK-ONLY-72'))).toBe(false)
  expect(h.prepare('normal',fork).inspection.messages.some(item=>item.content.includes(fixtureText))).toBe(false)
  expect(forkMemory.memory.text).toBe('FORK-ONLY-72')
  const other=h.app.createSession(h.owner,{key:'other',title:'Other'})
  expect(h.prepare('normal',other).inspection.manualMemory).toBeUndefined()
  expect(()=>h.service.saveMemory({...h.request(),guard:h.app.view(other).guard})).toThrow('stale')
  const edited=h.app.execute(h.owner,{op:'edit',key:randomUUID(),guard:h.app.view(h.branch).guard,target:head,text:'The ferry departs.'})
  expect(edited).toBe(h.branch)
  expect(h.prepare().inspection.manualMemory).toMatchObject({reason:'anchor-excluded',revision:saved.configuration.id})
  const recovery=h.app.execute(h.owner,{op:'rollback',key:randomUUID(),guard:h.app.view(h.branch).guard,target:root})
  // Out of use before the rollback, and so in the copy of the old end.
  expect(h.prepare('normal',recovery).inspection.manualMemory).toMatchObject({reason:'anchor-excluded',anchor:head})
  expect(h.prepare('normal',recovery).inspection.messages.some(item=>item.content.includes(fixtureText))).toBe(false)
  expect(()=>h.service.saveMemory({...oldRequest,expectedConfiguration:h.app.view(h.branch).configuration!.id})).toThrow('stale')
  expect(()=>h.save('A rewritten memory')).toThrow('memory-reanchor-required')
  const reanchored=h.service.saveMemory({...h.request(),reanchor:true})
  expect(reanchored.memory).toMatchObject({anchor:root,anchorExcluded:false})
  h.accept()
  expect(h.prepare('continue').inspection.manualMemory).toMatchObject({reason:'included',anchor:root})
})

test.each(['native without a preset','bound preset'])('%s retains one literal memory block and blocks overflow',async kind=>{
  const h=setup()
  if(kind==='bound preset')h.bind()
  const baseline=h.prepare()
  const saved=h.save()
  const included=h.prepare()
  const {inspection}=included
  expect(inspection.manualMemory).toMatchObject({revision:saved.configuration.id,reason:'included'})
  expect(inspection.messages.filter(message=>message.content.includes(fixtureText))).toHaveLength(1)
  const block=inspection.messages[0]!
  expect(block).toMatchObject({role:'system',content:expect.stringContaining('<tavern-memory-1>\n'+fixtureText+'\n</tavern-memory-1>')})
  expect(inspection.messages.slice(1)).toEqual(baseline.inspection.messages)
  expect(inspection.trace.find(item=>item.id===memoryId)).toMatchObject({position:0,depth:null,cost:expect.any(Number)})
  if('ledger' in inspection)expect(inspection.ledger.costs.state).toBeGreaterThan(0)
  const artifact=inspectArtifact(inspection,included.context,included.settings,{gateway:h.gateway},'local')
  expect(visibleInspectorExport(artifact)).not.toContain('MEMORY-ONLY-COPPER-37')
  expect(safeInspectorExport(artifact)).not.toContain('MEMORY-ONLY-COPPER-37')
  const id=h.app.execute(h.owner,included.command)
  expect(()=>h.save('Changed during generation')).toThrow('session-busy')
  await generate(h.app,h.gateway,h.owner,id,new AbortController().signal,async()=>{},true,undefined,inspection)
  expect(h.calls).toEqual([{content:inspection.messages}])
  expect(h.repo.read().attempts[id]?.manualMemoryPlan?.digest).toBe(inspection.digest)
  const old=h.repo.read().attempts[id]!
  h.save('Replacement note')
  const history=new InspectorHistory()
  history.record(id,{owner:h.owner,inspection:artifact,transport:{gateway:true,elapsedMs:0,status:'accepted'}})
  const historical=history.detail(h.app,h.branch,h.owner,id)
  expect(historical).toMatchObject({digest:inspection.digest,manualMemory:inspection.manualMemory,context:{configuration:old.configuration}})
  expect(historical.inspection?.messages[0]?.content).toContain(fixtureText)
  const fork=h.app.execute(h.owner,{op:'fork',key:randomUUID(),guard:h.app.view(h.branch).guard,target:h.app.view(h.branch).guard.head})
  const sibling=history.detail(h.app,fork,h.owner,id)
  expect(sibling.attempt.id).toBe(id)
  expect(sibling).not.toHaveProperty('manualMemory')
  expect(sibling).not.toHaveProperty('inspection')
  h.save('X'.repeat(8000))
  const before=h.repo.read()
  const staged=prepareGeneration(h.app,h.owner,h.command(),{...h.settings,contextLimit:500})
  expect(staged.inspection).toMatchObject({status:'blocked',messages:[],diagnostics:expect.arrayContaining([
    expect.objectContaining({code:'manual-memory-overflow'})])})
  expect(()=>requireDispatchable(staged.inspection)).toThrow('compilation-blocked')
  expect(h.repo.read()).toEqual(before)
  expect(h.calls).toHaveLength(1)
  const enabled=h.prepare()
  h.save('X'.repeat(8000),false)
  expect(h.prepare().inspection.manualMemory).toMatchObject({reason:'disabled'})
  expect(h.prepare().inspection.messages.some(message=>message.content.includes('X'.repeat(80)))).toBe(false)
  expect(()=>h.app.execute(h.owner,enabled.command)).toThrow('stale')
  h.save('A short memory')
  const tampered=h.prepare()
  const next=h.app.execute(h.owner,tampered.command)
  await expect(generate(h.app,h.gateway,h.owner,next,new AbortController().signal,async()=>{},true,undefined,
    {...tampered.inspection,messages:tampered.inspection.messages.slice(1)})).rejects.toThrow('stale')
  expect(h.calls).toHaveLength(1)
})

test('resumed attempts keep their pinned memory and tracker repair excludes it without parsing memory text',()=>{
  const h=setup()
  const saved=h.save()
  const staged=h.prepare()
  const attempt=h.app.execute(h.owner,staged.command)
  expect(h.app.finish(h.owner,attempt,'A partial narrative','length')).toBe('partial')
  const models=new ModelLibrary(new DesktopDocuments(directory()),h.app)
  const model=models.save({id:randomUUID(),expected:null,fields:{...modelDefaults(),model:'synthetic-model',name:'Synthetic model',scope:'offline'}})
  models.bind({branch:h.branch,configuration:saved.configuration.id,model:{profile:{id:model.id,revision:model.revision}}})
  const resumed=prepareGeneration(h.app,h.owner,h.command('continue'),modelSettings(h.settings,models),'offline-v1',attempt)
  expect(resumed.inspection.manualMemory).toMatchObject({revision:saved.configuration.id,reason:'included'})
  expect(resumed.context.configuration?.id).toBe(saved.configuration.id)
  expect(resumed.context.prefix).toBe('A partial narrative')

  const bound=setup()
  bound.bind(ompPreset())
  bound.save()
  const parent=bound.prepare()
  const normal=bound.app.execute(bound.owner,parent.command)
  const incomplete=[opening,prose,closing].join('\n\n')
  bound.app.finish(bound.owner,normal,incomplete,'stop')
  bound.app.execute(bound.owner,{op:'accept',key:randomUUID(),attempt:normal})
  const repair=prepareGeneration(bound.app,bound.owner,{...bound.command('continue'),completeTrackers:true},bound.settings)
  expect(repair.context.trackerRepair).toBeDefined()
  expect(repair.inspection.manualMemory).toMatchObject({reason:'tracker-repair'})
  expect(repair.inspection.messages.some(message=>message.content.includes(fixtureText))).toBe(false)
  const view=bound.app.view(bound.branch)
  expect(manualMemoryView(bound.repo.read(),view.configuration,bound.repo.read().branches[bound.branch]!)).toMatchObject({anchorExcluded:false})
  expect(resolveManualMemory(bound.repo.read(),view.configuration,bound.branch,view.guard.head)).toMatchObject({reason:'included'})
})

test('model normalization keeps manual memory required, identifiable and absent from merged-message exports',()=>{
  const h=setup()
  const models=new ModelLibrary(new DesktopDocuments(directory()),h.app)
  const profile=models.save({id:randomUUID(),expected:null,fields:{...modelDefaults(),model:'synthetic-model',
    name:'Local normalized model',scope:'offline',roles:['developer','user','assistant'],normalization:'system-as-developer',consecutive:'merge'}})
  models.bind({branch:h.branch,configuration:h.app.view(h.branch).configuration!.id,
    model:{profile:{id:profile.id,revision:profile.revision}}})
  h.save()
  const prepared=prepareGeneration(h.app,h.owner,h.command(),modelSettings(h.settings,models))
  const artifact=inspectArtifact(prepared.inspection,prepared.context,prepared.settings,{gateway:h.gateway},'merged')
  expect(artifact.pro.request?.roles[0]).toBe('developer')
  expect(artifact.messages[0]?.content).toContain(fixtureText)
  expect(artifact.messages[0]?.content).toContain('Write as')
  expect(artifact.pro.projectedSources?.[0]).toContainEqual({id:memoryId,category:'state',trace:memoryId})
  expect(visibleInspectorExport(artifact)).not.toContain('MEMORY-ONLY-COPPER-37')
})

test('paired legacy dispatch preflights enabled memory before persisting the turn or calling the gateway',async()=>{
  const h=setup(new MemoryRepository(),500)
  const host=await openLocal(h.repo,h.gateway,false)
  try{
    const headers:Record<string,string>={origin:host.origin,'content-type':'application/json'}
    const api=(path:string,body?:unknown)=>fetch(host.origin+'/api/'+path,{headers,
      ...(body===undefined?{}:{method:'POST',body:JSON.stringify(body)})})
    headers.cookie=(await api('pair',{code:host.link.split('=')[1]})).headers.get('set-cookie')!.split(';')[0]!
    const save={...h.request(),text:'X'.repeat(8000)}
    expect((await api('sessions/manual-memory',save)).ok).toBe(false)
    headers['x-csrf']=(await (await api('session')).json()).csrf
    expect((await api('sessions/manual-memory',save)).ok).toBe(true)
    expect((await api('sessions/manual-memory',save)).status).toBe(409)
    const before=h.repo.read()
    const command=h.command()
    const denied=await api('generate',command)
    expect(denied.status).toBe(400)
    expect(await denied.json()).toMatchObject({code:'compilation-blocked',inspection:{diagnostics:[
      {code:'manual-memory-overflow',severity:'blocked'}]}})
    expect(h.repo.read()).toEqual(before)
    expect(h.calls).toEqual([])
    expect((await api('sessions/manual-memory',{...h.request(),enabled:false})).ok).toBe(true)
    const resent=await api('generate',command)
    expect(await resent.text()).toContain('"status":"accepted"')
    expect(h.calls).toHaveLength(1)
    expect((await (await api('chats/'+h.branch)).json() as View).manualMemory?.enabled).toBe(false)
  }finally{await host.close()}
})
