import {expect,test,type Page} from '@playwright/test'
import {fileURLToPath} from 'node:url'
import {createServer,type ViteDevServer} from 'vite'

// The real opening of the phone's storage in a browser, with a stand-in for what Android keeps outside it.
let server:ViteDevServer,origin=''
const at=(path:string)=>fileURLToPath(new URL('../../'+path,import.meta.url))
const root='/@fs/'+at('').replaceAll('\\','/').replace(/^\//,'')
test.beforeAll(async()=>{
  server=await createServer({configFile:false,resolve:{alias:{'/test-sqlite':at('apps/android/node_modules/@sqlite.org/sqlite-wasm/dist/index.mjs')}},
    root:at('apps/android/'),logLevel:'error',server:{host:'127.0.0.1',port:0,hmr:false,fs:{allow:[at('')]}},
    optimizeDeps:{noDiscovery:true,include:['zod'],exclude:['@sqlite.org/sqlite-wasm']}})
  await server.listen()
  origin='http://127.0.0.1:'+(server.httpServer!.address() as {port:number}).port
})
test.afterAll(()=>server?.close())

type Android={note?:string;folders?:string[];copies?:string[];silent?:boolean;remains?:boolean;full?:boolean}
type Outcome={asked:{kind:string;detail:string;chats:number;copies:number;newest:string|null}[];chats:string[]|null;fresh?:boolean;kept?:number;note?:string|undefined;error?:string;places:Record<string,number[]>}
/** One start of the app. `before` changes the files first, `answers` is what the owner presses, `then` runs in the open app. */
async function start(page:Page,android:Android,{before='',answers=[],then=''}:{before?:string;answers?:string[];then?:string}={}):Promise<Outcome>{
  return page.evaluate(async([origin,root,android,before,answers,then])=>{
    const worker=new Worker(URL.createObjectURL(new Blob([`
      const files=async()=>{const all={};for await(const [name,dir] of await navigator.storage.getDirectory())if(name.startsWith('.tavern')){all[name]=[]
        try{for await(const [,file] of await dir.getDirectoryHandle('.opaque'))all[name].push((await file.getFile()).size)}catch{}all[name].sort((a,b)=>a-b)}return all}
      /** Changes the raw file of the pool that has this name. */
      const raw=async(wanted,change)=>{for await(const [key,file] of await (await (await navigator.storage.getDirectory()).getDirectoryHandle('.tavern')).getDirectoryHandle('.opaque')){
        const bytes=new Uint8Array(await (await file.getFile()).arrayBuffer()),name=new TextDecoder().decode(bytes.subarray(0,bytes.indexOf(0)))
        if(name!==wanted)continue
        const handle=await file.createSyncAccessHandle();await change(handle);handle.flush();handle.close();return}throw Error('no '+wanted)}
      const zips=[],android=${JSON.stringify(android)},answers=${JSON.stringify(answers)},asked=[]
      let aside=0
      const native={call:async(method,args)=>{if(android.silent)throw Error('native')
        if(method==='libraryTrace')return {...android.note===undefined?{}:{note:android.note},folders:android.folders??[],remains:!!android.remains}
        if(method==='libraryKeep'){if(android.full)throw Error('ENOSPC');aside++;return {files:1}}
        if(method==='libraryNote'){android.note=args.text;return {}}
        if(method==='copiesList')return {files:args.folder?[]:(android.copies??[]).map((name,index)=>({name,bytes:zips[index].length}))}
        if(method==='copiesRead')return {data:btoa(String.fromCharCode(...zips[android.copies.indexOf(args.name)].subarray(args.at,args.at+args.length)))}
        throw Error(method)}}
      try{
        const {default:init}=await import('${origin}/test-sqlite')
        const {openStorage,readTrace,leaveNote}=await import('${origin}/src/worker/open-storage.ts')
        const {packBackup}=await import('${origin}${root}packages/contracts/src/index.ts')
        const {fillLibrary}=await import('${origin}${root}test/large-library.ts')
        // The newest copy has no chats.
        for(const [index] of (android.copies??[]).entries())zips.push(new Uint8Array(await (await packBackup({format:'obsidian-tavern-backup',version:1,schema:6,created:1,records:0,
          counts:{chats:index===android.copies.length-1?0:2,characters:0,personas:0,lorebooks:0,presets:0},parts:['data/settings.json'],images:[],missing:0},()=>new Uint8Array(),async()=>new Uint8Array())).arrayBuffer()))
        ${before}
        {
          const {repo,library,documents,fresh}=await openStorage(await init(),native,await readTrace(native),async trouble=>{asked.push(trouble);if(answers.length)return answers.shift()
            // The owner has not pressed anything yet: the app waits.
            postMessage({asked,chats:null,places:await files()});return new Promise(()=>{})})
          if(!documents.exists('owner'))documents.create('owner','owner')
          ${then}
          await leaveNote(native,library,1)
          postMessage({asked,chats:Object.keys(repo.read().stories),fresh,kept:aside,note:android.note,places:await files()})
        }
      }catch(error){postMessage({asked,chats:null,error:String(error?.stack??error),places:await files()})}`],{type:'text/javascript'})),{type:'module'})
    try{return await new Promise<any>((resolve,reject)=>{worker.onmessage=event=>resolve(event.data);worker.onerror=event=>reject(new Error(event.message))})}
    finally{worker.terminate()}
  },[origin,root,android,before,answers,then] as const)
}
test.beforeEach(async({page})=>{
  await page.route(origin+'/blank',route=>route.fulfill({contentType:'text/html',body:'<!doctype html><title>blank</title><div id="root"></div>'}))
  await page.goto(origin+'/blank')
})
const fill={then:'if(!repo.read().stories["chat-0"])fillLibrary(repo,2,4)'},chats=['chat-0','chat-1']

test('a first installation, an update, an empty library and a stopped first start open without a question',async({page})=>{
  test.setTimeout(60_000)
  const first=await start(page,{})
  expect(first).toMatchObject({asked:[],chats:[],fresh:false,note:'{"chats":0,"opened":1}'})
  // Empty on purpose: the note is there and so is the library.
  expect(await start(page,{note:first.note!})).toMatchObject({asked:[],chats:[]})
  const used=await start(page,{note:first.note!},fill)
  expect(used).toMatchObject({asked:[],chats,note:'{"chats":2,"opened":1}'})
  // Updated from a version that left no note: it opens, and leaves one now.
  expect(await start(page,{})).toMatchObject({asked:[],chats,note:used.note!})
})
test('a storage that vanished is noticed by the note, a copy or a picked folder, and nothing starts by itself',async({page})=>{
  test.setTimeout(60_000)
  const gone="for await(const [name] of await navigator.storage.getDirectory())await (await navigator.storage.getDirectory()).removeEntry(name,{recursive:true})"
  await start(page,{},fill)
  const copies=['obsidian-tavern-auto-2026-12-20-120000-0a1b2c3d.zip','obsidian-tavern-auto-2026-12-25-120000-0a1b2c3d.zip']
  for(const trace of [{note:'{"chats":2,"opened":1}'},{note:'broken'},{copies},{folders:['content://picked']},{remains:true}] as Android[]){
    const seen=await start(page,trace,{before:gone})
    expect(seen.asked.map(row=>row.kind)).toEqual(['lost'])
    expect(seen).toMatchObject({chats:null,places:{}})
    if(trace.copies)expect(seen.asked[0]).toMatchObject({copies:1,newest:'2026-12-20'})
  }
  // Android gave no answer: not taken for a first installation.
  expect((await start(page,{silent:true},{before:gone})).asked.map(row=>row.kind)).toEqual(['unavailable'])
  // Old files that could not be copied are not written over.
  const full=await start(page,{note:'{"chats":2,"opened":1}',full:true},{answers:['fresh']})
  expect(full.asked.map(row=>row.kind)).toEqual(['lost','space'])
  expect(full).toMatchObject({chats:null,places:{}})
  // The owner starts again; the next start is an ordinary one.
  const again=await start(page,{note:'{"chats":2,"opened":1}'},{answers:['fresh']})
  expect(again).toMatchObject({chats:[],fresh:true,kept:1,note:'{"chats":0,"opened":1}'})
  expect(await start(page,{note:again.note!})).toMatchObject({asked:[],chats:[]})
})
test('a damaged header is found before the database library empties the file, and starting again leaves it alone',async({page})=>{
  test.setTimeout(90_000)
  const {places}=await start(page,{},fill),big=Math.max(...places['.tavern']!)
  const note={note:'{"chats":2,"opened":1}'}
  for(const [name,change] of [['wiped','handle.write(new Uint8Array(4096),{at:0})'],['renamed','handle.write(new TextEncoder().encode("/x"),{at:0})'],
    ['flags','handle.write(new Uint8Array([0,0,0,8]),{at:512})']] as const){
    const before=`await raw('/tavern.sqlite3',async handle=>{globalThis.kept=new Uint8Array(4096);handle.read(kept,{at:0});${change}});`
    // Look twice: neither start changes the files. Then put the header back.
    const seen=await start(page,note,{before:before+"await (await (await navigator.storage.getDirectory()).getFileHandle('header',{create:true})).createSyncAccessHandle().then(handle=>{handle.truncate(0);handle.write(kept,{at:0});handle.close()})"})
    expect(seen.asked.map(row=>row.kind),name).toEqual(['damaged'])
    expect(seen.places,name).toEqual(places)
    expect((await start(page,{})).asked.map(row=>row.kind),name).toEqual(['damaged'])
    const back=await start(page,note,{before:`const kept=await (await (await navigator.storage.getDirectory()).getFileHandle('header')).getFile().then(file=>file.arrayBuffer())
      for await(const [,file] of await (await (await navigator.storage.getDirectory()).getDirectoryHandle('.tavern')).getDirectoryHandle('.opaque'))if((await file.getFile()).size===${big}){
        const handle=await file.createSyncAccessHandle();handle.write(new Uint8Array(kept),{at:0});handle.close()}`})
    expect(back,name).toMatchObject({asked:[],chats})
  }
  const again=await start(page,note,{before:"await raw('/tavern.sqlite3',handle=>handle.write(new Uint8Array(4096),{at:0}));",answers:['fresh']})
  expect(again).toMatchObject({chats:[],fresh:true})
  expect(again.places['.tavern']).toEqual(places['.tavern'])
  // From now on the new library opens, and the old files are still untouched.
  const next=await start(page,{note:again.note!},fill)
  expect(next).toMatchObject({asked:[],chats})
  expect(next.places['.tavern']).toEqual(places['.tavern'])
})
test('a damaged database, one from a newer version and lost settings each say so and change nothing',async({page})=>{
  test.setTimeout(90_000)
  const {places}=await start(page,{},fill),note={note:'{"chats":2,"opened":1}'}
  const put=(name:string,at:number,bytes:string)=>`await raw('${name}',handle=>handle.write(new Uint8Array(${bytes}),{at:${at}}));`
  const newer=await start(page,note,{before:put('/tavern.sqlite3',4096+60,'[0,0,0,99]')})
  expect(newer.asked.map(row=>row.kind)).toEqual(['newer'])
  expect(newer.places).toEqual(places)
  expect(await start(page,note,{before:put('/tavern.sqlite3',4096+60,'[0,0,0,6]')})).toMatchObject({asked:[],chats})
  // Settings that cannot be read: the chats open, with new settings beside the old file.
  const settings=await start(page,note,{before:put('/files.sqlite3',4096,'100).fill(7')})
  expect(settings.asked.map(row=>row.kind)).toEqual(['settings'])
  expect(settings.places).toEqual(places)
  const opened=await start(page,note,{answers:['continue']})
  expect(opened).toMatchObject({chats,fresh:false})
  expect(await start(page,note)).toMatchObject({asked:[],chats})
  const broken=await start(page,note,{before:put('/tavern.sqlite3',4096+100,'60).fill(255')})
  expect(broken.asked.map(row=>row.kind)).toEqual(['damaged'])
  expect(broken.places).toEqual(opened.places)
  const again=await start(page,note,{answers:['fresh']})
  expect(again).toMatchObject({chats:[],fresh:true})
  expect(again.places['.tavern']).toEqual(opened.places['.tavern'])
})
test('a library held by another page is reported as in use, and opens once it is free',async({page})=>{
  test.setTimeout(60_000)
  await start(page,{},fill)
  await page.evaluate(async()=>{
    const worker=new Worker(URL.createObjectURL(new Blob([`globalThis.held=[]
      for await(const [,file] of await (await (await navigator.storage.getDirectory()).getDirectoryHandle('.tavern')).getDirectoryHandle('.opaque'))held.push(await file.createSyncAccessHandle())
      postMessage(1)`],{type:'text/javascript'})),{type:'module'})
    Object.assign(window,{holder:worker})
    await new Promise(done=>{worker.onmessage=done})
  })
  expect((await start(page,{note:'{"chats":2,"opened":1}'})).asked.map(row=>row.kind)).toEqual(['blocked'])
  await page.evaluate(()=>(window as unknown as {holder:Worker}).holder.terminate())
  expect(await start(page,{note:'{"chats":2,"opened":1}'})).toMatchObject({asked:[],chats})
})
for(const [language,title,button] of [['en','Your library was not found','Start empty and open Backup'],['pt-BR','Sua biblioteca não foi encontrada','Começar vazia e abrir o Backup']] as const)
test('the recovery page is readable on a phone and gives the choice back · '+language,async({page})=>{
  await page.setViewportSize({width:360,height:740})
  await page.addStyleTag({url:origin+'/src/recovery.css?direct'})
  await page.evaluate(async([origin,language])=>{
    document.body.style.margin='0'
    const {showRecovery}=await import(origin+'/src/recovery.ts')
    showRecovery(document.getElementById('root'),{kind:'lost',detail:'x'.repeat(200),chats:15,opened:Date.UTC(2026,11,26),copies:0,newest:null},(choice:string)=>{document.title=choice},language)
  },[origin,language] as const)
  await expect(page.getByRole('heading',{name:title})).toBeFocused()
  expect(await page.evaluate(()=>document.documentElement.lang)).toBe(language)
  for(const row of await page.getByRole('button').all())expect((await row.boundingBox())!.height).toBeGreaterThanOrEqual(44)
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true)
  await page.screenshot({path:'test-results/recovery-'+language+'.png'})
  await page.getByRole('button',{name:button}).click()
  await expect(page.getByRole('status')).toBeVisible()
  expect(await page.title()).toBe('fresh')
})
