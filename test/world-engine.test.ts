import {mkdtempSync} from 'node:fs'
import {join} from 'node:path'
import {createRequire} from 'node:module'
import {pathToFileURL} from 'node:url'
import {afterEach,describe,expect,test,vi} from 'vitest'
import {SqlRepository} from '../packages/database/src/repository.ts'
import {SqliteRepository} from '../packages/database/src/index.ts'
import type {Repository} from '../packages/core/src/index.ts'
import {activeSlots,recentTransitions,type ActiveWorld} from '../packages/world-engine/src/index.ts'
import {WorldEngine} from '../apps/server/src/world-engine.ts'
import type {DocumentStore} from '../apps/server/src/platform.ts'
import {wasmDatabase,type WasmDb} from '../apps/android/src/worker/wasm-sql.ts'
import {at,worldHost} from './fixtures/world-host.ts'
import {reply,withRecords} from './fixtures/world-stories.ts'

const wasm=createRequire(new URL('../apps/android/package.json',import.meta.url)).resolve('@sqlite.org/sqlite-wasm')
const sqlite3=await ((await import(pathToFileURL(wasm).href)) as {default:()=>Promise<any>}).default()
const documents=():DocumentStore=>{
  const files=new Map<string,string>()
  return {read:name=>files.get(name)??null,write:(name,text)=>{files.set(name,text)},create:(name,text)=>{files.set(name,text)},
    exists:name=>files.has(name),remove:name=>{files.delete(name)}}
}
const open:Record<string,()=>Repository>={
  Windows:()=>new SqliteRepository(join(mkdtempSync(join(process.env.TAVERN_TEST_ROOT!,'engine-')),'stories.sqlite')),
  Android:()=>new SqlRepository(wasmDatabase(new sqlite3.oo1.DB(':memory:') as WasmDb))
}
const closing:(()=>unknown)[]=[]
afterEach(async()=>{vi.restoreAllMocks();for(const close of closing.splice(0))await close()})
/** The engine that the host itself made, seen through its own work. */
const start=async(platform:string)=>{
  const repo=open[platform]!(),follow=vi.spyOn(WorldEngine.prototype,'follow'),chat=await worldHost(repo,documents())
  closing.push(()=>chat.host.close())
  const engine=()=>follow.mock.contexts.at(-1) as WorldEngine
  /** The page reads the chat after every change. That alone must be enough. */
  const seen=async(branch=chat.branch)=>{
    await chat.view(branch);await engine().settled()
    const kept=(engine() as unknown as {kept:Map<string,{world:ActiveWorld}>}).kept
    return kept.get(branch)?.world
  }
  /** The same path read from zero by an engine that knows nothing yet. */
  const fresh=async(branch=chat.branch)=>{const state=chat.app.story(branch);return new WorldEngine(repo,()=>true).read(state,chat.app.view(branch,state))}
  return {repo,...chat,engine,seen,fresh}
}
const shown=(world:ActiveWorld|undefined)=>world&&{slots:activeSlots(world),counts:world.counts}
const npc=(place:string,prose=`Ivo walks to the ${place}.`,condition='Well')=>withRecords(reply({at:'Quay',present:'Ana, Helena'},prose),
  ['obs_npc',[['Name','Ivo'],['Location',place],['Activity','Unknown'],['Condition',condition],['Availability','Unknown']]])
const lantern=(owner:string,prose:string)=>withRecords(reply({at:'Quay',present:'Ana, Helena'},prose),
  ['obs_inventory',[['Owner',owner],['Item','Lantern'],['Quantity','1'],['Condition','Good'],['Notes','Unknown']]])
const value=(world:ActiveWorld|undefined,name:string,attribute:string)=>world&&activeSlots(world).find(row=>row.name===name&&row.attribute===attribute)?.value

describe.each(Object.keys(open))('world engine on the %s database',platform=>{
  test('follows accepted replies by itself, and does nothing while it is off',async()=>{
    const chat=await start(platform)
    await chat.say(npc('Pier'))
    expect(await chat.seen()).toBeUndefined()
    expect(chat.engine().work).toEqual({replies:0,fromZero:0,failed:0})
    await chat.shadow(true)
    expect(value(await chat.seen(),'Ivo','location')).toBe('Pier')
    await chat.say(npc('Mill'))
    expect(value(await chat.seen(),'Ivo','location')).toBe('Mill')
    // Only the new reply was read, and the Inspector was never opened.
    expect(chat.engine().work).toEqual({replies:2,fromZero:1,failed:0})
    await chat.seen();await chat.seen()
    expect(chat.engine().work.replies).toBe(2)
    await chat.shadow(false)
    expect((chat.engine() as unknown as {kept:Map<string,unknown>}).kept.size).toBe(0)
  })

  test('gives every path its own world: other replies, edits, branches, hidden messages',async()=>{
    const chat=await start(platform)
    await chat.shadow(true)
    const check=async(branch=chat.branch)=>{const now=await chat.seen(branch);expect(shown(now)).toEqual(shown(await chat.fresh(branch)));return now}
    await chat.say(lantern('Ana','Ana holds up the lantern.'));await chat.say(npc('Pier'));await check()
    const first=(await chat.view()).history.at(-1)!.id
    await chat.say(npc('Mill'),'alternative')
    expect(value(await check(),'Ivo','location')).toBe('Mill')
    await chat.act('select',first)
    expect(value(await check(),'Ivo','location')).toBe('Pier')
    // The player only asks for it; nothing happens until a reply says so.
    await chat.say(at('Inn'))
    expect(value(await check(),'Lantern','owner')).toBe('Ana')
    const fork=await chat.act('fork',first)
    await chat.say(npc('Grave','Ivo dies.','Dead'),'normal',fork)
    expect(value(await check(fork),'Ivo','condition')).toBe('Dead')
    expect(value(await check(),'Ivo','condition')).toBe('Well')
    const edited=await chat.act('edit',first,chat.branch,npc('Tower'))
    expect(value(await check(edited),'Ivo','location')).toBe('Tower')
    await chat.act('hide',first,fork)
    expect(value(await check(fork),'Ivo','location')).toBe('Grave')
    const hidden=(await chat.view(fork)).history.at(-1)!.id
    await chat.act('hide',hidden,fork)
    expect(value(await check(fork),'Ivo','location')).toBeUndefined()
    await chat.act('unhide',first,fork)
    expect(value(await check(fork),'Ivo','location')).toBe('Pier')
    expect(chat.engine().work.failed).toBe(0)
  })

  test('keeps a doubt to itself until the text of the story settles it, and says so in the Inspector',async()=>{
    const chat=await start(platform)
    await chat.shadow(true)
    await chat.say(lantern('Ana','Ana holds up the lantern.'));await chat.say(lantern('Rui','It rains.'))
    const doubt=(await chat.ready()).active
    expect(doubt.waiting).toEqual([{name:'Lantern',attribute:'owner',value:'Ana',maybe:'Rui',place:4,why:'not-in-text'}])
    await chat.say(lantern('Rui','Rui takes the lantern.'))
    const now=(await chat.ready()).active
    expect(now).toMatchObject({waiting:[],counts:{waited:1,settled:1,dropped:0},recent:[{name:'Lantern',attribute:'owner',from:'Ana',to:'Rui',place:6}]})
    // An earlier point has its own state.
    expect((await chat.ready({at:4})).active.waiting).toHaveLength(1)
  })

  test('a reading that fails harms neither the chat nor the next reading',async()=>{
    const chat=await start(platform)
    await chat.shadow(true)
    await chat.say(npc('Pier'));await chat.seen()
    const state=chat.app.story(chat.branch),view=chat.app.view(chat.branch,state)
    vi.spyOn(chat.repo as Required<Repository>,'readPersonas').mockImplementationOnce(()=>{throw Error('read')})
    chat.engine().follow(state,view);await chat.engine().settled()
    expect(chat.engine().work.failed).toBe(1)
    expect(value(await chat.seen(),'Ivo','location')).toBe('Pier')
  })
})
test('a reply accepted before its end changes nothing',async()=>{
  const chat=await start('Windows')
  await chat.say(npc('Pier'));await chat.say(npc('Mill'))
  const state=chat.app.story(chat.branch),view=chat.app.view(chat.branch,state),attempt=view.history.at(-1)!.attempt!
  const world=(reason:string)=>new WorldEngine(chat.repo,()=>true).read({...state,attempts:{...state.attempts,[attempt]:{...state.attempts[attempt]!,reason}}},view)
  expect(value(await world('stop'),'Ivo','location')).toBe('Mill')
  for(const reason of ['length','interrupted'])expect(value(await world(reason),'Ivo','location')).toBe('Pier')
  expect(recentTransitions(await world('stop')).map(row=>row.message)).toContain(view.history.at(-1)!.id)
})
