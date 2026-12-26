import {expect,test} from 'vitest'
import {randomUUID} from 'node:crypto'
import {DatabaseSync} from 'node:sqlite'
import {mkdtempSync} from 'node:fs'
import {join} from 'node:path'
import {MemoryRepository,SqliteRepository,restore} from '@tavern/database'
import {defaultLoreSettings,loreBudget,type Message,type Mode} from '@tavern/core'
import type {StudioLoreSettings} from '@tavern/contracts'
import {LorebookStudio} from './src/lorebooks.ts'
import {Narrative} from './src/index.ts'
import {prepareGeneration} from './src/prepare-generation.ts'
import {generate} from './src/generation.ts'
import {PresetLibrary} from './src/presets.ts'
import {gatewaySettings} from './src/bound-planner.ts'
import {captureGateway,literalPreset} from '../../test/fixtures/compilation.ts'

const owner='tester',dialect='sillytavern-1.19.1'
// Synthetic SillyTavern 1.19.1 world file using regex keys, recursion and timed effects.
const world={name:'Synthetic Harbor',entries:{
  0:{uid:0,key:['/\\bharbou?r\\b/i'],keysecondary:[],content:'The harbor keeps a ledger of ships.',order:30,position:0,disable:false,
    constant:false,selective:true,selectiveLogic:0,probability:100,useProbability:true,sticky:4,cooldown:null,delay:null},
  1:{uid:1,key:['ledger'],keysecondary:[],content:'The ledger is guarded by a clerk.',order:20,position:1,disable:false,
    constant:false,selective:true,selectiveLogic:0,excludeRecursion:false,preventRecursion:true},
  2:{uid:2,key:['clerk'],keysecondary:['never'],content:'Unreachable.',order:10,position:0,disable:false,
    constant:false,selective:true,selectiveLogic:2,group:'staff',groupWeight:50},
  3:{uid:3,key:['storm'],keysecondary:[],content:'Storm lore.',order:5,position:4,depth:0,role:0,disable:false,
    constant:false,selective:true,selectiveLogic:0,triggers:['continue']}}}

function setup(repo:MemoryRepository|SqliteRepository=new MemoryRepository(),limit=8192,rules:{sticky?:number;cooldown?:number}={}){
  const studio=new LorebookStudio(repo),app=new Narrative(repo,Date.now,true)
  const preview=studio.stage(owner,{dialect,text:JSON.stringify({...world,entries:{...world.entries,0:{...world.entries[0],...rules}}})})
  const editor=studio.confirm(owner,{ticket:preview.ticket,accept:true})
  const id=app.createSession(owner,{key:'harbor',title:'Harbor',presetFree:true})
  const target={kind:'session' as const,id}
  const pins=[{book:editor.summary.id,revision:editor.revision}]
  const bind=(extra:{runtime?:boolean;settings?:StudioLoreSettings}={})=>
    studio.bind({...target,pins,expectedRevision:studio.binding(target).revision,...extra})
  bind();bind({runtime:true})
  const captured:{content:readonly Message[]}[]=[],gateway=captureGateway(captured,limit)
  const plan=(text:string,mode:Mode='normal')=>prepareGeneration(app,owner,{key:randomUUID(),guard:app.view(id).guard,mode,text,
    configuration:studio.binding(target).revision},gatewaySettings(gateway))
  const turn=async(text:string)=>{
    const prepared=plan(text),attempt=app.execute(owner,prepared.command)
    await generate(app,gateway,owner,attempt,new AbortController().signal,async()=>{},true,undefined,prepared.inspection)
    return prepared.inspection
  }
  return {repo,studio,app,id,target,pins,bind,plan,turn,editor}
}
const finals=(inspection:ReturnType<ReturnType<typeof setup>['plan']>['inspection'])=>
  inspection.runtimeLore!.decisions.map(row=>[row.final,row.match])

test('imported regex, recursion opt-in, groups and generation triggers reach the compiled prompt',()=>{
  const {bind,plan,editor}=setup()
  expect(editor.runtime).toEqual(Object.fromEntries(editor.entries.map(entry=>[entry.id,{unsupported:null,blocking:[]}])))
  expect(finals(plan('We reach the HARBOUR.').inspection)).toEqual([['included','keyword'],['no-match','none'],
    ['no-match','none'],['trigger-mismatch','none']])
  bind({settings:{...defaultLoreSettings,recursion:{enabled:true,maxSteps:2}}})
  const recursive=plan('We reach the HARBOUR.').inspection
  // The clerk entry needs no secondary match (NOT ANY) and is reached through the ledger only if recursion feeds it,
  // but the ledger entry prevents further recursion.
  expect(finals(recursive)).toEqual([['included','keyword'],['included','recursion'],['no-match','none'],['trigger-mismatch','none']])
  expect(recursive.runtimeLore?.settings?.recursion).toEqual({enabled:true,maxSteps:2})
  const text=recursive.messages.map(row=>row.content).join('\n')
  expect(text).toContain('The ledger is guarded by a clerk.')
  expect(text).not.toContain('Unreachable.')
})

test('budget settings are absolute or a share of the available input, and tuning keeps consent',()=>{
  const {bind,plan,studio,target}=setup()
  const initial=plan('harbor').inspection,room=initial.budget.contextLimit-initial.budget.output-initial.budget.margin
  expect(initial.runtimeLore?.budget).toBe(Math.min(4096,Math.floor(room/10)))
  expect(loreBudget(undefined,23680)).toBe(2368)
  expect(loreBudget(undefined,1_000_000)).toBe(4096)
  const tight=bind({settings:{...defaultLoreSettings,budget:{kind:'tokens',tokens:4}}})
  expect(tight.runtime).toBe(true)
  const excluded=plan('harbor').inspection
  expect(excluded.runtimeLore?.budget).toBe(4)
  expect(finals(excluded)[0]).toEqual(['budget-excluded','keyword'])
  bind({settings:{...defaultLoreSettings,budget:{kind:'percent',percent:50,cap:0}}})
  const share=plan('harbor').inspection
  const available=share.budget.contextLimit-share.budget.output-share.budget.margin
  expect(share.runtimeLore?.budget).toBe(Math.floor(available/2))
  bind({settings:{...defaultLoreSettings,budget:{kind:'percent',percent:100,cap:300}}})
  expect(plan('harbor').inspection.runtimeLore?.budget).toBe(300)
  // An absolute budget never exceeds what the prompt can hold.
  bind({settings:{...defaultLoreSettings,budget:{kind:'tokens',tokens:65536}}})
  expect(plan('harbor').inspection.runtimeLore?.budget).toBeLessThan(65536)
  expect(()=>studio.bind({kind:'character',id:'x',expectedRevision:'x',pins:[],settings:defaultLoreSettings})).toThrow('invalid-lorebook-binding')
  expect(()=>bind({settings:{...defaultLoreSettings,recursion:{enabled:true,maxSteps:0}}})).toThrow()
  expect(studio.binding(target).runtime).toBe(true)
})

test('sticky activations follow accepted generations on the selected path',async()=>{
  const {app,id,plan,turn}=setup()
  await turn('The harbor at dusk.')
  const head=app.view(id).guard.head
  // Sticky 4 holds the entry for the next exchange even without a key.
  expect(finals(plan('Nothing here.').inspection)[0]).toEqual(['included','sticky'])
  expect(finals(await turn('Still nothing.'))[0]).toEqual(['included','sticky'])
  // Four messages after the activation the window has ended (the reference excludes its end), so the key,
  // still inside the scan depth, starts a fresh window instead of extending the old one.
  expect(finals(await turn('Calm.'))[0]).toEqual(['included','keyword'])
  // Rolling back to the earlier head restores the earlier sticky window.
  app.execute(owner,{op:'rollback',key:randomUUID(),guard:app.view(id).guard,target:head})
  expect(finals(plan('Nothing here.').inspection)[0]).toEqual(['included','sticky'])
})

test('advanced rules round-trip through the editor and export without dropping metadata',()=>{
  const {studio,editor}=setup()
  const [first]=editor.entries
  expect(first?.rules).toMatchObject({sticky:4,cooldown:null,probability:100,useProbability:true})
  const saved=studio.save({target:{book:editor.summary.id,expectedRevision:editor.revision,epoch:editor.summary.epoch},name:'Synthetic Harbor',
    entries:editor.entries.map(({advanced:_,...entry},index)=>index?entry:{...entry,rules:{...entry.rules,cooldown:3,group:'a, b'}})})
  const exported=JSON.parse(studio.export({book:saved.summary.id,revision:saved.revision,dialect}).text!)
  expect(exported.entries[0]).toEqual({...world.entries[0],cooldown:3,group:'a, b'})
  for(const index of [1,2,3])expect(exported.entries[index]).toEqual(world.entries[index as 1])
  expect(()=>studio.save({target:{book:saved.summary.id,expectedRevision:saved.revision,epoch:saved.summary.epoch},
    entries:[{keys:[],content:'',useRegex:true}]})).toThrow('lorebook-edit-metadata')
})

test('settings and new runtime provenance survive SQLite backup and restore',async()=>{
  const root=mkdtempSync(join(process.env.TAVERN_TEST_ROOT!,'lore-advanced-'))
  const repo=new SqliteRepository(join(root,'main.sqlite'))
  const {bind,turn,studio,target}=setup(repo)
  const settings:StudioLoreSettings={budget:{kind:'percent',percent:25,cap:400},scanDepth:3,recursion:{enabled:true,maxSteps:4}}
  bind({settings})
  const inspection=await turn('harbor')
  const backup=join(root,'backup.sqlite'),copy=join(root,'copy.sqlite'),enabled=studio.binding(target)
  expect(enabled.settings).toEqual(settings)
  repo.backup(backup)
  repo.close()
  restore(backup,copy)
  const restored=new SqliteRepository(copy)
  try{
    expect(new LorebookStudio(restored).binding(target)).toEqual(enabled)
    const attempt=Object.values(restored.read().attempts).find(item=>item.lorePlan)
    expect(attempt?.lorePlan?.runtime).toEqual(inspection.runtimeLore)
    expect(attempt?.lorePlan?.runtime.settings).toEqual(settings)
  }finally{restored.close()}
})

test.each([false,true])('uncapped percentage fits and persists at high context sizes, bound=%s',bound=>{
  for(const limit of [131072,262144,1_048_576,2_000_000]){
    const f=setup(new MemoryRepository(),limit)
    f.bind({settings:{...defaultLoreSettings,budget:{kind:'percent',percent:100,cap:0}}})
    if(bound){
      const preset=literalPreset(),library=new PresetLibrary(f.repo)
      library.save('Synthetic',preset)
      library.bindSession(f.id,f.studio.binding(f.target).revision,{preset:preset.preset,revision:preset.id,strategy:'native',order:'main'})
    }
    const prepared=f.plan('harbor')
    const budget=prepared.inspection.budget
    const available=budget.contextLimit-budget.output-budget.margin
    expect(prepared.inspection.runtimeLore?.budget).toBe(available)
    const attempt=f.app.execute(owner,prepared.command)
    const runtime=f.repo.read().attempts[attempt]?.lorePlan?.runtime
    expect(runtime).toMatchObject({budget:available,inputLimit:available})
    f.repo.close()
  }
})

test.each(['memory','sqlite'])('admission costs are positive and within effective input; invalid writes roll back in %s',storage=>{
  const dir=mkdtempSync(join(process.env.TAVERN_TEST_ROOT!,'lore-cost-'))
  const repo=storage==='sqlite'?new SqliteRepository(join(dir,'cost.sqlite')):new MemoryRepository()
  const f=setup(repo)
  try{
    const initial=repo.read()
    for(const change of ['null','zero','above','missing-bound','sum'] as const){
      const command=structuredClone(f.plan('harbor').command)
      if(!('lorePlan' in command)||!command.lorePlan)throw Error('missing-plan')
      const rt=command.lorePlan.runtime, row=rt.decisions.find(item=>item.reason==='included')!
      if(change==='null')row.cost=null
      if(change==='zero')row.cost=0
      if(change==='above')row.cost=10_000
      if(change==='missing-bound')delete rt.inputLimit
      rt.used=change==='sum'?(row.cost??0)+1:(row.cost??0)
      expect(()=>f.app.execute(owner,command)).toThrow('invalid-attempt-configuration')
      expect(repo.read()).toEqual(initial)
    }
    const valid=f.plan('harbor')
    expect(f.app.execute(owner,valid.command)).toBeDefined()
  }finally{repo.close()}
})

test('sticky transition follows accepted Normal and Continue, not unselected alternatives',()=>{
  const f=setup(new MemoryRepository(),8192,{sticky:1,cooldown:1})
  const reason=(text:string,mode:Mode='normal',branch=f.id)=>{
    const guard=f.app.view(branch).guard
    return prepareGeneration(f.app,owner,{key:randomUUID(),guard,text,mode,configuration:f.studio.binding(f.target).revision},
      gatewaySettings(captureGateway([]))).inspection.runtimeLore?.decisions[0]?.reason
  }
  const accept=(text:string,mode:Mode='normal')=>{
    const attempt=f.app.execute(owner,f.plan(text,mode).command)
    f.app.finish(owner,attempt,'Quiet response.','stop')
    return f.app.execute(owner,{key:randomUUID(),op:'accept',attempt})
  }
  const fresh=accept('harbor')
  expect(reason('quiet')).toBe('cooldown')
  expect(reason('','continue')).toBe('cooldown')
  const sibling=f.app.execute(owner,{op:'fork',key:randomUUID(),guard:f.app.view(f.id).guard,target:fresh})
  const continued=accept('','continue')
  expect(reason('quiet')).toBe('included')
  expect(reason('quiet','normal',sibling)).toBe('cooldown')
  expect(reason('','regenerate')).toBe('included')
  expect(reason('','alternative')).toBe('included')
  accept('','alternative')
  f.app.execute(owner,{op:'select',key:randomUUID(),guard:f.app.view(f.id).guard,target:continued})
  expect(reason('quiet')).toBe('included')
  f.app.execute(owner,{op:'rollback',key:randomUUID(),guard:f.app.view(f.id).guard,target:f.app.view(f.id).history[0]!.id})
  expect(reason('quiet')).toBe('included')
})


test('historical fixed-budget and settings-only provenance restores without rewriting accepted history',async()=>{
  const root=mkdtempSync(join(process.env.TAVERN_TEST_ROOT!,'lore-legacy-'))
  const repo=new SqliteRepository(join(root,'main.sqlite')),backup=join(root,'backup.sqlite')
  const f=setup(repo)
  // Those attempts were made when the budget was always 512 tokens.
  const old={...defaultLoreSettings,budget:{kind:'tokens' as const,tokens:512}}
  f.bind({settings:old})
  let accepted:string[]
  try{
    await f.turn('harbor')
    await f.turn('quiet')
    accepted=Object.keys(repo.read().attempts)
    expect(accepted).toHaveLength(2)
    repo.backup(backup)
  }finally{repo.close()}
  const raw=new DatabaseSync(backup)
  try{
    raw.prepare("UPDATE attempts SET data=json_remove(data,'$.lorePlan.runtime.inputLimit','$.lorePlan.runtime.settings') WHERE id=?").run(accepted[0]!)
    raw.prepare("UPDATE attempts SET data=json_remove(data,'$.lorePlan.runtime.inputLimit') WHERE id=?").run(accepted[1]!)
  }finally{raw.close()}
  const destination=join(root,'restored.sqlite')
  restore(backup,destination)
  const restored=new SqliteRepository(destination)
  try{
    const initial=restored.read()
    expect(initial.attempts[accepted[0]!]!.lorePlan!.runtime.settings).toBeUndefined()
    expect(initial.attempts[accepted[1]!]!.lorePlan!.runtime.settings).toEqual(old)
    restored.write(state=>expect(state.attempts).toEqual(initial.attempts))
  }finally{restored.close()}
})

test('one press in a chat turns a lorebook on with its latest text, and off again',()=>{
  const {studio,id,target,editor,plan,repo}=setup()
  const use=(book:string,on:boolean)=>studio.use({...target,expectedRevision:studio.choices(target).revision,book,on})
  const book=editor.summary.id,row=(book:string)=>studio.choices(target).books.find(item=>item.id===book)
  expect(row(book)).toEqual({id:book,name:'Synthetic Harbor',count:4,on:true})
  expect(use(book,false).books[0]).toMatchObject({on:false})
  expect(studio.binding(target)).toMatchObject({pins:[]})
  expect(studio.binding(target).runtime).toBeUndefined()
  expect(plan('The harbor.').inspection.runtimeLore).toBeUndefined()

  use(book,true)
  expect(plan('The harbor.').inspection.messages.map(message=>message.content).join()).toContain('The harbor keeps a ledger of ships.')
  // A second book joins the first, and settings made on the other screen stay.
  const settings={...defaultLoreSettings,budget:{kind:'tokens' as const,tokens:900}}
  studio.bind({...target,pins:studio.binding(target).pins,expectedRevision:studio.binding(target).revision,settings})
  const second=studio.save({name:'Tides',entries:[{keys:['tide'],enabled:true,content:'Low tide at six.',order:1,position:'before-character'}]})
  use(second.summary.id,true)
  expect(studio.binding(target)).toMatchObject({runtime:true,settings,pins:[{book},{book:second.summary.id}]})
  expect(plan('The tide.').inspection.messages.map(message=>message.content).join()).toContain('Low tide at six.')

  // Pressing the same state again saves nothing, and an old screen cannot overwrite a newer choice.
  const before=studio.binding(target).revision
  use(book,true)
  expect(studio.binding(target).revision).toBe(before)
  use(book,false)
  expect(()=>studio.use({...target,expectedRevision:before,book,on:true})).toThrow('stale')
  expect(()=>use(randomUUID(),true)).toThrow('unknown-lorebook')

  // Pinned but never allowed is off, and turning on another book does not allow it.
  const pins=[{book,revision:editor.revision}]
  studio.bind({...target,pins,expectedRevision:studio.binding(target).revision})
  expect(row(book)!.on).toBe(false)
  use(second.summary.id,true)
  expect(studio.binding(target).pins.map(item=>item.book)).toEqual([second.summary.id])

  // An archived book can be turned off, not on. An edited one says so.
  const head=(id:string)=>{const item=repo.readLorebooks().lorebooks[id]!;return {book:id,expectedRevision:item.revision,epoch:item.epoch}}
  studio.archive({...head(book),archived:true})
  expect(row(book)).toBeUndefined()
  expect(()=>use(book,true)).toThrow('archived-lorebook')
  // The chat had chosen an earlier revision, so an edit does not move it.
  const earlier=second.revision
  studio.save({target:head(second.summary.id),name:'Tides',entries:[]})
  studio.bind({...target,pins:[{book:second.summary.id,revision:earlier}],expectedRevision:studio.binding(target).revision})
  studio.bind({...target,pins:[{book:second.summary.id,revision:earlier}],expectedRevision:studio.binding(target).revision,runtime:true})
  expect(studio.save({target:head(second.summary.id),name:'Tides',entries:[]}).chats).toBeUndefined()
  expect(row(second.summary.id)).toMatchObject({on:true,older:true})
  use(second.summary.id,false);use(second.summary.id,true)
  expect(row(second.summary.id)).toEqual({id:second.summary.id,name:'Tides',count:0,on:true})
})

test('an edited book reaches the chats that use its latest revision, except while a reply is open',async()=>{
  const f=setup(),{studio,app,editor,repo,target,plan,turn}=f,book=editor.summary.id
  const head=()=>{const item=repo.readLorebooks().lorebooks[book]!;return {book,expectedRevision:item.revision,epoch:item.epoch}}
  const chat=(key:string)=>{
    const session={kind:'session' as const,id:app.createSession(owner,{key,title:key,presetFree:true})}
    studio.use({...session,expectedRevision:studio.binding(session).revision,book,on:true})
    return session
  }
  const second=chat('second'),unused={kind:'session' as const,id:app.createSession(owner,{key:'unused',title:'Unused',presetFree:true})}
  const allowed={kind:'session' as const,id:app.createSession(owner,{key:'pinned',title:'Pinned only',presetFree:true})}
  studio.bind({...allowed,pins:[{book,revision:editor.revision}],expectedRevision:studio.binding(allowed).revision})
  await turn('The harbor.')
  const history=JSON.stringify(app.view(target.id).history)
  const entries=()=>studio.read({book}).entries.map(({advanced:_,...entry})=>entry.keys[0]==='ledger'?entry:{...entry,content:entry.content.replace('ships','lighthouses')})
  const settings={...defaultLoreSettings,budget:{kind:'tokens' as const,tokens:900}}
  f.bind({settings})

  const saved=studio.save({target:head(),name:'Synthetic Harbor',entries:entries()})
  expect(saved.chats).toEqual({updated:2,waiting:0})
  for(const session of [target,second])expect(studio.binding(session)).toMatchObject({runtime:true,pins:[{book,revision:saved.revision}]})
  expect(studio.binding(target).settings).toEqual(settings)
  expect(studio.binding(unused).pins).toEqual([])
  expect(studio.binding(allowed)).toMatchObject({pins:[{revision:editor.revision}]})
  expect(studio.binding(allowed).runtime).toBeUndefined()
  expect(plan('The harbor.').inspection.messages.map(message=>message.content).join()).toContain('ledger of lighthouses')
  expect(JSON.stringify(app.view(target.id).history)).toBe(history)

  // The open reply was compiled with the previous text, so its chat waits; the owner can take the new one afterwards.
  const attempt=app.execute(owner,plan('The harbor again.').command)
  const next=studio.revert({...head(),revision:editor.revision})
  expect(next.chats).toEqual({updated:1,waiting:1})
  expect(studio.binding(target)).toMatchObject({runtime:true,pins:[{revision:saved.revision}]})
  expect(studio.binding(second)).toMatchObject({runtime:true,pins:[{revision:next.revision}]})
  app.cancel(owner,attempt)
  expect(studio.choices(target).books[0]).toMatchObject({on:true,older:true})
})
