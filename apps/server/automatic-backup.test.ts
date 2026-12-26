import {afterEach,expect,test,vi} from 'vitest'
import {existsSync,mkdtempSync,openAsBlob,readdirSync,readFileSync,rmSync,writeFileSync} from 'node:fs'
import {join} from 'node:path'
import {openBackup,type AutomaticBackupStatus} from '@tavern/contracts'
import {SqliteRepository} from '@tavern/database'
import {nodeTransport} from '@tavern/provider-gateway/node'
import {AutomaticBackups,outdated} from './src/automatic-backup.ts'
import {LibraryBackup} from './src/backup.ts'
import {desktopAssets} from './src/desktop-asset-files.ts'
import {DesktopBackupFolder} from './src/desktop-backup-folder.ts'
import {DesktopDocuments} from './src/desktop-documents.ts'
import {createHost} from './src/host.ts'
import {Narrative} from './src/index.ts'

const hour=3600000,day=24*hour
const closers:(()=>Promise<unknown>)[]=[]
afterEach(async()=>{vi.useRealTimers();for(const close of closers.splice(0))await close()})
const temporary=()=>mkdtempSync(join(process.env.TAVERN_TEST_ROOT!,'automatic-'))

function service(root=temporary(),usual=join(root,'copies')){
  const repo=new SqliteRepository(join(root,'stories.sqlite')),documents=new DesktopDocuments(root),assets=desktopAssets(root)
  const clock={now:Date.UTC(2026,0,1,12)},working={busy:false}
  const folder=new DesktopBackupFolder(usual),library=new LibraryBackup(repo,documents,assets,()=>clock.now)
  const copies=new AutomaticBackups(library,id=>assets.read(id),folder,documents,()=>working.busy,()=>clock.now)
  let count=0
  const chat=()=>new Narrative(repo,()=>clock.now).execute('owner',{op:'create',key:'chat-'+count++,title:'Chat '+count})
  const files=()=>existsSync(usual)?readdirSync(usual).toSorted():[]
  let open=true
  const close=async()=>{if(open){open=false;await copies.close();repo.close()}}
  closers.push(close)
  return {root,usual,repo,documents,folder,library,copies,clock,working,chat,files,close}
}

test('a copy is made once a day, only after a change and never during a reply',async()=>{
  const app=service()
  await app.copies.check()
  expect(app.files()).toEqual([])
  app.chat()
  app.working.busy=true
  await app.copies.check()
  expect(app.files()).toEqual([])
  app.working.busy=false
  await app.copies.check()
  const [first]=app.files()
  expect(first).toMatch(/^obsidian-tavern-auto-2026-01-01-\d{6}-[a-f0-9]{8}\.zip$/)
  expect((await openBackup(await openAsBlob(join(app.usual,first!)))).manifest.counts.chats).toBe(1)
  app.chat()
  app.clock.now+=2*hour
  await app.copies.check()
  expect(app.files()).toHaveLength(1)
  app.clock.now+=day
  await app.copies.check()
  expect(app.files()).toHaveLength(2)
  // Nothing changed since, for as long as it takes.
  for(let index=0;index<3;index++){app.clock.now+=day;await app.copies.check()}
  expect(app.files()).toHaveLength(2)
  app.chat()
  await app.close()
  // The schedule continues after a restart, and a copy the owner removed is made again without waiting.
  const again=service(app.root)
  again.clock.now=app.clock.now
  await again.copies.check()
  expect(again.files()).toHaveLength(3)
  rmSync(join(again.usual,again.files()[2]!))
  again.clock.now+=60000
  await again.copies.check()
  expect(again.files()).toHaveLength(3)
  expect(again.documents.read('automatic-backup.json')).not.toContain('Chat')
})

test('old copies thin out to seven days, four weeks and three from before a restore',()=>{
  const copy=(kind:'auto'|'before-restore',offset:number,records=10,time='120000')=>{
    const date=new Date(Date.UTC(2026,5,30)-offset*day).toISOString().slice(0,10)
    return {name:kind+date+time,kind,date,stamp:date+time,records}
  }
  // One run a day for ninety days, removing after each copy as the app does.
  let kept:ReturnType<typeof copy>[]=[]
  for(let offset=90;offset>=0;offset--){
    kept.push(copy('auto',offset))
    const gone=outdated(kept)
    kept=kept.filter(item=>!gone.includes(item.name))
  }
  expect(kept).toHaveLength(11)
  const ages=kept.map(item=>(Date.UTC(2026,5,30)-Date.parse(item.date))/day).toSorted((a,b)=>a-b)
  expect(ages.slice(0,7)).toEqual([0,1,2,3,4,5,6])
  expect(ages[10]).toBeGreaterThanOrEqual(27)
  // Many copies on one day count as that day; restores do not push the days out.
  const busy=[copy('auto',0,10,'100000'),copy('auto',0),copy('auto',1),...[2,3,4,5].map(offset=>copy('before-restore',offset))]
  expect(outdated(busy)).toEqual([copy('auto',0,10,'100000').name,copy('before-restore',5).name])
  // Emptying the library does not flush the copy that still has everything.
  const small=Array.from({length:12},(_,offset)=>copy('auto',offset,3)),full=copy('auto',80,100)
  expect(outdated([...small,copy('auto',79,3),full])).not.toContain(full.name)
  expect(outdated([...Array.from({length:12},(_,offset)=>copy('auto',offset,60)),...[14,21,28].map(offset=>copy('auto',offset,60)),full])).toContain(full.name)
})

test('only copies of this installation are removed, and leftovers of an interrupted one',async()=>{
  const app=service()
  app.chat()
  await app.copies.check()
  const id=/-([a-f0-9]{8})\.zip$/.exec(app.files()[0]!)![1]!
  const other='obsidian-tavern-auto-2020-01-01-120000-00000000.zip',mine='obsidian-tavern-auto-2026-01-01-000000-'+id+'.zip.partial'
  for(const name of [other,other+'.partial',mine,'holiday.zip'])writeFileSync(join(app.usual,name),'x')
  for(let index=0;index<14;index++){app.clock.now+=day;app.chat();await app.copies.check()}
  const files=app.files()
  expect(files).toEqual(expect.arrayContaining([other,other+'.partial','holiday.zip']))
  expect(files).not.toContain(mine)
  expect(files.filter(name=>name.endsWith(id+'.zip')).length).toBeLessThan(12)
  const {copies}=await app.copies.status()
  expect(copies.some(copy=>copy.name==='holiday.zip')).toBe(false)
  expect(copies.find(copy=>copy.name===other)?.manifest).toBeNull()
})

test('a file that does not read back is not kept, and the problem is shown until a copy works',async()=>{
  const app=service()
  app.chat()
  // Storage that loses the end of what it is given.
  const write=app.folder.write.bind(app.folder)
  const broken=vi.spyOn(app.folder,'write').mockImplementation((folder,name,file,check)=>write(folder,name,file.slice(0,file.size-30),check))
  await app.copies.check()
  expect(app.files()).toEqual([])
  expect((await app.copies.status()).problem).toEqual({code:'write',long:false})
  await expect(app.copies.copyNow()).rejects.toThrow('backup-copy')
  app.clock.now+=8*day
  await app.copies.check()
  expect((await app.copies.status()).problem).toEqual({code:'write',long:true})
  broken.mockRestore()
  await app.copies.check()
  expect(await app.copies.status()).toMatchObject({problem:null,copies:[{kind:'auto'}]})
})

test('the folder can change to another local folder, and copies can be turned off',async()=>{
  const app=service()
  app.chat()
  await app.copies.check()
  const elsewhere=join(app.root,'new','place'),file=join(app.root,'a file')
  writeFileSync(file,'')
  for(const folder of ['relative/path','\\\\server\\share',file])
    await expect(app.copies.configure({enabled:true,folder})).rejects.toThrow('backup-folder')
  expect((await app.copies.status()).folder).toBe(app.usual)
  expect(await app.copies.configure({enabled:true,folder:elsewhere})).toMatchObject({folder:elsewhere,copies:[]})
  await app.copies.check()
  expect(readdirSync(elsewhere)).toHaveLength(1)
  expect(app.files()).toHaveLength(1)
  // A folder that disappeared does not prevent turning the copies off.
  rmSync(join(app.root,'new'),{recursive:true})
  writeFileSync(join(app.root,'new'),'')
  app.chat()
  app.clock.now+=2*day
  await app.copies.check()
  expect((await app.copies.status()).problem?.code).toBe('folder')
  expect(await app.copies.configure({enabled:false,folder:elsewhere})).toMatchObject({enabled:false,problem:null})
  await app.copies.check()
  expect(await app.copies.configure({enabled:true,folder:null})).toMatchObject({enabled:true,folder:app.usual,copies:[{}]})
})

test('closing the app during a copy leaves no half file',async()=>{
  const app=service()
  app.chat()
  const pending=app.copies.check()
  await app.close()
  await pending
  expect(app.files()).toEqual([])
})

async function installed(){
  const root=temporary(),usual=join(root,'copies'),repo=new SqliteRepository(join(root,'stories.sqlite')),documents=new DesktopDocuments(root)
  const host=createHost(repo,{root,documents,assets:desktopAssets(root),transport:nodeTransport,regex:{run:async text=>({text})},backups:new DesktopBackupFolder(usual)})
  closers.push(()=>host.close())
  const session=host.pair('owner')
  const call=async<T=AutomaticBackupStatus>(method:'GET'|'POST',path:string,body?:unknown)=>
    await host.dispatch({method,path,session:()=>session,body} as Parameters<typeof host.dispatch>[0]) as T
  const titles=()=>Object.values(repo.read().sessions).map(item=>item.title).toSorted()
  return {usual,repo,call,titles,chat:(title:string)=>call<{branch:string}>('POST','/chats',{key:crypto.randomUUID(),title})}
}

test('restoring a listed copy first copies what is there, so that it can be undone',async()=>{
  const app=await installed()
  await app.chat('Kept')
  const {copies:[first]}=await app.call('POST','/backup/automatic/run',{})
  await app.chat('Written later')
  await app.call('POST','/backup/automatic/restore',{name:first!.name})
  expect(app.titles()).toEqual(['Kept'])
  const {copies}=await app.call('GET','/backup/automatic')
  const undo=copies.find(copy=>copy.kind==='before-restore')
  expect(undo?.manifest?.counts.chats).toBe(2)
  await app.call('POST','/backup/automatic/restore',{name:undo!.name})
  expect(app.titles()).toEqual(['Kept','Written later'])
})

test('nothing is replaced when the copy is damaged, unlisted or the present state cannot be saved',async()=>{
  const app=await installed()
  await app.chat('Kept')
  const {copies:[first]}=await app.call('POST','/backup/automatic/run',{})
  await app.chat('Written later')
  for(const name of ['../stories.sqlite','stories.sqlite'])await expect(app.call('POST','/backup/automatic/restore',{name})).rejects.toThrow()
  await expect(app.call('POST','/backup/automatic/restore',{name:first!.name.replace('-auto-','-before-restore-')})).rejects.toThrow('backup-folder')
  const path=join(app.usual,first!.name),bytes=readFileSync(path),flipped=Buffer.from(bytes)
  const local=30+bytes.readUInt16LE(26)+bytes.readUInt32LE(18)
  flipped[local+80]!^=255
  writeFileSync(path,flipped)
  await expect(app.call('POST','/backup/automatic/restore',{name:first!.name})).rejects.toThrow('backup-damaged')
  writeFileSync(path,bytes)
  const failing=vi.spyOn(DesktopBackupFolder.prototype,'write').mockRejectedValue(Error('full'))
  try{await expect(app.call('POST','/backup/automatic/restore',{name:first!.name})).rejects.toThrow('backup-copy')}finally{failing.mockRestore()}
  expect(app.titles()).toEqual(['Kept','Written later'])
  await app.call('POST','/backup/automatic/restore',{name:first!.name})
  expect(app.titles()).toEqual(['Kept'])
})

test('a host without a backup folder offers no automatic copies',async()=>{
  const root=temporary(),documents=new DesktopDocuments(root)
  const host=createHost(new SqliteRepository(join(root,'stories.sqlite')),{root,documents,assets:desktopAssets(root),transport:nodeTransport,regex:{run:async text=>({text})}})
  closers.push(()=>host.close())
  const session=host.pair('owner')
  expect(await host.dispatch({method:'GET',path:'/backup/automatic',session:()=>session} as Parameters<typeof host.dispatch>[0])).toBeNull()
  expect(documents.exists('automatic-backup.json')).toBe(false)
})

test('copies that cannot leave the app are counted, and moving them again does not repeat what is there',async()=>{
  const app=service(),picked=join(app.root,'picked'),{folder}=app
  Object.assign(folder,{inside:true})
  app.chat();await app.copies.check()
  app.clock.now+=day;app.chat();await app.copies.check()
  const names=app.files(),moved=()=>readdirSync(picked).toSorted()
  expect(names).toHaveLength(2)
  // The first cannot be written there; the second is written but cannot be removed from the app.
  const write=folder.write.bind(folder),remove=folder.remove.bind(folder)
  folder.write=async(place,name,file,check)=>{if(name===names[0])throw Error('full');await write(place,name,file,check)}
  folder.remove=()=>{throw Error('busy')}
  app.working.busy=true
  expect(await app.copies.configure({enabled:true,folder:picked})).toMatchObject({left:2,folder:picked})
  expect(moved()).toEqual([names[1]])
  expect(app.files()).toEqual(names)
  folder.remove=remove
  expect(await app.copies.move()).toMatchObject({left:1})
  expect(app.files()).toEqual([names[0]])
  folder.write=write
  expect((await app.copies.move()).left).toBeUndefined()
  expect(app.files()).toEqual([])
  expect(moved()).toEqual(names)
})
