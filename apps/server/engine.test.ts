import {expect,test} from 'vitest'
import {MemoryRepository} from '@tavern/database'
import {Narrative} from './src/index.ts'
import {ChronicleService} from './src/chronicles.ts'
import {EngineManager} from './src/engine.ts'
import {engineFixture,balanced,concise} from '../../test/fixtures/engine-reference.ts'
import {nodeRegexSandbox} from './src/regex-sandbox.ts'

test('import is bounded, owner-scoped, explicitly confirmed and preserves inert metadata',()=>{
  let now=0
  const repo=new MemoryRepository(),manager=new EngineManager(repo,()=>now,nodeRegexSandbox)
  const input=manager.stage('owner',engineFixture)
  expect(input.orders.map(scope=>scope.id)).toEqual(['100000','100001'])
  expect(input.scripts).toBe(1)
  expect(input.trackers).toHaveLength(16)
  expect(input.diegetic).toHaveLength(17)
  expect(input.macros).toEqual(['user'])
  expect(manager.list()).toHaveLength(0)
  expect(()=>manager.confirm('other',{ticket:input.ticket,name:'Synthetic'})).toThrow('preset-stage-expired')
  const editor=manager.confirm('owner',{ticket:input.ticket,name:'Synthetic'})
  expect(()=>manager.confirm('owner',{ticket:input.ticket,name:'Synthetic'})).toThrow('preset-stage-expired')
  expect(repo.readPresets().presetRevisions[editor.base.revision]?.source.extensions).toMatchObject({regex_scripts:[{findRegex:'('}]})
  expect(JSON.stringify(input)).not.toContain('<strong')
  const expired=manager.stage('owner',engineFixture)
  now+=5*60*1000
  expect(()=>manager.confirm('owner',{ticket:expired.ticket,name:'Late'})).toThrow('preset-stage-expired')
  expect(()=>manager.stage('owner',Buffer.alloc(1024*1024+1))).toThrow('card-json-size')
})

test('edits preserve scope, metadata and history; invalid dependencies and stale writes fail',()=>{
  const repo=new MemoryRepository(),manager=new EngineManager(repo,Date.now,nodeRegexSandbox)
  const stage=manager.stage('owner',engineFixture)
  const old=manager.confirm('owner',{ticket:stage.ticket,name:'Scope fixture'})
  const draft=structuredClone(old.draft)
  draft.modules.find(module=>module.id===concise)!.name='Short'
  const first=draft.orders[0]!,second=draft.orders[1]!
  const before=structuredClone(second)
  const index=first.entries.findIndex(row=>row.module===concise)
  first.entries.splice(0,0,first.entries.splice(index,1)[0]!)
  for(const row of first.entries)if(row.module===concise||row.module===balanced)row.enabled=true
  const preview=manager.preview({base:old.base,draft,order:first.id,strategy:'native',mode:'normal',group:false})
  expect(preview.trace.find(row=>row.module===balanced)).toMatchObject({reason:'conflict',rule:'shortest-length'})
  const compat=manager.preview({base:old.base,draft,order:first.id,strategy:'compatibility',mode:'normal',group:false})
  expect(compat.ordered).toContain(balanced)
  const saved=manager.save({base:old.base,draft})
  expect(saved.number).toBe(2)
  expect(saved.draft.orders[1]).toEqual(before)
  expect(manager.read(old.base).draft).toEqual(old.draft)
  const records=repo.readPresets().presetRevisions
  expect(records[saved.base.revision]?.modules.find(module=>module.id===concise)?.source).toEqual(
    records[old.base.revision]?.modules.find(module=>module.id===concise)?.source)
  expect(records[saved.base.revision]?.orders[0]?.entries[0]?.source).toMatchObject({keep:'local'})
  expect(()=>manager.save({base:old.base,draft})).toThrow('stale')
  const cyclic=structuredClone(saved.draft)
  cyclic.modules.find(module=>module.id===concise)!.dependencies=[{module:balanced,kind:'requires'}]
  cyclic.modules.find(module=>module.id===balanced)!.dependencies=[{module:concise,kind:'requires'}]
  expect(()=>manager.save({base:saved.base,draft:cyclic})).toThrow('dependency-cycle')
  expect(()=>manager.save({base:saved.base,draft:{...draft,orders:[first]}})).toThrow('scope-change')
  const restored=manager.restore({base:saved.base,source:old.base.revision})
  expect(restored.draft).toEqual(old.draft)
  expect(restored.number).toBe(3)
  const copy=manager.duplicate(restored.base)
  expect(copy.base.preset).not.toBe(restored.base.preset)
  const archived=manager.archive({base:restored.base,archived:true})
  expect(archived.archived).toBe(true)
  expect(manager.archive({base:archived.base,archived:false}).archived).toBe(false)
})

test('campaign defaults pin only new sessions and explicit changes preserve historical attempts',()=>{
  const repo=new MemoryRepository(),manager=new EngineManager(repo,Date.now,nodeRegexSandbox)
  const app=new Narrative(repo,()=>42),chronicles=new ChronicleService(app,()=>true,()=>true)
  const campaign=chronicles.campaign({title:'Harbor',description:'',cover:null,character:null,defaultCharacterRevision:null,defaultPersonaRevision:null})
  const create=(name:string)=>chronicles.create('owner',{key:name,title:name,campaign:campaign.id,provider:null,opening:{kind:'empty'}}).branch
  const oldSession=create('Existing')
  const revision=manager.create({name:'Custom'})
  const binding={...revision.base,order:'default',strategy:'native'}
  const target=manager.bindings().campaigns.find(item=>item.id===campaign.id)!
  manager.bind({kind:'campaign',target:target.id,expected:target.expected,binding})
  expect(()=>manager.bind({kind:'campaign',target:target.id,expected:target.expected,binding:null})).toThrow('stale')
  expect(repo.read().sessionConfigurations[oldSession]?.preset).toBeUndefined()
  const next=create('New')
  expect(repo.read().sessionConfigurations[next]?.preset).toEqual(binding)
  const attempt=app.execute('owner',{op:'begin',mode:'normal',key:'turn',guard:app.view(next).guard,text:'Check the pier.'})
  app.finish('owner',attempt,'Safe passage.','stop')
  app.execute('owner',{op:'accept',attempt,key:'accept'})
  const v2=manager.save({base:revision.base,draft:{...revision.draft,name:'Revised'}})
  expect(repo.read().sessionConfigurations[next]?.preset).toEqual(binding)
  manager.bind({kind:'session',target:next,expected:next,binding:{...binding,revision:v2.base.revision}})
  const config=repo.read().sessions[next]!.configuration
  expect(repo.read().attempts[attempt]?.configuration).toBe(next)
  expect(repo.read().sessionConfigurations[config]?.preset?.revision).toBe(v2.base.revision)
  manager.bind({kind:'session',target:next,expected:config,binding:null})
  expect(repo.read().sessionConfigurations[repo.read().sessions[next]!.configuration]?.preset).toBeNull()
  expect(repo.read().sessionConfigurations[next]?.preset).toEqual(binding)
})

test('switches pressed in a chat change that chat alone, in one step, and keep what was edited in the library',()=>{
  const repo=new MemoryRepository(),manager=new EngineManager(repo,Date.now,nodeRegexSandbox),app=new Narrative(repo,()=>42)
  const input=manager.stage('owner',engineFixture),first=manager.confirm('owner',{ticket:input.ticket,name:'Harbor'})
  const chat=app.execute('owner',{op:'create',key:'chat',title:'Chat'}),peer=app.execute('owner',{op:'create',key:'peer',title:'Peer'})
  const binding={...first.base,order:'100001',strategy:'native'}
  for(const target of [chat,peer])manager.bind({kind:'session',target,expected:target,binding})
  const config=(id:string)=>repo.read().sessionConfigurations[repo.read().sessions[id]!.configuration]!
  const state=(revision:string,module:string,order='100001')=>
    repo.readPresets().presetRevisions[revision]!.orders.find(item=>item.id===order)!.entries.find(row=>row.module===module)!.enabled
  const was=state(first.base.revision,balanced)
  // The text was edited in the library, and that revision has other switches.
  const edited=manager.save({base:first.base,draft:{...first.draft,
    modules:first.draft.modules.map(module=>module.id===concise?{...module,template:'Edited in the library.'}:module),
    orders:first.draft.orders.map(order=>({...order,entries:order.entries.map(row=>row.module===concise?{...row,enabled:true}:row)}))}})
  const press=(changes:object)=>manager.adjust({session:chat,expected:config(chat).id,switches:[],texts:[],...changes})
  const {revision}=press({switches:[{module:balanced,enabled:!was}]})
  expect(config(chat).preset).toEqual({...binding,revision})
  expect(config(peer).preset).toEqual(binding)
  const saved=repo.readPresets().presetRevisions[revision]!
  expect(saved.prior).toBe(edited.base.revision)
  expect(state(revision,balanced)).toBe(!was)
  expect(state(revision,balanced,'100000')).toBe(state(first.base.revision,balanced,'100000'))
  expect(state(revision,concise)).toBe(state(first.base.revision,concise))
  expect(saved.modules.find(module=>module.id===concise)?.template).toBe('Edited in the library.')
  expect(saved.source).toEqual(repo.readPresets().presetRevisions[first.base.revision]!.source)
  // Nothing to change, nothing saved.
  const count=Object.keys(repo.readPresets().presetRevisions).length,before=config(chat).id
  expect(press({switches:[{module:balanced,enabled:!was}]}).revision).toBe(revision)
  expect(config(chat).id).toBe(before)
  // What can not work is refused whole.
  expect(()=>press({texts:[{module:concise,template:'Roll {{unheardof::1}}'}],switches:[{module:concise,enabled:true}]})).toThrow('unsupported-macro')
  expect(()=>press({switches:[{module:'missing',enabled:true}]})).toThrow('invalid-module')
  expect(()=>manager.adjust({session:chat,expected:chat,switches:[{module:balanced,enabled:was}],texts:[]})).toThrow('stale')
  const attempt=app.execute('owner',{op:'begin',mode:'normal',key:'turn',guard:app.view(chat).guard,text:'Look at the pier.'})
  expect(()=>press({switches:[{module:balanced,enabled:was}]})).toThrow('session-busy')
  app.cancel?.('owner',attempt)
  expect(Object.keys(repo.readPresets().presetRevisions)).toHaveLength(count)
})
