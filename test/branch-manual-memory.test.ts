import {mkdtempSync} from 'node:fs'
import {join} from 'node:path'
import {createRequire} from 'node:module'
import {pathToFileURL} from 'node:url'
import {afterEach,describe,expect,test} from 'vitest'
import {SqlRepository} from '../packages/database/src/repository.ts'
import {SqliteRepository} from '../packages/database/src/index.ts'
import type {Repository} from '../packages/core/src/index.ts'
import type {DocumentStore} from '../apps/server/src/platform.ts'
import {wasmDatabase,type WasmDb} from '../apps/android/src/worker/wasm-sql.ts'
import {worldHost} from './fixtures/world-host.ts'

const wasm=createRequire(new URL('../apps/android/package.json',import.meta.url)).resolve('@sqlite.org/sqlite-wasm')
const sqlite3=await ((await import(pathToFileURL(wasm).href)) as {default:()=>Promise<any>}).default()
const documents=():DocumentStore=>{
  const files=new Map<string,string>()
  return {read:name=>files.get(name)??null,write:(name,text)=>{files.set(name,text)},create:(name,text)=>{files.set(name,text)},
    exists:name=>files.has(name),remove:name=>{files.delete(name)}}
}
const open:Record<string,()=>Repository>={
  Windows:()=>new SqliteRepository(join(mkdtempSync(join(process.env.TAVERN_TEST_ROOT!,'branch-memory-')),'stories.sqlite')),
  Android:()=>new SqlRepository(wasmDatabase(new sqlite3.oo1.DB(':memory:') as WasmDb))
}
const closing:(()=>unknown)[]=[]
afterEach(async()=>{for(const close of closing.splice(0))await close()})
const start=async(platform:string)=>{
  const chat=await worldHost(open[platform]!(),documents())
  closing.push(()=>chat.host.close())
  const save=async(text:string,at=chat.branch,enabled=!!text)=>{
    const {guard,session}=await chat.view(at)
    return chat.call('POST','/sessions/manual-memory',{session:session!.id,guard,expectedConfiguration:session!.configuration.id,text,enabled})
  }
  const memory=async(at=chat.branch)=>(await chat.view(at)).manualMemory
  const sent=(text:string)=>chat.requests.at(-1)!.some(row=>row.content.includes(text))
  return {...chat,save,memory,sent}
}
const note='The ferry has a hidden cabin.'

describe.each(Object.keys(open))('manual memory in a new branch, on the %s database',platform=>{
  test('comes along, goes to the AI, and is its own from then on',async()=>{
    const chat=await start(platform)
    await chat.say('One.');await chat.save(note);await chat.say('Two.')
    const last=(await chat.view()).history.at(-1)!.id,fork=await chat.act('fork',last)
    expect(await chat.memory(fork)).toMatchObject({text:note,enabled:true,anchorExcluded:false,replacementExcluded:false})
    await chat.say('Three.','normal',fork);expect(chat.sent(note)).toBe(true)
    await chat.save('The cabin is empty.',fork)
    expect((await chat.memory())!.text).toBe(note);expect((await chat.memory(fork))!.text).toBe('The cabin is empty.')
    await chat.save('');expect((await chat.memory(fork))!.text).toBe('The cabin is empty.')
    // Cleared, it is not brought back by the next branch.
    expect((await chat.memory(await chat.act('fork',last)))?.text??'').toBe('')
  })
  test('also counts in a branch from before the message it was saved at, and for another version of its last reply',async()=>{
    const chat=await start(platform)
    await chat.say('One.');const early=(await chat.view()).history.at(-1)!.id
    await chat.say('Two.');await chat.save(note)
    const fork=await chat.act('fork',early)
    expect(await chat.memory(fork)).toMatchObject({text:note,anchorExcluded:false,replacementExcluded:false})
    await chat.say('Other.','alternative',fork);expect(chat.sent(note)).toBe(true)
    await chat.say('Three.','normal',fork);expect(chat.sent(note)).toBe(true)
  })
  test('stays when an older message is edited, in the copy a rollback leaves, and when it is turned off',async()=>{
    const chat=await start(platform)
    await chat.say('One.');await chat.say('Two.');await chat.save(note,chat.branch,false)
    const edited=await chat.act('edit',(await chat.view()).history.at(-2)!.id,chat.branch,'Onward, slowly.')
    expect(edited).not.toBe(chat.branch)
    expect(await chat.memory(edited)).toMatchObject({text:note,enabled:false,anchorExcluded:false})
    const before=new Set(Object.keys(chat.app.story(chat.branch).branches))
    await chat.act('rollback',(await chat.view()).history[1]!.id)
    const recovery=Object.keys(chat.app.story(chat.branch).branches).find(id=>!before.has(id))!
    expect(await chat.memory(recovery)).toMatchObject({text:note,enabled:false,anchorExcluded:false})
  })
  test('a chat without one keeps its configuration',async()=>{
    const chat=await start(platform)
    await chat.say('One.')
    const {history,session}=await chat.view(),fork=await chat.act('fork',history.at(-1)!.id)
    expect((await chat.view(fork)).session!.configuration.id).toBe(session!.configuration.id)
  })
})
