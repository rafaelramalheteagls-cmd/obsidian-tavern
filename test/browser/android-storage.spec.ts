import {expect,test,type Page} from '@playwright/test'
import {fileURLToPath} from 'node:url'
import {createServer,type ViteDevServer} from 'vite'

let server:ViteDevServer,origin=''
test.beforeAll(async()=>{
  server=await createServer({configFile:false,
    resolve:{alias:{'/test-sqlite':fileURLToPath(new URL('../../apps/android/node_modules/@sqlite.org/sqlite-wasm/dist/index.mjs',import.meta.url))}},root:fileURLToPath(new URL('../../apps/android/',import.meta.url)),logLevel:'error',
    server:{host:'127.0.0.1',port:0,hmr:false,fs:{allow:[fileURLToPath(new URL('../../',import.meta.url))]}},
    optimizeDeps:{noDiscovery:true,exclude:['@sqlite.org/sqlite-wasm']}})
  await server.listen()
  origin='http://127.0.0.1:'+(server.httpServer!.address() as {port:number}).port
})
test.afterAll(()=>server?.close())
const blank=async(page:Page)=>{
  await page.route(origin+'/blank',route=>route.fulfill({contentType:'text/html',body:'<!doctype html><title>blank</title>'}))
  await page.goto(origin+'/blank')
}

// After an update the old page can hold the files for a moment. The database library deletes its whole
// storage when an open fails, unless it is told not to: that once emptied a phone.
test('an open that fails while another page holds the files keeps every chat',async({page})=>{
  await blank(page)
  const result=await page.evaluate(async origin=>{
    const run=(body:string)=>{
      const worker=new Worker(URL.createObjectURL(new Blob([body],{type:'text/javascript'})),{type:'module'})
      const next=()=>new Promise<unknown>((resolve,reject)=>{
        worker.onmessage=event=>resolve(event.data)
        worker.onerror=event=>reject(new Error(event.message))
      })
      return {worker,next}
    }
    const open=(sql:string)=>`
      try{
        const {default:init}=await import('${origin}/test-sqlite')
        const {openPool}=await import('${origin}/src/worker/open-pool.ts')
        const pool=await openPool(await init())
        const db=new pool.OpfsSAHPoolDb('/tavern.sqlite3')
        db.exec('create table if not exists chats(text)');${sql}
        const rows=db.selectValues('select text from chats');db.close();postMessage(rows)
      }catch(error){postMessage('failed: '+error)}`
    const first=run(open("db.exec(\"insert into chats values('kept')\")"))
    const written=await first.next()
    first.worker.terminate()
    // The old page lets go right after the first attempt fails: nothing then protects the files.
    const second=run(`
      const real=FileSystemFileHandle.prototype.createSyncAccessHandle
      let refused=0
      FileSystemFileHandle.prototype.createSyncAccessHandle=function(...args){
        // The library first tries a file of its own, to see what the browser can do.
        if(this.name.startsWith('.')||refused++)return real.apply(this,args)
        return Promise.reject(new DOMException('Held by another page','NoModificationAllowedError'))
      }
      ${open('')}`)
    return {written,after:await second.next()}
  },origin)
  expect(result).toEqual({written:['kept'],after:['kept']})
})

// The same with the lock of a page that is really open: an update installed over the running app, or a second window.
test('an app opened over a running one waits for it, gives up without a loss and opens once it is gone',async({page})=>{
  await blank(page)
  const result=await page.evaluate(async origin=>{
    const start=(sql='')=>{
      const worker=new Worker(URL.createObjectURL(new Blob([`
        try{
          const {default:init}=await import('${origin}/test-sqlite')
          const {openPool}=await import('${origin}/src/worker/open-pool.ts')
          const db=new (await openPool(await init())).OpfsSAHPoolDb('/tavern.sqlite3')
          db.exec('create table if not exists chats(text)');${sql}
          postMessage(db.selectValues('select text from chats'))
        }catch(error){postMessage('failed: '+error.name)}`],{type:'text/javascript'})),{type:'module'})
      return {worker,opened:new Promise<unknown>((resolve,reject)=>{worker.onmessage=event=>resolve(event.data);worker.onerror=event=>reject(new Error(event.message))})}
    }
    const insert="db.exec(\"insert into chats values('kept')\");"
    const running=start(insert),written=await running.opened
    // Never let go: every try fails, about 10 seconds in all.
    const refused=start(),gaveUp=await refused.opened
    refused.worker.terminate()
    // The running app goes on, and lets go while the next one is still trying.
    const waiting=start()
    setTimeout(()=>running.worker.terminate(),1000)
    const waited=await waiting.opened
    // Two starts that are killed before they have opened.
    waiting.worker.terminate()
    for(const pause of [0,30,120]){const early=start();await new Promise(done=>setTimeout(done,pause));early.worker.terminate()}
    return {written,gaveUp,waited,last:await start().opened}
  },origin)
  expect(result).toEqual({written:['kept'],gaveUp:'failed: NoModificationAllowedError',waited:['kept'],last:['kept']})
})

test('an app killed while it saves keeps every saved message and can go on',async({page})=>{
  test.setTimeout(90_000)
  await blank(page)
  const root='/@fs/'+fileURLToPath(new URL('../../',import.meta.url)).replaceAll('\\','/').replace(/^\//,'')
  // Through more than one turn in small steps: its journals, pages and commits. The last start only looks.
  const cuts=[...Array.from({length:60},(_,index)=>1+index*3),0]
  const rounds=await page.evaluate(async([origin,root,cuts])=>{
    const app=`
      const {default:init}=await import('${origin}/test-sqlite')
      const {openPool}=await import('${origin}/src/worker/open-pool.ts')
      const {wasmDatabase}=await import('${origin}/src/worker/wasm-sql.ts')
      const {SqlRepository,recover}=await import('${origin}${root}packages/database/src/repository.ts')
      const {addTurn,damagedMessages,fillLibrary,pathOf}=await import('${origin}${root}test/large-library.ts')
      const {fork}=await import('${origin}${root}packages/chat-engine/src/index.ts')
      const {guardOf}=await import('${origin}${root}packages/core/src/index.ts')
      const raw=new (await openPool(await init())).OpfsSAHPoolDb('/tavern.sqlite3')
      const integrity=raw.selectValue('pragma integrity_check'),repo=new SqlRepository(wasmDatabase(raw))
      if(!repo.read().branches['chat-0']){
        fillLibrary(repo,2,2,50)
        repo.write(state=>void fork(state,guardOf(state.branches['chat-0']),state.branches['chat-0'].head,'fork-0','Other'))
      }
      const state=repo.read(),count=pathOf(state,'chat-0').length-1
      const orphans=raw.selectValues('pragma foreign_key_check').length,damaged=damagedMessages(state,50),others=[pathOf(state,'fork-0').length-1,pathOf(state,'chat-1').length-1]
      // As the app does when it starts.
      recover(repo)
      const waiting=Object.values(repo.read().attempts).filter(row=>row.status==='running').length
      const opened={integrity,orphans,damaged,others,count,revisions:Object.keys(state.revisions).length,waiting}`
    const start=(cut:number)=>new Promise<any>((resolve,reject)=>{
      // A browser ends a worker only between two tasks, so the death is made here: after `cut` changes nothing more
      // reaches the files, wherever the save was. Then the worker goes.
      const worker=new Worker(URL.createObjectURL(new Blob([app+`
        let left=${cut},dead=false
        const files=FileSystemSyncAccessHandle.prototype
        for(const name of ['write','truncate','flush']){
          const real=files[name]
          files[name]=function(...args){
            if(dead||left--<=0){dead=true;return name==='write'?args[0].byteLength:undefined}
            return real.apply(this,args)
          }
        }
        let saved=count
        try{for(let more=2;!dead&&${cut};more+=2){addTurn(repo,'chat-0',count+more,50);if(!dead)saved=count+more}}catch(error){if(!dead)throw error}
        postMessage({...opened,saved})`],{type:'text/javascript'})),{type:'module'})
      worker.onerror=event=>reject(new Error(event.message))
      worker.onmessage=({data})=>{worker.terminate();resolve(data)}
    })
    const rounds:{integrity:string;orphans:number;damaged:string[];others:number[];count:number;revisions:number;waiting:number;before:number}[]=[]
    let before=2
    for(const cut of cuts){
      const {saved,...row}=await start(cut)
      rounds.push({...row,before});before=saved
    }
    return rounds
  },[origin,root,cuts] as const)
  for(const row of rounds){
    expect(row.integrity).toBe('ok')
    expect(row.orphans).toBe(0)
    // Word for word, and the other branch and chat are as they were.
    expect(row.damaged).toEqual([])
    expect(row.others).toEqual([2,2])
    // Whatever was saved before the cut is there, and at most the turn it fell in.
    expect(row.count).toBeGreaterThanOrEqual(row.before)
    expect(row.count).toBeLessThanOrEqual(row.before+2)
    expect(row.revisions).toBe(row.count+1+3)
    expect(row.waiting).toBe(0)
  }
  // The cuts reached past the first turn, and the story went on after each of them.
  expect(rounds.at(-1)!.count).toBeGreaterThan(20)
})

test('an app killed while it restores a backup has the old library or the whole new one',async({page})=>{
  test.setTimeout(120_000)
  await blank(page)
  const root='/@fs/'+fileURLToPath(new URL('../../',import.meta.url)).replaceAll('\\','/').replace(/^\//,'')
  const rounds=await page.evaluate(async([origin,root])=>{
    // Each start looks at what the one before left, puts the first library back, and dies after `cut` changes of the files.
    const start=(cut:number)=>new Promise<any>((resolve,reject)=>{
      const worker=new Worker(URL.createObjectURL(new Blob([`
        const {default:init}=await import('${origin}/test-sqlite')
        const {openPool}=await import('${origin}/src/worker/open-pool.ts')
        const {wasmDatabase}=await import('${origin}/src/worker/wasm-sql.ts')
        const {SqlRepository}=await import('${origin}${root}packages/database/src/repository.ts')
        const {damagedMessages,fillLibrary}=await import('${origin}${root}test/large-library.ts')
        const sqlite=await init(),pool=await openPool(sqlite)
        const make=chats=>{const repo=new SqlRepository(wasmDatabase(new sqlite.oo1.DB(':memory:')));fillLibrary(repo,chats,20,50);return repo.exportRecords().records}
        const first=make(2),second=make(3),same=(a,b)=>JSON.stringify(a)===JSON.stringify(b)
        const raw=new pool.OpfsSAHPoolDb('/tavern.sqlite3')
        // The phone writes pages to the file before the commit when its cache is full.
        raw.exec('pragma cache_size=5')
        const integrity=raw.selectValue('pragma integrity_check'),repo=new SqlRepository(wasmDatabase(raw)),found=repo.exportRecords().records
        const opened={integrity,orphans:raw.selectValues('pragma foreign_key_check').length,damaged:damagedMessages(repo.read(),50),
          found:same(found,first)?'old':same(found,second)?'new':found.length?'mixed':'empty'}
        repo.replaceRecords(first)
        let left=${cut},dead=false,changes=0
        const files=FileSystemSyncAccessHandle.prototype
        for(const name of ['write','truncate','flush']){
          const real=files[name]
          files[name]=function(...args){
            if(dead||left--<=0){dead=true;return name==='write'?args[0].byteLength:undefined}
            changes++
            return real.apply(this,args)
          }
        }
        try{repo.replaceRecords(second)}catch(error){if(!dead)throw error}
        postMessage({...opened,changes,dead})`],{type:'text/javascript'})),{type:'module'})
      worker.onerror=event=>reject(new Error(event.message))
      worker.onmessage=({data})=>{worker.terminate();resolve(data)}
    })
    // The first start has nothing to look at, and tells how many changes a whole restore takes.
    const whole=await start(1e9),rounds:any[]=[]
    const total=whole.changes,cuts=[...Array.from({length:30},(_,index)=>Math.floor(total*index/30)),...Array.from({length:8},(_,index)=>total-8+index)]
    let previous={cut:1e9,dead:false}
    for(const cut of [...cuts,0]){
      const row=await start(cut)
      rounds.push({...row,previous,total});previous={cut,dead:row.dead}
    }
    return rounds
  },[origin,root] as const)
  const outcomes=new Set<string>()
  for(const row of rounds){
    expect(row).toMatchObject({integrity:'ok',orphans:0,damaged:[]})
    expect(row.found,JSON.stringify(row.previous)).toMatch(/^(old|new)$/)
    if(!row.previous.dead)expect(row.found).toBe('new')
    outcomes.add(row.previous.dead+' '+row.found)
  }
  expect(rounds[0].total).toBeGreaterThan(100)
  expect(outcomes).toContain('true old')
  console.log('restore cuts',rounds[0].total,JSON.stringify(rounds.map(row=>row.previous.cut+(row.found==='old'?'o':'n'))))
})
