// What opening a chat and sending a message cost in a large library, on the desktop and the Android database.
// Only synthetic data. Usage: node --expose-gc --import tsx scripts/benchmark-library.mts [node|wasm] [chats] [messages per chat]
import {mkdtempSync,rmSync} from 'node:fs'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import {createRequire} from 'node:module'
import {pathToFileURL} from 'node:url'
import {GCProfiler} from 'node:v8'
import {DatabaseSync} from 'node:sqlite'
import {SqlRepository,type SqlDatabase} from '../packages/database/src/repository.ts'
import {countedDatabase,fillLibrary} from '../test/large-library.ts'
import {createHost} from '../apps/server/src/host.ts'
import {wasmDatabase,type WasmDb} from '../apps/android/src/worker/wasm-sql.ts'
import type {EventSink} from '../apps/server/src/host-routes.ts'
import type {View} from '../packages/contracts/src/index.ts'

const kind=process.argv[2]??'node',chats=Number(process.argv[3]??20),size=Number(process.argv[4]??300)
const directory=mkdtempSync(join(tmpdir(),'tavern-library-'))
async function open():Promise<SqlDatabase>{
  if(kind==='node')return new DatabaseSync(join(directory,'library.sqlite')) as unknown as SqlDatabase
  const path=createRequire(new URL('../apps/android/package.json',import.meta.url)).resolve('@sqlite.org/sqlite-wasm')
  const {default:init}=await import(pathToFileURL(path).href) as {default():Promise<{oo1:{DB:new(file:string)=>WasmDb}}>}
  return wasmDatabase(new (await init()).oo1.DB(':memory:'))
}
const {database,reads}=countedDatabase(await open())
const repo=new SqlRepository(database)
// Replies of about 4,300 characters, stored once more as candidates.
fillLibrary(repo,chats,size,50)
const host=createHost(repo,{} as Parameters<typeof createHost>[1])
const session=host.pair('owner')
const call=(method:'GET'|'POST',path:string,body?:unknown)=>host.dispatch({method,path,session:()=>session,body,query:{},signal:new AbortController().signal,
  open:():EventSink=>({closed:false,async write(){},end(){}})})
const branch='chat-'+(chats-1)
const operations:Record<string,()=>Promise<unknown>>={
  'GET /chats':()=>call('GET','/chats'),
  'GET /chats/:branch':()=>call('GET','/chats/'+branch),
  'POST /sessions/resume':()=>call('POST','/sessions/resume',{id:branch,branch}),
  'open a chat (list, chat, budget)':async()=>{await Promise.all([call('GET','/chats'),call('GET','/chats/'+branch)]);await call('GET','/budget/'+branch)},
  'send a message':async()=>{
    const {guard}=await call('GET','/chats/'+branch) as View
    reset()
    await call('POST','/generate',{key:crypto.randomUUID(),guard,mode:'normal',text:'And then?'})
  }
}
let started=0,profiler:GCProfiler
function reset(){reads.full=0;reads.rows=0;global.gc?.();profiler=new GCProfiler();profiler.start();started=performance.now()}
const mb=(bytes:number)=>Math.round(bytes/1048576)
const text=[...Object.values(repo.read().revisions)].reduce((sum,row)=>sum+row.text.length,0)
console.log(JSON.stringify({kind,node:process.version,messages:chats*size,chats,messageTextMB:mb(text)}))
for(const [name,run] of Object.entries(operations)){
  const samples=[]
  for(let i=0;i<4;i++){
    reset()
    await run()
    const ms=performance.now()-started,used=process.memoryUsage().heapUsed,statistics=profiler!.stop()?.statistics??[]
    let allocated=0,peak=used,after=statistics[0]?.beforeGC.heapStatistics.usedHeapSize??used
    for(const {beforeGC,afterGC} of statistics){
      allocated+=Math.max(0,beforeGC.heapStatistics.usedHeapSize-after)
      peak=Math.max(peak,beforeGC.heapStatistics.usedHeapSize);after=afterGC.heapStatistics.usedHeapSize
    }
    allocated+=Math.max(0,used-after)
    global.gc?.()
    const base=process.memoryUsage().heapUsed
    // The first run warms the compiler up.
    if(i)samples.push({ms,allocated,peak:peak-base,...reads})
  }
  const median=(key:'ms'|'allocated'|'peak')=>samples.map(row=>row[key]).sort((a,b)=>a-b)[1]!
  console.log(name.padEnd(36),`full reads ${samples[0]!.full}, rows ${samples[0]!.rows}, ${Math.round(median('ms'))} ms, heap peak +${mb(median('peak'))} MB, allocated between GCs ${mb(median('allocated'))} MB`)
}
await host.close()
console.log('process peak RSS '+Math.round(process.resourceUsage().maxRSS/1024)+' MB')
rmSync(directory,{recursive:true,force:true})
