import {mkdtempSync} from 'node:fs'
import {join} from 'node:path'
import {createRequire} from 'node:module'
import {pathToFileURL} from 'node:url'
import {afterEach,describe,expect,test,vi} from 'vitest'
import {SqlRepository} from '../packages/database/src/repository.ts'
import {SqliteRepository} from '../packages/database/src/index.ts'
import {nextConfiguration,withHistoryTrim,type Repository} from '../packages/core/src/index.ts'
import {activeRules} from '../packages/world-engine/src/index.ts'
import {WorldEngine} from '../apps/server/src/world-engine.ts'
import type {DocumentStore} from '../apps/server/src/platform.ts'
import {wasmDatabase,type WasmDb} from '../apps/android/src/worker/wasm-sql.ts'
import {worldHost} from './fixtures/world-host.ts'
import {reply,withRecords} from './fixtures/world-stories.ts'

// Step 3 of docs/plans/WORLD_ENGINE_ACTIVE.md: a chat that asks for it has its requests told how things stand.

const wasm=createRequire(new URL('../apps/android/package.json',import.meta.url)).resolve('@sqlite.org/sqlite-wasm')
const sqlite3=await ((await import(pathToFileURL(wasm).href)) as {default:()=>Promise<any>}).default()
const documents=():DocumentStore=>{
  const files=new Map<string,string>()
  return {read:name=>files.get(name)??null,write:(name,text)=>{files.set(name,text)},create:(name,text)=>{files.set(name,text)},
    exists:name=>files.has(name),remove:name=>{files.delete(name)}}
}
const open:Record<string,()=>Repository>={
  Windows:()=>new SqliteRepository(join(mkdtempSync(join(process.env.TAVERN_TEST_ROOT!,'told-')),'stories.sqlite')),
  Android:()=>new SqlRepository(wasmDatabase(new sqlite3.oo1.DB(':memory:') as WasmDb))
}
const closing:(()=>unknown)[]=[]
afterEach(async()=>{vi.restoreAllMocks();for(const close of closing.splice(0))await close()})
const start=async(platform='Windows',plain=false,group=false)=>{
  const repo=open[platform]!(),chat=await worldHost(repo,documents(),group,{},plain)
  closing.push(()=>chat.host.close())
  // As in every new chat of the app, old messages are left out when they no longer fit.
  const trim=(at:string)=>repo.write(state=>{
    const session=state.sessions[state.branches[at]!.story]!,id='trim-'+at
    state.sessionConfigurations[id]={...nextConfiguration(state.sessionConfigurations[session.configuration]!,id,Date.now()),model:withHistoryTrim(undefined)!}
    session.configuration=id
  })
  trim(chat.branch)
  const tell=async(enabled:boolean,at=chat.branch)=>{
    const {session,guard}=await chat.view(at)
    return chat.call('POST','/sessions/world-state',{session:session!.id,branch:guard.branch,expectedConfiguration:session!.configuration.id,enabled})
  }
  /** Messages that take the place of the older ones in the request. */
  const fill=async(count:number,at=chat.branch)=>{for(let i=0;i<count;i++)expect(await chat.say(rain,'normal',at)).toMatchObject({status:'accepted'})}
  const told=()=>chat.requests.at(-1)!.map(row=>row.content).find(text=>text.includes('How things last stood'))
  const plan=(at=chat.branch)=>{const rows=Object.values(chat.app.story(at).attempts);return rows.toSorted((a,b)=>a.created-b.created).at(-1)!.worldPlan}
  return {repo,...chat,trim,tell,fill,told,plan}
}
const scene={at:'Quay',present:'Ana, Helena'}
const rain=reply(scene,'It rains over the quay. '.repeat(1100))
const lantern=(owner:string,prose:string)=>withRecords(reply(scene,prose),['obs_inventory',[['Owner',owner],['Item','Lantern'],['Quantity','1'],['Condition','Good'],['Notes','Ana stole it']]])

describe.each(Object.keys(open))('the state of the story in requests, on the %s database',platform=>{
  test('comes back once the messages that said it no longer fit, with its origin kept, and never while the chat did not ask',async()=>{
    const chat=await start(platform)
    await chat.say(lantern('Ana','Ana holds up the lantern.'))
    const source=(await chat.view()).history.at(-1)!.id
    await chat.tell(true)
    expect((await chat.view()).worldState).toBe(true)
    await chat.say(rain)
    // The message itself goes out: nothing is said twice.
    expect(chat.told()).toBeUndefined();expect(chat.plan()).toBeUndefined()
    await chat.fill(9)
    expect(chat.requests.at(-1)!.some(row=>row.content.includes('Ana holds up the lantern.'))).toBe(false)
    expect(chat.told()).toContain('[message 2] Lantern: condition Good; owner Ana; quantity 1')
    expect(chat.told()).not.toContain('stole')
    expect(chat.plan()).toMatchObject({rules:activeRules,lines:expect.arrayContaining([{text:'[message 2] Lantern: condition Good; owner Ana; quantity 1',sources:[source]}])})
    // The last exchange stays, and the Inspector was never on.
    expect(chat.requests.at(-1)!.some(row=>row.content.includes('Onward.'))).toBe(true)
    await chat.tell(false)
    await chat.fill(1)
    expect(chat.told()).toBeUndefined();expect(chat.plan()).toBeUndefined()
  })
  test('gives every branch and every other reply its own state',async()=>{
    const chat=await start(platform)
    await chat.tell(true)
    await chat.say(lantern('Ana','Ana holds up the lantern.'))
    const first=(await chat.view()).history.at(-1)!.id
    const fork=await chat.act('fork',first)
    await chat.say(lantern('Helena','Ana gives Helena the lantern.'),'normal',fork)
    await chat.fill(10,fork);const there=chat.told()
    await chat.fill(10);const here=chat.told()
    expect(there).toContain('owner Helena');expect(there).not.toContain('owner Ana')
    expect(here).toContain('owner Ana');expect(here).not.toContain('Helena')
    // Another version of the newest reply is asked for with the state before it.
    await chat.say(lantern('Helena','Ana gives Helena the lantern.'))
    await chat.say(rain,'alternative')
    expect(chat.told()).toContain('owner Ana')
  })
  test('says probably where only a tracker tells a change, and only on the path where it did',async()=>{
    const chat=await start(platform),probable='owner Ana, since message 4 probably with Helena',warning='What is marked "probably" is not certain'
    await chat.tell(true)
    await chat.say(lantern('Ana','Ana holds up the lantern.'))
    const first=(await chat.view()).history.at(-1)!.id,fork=await chat.act('fork',first)
    await chat.say(lantern('Helena','The gulls are loud today.'))
    const changed=(await chat.view()).history.at(-1)!.id
    await chat.fill(10,fork)
    expect(chat.told()).toContain('owner Ana');expect(chat.told()).not.toMatch(/Helena|probably/)
    await chat.fill(10)
    expect(chat.told()).toContain(probable);expect(chat.told()).toContain(warning)
    expect(chat.plan()!.lines).toEqual(expect.arrayContaining([{text:'[message 2] Lantern: condition Good; '+probable+'; quantity 1',sources:[first,changed]}]))
    // Read again from zero, as after a restart.
    const engine=new WorldEngine(chat.repo,()=>false),state=chat.app.story(chat.branch),view=chat.app.view(chat.branch,state)
    const kept=await engine.read(state,view)
    expect([...kept.slots.values()].find(row=>row.attribute==='owner')).toMatchObject({value:'Ana',waits:{value:'Helena',likely:true}})
  })
})
test('a change that was only offered is never told as done',async()=>{
  const chat=await start()
  await chat.tell(true)
  await chat.say(lantern('Ana','Ana holds up the lantern.'));await chat.say(lantern('Helena','Ana offers you the lantern.'))
  await chat.fill(10)
  expect(chat.told()??'').not.toContain('Lantern')
})
test('other chats, and chats that never asked, send exactly what they sent before',async()=>{
  const run=async(ask:boolean)=>{
    const chat=await start('Windows'),other=chat.app.createSession('fixture',{key:'second',title:'Mill',characterRevision:chat.app.view(chat.branch).configuration!.characterRevision!})
    if(ask)await chat.tell(true,other)
    await chat.say(lantern('Ana','Ana holds up the lantern.'));await chat.fill(10)
    return chat.requests
  }
  expect(await run(true)).toEqual(await run(false))
})
test.each(['telling','reading'] as const)('a reply goes out as without it when the engine fails (%s)',async where=>{
  const chat=await start()
  await chat.say(lantern('Ana','Ana holds up the lantern.'));await chat.fill(9)
  await chat.tell(true)
  if(where==='reading')vi.spyOn(chat.repo as Required<Repository>,'readPersonas').mockImplementation(()=>{throw Error('read')})
  else vi.spyOn(WorldEngine.prototype as unknown as {missing:()=>unknown},'missing').mockImplementation(()=>{throw Error('broken')})
  if(where==='telling'){
    expect(await chat.say(rain)).toMatchObject({type:'end',status:'accepted'})
    expect(chat.told()).toBeUndefined()
  }else{
    const engine=new WorldEngine(chat.repo,()=>false),state=chat.app.story(chat.branch)
    engine.follow(state,chat.app.view(chat.branch,state));await engine.settled()
    const failed=engine.work.failed
    vi.spyOn(chat.app,'view').mockImplementation(()=>{throw Error('read')})
    await engine.ready(chat.app,chat.branch)
    expect(engine.work.failed).toBe(failed+1)
  }
})
test('a request does not wait for a chat that takes long to read',async()=>{
  const chat=await start()
  await chat.fill(10);await chat.tell(true)
  const engine=new WorldEngine(chat.repo,()=>false),state=chat.app.story(chat.branch)
  engine.follow(state,chat.app.view(chat.branch,state))
  vi.spyOn(engine,'settled').mockImplementation(()=>new Promise(()=>undefined))
  const started=performance.now()
  await engine.ready(chat.app,chat.branch)
  expect(performance.now()-started).toBeLessThan(4000)
},15_000)
test('works with the own modules of the app and in a group',async()=>{
  for(const [plain,group] of [[true,false],[false,true]] as const){
    const chat=await start('Windows',plain,group)
    await chat.tell(true)
    await chat.say(lantern('Ana','Ana holds up the lantern.'));await chat.fill(10)
    if(!plain)expect(chat.told()).toContain('owner Ana')
    else expect(chat.requests).toHaveLength(11)
  }
})
