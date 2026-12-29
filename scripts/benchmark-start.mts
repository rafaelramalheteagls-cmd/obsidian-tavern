// What starting the app costs in a large library, step by step, on the desktop and the Android database.
// Only synthetic data. Every measurement is a new process, as a start of the app is.
// Usage: node --import tsx scripts/benchmark-start.mts [node|wasm] [messages of each chat, such as 10000,5000,1000]
import {execFileSync} from 'node:child_process'
import {mkdtempSync,readFileSync,rmSync} from 'node:fs'
import {createRequire} from 'node:module'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {DatabaseSync} from 'node:sqlite'
import {fileURLToPath,pathToFileURL} from 'node:url'
import {createHost} from '../apps/server/src/host.ts'
import {wasmDatabase,type WasmDb} from '../apps/android/src/worker/wasm-sql.ts'
import {SqlRepository,type SqlDatabase} from '../packages/database/src/repository.ts'
import {fillLibrary} from '../test/large-library.ts'

const [kind='node',sizes='1000,1000',file]=process.argv.slice(2)
if(!file){
  const directory=mkdtempSync(join(tmpdir(),'tavern-start-')),path=join(directory,'library.sqlite')
  try{
    const db=new DatabaseSync(path) as unknown as SqlDatabase,repo=new SqlRepository(db)
    sizes.split(',').forEach((size,index)=>fillLibrary(repo,1,Number(size),50,index))
    repo.close()
    const runs=[1,2,3].map(()=>JSON.parse(execFileSync(process.execPath,['--import','tsx',fileURLToPath(import.meta.url),kind,sizes,path]).toString()) as Record<string,number>)
    const middle=Object.fromEntries(Object.keys(runs[0]!).map(key=>[key,runs.map(run=>run[key]!).sort((a,b)=>a-b)[1]!]))
    console.log(JSON.stringify({kind,sizes,...middle}))
  }finally{rmSync(directory,{recursive:true,force:true})}
}else{
  let db:SqlDatabase
  if(kind==='node')db=new DatabaseSync(file) as unknown as SqlDatabase
  else{
    const path=createRequire(new URL('../apps/android/package.json',import.meta.url)).resolve('@sqlite.org/sqlite-wasm')
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const sqlite=await (await import(pathToFileURL(path).href) as {default():Promise<any>}).default()
    const bytes=readFileSync(file),raw=new sqlite.oo1.DB(':memory:'),at=sqlite.wasm.alloc(bytes.length)
    sqlite.wasm.heap8u().set(bytes,at)
    sqlite.capi.sqlite3_deserialize(raw.pointer,'main',at,bytes.length,bytes.length,1|2)
    db=wasmDatabase(raw as WasmDb)
  }
  const times:Record<string,number>={},time=<T,>(name:string,run:()=>T)=>{const from=performance.now(),result=run();times[name]=Math.round(performance.now()-from);return result}
  const repo=time('open',()=>new SqlRepository(db))
  time('host',()=>createHost(repo,{} as Parameters<typeof createHost>[1]))
  times.start=times.open!+times.host!
  // Parts of the two above, on their own.
  time('integrity',()=>db.prepare('PRAGMA integrity_check').get())
  time('references',()=>db.prepare('PRAGMA foreign_key_check').get())
  time('oneRead',()=>repo.read())
  console.log(JSON.stringify(times))
}
