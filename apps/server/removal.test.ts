import {afterEach,expect,test} from 'vitest'
import {createRequire} from 'node:module'
import {mkdtempSync} from 'node:fs'
import {join} from 'node:path'
import {SqliteRepository} from '@tavern/database'
import {nodeTransport} from '@tavern/provider-gateway/node'
import {createHost} from './src/host.ts'
import {desktopAssets} from './src/desktop-asset-files.ts'
import {DesktopDocuments} from './src/desktop-documents.ts'
import {Narrative} from './src/index.ts'
import {starterFields,starters} from '../web/src/starters.ts'

const sharp=createRequire(import.meta.url)('sharp') as typeof import('./node_modules/sharp/lib/index.js')
type Row={id:string;revision:string}
const closers:(()=>Promise<void>)[]=[]
afterEach(async()=>{for(const close of closers.splice(0))await close()})

function launch(root=mkdtempSync(join(process.env.TAVERN_TEST_ROOT!,'removal-'))){
  const file=join(root,'stories.sqlite'),repo=new SqliteRepository(file),assets=desktopAssets(root)
  const host=createHost(repo,{root,documents:new DesktopDocuments(root),assets,transport:nodeTransport,regex:{run:async text=>({text})}})
  const session=host.pair('owner')
  const call=async<T=unknown>(method:'GET'|'POST',path:string,body?:unknown,query?:unknown)=>
    await host.dispatch({method,path,session:()=>session,body,query} as Parameters<typeof host.dispatch>[0]) as T
  const image=async(color:string)=>(await call<{id:string}>('POST','/character-assets',
    new Uint8Array(await sharp({create:{width:16,height:16,channels:3,background:color}}).png().toBuffer()))).id
  const card=async(name:string,avatar:string|null=null)=>(await call<{character:Row}>('POST','/characters',
    {fields:{...starterFields(starters[0]!,'en').fields,name,avatar},tags:[],collections:[]})).character
  const persona=async(name:string)=>(await call<{persona:Row}>('POST','/personas',{fields:{...emptyPersona,name},tags:[]})).persona
  const book=async(name:string)=>(await call<{summary:Row&{epoch:number}}>('POST','/lorebooks/save',
    {name,entries:[{keys:['x'],content:'y',enabled:true,order:0}]})).summary
  const preset=async(name:string)=>(await call<{base:{preset:string;revision:string}}>('POST','/engine/create',{name})).base
  const play=async(id:string)=>(await call<{branch:string}>('POST','/characters/play',{id,key:crypto.randomUUID()})).branch
  const remove=(kind:string,...ids:string[])=>call<{removed:number;kept:number}>('POST','/library/remove',{kind,ids})
  let open=true
  const close=async()=>{if(open){open=false;await host.close()}}
  closers.push(close)
  return {root,repo,assets,call,image,card,persona,book,preset,play,remove,close}
}
const emptyPersona={avatar:null,description:'',background:'',appearance:'',personality:'',privateNotes:''}
/** The stored rows of one item: 0 means it is really gone. */
const rows=(repo:SqliteRepository,id:string)=>repo.exportRecords().records.filter(row=>row.id===id||row.data.includes(id)).length

test('unused items are erased with every revision and the images only they used',async()=>{
  const app=launch(),shared=await app.image('#c84'),own=await app.image('#48c')
  const kept=await app.card('Kept',shared),both=await app.card('Shared picture',shared),alone=await app.card('Own picture',own)
  const persona=await app.persona('Me'),book=await app.book('World'),preset=await app.preset('Style')
  await app.call('POST','/personas/default',{id:persona.id})
  expect(await app.remove('characters',both.id,alone.id)).toEqual({removed:2,kept:0})
  expect(await app.remove('personas',persona.id)).toEqual({removed:1,kept:0})
  expect(await app.remove('lorebooks',book.id)).toEqual({removed:1,kept:0})
  expect(await app.remove('presets',preset.preset)).toEqual({removed:1,kept:0})
  for(const id of [both.id,alone.id,persona.id,book.id,preset.preset])expect(rows(app.repo,id)).toBe(0)
  expect(app.assets.has(shared)).toBe(true)
  expect(app.assets.has(own)).toBe(false)
  expect((await app.call<{characters:Row[]}>('GET','/characters')).characters.map(row=>row.id)).toEqual([kept.id])
  expect(await app.call('GET','/personas')).toEqual({personas:[],defaultId:null})
  await expect(app.remove('characters',alone.id)).rejects.toThrow('unknown-library-item')
})

test('a chat keeps the character, persona, preset and lorebook it uses, all hidden from the library',async()=>{
  const app=launch(),avatar=await app.image('#c84')
  const card=await app.card('Mira',avatar),persona=await app.persona('Me'),book=await app.book('World'),preset=await app.preset('Style')
  await app.call('POST','/personas/default',{id:persona.id})
  await app.call('POST','/lorebooks/binding',{kind:'character',id:card.id,expectedRevision:card.revision,pins:[{book:book.id,revision:book.revision}]})
  const branch=await app.play(card.id)
  const state=app.repo.read(),session=state.sessions[state.branches[branch]!.story]!
  const editor=await app.call<{draft:{orders:{id:string}[]}}>('GET','/engine/editor',undefined,preset)
  await app.call('POST','/engine/bind',{kind:'session',target:session.id,expected:session.configuration,
    binding:{...preset,order:editor.draft.orders[0]!.id,strategy:'native'}})
  const view=await app.call('GET','/chats/'+branch)
  for(const [kind,id] of [['characters',card.id],['personas',persona.id],['presets',preset.preset],['lorebooks',book.id]] as const)
    expect(await app.remove(kind,id)).toEqual({removed:1,kept:1})
  expect(app.assets.has(avatar)).toBe(true)
  expect((await app.call<{characters:Row[]}>('GET','/characters')).characters).toEqual([])
  expect((await app.call<{personas:Row[]}>('GET','/personas')).personas).toEqual([])
  expect((await app.call<{books:Row[]}>('GET','/lorebooks')).books).toEqual([])
  expect(await app.call('GET','/engine')).toEqual([])
  expect(await app.call('GET','/chats/'+branch)).toEqual(view)
  await expect(app.play(card.id)).rejects.toThrow('unknown-character')
  await expect(app.call('GET','/characters/'+card.id)).rejects.toThrow('unknown-character')
  await expect(app.call('POST','/lorebooks/archive',{book:book.id,expectedRevision:book.revision,epoch:book.epoch+1,archived:false})).rejects.toThrow('unknown-lorebook')
  await expect(app.call('POST','/engine/archive',{base:preset,archived:false})).rejects.toThrow('unknown-preset')
  // The database still opens, with the same chat.
  await app.close()
  const again=launch(app.root)
  expect(await again.call('GET','/chats/'+branch)).toMatchObject({guard:{branch}})
})

test('new chats stop using a deleted lorebook or default preset, and it is erased with its last user',async()=>{
  const app=launch(),card=await app.card('Mira'),book=await app.book('World'),preset=await app.preset('Style')
  await app.call('POST','/lorebooks/binding',{kind:'character',id:card.id,expectedRevision:card.revision,pins:[{book:book.id,revision:book.revision}]})
  await app.play(card.id)
  const campaign=Object.values(app.repo.read().campaigns)[0]!
  const editor=await app.call<{draft:{orders:{id:string}[]}}>('GET','/engine/editor',undefined,preset)
  await app.call('POST','/engine/bind',{kind:'campaign',target:campaign.id,expected:String(campaign.updated),
    binding:{...preset,order:editor.draft.orders[0]!.id,strategy:'native'}})
  expect(await app.remove('presets',preset.preset)).toEqual({removed:1,kept:0})
  expect(app.repo.read().campaigns[campaign.id]!.defaultPreset).toBeNull()
  expect(await app.play(card.id)).toBeTruthy()

  const other=await app.card('Unplayed'),spare=await app.book('Spare')
  await app.call('POST','/lorebooks/binding',{kind:'character',id:other.id,expectedRevision:other.revision,pins:[{book:spare.id,revision:spare.revision}]})
  // The older revision of the card still names the book, so it stays stored; the current one lets go.
  expect(await app.remove('lorebooks',spare.id)).toEqual({removed:1,kept:1})
  expect(await app.call('GET','/lorebooks/binding',undefined,{kind:'character',id:other.id})).toMatchObject({pins:[]})
  expect(await app.remove('characters',other.id)).toEqual({removed:1,kept:0})
  expect(rows(app.repo,spare.id)).toBe(0)
})

test('one unknown item refuses the whole request',async()=>{
  const app=launch(),card=await app.card('Mira')
  await expect(app.remove('characters',card.id,crypto.randomUUID())).rejects.toThrow('unknown-library-item')
  expect((await app.call<{characters:Row[]}>('GET','/characters')).characters).toHaveLength(1)
})

/** One accepted exchange, written as the host does. */
function talk(app:ReturnType<typeof launch>,branch:string,text:string){
  const story=new Narrative(app.repo,Date.now),guard=story.view(branch).guard
  const attempt=story.execute('owner',{op:'begin',key:crypto.randomUUID(),guard,mode:'normal',text})
  return {attempt,reply:(answer:string)=>{
    story.finish('owner',attempt,answer,'stop')
    story.execute('owner',{op:'accept',key:crypto.randomUUID(),attempt})
  },cancel:()=>story.cancel('owner',attempt)}
}

test('deleting a chat erases its messages, branches and settings, and leaves the other chats as they were',async()=>{
  const app=launch(),avatar=await app.image('#c84'),mira=await app.card('Mira',avatar),ash=await app.card('Ash')
  const branch=await app.play(mira.id),other=await app.play(ash.id)
  talk(app,branch,'The secret harbor').reply('A secret answer.')
  talk(app,other,'A plain question').reply('A plain answer.')
  const story=new Narrative(app.repo,Date.now),view=story.view(branch)
  const fork=story.execute('owner',{op:'fork',key:crypto.randomUUID(),guard:view.guard,target:view.history[0]!.id})
  const session=app.repo.read().sessions[branch]!
  await app.call('POST','/sessions/author-note',{session:branch,expectedConfiguration:session.configuration,note:{text:'A secret note',depth:4,role:'system',enabled:true}})
  talk(app,fork,'Another secret').reply('One more secret.')
  // The deleted character stays stored only for this chat, so it goes with it. The other one is still in the library.
  expect(await app.remove('characters',mira.id)).toEqual({removed:1,kept:1})
  const before=await app.call('GET','/chats/'+other)

  expect(await app.call('POST','/sessions/remove',{id:branch})).toEqual({removed:true})
  const records=app.repo.exportRecords().records
  expect(records.filter(row=>/secret/i.test(row.data)||[branch,fork].some(id=>row.id===id||row.data.includes(id)))).toEqual([])
  expect(rows(app.repo,mira.id)).toBe(0)
  expect(app.assets.has(avatar)).toBe(false)
  expect(await app.call('GET','/chats/'+other)).toEqual(before)
  expect((await app.call<{branch:string;session:string}[]>('GET','/chats')).map(row=>row.branch)).toEqual([other])
  expect(await app.call('POST','/messages/search',{query:'secret',scope:'active',branch:other})).toEqual({total:0,results:[]})
  await expect(app.call('GET','/chats/'+branch)).rejects.toThrow('unknown-branch')
  await expect(app.call('POST','/sessions/remove',{id:branch})).rejects.toThrow('invalid-session')
  await app.close()
  expect(await launch(app.root).call('GET','/chats/'+other)).toMatchObject({guard:{branch:other}})
})

test('a chat waits for its running reply before it can be deleted, and one still being written elsewhere does not matter',async()=>{
  const app=launch(),card=await app.card('Mira'),branch=await app.play(card.id),other=await app.play(card.id)
  const running=talk(app,branch,'Hello'),before=app.repo.exportRecords()
  await expect(app.call('POST','/sessions/remove',{id:branch})).rejects.toThrow('session-busy')
  expect(app.repo.exportRecords()).toEqual(before)
  await app.call('POST','/sessions/remove',{id:other})
  running.cancel()
  await app.call('POST','/sessions/remove',{id:branch})
  // The library item is not hidden, so it outlives its chats.
  expect((await app.call<{characters:Row[]}>('GET','/characters')).characters.map(row=>row.id)).toEqual([card.id])
})

test('the same import key makes a new chat after the first one is deleted',async()=>{
  const app=launch(),card=await app.card('Mira'),key=crypto.randomUUID()
  const play=async()=>(await app.call<{branch:string}>('POST','/characters/play',{id:card.id,key})).branch
  const branch=await play()
  talk(app,branch,'Hello').reply('Hi.')
  expect(await play()).toBe(branch)
  await app.call('POST','/sessions/remove',{id:branch})
  expect((await app.call<{history:unknown[]}>('GET','/chats/'+await play())).history).toEqual([])
})

test('after the last chat, a new one can start even when the default group was archived',async()=>{
  const app=launch(),card=await app.card('Mira'),branch=await app.play(card.id)
  await app.call('POST','/campaigns/archive',{id:'unfiled',archived:true})
  await app.call('POST','/sessions/remove',{id:branch})
  expect(await app.call('GET','/chats')).toEqual([])
  expect(await app.play(card.id)).toBeTruthy()
})
