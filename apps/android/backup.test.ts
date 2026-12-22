import {afterEach,expect,test,vi} from 'vitest'
import sqlite3InitModule from '@sqlite.org/sqlite-wasm'
import {createRequire} from 'node:module'
import {mkdtempSync} from 'node:fs'
import {join} from 'node:path'
import {SqliteRepository} from '@tavern/database'
import {SqlRepository} from '@tavern/database/portable'
import {nodeTransport} from '@tavern/provider-gateway/node'
import {modelDefaults,workspaceDefaults,type BackupManifest,type BackupStart,type RestoreStart} from '@tavern/contracts'
import type {Repository} from '@tavern/core'
import {createHost} from '../server/src/host.ts'
import {CharacterAssets} from '../server/src/character-assets.ts'
import {desktopAssets} from '../server/src/desktop-asset-files.ts'
import {DesktopDocuments} from '../server/src/desktop-documents.ts'
import {errorReply} from '../server/src/http-errors.ts'
import {BinaryReply} from '../server/src/host-routes.ts'
import type {DocumentStore} from '../server/src/platform.ts'
import {sharpCodec} from '../server/src/sharp-codec.ts'
import {createBackup,openBackup,restoreBackup} from '../web/src/backup.ts'
import {starterFields,starters} from '../web/src/starters.ts'
import {ZipReader,ZipWriter} from '../web/src/zip.ts'
import {wasmDatabase,type WasmDb} from './src/worker/wasm-sql.ts'
import {SqlAssets,SqlDocuments,prepareFiles} from './src/worker/files.ts'
import {saver} from './src/save-file.ts'

const sharp=createRequire(new URL('../server/package.json',import.meta.url))('sharp') as typeof import('../server/node_modules/sharp/lib/index.js')
const sqlite3=await sqlite3InitModule()
const memory=()=>wasmDatabase(new sqlite3.oo1.DB(':memory:') as unknown as WasmDb)

type Device={host:ReturnType<typeof createHost>;repo:Repository;documents:DocumentStore;assets:CharacterAssets;use:()=>void;
  call:<T>(method:'GET'|'POST',path:string,body?:unknown)=>Promise<T>}
const open:Device[]=[]
afterEach(async()=>{vi.unstubAllGlobals();for(const device of open.splice(0))await device.host.close()})

/** The real host over each platform's own storage; `use` points the UI's requests at it. */
function device(kind:'windows'|'android'):Device{
  let repo:Repository,documents:DocumentStore,assets:CharacterAssets
  if(kind==='windows'){
    const root=mkdtempSync(join(process.env.TAVERN_TEST_ROOT!,'device-'))
    repo=new SqliteRepository(join(root,'stories.sqlite'))
    documents=new DesktopDocuments(root);assets=desktopAssets(root)
  }else{
    const files=memory()
    prepareFiles(files)
    repo=new SqlRepository(memory())
    documents=new SqlDocuments(files);assets=new CharacterAssets(new SqlAssets(files),sharpCodec)
  }
  const host=createHost(repo,{root:kind,documents,assets,transport:nodeTransport,regex:{run:async payload=>({text:payload})}})
  const session=host.pair('owner-'+kind)
  const call=(method:'GET'|'POST',path:string,body?:unknown)=>host.dispatch({method,path,session:()=>session,body})
  const use=()=>vi.stubGlobal('fetch',async(url:string,init?:RequestInit)=>{
    const raw=init?.body
    const body=raw instanceof Uint8Array?raw:typeof raw==='string'?JSON.parse(raw):undefined
    try{
      const result=await call(init?.method==='POST'?'POST':'GET',url.slice('/api'.length),body)
      return result instanceof BinaryReply?new Response(result.body.slice()):Response.json(result??null)
    }catch(error){
      const reply=errorReply(error)
      return Response.json(reply.body,{status:reply.status})
    }
  })
  const made:Device={host,repo,documents,assets,use,call:call as Device['call']}
  open.push(made)
  return made
}

const image=async(color:string)=>new Uint8Array(await sharp({create:{width:16,height:16,channels:3,background:color}}).png().toBuffer())
async function fill({call,documents}:Device,name:string,color='#c84'){
  const {id:avatar}=await call<{id:string}>('POST','/character-assets',await image(color))
  const fields={...starterFields(starters[0]!,'pt-BR').fields,name,avatar,description:'Ação e “aspas” · 灯'}
  const saved=await call<{character:{id:string;revision:string}}>('POST','/characters',{fields,tags:[],collections:[]})
  await call('POST','/characters',{id:saved.character.id,expectedRevision:saved.character.revision,fields:{...fields,personality:'Second'},tags:['x'],collections:[]})
  const {branch}=await call<{branch:string}>('POST','/characters/play',{id:saved.character.id,key:crypto.randomUUID()})
  documents.write('connections.json','{"synthetic":"'+name+'"}')
  return {branch,avatar}
}
const contents=(repo:Repository)=>{
  // Compare as sets of rows: the order of keys and rows is not meaning.
  const {records}=repo.exportRecords!()
  return records.map(({table,id,data})=>table+' '+id+' '+JSON.stringify(JSON.parse(data))).sort()
}
const progress=()=>{}

test.each([['windows','android'],['android','windows'],['windows','windows']] as const)(
  'a backup made on %s restores on %s: every record, image and setting, and no connection',async(from,to)=>{
  const source=device(from),target=device(to)
  const {branch,avatar}=await fill(source,'Mira')
  source.documents.write('workspace-preferences.json',JSON.stringify({...workspaceDefaults,language:'pt-BR',welcome:'pending'}))
  const before=await fill(target,'Local only','#48c')
  source.use()
  const {file,manifest,name}=await createBackup(progress)
  expect(name).toMatch(/^obsidian-tavern-backup-\d{4}-\d\d-\d\d-\d{4}\.zip$/)
  expect(manifest).toMatchObject({counts:{chats:1,characters:1},images:[avatar],missing:0})
  expect(new TextDecoder().decode(await file.arrayBuffer())).not.toContain('connections')
  target.use()
  const steps:number[]=[]
  await restoreBackup(await openBackup(file),done=>steps.push(done))
  expect(steps.length).toBe(manifest.parts.length+1)
  expect(contents(target.repo)).toEqual(contents(source.repo))
  expect(Buffer.from(target.assets.read(avatar)).equals(source.assets.read(avatar))).toBe(true)
  expect(target.assets.has(before.avatar)).toBe(false)
  expect(await target.call('GET','/chats/'+branch)).toMatchObject({guard:{branch}})
  expect(await target.call('GET','/workspace/preferences')).toMatchObject({language:'pt-BR',welcome:'done'})
  expect(target.documents.read('connections.json')).toBe('{"synthetic":"Local only"}')
})

test('a damaged, incomplete, foreign or newer backup changes nothing',async()=>{
  const source=device('windows'),target=device('android')
  const {avatar}=await fill(source,'Mira')
  const mine=await fill(target,'Local only','#48c')
  source.use()
  const {file,manifest}=await createBackup(progress)
  const before=contents(target.repo)
  target.use()
  const bytes=new Uint8Array(await file.arrayBuffer())
  await expect(openBackup(new Blob([bytes.slice(0,bytes.length-40)]))).rejects.toThrow('backup-format')
  await expect(openBackup(new Blob(['not a zip']))).rejects.toThrow('backup-format')
  const flipped=bytes.slice()
  // Inside the first part, after the manifest entry.
  const local=new DataView(bytes.buffer),first=30+local.getUint16(26,true)+local.getUint32(18,true)
  flipped[first+80]!^=255
  await expect(restoreBackup(await openBackup(new Blob([flipped])),progress)).rejects.toThrow('backup-damaged')
  // The same package with one thing changed at a time.
  const zip=await ZipReader.open(file)
  const repack=async(change:(name:string,text:string)=>string|null,head:object=manifest)=>{
    const out=new ZipWriter()
    await out.add('manifest.json',new TextEncoder().encode(JSON.stringify(head)),true)
    for(const name of manifest.parts){
      const text=change(name,new TextDecoder().decode(await zip.read(name,1e8)))
      if(text!==null)await out.add(name,new TextEncoder().encode(text),true)
    }
    await out.add('images/'+avatar+'.webp',await zip.read('images/'+avatar+'.webp',1e8),false)
    return out.finish()
  }
  const same=(_name:string,text:string)=>text
  await expect(openBackup(await repack(same,{...manifest,version:2}))).rejects.toThrow('backup-version')
  const cases:[string,Blob][]=[
    ['backup-version',await repack(same,{...manifest,schema:manifest.schema+1})],
    ['backup-damaged',await repack(same,{...manifest,records:manifest.records+1})],
    ['backup-damaged',await repack(name=>name.includes('settings')?null:'')],
    ['backup-damaged',await repack((_name,text)=>text.replace('"characters"','"sqlite_master"'))],
    // Well formed, but the records no longer agree with each other.
    ['backup-damaged',await repack((_name,text)=>text.replace(/\["snapshots","[^"]+"/,'["snapshots","other"'))]
  ]
  for(const [code,broken] of cases)await expect(restoreBackup(await openBackup(broken),progress)).rejects.toThrow(code)
  expect(contents(target.repo)).toEqual(before)
  expect(target.assets.has(mine.avatar)).toBe(true)
  await vi.waitFor(()=>expect(target.assets.has(avatar)).toBe(false))
  // And the good one still restores afterwards.
  await restoreBackup(await openBackup(file),progress)
  expect(contents(target.repo)).toEqual(contents(source.repo))
})

test('model profiles on the device survive, because its connections can name them',async()=>{
  const source=device('windows'),target=device('android')
  const revision=(id:string,name:string)=>[{id,revision:crypto.randomUUID(),prior:null,number:1,fields:{...modelDefaults(),name,model:'synthetic'}}]
  const a=revision(crypto.randomUUID(),'Backup'),b=revision(crypto.randomUUID(),'Device')
  source.documents.write('model-profiles.json',JSON.stringify(a))
  target.documents.write('model-profiles.json',JSON.stringify(b))
  source.use()
  const {file}=await createBackup(progress)
  target.use()
  await restoreBackup(await openBackup(file),progress)
  expect(JSON.parse(target.documents.read('model-profiles.json')!)).toEqual([...a,...b])
})

test('a restore can be abandoned, and tickets of finished work stop working',async()=>{
  const source=device('windows'),target=device('android')
  await fill(source,'Mira')
  const {ticket,manifest}=await source.call<BackupStart>('POST','/backup/start',{})
  const part=await source.call<BinaryReply>('GET','/backup/part/'+ticket+'/0')
  await source.call('POST','/backup/finish',ticket)
  await expect(source.call('GET','/backup/part/'+ticket+'/0')).rejects.toThrow('backup-expired')
  const {ticket:restore,images}=await target.call<RestoreStart>('POST','/backup/restore/start',manifest satisfies BackupManifest)
  expect(images).toEqual(manifest.images)
  await target.call('POST','/backup/restore/part',part.body)
  await expect(target.call('POST','/backup/restore/commit',restore)).rejects.toThrow('backup-damaged')
  await target.call('POST','/backup/restore/cancel',restore)
  await expect(target.call('POST','/backup/restore/commit',restore)).rejects.toThrow('backup-expired')
})

test('the phone database deletes library items and keeps the chat, and a backup carries that state',async()=>{
  const phone=device('android'),other=device('windows')
  const {branch,avatar}=await fill(phone,'Mira')
  const list=()=>phone.call<{characters:{id:string}[]}>('GET','/characters')
  const [card]=(await list()).characters
  const view=await phone.call('GET','/chats/'+branch)
  expect(await phone.call('POST','/library/remove',{kind:'characters',ids:[card!.id]})).toEqual({removed:1,kept:1})
  expect((await list()).characters).toEqual([])
  expect(await phone.call('GET','/chats/'+branch)).toEqual(view)
  expect(phone.assets.has(avatar)).toBe(true)
  phone.use()
  const {file,manifest}=await createBackup(progress)
  expect(manifest.counts).toMatchObject({chats:1,characters:0})
  other.use()
  await restoreBackup(await openBackup(file),progress)
  expect(contents(other.repo)).toEqual(contents(phone.repo))
})

test('the phone writes a saved file in order, and deletes it when writing fails',async()=>{
  const bytes=new Uint8Array(2_000_000).map((_,index)=>index*7%251)
  const written:Buffer[]=[],closed:boolean[]=[]
  const native={saveOpen:async()=>({open:true}),saveWrite:async({data}:{data:string})=>{written.push(Buffer.from(data,'base64'))},
    saveClose:async({complete}:{complete:boolean})=>{closed.push(complete)}}
  expect(await saver(native)(new Blob([bytes]),'a.zip')).toBe(true)
  expect(Buffer.concat(written).equals(Buffer.from(bytes))).toBe(true)
  await expect(saver({...native,saveWrite:async()=>{throw Error('save')}})(new Blob([bytes]),'a.zip')).rejects.toThrow('save')
  expect(closed).toEqual([true,false])
  expect(await saver({...native,saveOpen:async()=>({open:false})})(new Blob([bytes]),'a.zip')).toBe(false)
})
