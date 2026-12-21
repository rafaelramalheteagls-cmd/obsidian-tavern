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
import {imageHeader} from './src/worker/canvas-codec.ts'
import {workerSandbox} from './src/worker/worker-sandbox.ts'
import type {ImageCodec} from '../server/src/platform.ts'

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
