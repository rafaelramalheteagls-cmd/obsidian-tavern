import {expect,test} from 'vitest'
import {randomUUID} from 'node:crypto'
import {mkdtempSync} from 'node:fs'
import {join} from 'node:path'
import {MemoryRepository,SqliteRepository,restore} from '@tavern/database'
import {defaultLoreSettings,type Message,type Mode} from '@tavern/core'
import type {StudioLoreSettings} from '@tavern/contracts'
import {LorebookStudio} from './src/lorebooks.ts'
import {Narrative} from './src/index.ts'
import {prepareGeneration} from './src/prepare-generation.ts'
import {generate} from './src/generation.ts'
import {gatewaySettings} from './src/bound-planner.ts'
import {captureGateway} from '../../test/fixtures/compilation.ts'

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

function setup(repo:MemoryRepository|SqliteRepository=new MemoryRepository()){
  const studio=new LorebookStudio(repo),app=new Narrative(repo,Date.now,true)
  const preview=studio.stage(owner,{dialect,text:JSON.stringify(world)})
  const editor=studio.confirm(owner,{ticket:preview.ticket,accept:true})
  const id=app.createSession(owner,{key:'harbor',title:'Harbor',presetFree:true})
  const target={kind:'session' as const,id}
  const pins=[{book:editor.summary.id,revision:editor.revision}]
  const bind=(extra:{runtime?:boolean;settings?:StudioLoreSettings}={})=>
    studio.bind({...target,pins,expectedRevision:studio.binding(target).revision,...extra})
  bind();bind({runtime:true})
  const captured:{content:readonly Message[]}[]=[],gateway=captureGateway(captured)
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
  expect(plan('harbor').inspection.runtimeLore?.budget).toBe(512)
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
