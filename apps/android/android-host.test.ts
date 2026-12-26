import {openDelays,retrying} from './src/worker/retry.ts'
import {describe,expect,test} from 'vitest'
import sqlite3InitModule from '@sqlite.org/sqlite-wasm'
import {createRequire} from 'node:module'
import {SqlRepository} from '@tavern/database/portable'
import {nodeTransport} from '@tavern/provider-gateway/node'
import type {View} from '@tavern/contracts'
import {createHost} from '../server/src/host.ts'
import {CharacterAssets} from '../server/src/character-assets.ts'
import type {EventSink} from '../server/src/host-routes.ts'
import {wasmDatabase,type WasmDb} from './src/worker/wasm-sql.ts'
import {SqlAssets,SqlDocuments,prepareFiles} from './src/worker/files.ts'
import {countedDatabase,fillLibrary} from '../../test/large-library.ts'
import {transform} from '../server/src/regex-transform.ts'
import {imageHeader} from './src/worker/canvas-codec.ts'
import {workerSandbox} from './src/worker/worker-sandbox.ts'
import type {ImageCodec} from '../server/src/platform.ts'
import type {Connection} from '@tavern/contracts'
import {reference} from '../server/src/profiles.ts'
import {KeystoreVault} from './src/worker/keystore-vault.ts'
import {nativeTransport} from './src/worker/native-transport.ts'
import type {Native} from './src/worker/native-client.ts'
import type {NativeHttpEvent} from './src/protocol.ts'

// sharp belongs to the desktop server; tests borrow it to make real image files.
const sharp=createRequire(new URL('../server/package.json',import.meta.url))('sharp') as typeof import('../server/node_modules/sharp/lib/index.js')
// The Android adapters, run in Node with the same SQLite WASM build (in memory instead of OPFS).
const sqlite3=await sqlite3InitModule()
const memory=()=>wasmDatabase(new sqlite3.oo1.DB(':memory:') as unknown as WasmDb)

describe('WASM SQLite adapter',()=>{
  test('runs the real repository: migrations, transactions, rollback and foreign keys',()=>{
    const db=memory()
    const repo=new SqlRepository(db)
    const fk=db.prepare('PRAGMA foreign_keys').get()
    expect(fk).toEqual({foreign_keys:1})
    repo.write(state=>{state.receipts['k']={result:'r'} as never})
    expect(repo.read().receipts['k']).toEqual({result:'r'})
    expect(()=>repo.write(()=>{throw Error('boom')})).toThrow('boom')
    expect(repo.read().receipts['k']).toEqual({result:'r'})
    repo.close()
  })
  test('statements: run, get, all, lazy iterate that can stop early, nested reuse',()=>{
    const db=memory()
    db.exec('CREATE TABLE t(id INTEGER PRIMARY KEY,v TEXT,b BLOB) STRICT')
    const insert=db.prepare('INSERT INTO t(v,b) VALUES(?,?)')
    for(let i=0;i<5;i++)expect(insert.run('v'+i,new Uint8Array([i])).changes).toBe(1)
    expect(db.prepare('SELECT v FROM t WHERE id=?').get(2)).toEqual({v:'v1'})
    expect(db.prepare('SELECT v FROM t WHERE id=?').get(99)).toBeUndefined()
    expect(db.prepare('SELECT b FROM t WHERE id=1').get()!.b).toEqual(new Uint8Array([0]))
    expect(db.prepare('SELECT count(*) AS n FROM t').all()).toEqual([{n:5}])
    const seen:string[]=[]
    for(const row of db.prepare('SELECT v FROM t ORDER BY id').iterate()){
      seen.push(String(row.v))
      // The same SQL again while iterating gets its own statement.
      expect(db.prepare('SELECT v FROM t ORDER BY id').all()).toHaveLength(5)
      if(seen.length===2)break
    }
    expect(seen).toEqual(['v0','v1'])
    db.close()
    expect(()=>db.exec('SELECT 1')).toThrow('database-closed')
  })
})

test('opening a chat and sending a message never read the whole library from the WASM database',async()=>{
  const {database,reads}=countedDatabase(memory()),repo=new SqlRepository(database)
  fillLibrary(repo,6,8)
  const host=createHost(repo,{} as Parameters<typeof createHost>[1]),session=host.pair('owner')
  const call=(method:'GET'|'POST',path:string,body?:unknown)=>host.dispatch({method,path,session:()=>session,body})
  reads.full=0
  expect(await call('GET','/chats')).toHaveLength(6)
  reads.rows=0
  expect((await call('GET','/chats/chat-3') as View).history).toHaveLength(8)
  expect(reads.rows).toBeLessThan(60)
  await call('GET','/budget/chat-3')
  expect(reads.full).toBe(0)
  await call('POST','/sessions/resume',{id:'chat-3',branch:'chat-3'})
  const {guard}=await call('GET','/chats/chat-3') as View
  await host.dispatch({method:'POST',path:'/generate',session:()=>session,body:{key:crypto.randomUUID(),guard,mode:'normal',text:'And then?'},
    open:()=>({closed:false,write:async()=>{},end(){}})})
  expect((await call('GET','/chats/chat-3') as View).history).toHaveLength(10)
  expect(reads.full).toBe(0)
  await host.close()
})

describe('app files',()=>{
  test('documents and assets live in one SQLite database',()=>{
    const db=memory()
    prepareFiles(db)
    const docs=new SqlDocuments(db)
    expect(docs.read('workspace-preferences.json')).toBeNull()
    docs.write('workspace-preferences.json','{"a":1}')
    docs.write('workspace-preferences.json','{"a":2}')
    expect(docs.read('workspace-preferences.json')).toBe('{"a":2}')
    expect(()=>docs.create('workspace-preferences.json','x')).toThrow('document-exists')
    expect(()=>docs.read('../escape')).toThrow('unsafe-path')
    docs.remove('workspace-preferences.json')
    expect(docs.exists('workspace-preferences.json')).toBe(false)
    const assets=new SqlAssets(db),id='a'.repeat(64)
    expect(assets.size(id)).toBeNull()
    expect(assets.create(id,new Uint8Array([1,2,3]))).toBe(true)
    expect(assets.create(id,new Uint8Array([9]))).toBe(false)
    expect(assets.read(id)).toEqual(new Uint8Array([1,2,3]))
    expect(assets.size(id)).toBe(3)
    expect(()=>assets.size('bad')).toThrow('unsafe-asset-path')
    assets.remove(id)
    expect(()=>assets.read(id)).toThrow('unknown-asset')
  })
})

describe('image headers',()=>{
  test('reads dimensions and animation without decoding',async()=>{
    const base=sharp({create:{width:300,height:120,channels:3,background:'#123456'}})
    expect(imageHeader(await base.clone().png().toBuffer(),'png')).toEqual({width:300,height:120,animated:false})
    expect(imageHeader(await base.clone().jpeg().toBuffer(),'jpeg')).toEqual({width:300,height:120,animated:false})
    expect(imageHeader(await base.clone().webp().toBuffer(),'webp')).toEqual({width:300,height:120,animated:false})
    expect(imageHeader(await base.clone().webp({lossless:true}).toBuffer(),'webp')).toEqual({width:300,height:120,animated:false})
    // Extended WebP (VP8X) with the animation flag, and a PNG with an acTL chunk before IDAT (APNG).
    const vp8x=new Uint8Array([...new TextEncoder().encode('RIFF'),22,0,0,0,...new TextEncoder().encode('WEBPVP8X'),10,0,0,0,
      0x02,0,0,0,39,0,0,79,0,0])
    expect(imageHeader(vp8x,'webp')).toEqual({width:40,height:80,animated:true})
    expect(imageHeader(vp8x.map((v,i)=>i===20?0:v),'webp')).toEqual({width:40,height:80,animated:false})
    const png=new Uint8Array(await base.clone().png().toBuffer())
    const actl=new Uint8Array([0,0,0,8,...new TextEncoder().encode('acTL'),0,0,0,2,0,0,0,0,0,0,0,0])
    const apng=new Uint8Array([...png.subarray(0,33),...actl,...png.subarray(33)])
    expect(imageHeader(apng,'png')).toEqual({width:300,height:120,animated:true})
    expect(()=>imageHeader(new Uint8Array(40),'png')).toThrow('invalid-image')
  })
})

/** A stand-in for a dedicated worker: the test decides whether it answers, hangs or crashes. */
class FakeWorker{
  onmessage:((event:{data:unknown})=>void)|null=null
  onerror:(()=>void)|null=null
  onmessageerror:(()=>void)|null=null
  terminated=false
  constructor(private behave:(worker:FakeWorker,payload:string)=>void){}
  postMessage(payload:string){queueMicrotask(()=>this.behave(this,payload))}
  terminate(){this.terminated=true}
}
describe('worker regex sandbox',()=>{
  const run=(behave:(worker:FakeWorker,payload:string)=>void,options:{deadline?:number;signal?:AbortSignal;maxReplyBytes?:number}={})=>{
    const workers:FakeWorker[]=[]
    const sandbox=workerSandbox(()=>{const w=new FakeWorker(behave);workers.push(w);return w as unknown as Worker})
    return {workers,result:sandbox.run('{"input":"x"}',{deadline:options.deadline??performance.now()+2000,maxReplyBytes:options.maxReplyBytes??1024,signal:options.signal})}
  }
  test('returns the reply and terminates the worker',async()=>{
    const {workers,result}=run((w,payload)=>w.onmessage?.({data:'echo:'+payload}))
    expect(await result).toEqual({text:'echo:{"input":"x"}'})
    expect(workers[0]!.terminated).toBe(true)
  })
  test('a hung worker settles at the deadline and is terminated',async()=>{
    const {workers,result}=run(()=>{},{deadline:performance.now()+50})
    expect(await result).toBe('timeout')
    expect(workers[0]!.terminated).toBe(true)
  })
  test('a crashed worker settles as an internal failure',async()=>{
    const {workers,result}=run(w=>w.onerror?.())
    expect(await result).toBe('internal-failure')
    expect(workers[0]!.terminated).toBe(true)
  })
  test('cancel during the run settles and terminates',async()=>{
    const controller=new AbortController()
    const {workers,result}=run(()=>{},{signal:controller.signal})
    setTimeout(()=>controller.abort(),20)
    expect(await result).toBe('cancelled')
    expect(workers[0]!.terminated).toBe(true)
  })
  test('an oversized reply is refused',async()=>{
    const {result}=run(w=>w.onmessage?.({data:'x'.repeat(2000)}),{maxReplyBytes:1000})
    expect(await result).toBe('internal-failure')
  })
  test('an already aborted signal never starts a worker',async()=>{
    const controller=new AbortController();controller.abort()
    const {workers,result}=run(()=>{},{signal:controller.signal})
    expect(await result).toBe('cancelled')
    expect(workers).toHaveLength(0)
  })
})

test('the shared host runs on the Android storage adapters',async()=>{
  const files=memory()
  prepareFiles(files)
  const codec:ImageCodec={normalize:async()=>new Uint8Array([1]),png:async()=>new Uint8Array([1])}
  const host=createHost(new SqlRepository(memory()),{root:'android',documents:new SqlDocuments(files),transport:nodeTransport,
    regex:{run:async payload=>({text:payload})},assets:new CharacterAssets(new SqlAssets(files),codec)},{welcome:true})
  const owner=host.pair('owner')
  const call=(method:'GET'|'POST',path:string,body?:unknown)=>host.dispatch({method,path,session:()=>owner,body})
  try{
    expect(await call('GET','/workspace/preferences')).toMatchObject({welcome:'pending'})
    const {branch}=await call('POST','/chats',{key:'new',title:'Phone'}) as {branch:string}
    const view=await call('GET','/chats/'+branch) as View
    const events:unknown[]=[]
    const sink:EventSink={closed:false,async write(event){events.push(event)},end(event){if(event)events.push(event)}}
    await host.dispatch({method:'POST',path:'/generate',session:()=>owner,open:()=>sink,
      body:{key:crypto.randomUUID(),mode:'normal',text:'Hello.',guard:view.guard}})
    expect(events.at(-1)).toMatchObject({type:'end'})
    expect(await call('GET','/characters')).toBeDefined()
  }finally{await host.close()}
})

test('display regex runs in the phone session, which has no end',async()=>{
  // The rules of regex-worker.ts, after a pause in which a session wrongly taken as ended would cancel them.
  const answer=(worker:FakeWorker,payload:string)=>{setTimeout(()=>worker.onmessage?.({data:JSON.stringify(transform(JSON.parse(payload)))}),30)}
  const files=memory()
  prepareFiles(files)
  const codec:ImageCodec={normalize:async()=>new Uint8Array([1]),png:async()=>new Uint8Array([1])}
  const host=createHost(new SqlRepository(memory()),{root:'android',documents:new SqlDocuments(files),transport:nodeTransport,
    regex:workerSandbox(()=>new FakeWorker(answer) as unknown as Worker),assets:new CharacterAssets(new SqlAssets(files),codec)})
  const owner=host.pair('owner')
  // Replies cross to the page as JSON, which has no Infinity.
  const call=async(method:'GET'|'POST',path:string,body?:unknown)=>
    JSON.parse(JSON.stringify(await host.dispatch({method,path,session:()=>owner,body})??null))
  try{
    const {branch}=await call('POST','/chats',{key:'new',title:'Phone'})
    const {base}=await call('POST','/engine/regex',{base:(await call('POST','/engine/create',{name:'Lamp'})).base,remove:[],
      rows:[{create:{name:'Lamp',pattern:'lamp',flags:'gu',replacement:'star',enabled:true,edit:false,placement:[1],min:null,max:null}}]})
    const bindings=await call('GET','/engine/bindings')
    await call('POST','/engine/bind',{kind:'session',target:branch,expected:bindings.sessions[0].expected,binding:{...base,order:'default',strategy:'native'}})
    const before=await call('GET','/chats/'+branch) as View
    const sink:EventSink={closed:false,async write(){},end(){}}
    await host.dispatch({method:'POST',path:'/generate',session:()=>owner,open:()=>sink,
      body:{key:crypto.randomUUID(),mode:'normal',text:'An old lamp.',guard:before.guard,configuration:before.session!.configuration.id}})
    const {guard,history}=await call('GET','/chats/'+branch) as View
    const display='/engine/regex/display',message=history.find(item=>item.text==='An old lamp.')!.id
    const asked=await call('POST',display,{action:'inspect',branch,guard})
    expect(asked.expires).toBeGreaterThan(Date.now())
    const {scope,version}=await call('POST',display,{action:'grant',scope:asked.scope,expected:asked.version,guard,lasting:true})
    expect(await call('POST',display,{action:'display',scope,expected:version,guard,message})).toEqual({status:'ok',text:'An old star.'})
  }finally{await host.close()}
})

/** A fake native plugin: seals by tagging with the binding, resolves hosts from a table, scripts HTTP events. */
function fakeNative(addresses:Record<string,string[]>,script:(args:Record<string,unknown>,emit:(event:NativeHttpEvent)=>void)=>void=()=>{}){
  const listeners=new Map<string,(event:NativeHttpEvent)=>void>()
  const calls:{method:string;args:Record<string,unknown>}[]=[]
  const native:Native={
    async call(method,args){
      calls.push({method,args})
      if(method==='seal')return {sealed:'sealed:'+args.binding+':'+btoa(String(args.text))}
      if(method==='open'){
        const [tag,binding,text]=String(args.sealed).split(':')
        if(tag!=='sealed'||binding!==args.binding)throw Error('credential-unavailable')
        return {text:atob(text!)}
      }
      if(method==='resolve'){
        const found=addresses[String(args.host)]
        if(!found)throw Error('dns')
        return {addresses:found}
      }
      if(method==='request'){queueMicrotask(()=>script(args,event=>listeners.get(event.id)?.(event)));return null}
      return null
    },
    listen(id,listener){listeners.set(id,listener);return ()=>{listeners.delete(id)}}
  }
  return {native,calls}
}
const profile=(id:string,base='https://openrouter.ai/api/v1')=>({id,base}) as unknown as Connection

describe('Keystore vault',()=>{
  test('stores only sealed text bound to the profile and destination',async()=>{
    const db=memory(),{native}=fakeNative({})
    const vault=new KeystoreVault(db,native)
    const a=profile('a')
    expect(vault.has(a)).toBe(false)
    await vault.store(a,'sk-or-v1-secretkey')
    expect(vault.has(a)).toBe(true)
    expect(JSON.stringify(db.prepare('SELECT * FROM credentials').all())).not.toContain('sk-or-v1-secretkey')
    expect(await vault.unlock(a)).toBe('sk-or-v1-secretkey')
    expect(vault.fingerprint(a)).toMatch(/^sealed:/)
    // Same id, other destination: a different reference, so nothing to unlock.
    await expect(vault.unlock(profile('a','https://api.example.com/v1'))).rejects.toThrow('credential-unavailable')
    // A sealed key copied to another profile does not open there.
    db.prepare('INSERT INTO credentials(reference,sealed) VALUES(?,?)').run(reference(profile('b')),vault.fingerprint(a))
    await expect(vault.unlock(profile('b'))).rejects.toThrow('credential-unavailable')
    await expect(vault.store(a,'short')).rejects.toThrow('credential-storage')
    await vault.remove(a)
    expect(vault.has(a)).toBe(false)
    expect(()=>vault.fingerprint(a)).toThrow('credential-unavailable')
  })
})

describe('native transport',()=>{
  const url=new URL('https://openrouter.ai/api/v1')
  const ok=(args:Record<string,unknown>,emit:(event:NativeHttpEvent)=>void)=>{
    const id=String(args.id)
    emit({id,kind:'head',status:200})
    emit({id,kind:'chunk',data:btoa('data: one\n\n')})
    emit({id,kind:'chunk',data:btoa('data: two\n\n')})
    emit({id,kind:'end'})
  }
  test('resolves natively, connects to the public address and streams the body',async()=>{
    const {native,calls}=fakeNative({'openrouter.ai':['104.18.2.115']},ok)
    const marks:string[]=[],statuses:(number|null)[]=[]
    const response=await nativeTransport(native).request({url,path:'/chat/completions',method:'POST',headers:{Authorization:'Bearer k'},
      body:'{}',signal:new AbortController().signal,observe:s=>statuses.push(s),mark:m=>marks.push(m)})
    expect(await response.text()).toBe('data: one\n\ndata: two\n\n')
    expect(statuses).toEqual([null,200])
    expect(marks).toEqual(['dnsStart','dnsResolved','headers','firstBodyByte'])
    expect(calls.find(c=>c.method==='request')!.args).toMatchObject({host:'openrouter.ai',address:'104.18.2.115',path:'/api/v1/chat/completions',method:'POST',body:'{}'})
  })
  test('refuses private addresses, plain http and a failing deadline before connecting',async()=>{
    const {native,calls}=fakeNative({'openrouter.ai':['192.168.1.5'],'evil.example':['10.0.0.1']},ok)
    const signal=new AbortController().signal
    await expect(nativeTransport(native).request({url,path:'/models',method:'GET',headers:{},signal})).rejects.toThrow('destination')
    await expect(nativeTransport(native).request({url:new URL('http://127.0.0.1:5001'),path:'/models',method:'GET',headers:{},signal})).rejects.toThrow('network')
    const late=fakeNative({'openrouter.ai':['104.18.2.115']},ok)
    await expect(nativeTransport(late.native).request({url,path:'/models',method:'GET',headers:{},signal,
      mark:m=>{if(m==='dnsResolved')throw Error('timeout')}})).rejects.toThrow('timeout')
    expect([...calls,...late.calls].some(c=>c.method==='request')).toBe(false)
    await expect(nativeTransport(fakeNative({}).native).request({url,path:'/models',method:'GET',headers:{},signal})).rejects.toThrow('dns')
  })
  test('redirects, empty replies and errors before or after the head',async()=>{
    const head=(status:number,then?:NativeHttpEvent['kind'])=>fakeNative({'openrouter.ai':['104.18.2.115']},(args,emit)=>{
      const id=String(args.id)
      emit({id,kind:'head',status,retryAfter:'7'})
      if(then==='error')emit({id,kind:'error',code:'network',headed:true})
    }).native
    const req=(native:Native)=>nativeTransport(native).request({url,path:'/models',method:'GET',headers:{},signal:new AbortController().signal})
    await expect(req(head(302))).rejects.toThrow('redirect')
    await expect(req(head(204))).rejects.toThrow('empty')
    const failing=await req(head(429,'error'))
    expect(failing.status).toBe(429)
    expect(failing.headers.get('Retry-After')).toBe('7')
    await expect(failing.text()).rejects.toThrow('network')
    const tls=fakeNative({'openrouter.ai':['104.18.2.115']},(args,emit)=>emit({id:String(args.id),kind:'error',code:'tls',headed:false})).native
    await expect(req(tls)).rejects.toThrow('tls')
  })
  test('abort cancels the native request before and during the body',async()=>{
    const controller=new AbortController()
    const hanging=fakeNative({'openrouter.ai':['104.18.2.115']},()=>{})
    const pending=nativeTransport(hanging.native).request({url,path:'/models',method:'GET',headers:{},signal:controller.signal})
    await new Promise(r=>setTimeout(r,5))
    controller.abort()
    await expect(pending).rejects.toThrow('interrupted')
    expect(hanging.calls.some(c=>c.method==='cancel')).toBe(true)
    const streaming=new AbortController()
    const open=fakeNative({'openrouter.ai':['104.18.2.115']},(args,emit)=>{
      const id=String(args.id);emit({id,kind:'head',status:200});emit({id,kind:'chunk',data:btoa('a')})
    })
    const response=await nativeTransport(open.native).request({url,path:'/models',method:'GET',headers:{},signal:streaming.signal})
    const reader=response.body!.getReader()
    expect(new TextDecoder().decode((await reader.read()).value)).toBe('a')
    streaming.abort()
    await expect(reader.read()).rejects.toThrow('interrupted')
    expect(open.calls.filter(c=>c.method==='cancel')).toHaveLength(1)
  })
})

describe('opening local data again after a busy start',()=>{
  test('retries with the given delays and returns the first success',async()=>{
    const waits:number[]=[],tries:number[]=[]
    const value=await retrying(async attempt=>{tries.push(attempt);if(attempt<2)throw Error('busy');return 'open'},[5,10,20],async ms=>{waits.push(ms)})
    expect(value).toBe('open')
    expect(tries).toEqual([0,1,2])
    expect(waits).toEqual([5,10])
  })
  test('gives up with the last error once the delays run out',async()=>{
    let calls=0
    await expect(retrying(async()=>{calls++;throw Error('still busy '+calls)},[1,1],async()=>{})).rejects.toThrow('still busy 3')
    expect(calls).toBe(3)
    expect(openDelays.reduce((sum,ms)=>sum+ms,0)).toBeLessThanOrEqual(12000)
  })
})

describe('native bridge logging',()=>{
  // Capacitor logs every plugin call with its arguments in debug builds, which would put provider
  // keys (the Authorization header of a request) into the system log.
  test('is off in every build',async()=>{
    const {readFileSync}=await import('node:fs')
    const config=JSON.parse(readFileSync(new URL('./capacitor.config.json',import.meta.url),'utf8')) as {loggingBehavior?:string}
    expect(config.loggingBehavior).toBe('none')
  })
})

describe('system bars',()=>{
  // Without viewport-fit=cover Capacitor keeps the WebView between the status and navigation bars,
  // so the app header never sits under the clock and notification icons.
  test('the page does not draw under the status bar',async()=>{
    const {readFileSync}=await import('node:fs')
    const page=readFileSync(new URL('./index.html',import.meta.url),'utf8')
    expect(page).toMatch(/name="viewport"/)
    expect(page).not.toMatch(/viewport-fit=cover/)
  })
})
