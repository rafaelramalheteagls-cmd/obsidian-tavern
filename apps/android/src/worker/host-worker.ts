import {leaveNote,openStorage,readTrace} from './open-storage.ts'
import sqlite3InitModule from '@sqlite.org/sqlite-wasm'
import {readJson} from '@tavern/compatibility'
import {streamInflate} from './stream-inflate.ts'
import {UnconnectedGateway} from '@tavern/provider-gateway'
import {CharacterAssets} from '@tavern/server/character-assets'
import {createHost,type HostSession} from '@tavern/server/host'
import {findRoute} from '@tavern/server/host-dispatch'
import {BinaryReply,StatusReply,type EventSink} from '@tavern/server/host-routes'
import {errorReply} from '@tavern/server/http-errors'
import type {Choice,HostAnswer,HostCall} from '../protocol.ts'
import {canvasCodec} from './canvas-codec.ts'
import {SqlAssets} from './files.ts'
import {workerSandbox} from './worker-sandbox.ts'
import {sessionGrants} from './session-grants.ts'
import {nativeRelay} from './native-client.ts'
import {KeystoreVault} from './keystore-vault.ts'
import {nativeTransport} from './native-transport.ts'
import {NativeBackupFolder} from './backup-folder.ts'

// The whole host runs here: SQLite on OPFS needs a dedicated worker for its synchronous access handles.
// The project types use the DOM library; in a dedicated worker postMessage takes a transfer list.
const post=(answer:HostAnswer,transfer:Transferable[]=[])=>(postMessage as unknown as (message:HostAnswer,transfer:Transferable[])=>void)(answer,transfer)
const defaultBodyLimit=48*1024
const encoder=new TextEncoder()
// Set by vite.config.ts: whether this build has the app's own preset.
declare const __BUNDLED_PRESET__:boolean

// Keystore and provider requests go through the native plugin, which the page reaches for us.
const relay=nativeRelay(post)

let choose:((choice:Choice)=>void)|undefined
async function start(){
  const sqlite3=await sqlite3InitModule()
  const trace=await readTrace(relay.native)
  const {files,documents,library,repo,fresh}=await openStorage(sqlite3,relay.native,trace,trouble=>new Promise<Choice>(resolve=>{
    choose=resolve
    post({kind:'trouble',trouble})
  }))
  // Android still lets the app into the folder of the copies; a library that starts again would not know.
  if(fresh&&trace?.folders.length===1&&!documents.exists('automatic-backup.json'))
    documents.write('automatic-backup.json',JSON.stringify({id:Array.from(crypto.getRandomValues(new Uint8Array(4)),byte=>byte.toString(16).padStart(2,'0')).join(''),
      enabled:true,folder:trace.folders[0],last:null,problem:null}))
  const preset=__BUNDLED_PRESET__?await fetch('/obsidian-preset.json').then(reply=>reply.ok?reply.text():undefined).catch(()=>undefined):undefined
  const host=createHost(repo,{
    root:'android',documents,transport:nativeTransport(relay.native),vault:new KeystoreVault(files,relay.native),grants:sessionGrants(),
    regex:workerSandbox(()=>new Worker(new URL('./regex-worker.ts',import.meta.url),{type:'module'})),
    assets:new CharacterAssets(new SqlAssets(files),canvasCodec),inflateAsync:streamInflate,
    backups:new NativeBackupFolder(relay.native)
  },{gateway:new UnconnectedGateway(),welcome:true,bundledPreset:preset})
  if(!documents.exists('owner'))documents.create('owner',crypto.randomUUID())
  await leaveNote(relay.native,library)
  let session=host.pair(documents.read('owner')!)
  return {host,session:()=>session,renew:()=>{session=host.renew(session)}}
}

const ready=start()
ready.then(()=>post({kind:'ready'}),error=>post({kind:'failed',reason:String(error instanceof Error?error.message:error)}))
const running=new Map<number,AbortController>()

function json(id:number,status:number,value:unknown){
  const body=encoder.encode(JSON.stringify(value)).buffer as ArrayBuffer
  post({kind:'response',id,status,type:'application/json',headers:{},body},[body])
}

async function handle(call:Extract<HostCall,{kind:'request'}>,signal:AbortSignal){
  const {host,session,renew}=await ready
  const url=new URL(call.url,'https://localhost')
  const path=url.pathname.slice('/api'.length)
  // Pairing, CSRF and cookies are desktop transport concerns; the app has one owner session.
  if(path==='/session'&&call.method==='GET')return json(call.id,200,{csrf:''})
  if(path==='/pair'&&call.method==='POST')return json(call.id,200,{paired:true})
  if(path==='/renew'&&call.method==='POST'){renew();return json(call.id,200,{csrf:''})}
  const found=findRoute(host.tables,call.method,path)
  if(!found)return json(call.id,404,{code:'not-found'})
  const {route}=found
  const bytes=new Uint8Array(call.body??new ArrayBuffer(0))
  const limit=route.options.bodyLimit??defaultBodyLimit
  if(bytes.length>limit)return json(call.id,413,{code:'invalid-request'})
  let body:unknown
  if(call.method==='POST'){
    if(route.options.binary)body=call.type==='application/octet-stream'?bytes:(()=>{throw Error('forbidden')})()
    else if(call.type!=='application/json')throw Error('forbidden')
    else if(route.options.boundedJson){
      if(url.search)throw Error('invalid-request')
      body=readJson(bytes,limit)
    }else body=JSON.parse(new TextDecoder('utf8',{fatal:true}).decode(bytes))
  }
  let opened=false
  const open=():EventSink=>{
    opened=true
    let closed=false
    post({kind:'stream',id:call.id})
    return {
      get closed(){return closed||signal.aborted},
      async write(event,writeSignal){
        writeSignal.throwIfAborted()
        if(!closed)post({kind:'event',id:call.id,line:JSON.stringify(event)})
      },
      end(event){
        if(closed)return
        if(event!==undefined)post({kind:'event',id:call.id,line:JSON.stringify(event)})
        closed=true
        post({kind:'end',id:call.id})
      }
    }
  }
  const result=await host.dispatch({method:call.method,path,session:session as ()=>HostSession,body,
    query:Object.fromEntries(url.searchParams),signal,open})
  if(opened)return
  if(result instanceof BinaryReply){
    const copy=result.body.slice().buffer as ArrayBuffer
    return post({kind:'response',id:call.id,status:200,type:result.type,headers:{...result.headers},body:copy},[copy])
  }
  if(result instanceof StatusReply)return json(call.id,result.status,result.body)
  json(call.id,200,result??null)
}

onmessage=({data}:MessageEvent<HostCall>)=>{
  if(relay.receive(data))return
  if(data.kind==='choice'){choose?.(data.choice);choose=undefined;return}
  if(data.kind==='abort'){running.get(data.id)?.abort();return}
  if(data.kind!=='request')return
  const controller=new AbortController()
  running.set(data.id,controller)
  handle(data,controller.signal).catch(error=>{
    const {status,body}=errorReply(error instanceof SyntaxError?Error('invalid-request'):error)
    json(data.id,status,body)
  }).finally(()=>running.delete(data.id))
}
