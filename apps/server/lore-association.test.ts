import {expect,test} from 'vitest'
import {defaultLoreSettings} from '@tavern/core'
import {mkdtempSync} from 'node:fs'
import {join} from 'node:path'
import {MemoryRepository,SqliteRepository} from '@tavern/database'
import {v2Fixture} from '../../test/fixtures/card-fixtures.ts'
import {LorebookStudio} from './src/lorebooks.ts'
import {CardTransfer} from './src/card-transfer.ts'
import {desktopAssets} from './src/desktop-asset-files.ts'
import {CharacterLibraryService} from './src/characters.ts'
import {Narrative} from './src/index.ts'

const owner='owner'
const bytes=(value:unknown)=>Buffer.from(JSON.stringify(value),'utf8')
function setup(kind:'memory'|'sqlite'='memory'){
  const dir=mkdtempSync(join(process.env.TAVERN_TEST_ROOT!,'lore-link-'))
  let armed=false
  const fault=(stage:string)=>{if(armed&&stage==='beforeCommit')throw Error('injected-fault')}
  const repo=kind==='memory'?new MemoryRepository(fault):new SqliteRepository(join(dir,'main.sqlite'),fault)
  const assets=desktopAssets(dir),library=new CharacterLibraryService(repo,id=>assets.has(id))
  const studio=new LorebookStudio(repo)
  const transfer=new CardTransfer(library,assets,id=>library.usesAsset(id),Date.now,studio)
  const pins=(id:string)=>repo.readLibrary().characterRevisions[repo.readLibrary().characters[id]!.revision]!.lorebooks
  return {repo,library,studio,transfer,pins,arm:(value:boolean)=>{armed=value}}
}

test('import offers the embedded book, honors opt-out and pins it once on explicit confirmation',async()=>{
  const {repo,studio,transfer,pins}=setup()
  const app=new Narrative(repo,Date.now),session=app.createSession(owner,{key:'iso',title:'Isolated',presetFree:true})
  const story=JSON.stringify(repo.read())
  const card=bytes(v2Fixture())
  const skipped=await transfer.preview(owner,card)
  expect(skipped.lorebook).toEqual({dialect:'card-v2',entries:1,diagnostics:expect.any(Array),existing:null,runtime:{eligible:0,disabled:0,blocked:1}})
  const plain=transfer.confirm(owner,{ticket:skipped.ticket,mode:'new'})
  expect(studio.catalog().books).toHaveLength(0)
  expect(pins(plain.id)).toBeUndefined()

  const linked=await transfer.preview(owner,card)
  const target=linked.duplicates.find(item=>item.id===plain.id)!
  const first=transfer.confirm(owner,{ticket:linked.ticket,mode:'revision',id:plain.id,expectedRevision:target.revision,lorebook:true})
  const [book]=studio.catalog().books
  expect(studio.catalog().books).toHaveLength(1)
  expect(pins(first.id)).toEqual([{book:book!.id,revision:book!.revision}])
  expect(repo.readLorebooks().lorebookRevisions[book!.revision]!.source.kind).toBe('character')

  // Same payload again, as a revision and as a new character: the book is reused and never pinned twice.
  const again=await transfer.preview(owner,card)
  expect(again.lorebook?.existing).toBe(book!.id)
  const current=again.duplicates.find(item=>item.id===plain.id)!
  transfer.confirm(owner,{ticket:again.ticket,mode:'revision',id:plain.id,expectedRevision:current.revision,lorebook:true})
  expect(pins(plain.id)).toEqual([{book:book!.id,revision:book!.revision}])
  const other=await transfer.preview(owner,card)
  const second=transfer.confirm(owner,{ticket:other.ticket,mode:'new',lorebook:true})
  expect(pins(second.id)).toEqual([{book:book!.id,revision:book!.revision}])
  expect(studio.catalog().books).toHaveLength(1)

  // Existing sessions keep their configuration; runtime lore is never enabled implicitly.
  expect(JSON.stringify(repo.read())).toBe(story)
  expect(studio.binding({kind:'session',id:session})).toEqual({revision:expect.any(String),pins:[],settings:defaultLoreSettings})
})

for(const kind of ['memory','sqlite'] as const)test('a failed commit rolls back both the character and the new book, '+kind,async()=>{
  const {repo,studio,transfer,arm}=setup(kind)
  try{
    const preview=await transfer.preview(owner,bytes(v2Fixture()))
    arm(true)
    expect(()=>transfer.confirm(owner,{ticket:preview.ticket,mode:'new',lorebook:true})).toThrow('injected-fault')
    arm(false)
    expect(repo.readLibrary().characters).toEqual({})
    expect(repo.readLorebooks()).toEqual({lorebooks:{},lorebookRevisions:{}})
    expect(studio.catalog().books).toHaveLength(0)
    const saved=transfer.confirm(owner,{ticket:preview.ticket,mode:'new',lorebook:true})
    expect(repo.readLibrary().characters[saved.id]).toBeDefined()
    expect(studio.catalog().books).toHaveLength(1)
  }finally{if(kind==='sqlite')(repo as SqliteRepository).close()}
})

test('cards without an embedded book reject association instead of creating an empty one',async()=>{
  const {transfer,studio}=setup()
  const {character_book:_,...data}=v2Fixture().data
  const preview=await transfer.preview(owner,bytes({...v2Fixture(),data}))
  expect(preview.lorebook).toBeUndefined()
  expect(()=>transfer.confirm(owner,{ticket:preview.ticket,mode:'new',lorebook:true})).toThrow('no-embedded-lorebook')
  expect(studio.catalog().books).toHaveLength(0)
})

test('previously imported embedded books are recovered and attached without reimport or duplicates',async()=>{
  const {repo,studio,transfer,pins,library}=setup()
  const preview=await transfer.preview(owner,bytes(v2Fixture()))
  const saved=transfer.confirm(owner,{ticket:preview.ticket,mode:'new'})
  const before=library.editor(saved.id).revision
  const extract=()=>studio.extract(owner,{character:saved.id,revision:repo.readLibrary().characters[saved.id]!.revision,dialect:'card-v2'})
  const review=extract()
  expect(review.attachable).toBe(true)
  const editor=studio.confirm(owner,{ticket:review.ticket,accept:true,attach:true})
  expect(pins(saved.id)).toEqual([{book:editor.summary.id,revision:editor.revision}])
  const after=library.editor(saved.id).revision
  expect(after.number).toBe(before.number+1)
  expect(after.fields).toEqual(before.fields)
  expect(library.editor(saved.id,before.id).revision.id).toBe(before.id)

  const repeat=studio.confirm(owner,{ticket:extract().ticket,accept:true,attach:true})
  expect(repeat.summary.id).toBe(editor.summary.id)
  expect(studio.catalog().books).toHaveLength(1)
  expect(library.editor(saved.id).revision.number).toBe(after.number)

  const stale=studio.extract(owner,{character:saved.id,revision:after.id,dialect:'card-v2'})
  library.save({id:saved.id,expectedRevision:after.id,fields:{...after.fields,description:'changed'},tags:[],collections:[]})
  expect(()=>studio.confirm(owner,{ticket:stale.ticket,accept:true,attach:true})).toThrow('stale')
  const json=studio.stage(owner,{dialect:'card-v2',text:JSON.stringify(v2Fixture().data.character_book)})
  expect(json.attachable).toBeUndefined()
  expect(()=>studio.confirm(owner,{ticket:json.ticket,accept:true,attach:true})).toThrow('invalid-lorebook-binding')
})

test('reuse pins the revision that holds the embedded payload, never a later edited head',async()=>{
  const {studio,transfer,pins}=setup()
  const card=bytes(v2Fixture())
  const first=await transfer.preview(owner,card)
  const a=transfer.confirm(owner,{ticket:first.ticket,mode:'new',lorebook:true})
  const original=pins(a.id)![0]!
  const editor=studio.read({book:original.book})
  const edited=studio.save({target:{book:original.book,expectedRevision:editor.revision,epoch:editor.summary.epoch},
    entries:editor.entries.map(({advanced:_,...entry})=>({...entry,content:'EDITED AFTER IMPORT'}))})
  expect(edited.revision).not.toBe(original.revision)
  const second=await transfer.preview(owner,card)
  expect(second.lorebook?.existing).toBe(original.book)
  const b=transfer.confirm(owner,{ticket:second.ticket,mode:'new',lorebook:true})
  expect(pins(b.id)).toEqual([original])
  expect(studio.catalog().books).toHaveLength(1)
})

test('staged imports flag only identical content as already present, not a same-name book',()=>{
  const {studio}=setup()
  const world=(content:string)=>JSON.stringify({entries:{0:{uid:0,key:['ferry'],keysecondary:[],comment:'Ferry',content,
    constant:false,selective:true,order:100,position:0,disable:false}}})
  const stage=(text:string)=>studio.stage(owner,{dialect:'sillytavern-1.19.1',text,name:'Crossing'})
  const first=stage(world('The ferry runs at dusk.'))
  expect(first.existing).toBeUndefined()
  const {id}=studio.confirm(owner,{ticket:first.ticket,accept:true}).summary
  expect(stage(world('The ferry runs at dusk.')).existing).toBe(id)
  const other=stage(world('The ferry never runs.'))
  expect(other.existing).toBeUndefined()
  expect(other.targetCandidates.map(item=>item.id)).toEqual([id])
})

test('new chats start with the books of their characters in the latest version, and only new ones',async()=>{
  const {repo,library,studio,transfer,pins}=setup(),app=new Narrative(repo,Date.now)
  const preview=await transfer.preview(owner,bytes(v2Fixture()))
  const card=transfer.confirm(owner,{ticket:preview.ticket,mode:'new',lorebook:true})
  const [imported]=studio.catalog().books
  const latest=studio.save({target:{book:imported!.id,expectedRevision:imported!.revision,epoch:imported!.epoch},name:'Edited',entries:[]})
  expect(library.list().characters[0]!.lorebooks).toEqual(['Edited'])
  const chat=(key:string)=>app.createSession(owner,{key,title:key,characterRevision:library.forPlay(card.id).id,presetFree:true})
  const bound=(id:string)=>studio.binding({kind:'session',id})
  const first=chat('first')
  expect(bound(first)).toMatchObject({pins:[]})
  studio.begin(first,[library.forPlay(card.id).id])
  expect(bound(first)).toMatchObject({runtime:true,pins:[{book:imported!.id,revision:latest.revision}]})

  // Turned off by the owner, it stays off when the same request comes again.
  const target={kind:'session' as const,id:first}
  studio.use({...target,expectedRevision:bound(first).revision,book:imported!.id,on:false})
  studio.begin(first,[library.forPlay(card.id).id])
  expect(bound(first)).toMatchObject({pins:[]})

  // The choice for a character adds a revision, keeps the card, and reaches only chats made afterwards.
  const person={kind:'character' as const,id:card.id},other=studio.save({name:'Tides',entries:[]})
  const before=library.forPlay(card.id),saved=studio.use({...person,expectedRevision:before.id,book:other.summary.id,on:true})
  expect(saved.books.map(({name,on,older})=>[name,on,older])).toEqual([['Edited',true,undefined],['Tides',true,undefined]])
  expect(library.forPlay(card.id)).toMatchObject({prior:before.id,fields:before.fields})
  expect(()=>studio.use({...person,expectedRevision:before.id,book:other.summary.id,on:false})).toThrow('stale')
  expect(pins(card.id)).toHaveLength(2)
  expect(bound(first)).toMatchObject({pins:[]})

  // Archived books stay out.
  const {revision,epoch}=repo.readLorebooks().lorebooks[imported!.id]!
  studio.archive({book:imported!.id,expectedRevision:revision,epoch,archived:true})
  const second=chat('second')
  studio.begin(second,[library.forPlay(card.id).id])
  expect(bound(second).pins.map(item=>item.book)).toEqual([other.summary.id])
  expect(library.list().characters[0]!.lorebooks).toEqual(['Tides'])
})
