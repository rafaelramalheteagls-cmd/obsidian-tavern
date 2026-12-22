import {afterEach,expect,test} from 'vitest'
import {createRequire} from 'node:module'
import {mkdtempSync} from 'node:fs'
import {join} from 'node:path'
import {SqliteRepository} from '@tavern/database'
import {nodeTransport} from '@tavern/provider-gateway/node'
import {createHost} from './src/host.ts'
import {desktopAssets} from './src/desktop-asset-files.ts'
import {DesktopDocuments} from './src/desktop-documents.ts'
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
