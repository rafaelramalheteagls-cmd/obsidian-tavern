import {afterEach,expect,test,vi} from 'vitest'
import sqlite3InitModule from '@sqlite.org/sqlite-wasm'
import {createRequire} from 'node:module'
import {copyFileSync,mkdtempSync,readFileSync} from 'node:fs'
import {DatabaseSync} from 'node:sqlite'
import {join} from 'node:path'
import {SqliteRepository} from '@tavern/database'
import {SqlRepository} from '@tavern/database/portable'
import {nodeTransport} from '@tavern/provider-gateway/node'
import {ZipReader,ZipWriter,modelDefaults,workspaceDefaults,type AutomaticBackupStatus,type BackupManifest,type BackupStart,type RestoreStart} from '@tavern/contracts'
import {emptyLibrary,emptyLorebooks,emptyPersonas,emptyPresets,type BackupRecord,type Repository} from '@tavern/core'
import {Narrative} from '../server/src/index.ts'
import {CharacterLibraryService} from '../server/src/characters.ts'
import {PersonaService} from '../server/src/personas.ts'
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
import {wasmDatabase,type WasmDb} from './src/worker/wasm-sql.ts'
import {SqlAssets,SqlDocuments,prepareFiles} from './src/worker/files.ts'
import {saver} from './src/save-file.ts'
import {at,worldHost} from '../../test/fixtures/world-host.ts'
import {NativeBackupFolder} from './src/worker/backup-folder.ts'
import type {Native} from './src/worker/native-client.ts'
import type {BackupFolder} from '../server/src/platform.ts'

const sharp=createRequire(new URL('../server/package.json',import.meta.url))('sharp') as typeof import('../server/node_modules/sharp/lib/index.js')
const sqlite3=await sqlite3InitModule()
const memory=()=>wasmDatabase(new sqlite3.oo1.DB(':memory:') as unknown as WasmDb)

type Device={host:ReturnType<typeof createHost>;repo:Repository;documents:DocumentStore;assets:CharacterAssets;use:()=>void;
  call:<T>(method:'GET'|'POST',path:string,body?:unknown)=>Promise<T>}
const open:Device[]=[]
afterEach(async()=>{vi.unstubAllGlobals();for(const device of open.splice(0))await device.host.close()})

/** The real host over each platform's own storage; `use` points the UI's requests at it. */
function device(kind:'windows'|'android',backups?:BackupFolder):Device{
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
  const host=createHost(repo,{root:kind,documents,assets,backups,transport:nodeTransport,regex:{run:async payload=>({text:payload})}})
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

test.each([['windows','android'],['android','windows']] as const)(
  'a story with branches, memories, facts and choices of the owner is the same after a backup from %s to %s and back',async(from,to)=>{
  const source=device(from),target=device(to),chat=await worldHost(source.repo,source.documents)
  await chat.memory(true)
  await chat.say(at('Quay'))
  await chat.remember('NEW | secret | hidden door | A hidden door is behind the barrels. | Ana, Helena | 2\nNEW | object | old rope | A rope lies there. |  | 2')
  const fork=await chat.act('fork',(await chat.view()).guard.head)
  await chat.say(at('Cellar','Ana, Bento'))
  await chat.remember('CHANGE | F1 | hidden door | The hidden door is open now. | Ana, Bento | 2\nEND | F2 | 2')
  await chat.say(at('Attic'),'alternative')
  await chat.say(at('Tower','Ana, Caio'),'normal',fork)
  await chat.remember('CHANGE | F1 | hidden door | A hidden door is behind the barrels. | Ana, Helena, Caio | 2',fork)
  const [door]=chat.app.facts(fork)
  chat.app.chooseFact(fork,{fact:door!.id,seen:door!.seen,choice:{title:door!.title,text:'The door is behind the third barrel.',knows:['Ana']}})
  await chat.act('hide',(await chat.view(fork)).history[1]!.id,fork)
  const view=async({call,repo}:Device)=>Promise.all([chat.branch,fork].map(async branch=>[(await call<any>('GET','/chats/'+branch)).history,new Narrative(repo,Date.now).facts(branch)]))
  const before=contents(source.repo),shown=await view(source),kinds=(rows:string[])=>new Set(rows.map(row=>row.split(' ')[0]))
  expect(kinds(before)).toContain('memories')
  console.log(JSON.stringify(shown[1]![1]).slice(0,1500));  expect(JSON.stringify(shown)).toContain('third barrel')
  source.use()
  const {file}=await createBackup(progress)
  target.use()
  await restoreBackup(await openBackup(file),progress)
  expect(contents(target.repo)).toEqual(before)
  expect(await view(target)).toEqual(shown)
  // The copy is as good as the first: it goes back, and the story goes on there.
  const again=(await createBackup(progress)).file
  source.use()
  await restoreBackup(await openBackup(again),progress)
  expect(contents(source.repo)).toEqual(before)
  await chat.say(at('Harbor'),'normal',fork)
  expect((await chat.view(fork)).history.at(-1)!.text).toContain('Harbor')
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

/** A backup file as an app with `schema` wrote it. */
async function backupFile(schema:number,records:readonly BackupRecord[]){
  const zip=new ZipWriter(),text=(value:string)=>new TextEncoder().encode(value)
  const manifest:BackupManifest={format:'obsidian-tavern-backup',version:1,schema,created:0,records:records.length,
    counts:{chats:1,characters:0,personas:0,lorebooks:0,presets:0},parts:['data/records-0001.json','data/settings.json'],images:[],missing:0}
  await zip.add('manifest.json',text(JSON.stringify(manifest)),true)
  await zip.add('data/records-0001.json',text('{"records":['+records.map(({table,id,data})=>'['+JSON.stringify(table)+','+JSON.stringify(id)+','+data+']').join()+']}'),true)
  await zip.add('data/settings.json',text('{"settings":{"models":[],"workspace":null}}'),true)
  return zip.finish()
}
// The tables each schema added, so that dropping them gives a database of the schema before it.
const added:[number,string[]][]=[[2,Object.keys(emptyLibrary())],[3,Object.keys(emptyPersonas())],[4,['campaigns','sessions','sessionConfigurations']],
  [5,Object.keys(emptyPresets())],[6,Object.keys(emptyLorebooks())]]

test.each([1,2,3,4,5])('a backup with the records of schema %i restores as that database opens today',async schema=>{
  const file=join(mkdtempSync(join(process.env.TAVERN_TEST_ROOT!,'schema-')),'old.sqlite')
  let repo=new SqliteRepository(file)
  const persona=schema>=3?new PersonaService(repo,()=>true).save({fields:{name:'Ana',avatar:null,description:'',background:'',appearance:'',personality:'',privateNotes:''},tags:[]}):undefined
  const character=schema>=2?new CharacterLibraryService(repo,()=>true).save({fields:{...starterFields(starters[0]!,'en').fields,lorebook:null},tags:[],collections:[]}):undefined
  if(persona)new PersonaService(repo,()=>true).setDefault({id:persona.persona.id})
  const app=new Narrative(repo,()=>42)
  const branch=app.execute('owner',{op:'create',key:'story',title:'Ação · 灯',...character?{characterRevision:character.revision.id}:{}})
  const attempt=app.execute('owner',{op:'begin',mode:'normal',key:'move',guard:app.view(branch).guard,text:'Check the landing.'})
  app.finish('owner',attempt,'The landing is clear.','stop')
  app.execute('owner',{op:'accept',attempt,key:'accept'})
  repo.close()
  const raw=new DatabaseSync(file)
  raw.exec('PRAGMA foreign_keys=OFF')
  for(const [since,tables] of added)if(since>schema)for(const table of tables)raw.exec('DROP TABLE '+table)
  // Attempts named their session configuration only once sessions existed.
  if(schema<4)raw.exec("UPDATE attempts SET data=json_remove(data,'$.configuration')")
  raw.exec('PRAGMA user_version='+schema)
  const tables=raw.prepare("SELECT name FROM sqlite_master WHERE type='table'").all().map(row=>String(row.name))
  const records=tables.flatMap(table=>raw.prepare('SELECT id,data FROM '+table).all().map(row=>({table,id:String(row.id),data:String(row.data)})))
  raw.close()
  const opened=file+'.opened'
  copyFileSync(file,opened)
  repo=new SqliteRepository(opened)
  const expected=contents(repo)
  repo.close()
  expect(expected.some(row=>row.startsWith('sessionConfigurations '))).toBe(true)
  const zip=await backupFile(schema,records)
  for(const kind of ['windows','android'] as const){
    const target=device(kind)
    await fill(target,'Local only','#48c')
    target.use()
    await restoreBackup(await openBackup(zip),progress)
    expect(contents(target.repo)).toEqual(expected)
    expect(await target.call('GET','/chats/'+branch)).toMatchObject({guard:{branch}})
    // Records that schema did not have are not from it, and an invalid file still changes nothing.
    const later=added.find(([since])=>since>schema)![1][0]!
    const first=records[0]!
    for(const wrong of [[...records,{...first,table:later}],records.filter(record=>record.table!=='snapshots')])
      await expect(restoreBackup(await openBackup(await backupFile(schema,wrong)),progress)).rejects.toThrow('backup-damaged')
    expect(contents(target.repo)).toEqual(expected)
  }
})

test('a file saved with schema 6 keeps restoring',async()=>{
  // Never regenerate this sample. When the schema changes, add one of the format being left.
  const {records}=JSON.parse(readFileSync(new URL('../../test/fixtures/backup-schema-6.json',import.meta.url),'utf8')) as {records:[string,string,unknown][]}
  const target=device('android')
  target.use()
  await restoreBackup(await openBackup(await backupFile(6,records.map(([table,id,data])=>({table,id,data:JSON.stringify(data)})))),progress)
  expect(await target.call('GET','/characters')).toMatchObject({characters:[{name:'Mira'}]})
  expect(await target.call('GET','/personas')).toMatchObject({personas:[{name:'Ana'}]})
  expect(await target.call('GET','/lorebooks')).toMatchObject({books:[{name:'Almanac'}]})
  const branch=records.find(([table])=>table==='branches')![1]
  expect(JSON.stringify(await target.call('GET','/chats/'+branch))).toContain('The landing is clear.')
})

/** The native side as CopyFolder.java behaves: one folder inside the app, others only while permitted. */
function nativeCopies(){
  const folders=new Map<string,Map<string,Buffer>>([['',new Map()]]),calls:string[]=[]
  let writing:{folder:string;name:string;pieces:Buffer[]}|undefined
  const at=(folder:unknown)=>{const files=folders.get(String(folder));if(!files)throw Error('copies');return files}
  const native:Native={listen:()=>()=>{},call:async(method,args)=>{
    calls.push(method)
    const {folder,name}=args as {folder:string;name:string}
    switch(method){
      case 'copiesCheck':at(folder);return {}
      case 'copiesKeep':for(const other of [...folders.keys()])if(other&&other!==folder)folders.delete(other);return {}
      case 'copiesList':return {files:[...at(folder)].map(([name,data])=>({name,bytes:data.length}))}
      case 'copiesBegin':if(at(folder).has(name))throw Error('copies');writing={folder,name,pieces:[]};return {}
      case 'copiesWrite':writing!.pieces.push(Buffer.from(String(args.data),'base64'));return {}
      case 'copiesEnd':{
        const {folder,name,pieces}=writing!,files=at(folder)
        if(args.step==='written')files.set(name+'.partial',Buffer.concat(pieces))
        else{
          if(args.step==='keep')files.set(name,files.get(name+'.partial')!)
          files.delete(name+'.partial')
          writing=undefined
        }
        return {}
      }
      case 'copiesRead':return {data:at(folder).get(name)!.subarray(Number(args.at),Number(args.at)+Number(args.length)).toString('base64')}
      case 'copiesRemove':at(folder).delete(name);return {}
      default:throw Error('unsupported')
    }
  }}
  return {native,folders,calls}
}

test('the phone keeps copies inside the app, moves them to a picked folder and restores from there',async()=>{
  const phone=nativeCopies(),{repo,call,...rest}=device('android',new NativeBackupFolder(phone.native))
  const {avatar}=await fill({repo,call,...rest},'Mira')
  const saved=contents(repo)
  expect(await call<AutomaticBackupStatus>('POST','/backup/automatic/run',{})).toMatchObject({picked:{name:null},problem:null,copies:[{kind:'auto'}]})
  const tree='content://com.android.externalstorage.documents/tree/primary%3ADocuments%2FMinhas%20c%C3%B3pias'
  // Without the owner's permission for the folder nothing changes.
  await expect(call('POST','/backup/automatic',{enabled:true,folder:tree})).rejects.toThrow('backup-folder')
  phone.folders.set(tree,new Map())
  const moved=await call<AutomaticBackupStatus>('POST','/backup/automatic',{enabled:true,folder:tree})
  expect(moved).toMatchObject({picked:{name:'Documents/Minhas cópias'},copies:[{kind:'auto',manifest:{counts:{characters:1}}}]})
  expect(phone.folders.get('')!.size).toBe(0)
  await call('POST','/characters',{fields:{...starterFields(starters[0]!,'en').fields,name:'Later'},tags:[],collections:[]})
  await call('POST','/backup/automatic/restore',{name:moved.copies[0]!.name})
  expect(contents(repo)).toEqual(saved)
  expect(rest.assets.has(avatar)).toBe(true)
  const {copies}=await call<AutomaticBackupStatus>('GET','/backup/automatic')
  expect(copies.map(copy=>copy.kind).toSorted()).toEqual(['auto','before-restore'])
  // Listing reads the end of each file and its first entry, never the whole file again.
  phone.calls.length=0
  await call('GET','/backup/automatic')
  expect(phone.calls.filter(method=>method==='copiesRead')).toEqual([])
  // Permission taken away in the Android settings: shown, and nothing is replaced.
  phone.folders.delete(tree)
  await expect(call('POST','/backup/automatic/restore',{name:copies[0]!.name})).rejects.toThrow('backup-folder')
  expect((await call<AutomaticBackupStatus>('GET','/backup/automatic')).problem).toMatchObject({code:'folder'})
  expect(await call<AutomaticBackupStatus>('POST','/backup/automatic',{enabled:true,folder:null})).toMatchObject({picked:{name:null},copies:[]})
})

test('a copy that reads back differently on the phone is dropped',async()=>{
  const phone=nativeCopies(),native:Native={...phone.native,call:async(method,args)=>{
    const reply=await phone.native.call(method,args)
    return method==='copiesRead'?{data:Buffer.from((reply as {data:string}).data,'base64').fill(0,40,80).toString('base64')}:reply
  }}
  const made=device('android',new NativeBackupFolder(native))
  await fill(made,'Mira')
  await expect(made.call('POST','/backup/automatic/run',{})).rejects.toThrow('backup-copy')
  expect(phone.folders.get('')!.size).toBe(0)
})
