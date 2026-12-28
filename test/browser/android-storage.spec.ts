import {expect,test} from '@playwright/test'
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

// After an update the old page can hold the files for a moment. The database library deletes its whole
// storage when an open fails, unless it is told not to: that once emptied a phone.
test('an open that fails while another page holds the files keeps every chat',async({page})=>{
  await page.route(origin+'/blank',route=>route.fulfill({contentType:'text/html',body:'<!doctype html><title>blank</title>'}))
  await page.goto(origin+'/blank')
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
