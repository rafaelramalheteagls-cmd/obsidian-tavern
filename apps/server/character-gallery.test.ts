import {afterEach,expect,test} from 'vitest'
import {mkdtempSync} from 'node:fs'
import {join} from 'node:path'
import sharp from 'sharp'
import {galleryLimit,type CharacterEditor} from '@tavern/contracts'
import {SqliteRepository} from '@tavern/database'
import {nodeTransport} from '@tavern/provider-gateway/node'
import {referencedAssets} from './src/backup.ts'
import {createHost} from './src/host.ts'
import {desktopAssets} from './src/desktop-asset-files.ts'
import {DesktopDocuments} from './src/desktop-documents.ts'
import {starterFields,starters} from '../web/src/starters.ts'

const closers:(()=>Promise<void>)[]=[]
afterEach(async()=>{for(const close of closers.splice(0))await close()})

async function launch(){
  const root=mkdtempSync(join(process.env.TAVERN_TEST_ROOT!,'gallery-')),assets=desktopAssets(root),repo=new SqliteRepository(join(root,'stories.sqlite'))
  const host=createHost(repo,{root,documents:new DesktopDocuments(root),assets,transport:nodeTransport,regex:{run:async text=>({text})}})
  closers.push(()=>host.close())
  const session=host.pair('owner')
  const call=async<T=CharacterEditor>(path:string,body?:unknown)=>await host.dispatch({method:body?'POST':'GET',path,session:()=>session,body}) as T
  const upload=async(background:string)=>(await assets.upload(await sharp({create:{width:8,height:8,channels:3,background}}).png().toBuffer())).id
  const red=await upload('red'),blue=await upload('blue'),green=await upload('green')
  const fields={...starterFields(starters[0]!,'en').fields,avatar:red}
  const made=await call('/characters',{fields,tags:[],collections:[]}),id=made.character.id
  return {assets,repo,call,upload,red,blue,green,fields,made,id,
    act:(operation:string,image:string,target=id)=>call('/characters/gallery',{id:target,operation,image})}
}

test('pictures stay with the character without making revisions',async()=>{
  const h=await launch()
  await h.act('add',h.blue);await h.act('add',h.blue);await h.act('add',h.red)
  const {character}=await h.act('add',h.green)
  expect(character.gallery).toEqual([h.blue,h.green])
  expect(character.revision).toBe(h.made.character.revision)
  // An edit of the text keeps them.
  const edited=await h.call('/characters',{id:h.id,expectedRevision:character.revision,fields:{...h.fields,personality:'Bold.'},tags:[],collections:[]})
  expect(edited.character.gallery).toEqual([h.blue,h.green])
  await expect(h.act('add','a'.repeat(64))).rejects.toThrow('unknown-asset')
  await expect(h.act('add','../secret')).rejects.toThrow()
  h.repo.writeLibrary(state=>{state.characters[h.id]!.gallery=Array.from({length:galleryLimit},(_,i)=>i.toString(16).padStart(64,'0'))})
  await expect(h.act('add',h.blue)).rejects.toThrow('gallery-full')
})

test('a new photo trades places with the one before',async()=>{
  const h=await launch()
  await h.act('add',h.blue);await h.act('add',h.green)
  const next=await h.act('photo',h.blue)
  expect([next.revision.fields.avatar,next.revision.number,next.character.gallery]).toEqual([h.blue,2,[h.red,h.green]])
  expect(next.revision.fields).toEqual({...h.fields,avatar:h.blue})
  // The same happens when the editor saves it.
  const saved=await h.call('/characters',{id:h.id,expectedRevision:next.revision.id,fields:{...h.fields,avatar:h.green},tags:[],collections:[]})
  expect(saved.character.gallery).toEqual([h.red,h.blue])
})

test('a picture is deleted only when nothing uses it, and backups carry the gallery',async()=>{
  const h=await launch()
  await h.act('add',h.blue);await h.act('add',h.green)
  expect([...referencedAssets(h.repo)].sort()).toEqual([h.red,h.blue,h.green].sort())
  // A copy of the character shares its pictures.
  const [copy]=await h.call<string[]>('/characters/selection',{ids:[h.id],operation:'duplicate'})
  await h.act('remove',h.blue)
  expect(h.assets.has(h.blue)).toBe(true)
  expect((await h.act('remove',h.blue,copy!)).character.gallery).toEqual([h.green])
  expect(h.assets.has(h.blue)).toBe(false)
  // An older revision still shows the photo it had.
  await h.act('photo',h.green)
  expect((await h.act('remove',h.red)).character.gallery).toEqual([])
  expect(h.assets.has(h.red)).toBe(true)
})

test('deleting a character deletes its gallery, even when a chat keeps the card',async()=>{
  const h=await launch()
  await h.act('add',h.blue)
  await h.call('/characters/play',{id:h.id,key:'one'})
  await h.call('/library/remove',{kind:'characters',ids:[h.id]})
  expect([h.assets.has(h.red),h.assets.has(h.blue)]).toEqual([true,false])
})
