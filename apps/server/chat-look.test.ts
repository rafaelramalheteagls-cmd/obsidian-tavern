import {afterEach,expect,test} from 'vitest'
import {mkdtempSync} from 'node:fs'
import {join} from 'node:path'
import sharp from 'sharp'
import {backdropVeil,workspaceDefaults,type BackupManifest,type View,type WorkspacePreferences} from '@tavern/contracts'
import {SqliteRepository} from '@tavern/database'
import {nodeTransport} from '@tavern/provider-gateway/node'
import {createHost} from './src/host.ts'
import {desktopAssets} from './src/desktop-asset-files.ts'
import {DesktopDocuments} from './src/desktop-documents.ts'
import {starterFields,starters} from '../web/src/starters.ts'

const closers:(()=>Promise<void>)[]=[]
afterEach(async()=>{for(const close of closers.splice(0))await close()})
const picture=(background:string)=>sharp({create:{width:8,height:8,channels:3,background}}).png().toBuffer()

function launch(){
  const root=mkdtempSync(join(process.env.TAVERN_TEST_ROOT!,'chat-look-')),assets=desktopAssets(root)
  const host=createHost(new SqliteRepository(join(root,'stories.sqlite')),{root,documents:new DesktopDocuments(root),assets,transport:nodeTransport,regex:{run:async text=>({text})}})
  closers.push(()=>host.close())
  const session=host.pair('owner')
  const call=async<T=unknown>(method:'GET'|'POST',path:string,body?:unknown)=>await host.dispatch({method,path,session:()=>session,body}) as T
  const upload=async(color:string)=>(await assets.upload(await picture(color))).id
  const play=async(fields={})=>{
    const {character}=await call<{character:{id:string}}>('POST','/characters',{fields:{...starterFields(starters[0]!,'en').fields,...fields},tags:[],collections:[]})
    return (await call<{branch:string}>('POST','/characters/play',{id:character.id,key:crypto.randomUUID()})).branch
  }
  const save=(change:Partial<WorkspacePreferences>)=>call<WorkspacePreferences>('POST','/workspace/preferences',{...workspaceDefaults,...change})
  return {assets,call,upload,play,save,label:(branch:string,background:unknown)=>call('POST','/chats/label',{branch,background}),
    behind:async(branch:string)=>(await call<View>('GET','/chats/'+branch)).background}
}

test('a chat has an image of its own, none, or the one of all chats',async()=>{
  const h=launch(),chat=await h.play(),other=await h.play(),red=await h.upload('red'),blue=await h.upload('blue')
  const before=(await h.call<View>('GET','/chats/'+chat)).guard
  expect(await h.behind(chat)).toBeUndefined()
  expect(await h.label(chat,red)).toEqual({branch:chat,session:chat})
  expect(await h.behind(chat)).toBe(red)
  expect(await h.behind(other)).toBeUndefined()
  // Only the look changes: a chat open elsewhere can go on.
  expect((await h.call<View>('GET','/chats/'+chat)).guard).toEqual(before)
  // A new chat like it looks the same, so the image stays for as long as one of the two has it.
  const {branch:again}=await h.call<{branch:string}>('POST','/chats/again',{session:chat,key:'again'})
  expect(await h.behind(again)).toBe(red)
  await h.label(chat,blue)
  expect(h.assets.has(red)).toBe(true)
  await h.label(again,'none')
  expect(await h.behind(again)).toBe('none')
  expect(h.assets.has(red)).toBe(false)
  await h.label(chat,null)
  expect(await h.behind(chat)).toBeUndefined()
  expect(h.assets.has(blue)).toBe(false)
  await expect(h.label(chat,'a'.repeat(64))).rejects.toThrow('unknown-asset')
  await expect(h.label(chat,'../secret')).rejects.toThrow()
})

test('an image still in use elsewhere is never deleted',async()=>{
  const h=launch(),red=await h.upload('red'),chat=await h.play({avatar:red}),other=await h.play()
  await h.save({backdrop:{image:red,veil:70}})
  await h.save({backdrop:{image:null,veil:70}})
  expect(h.assets.has(red)).toBe(true)
  const blue=await h.upload('blue')
  await h.save({backdrop:{image:blue,veil:70}})
  await h.label(other,blue)
  await h.call('POST','/sessions/remove',{id:other})
  expect(h.assets.has(blue)).toBe(true)
  await expect(h.call('POST','/character-assets/remove',blue)).rejects.toThrow('asset-in-use')
  // An older window that does not know the field keeps it.
  expect((await h.save({})).backdrop).toEqual({image:blue,veil:70})
  expect((await h.save({messageStyle:'bubbles'})).messageStyle).toBe('bubbles')
  await h.save({backdrop:{image:null,veil:70}})
  expect(h.assets.has(blue)).toBe(false)
  // An image that only a deleted chat had goes with it.
  const green=await h.upload('green')
  await h.label(chat,green)
  await h.call('POST','/sessions/remove',{id:chat})
  expect(h.assets.has(green)).toBe(false)
  await expect(h.save({backdrop:{image:null,veil:backdropVeil.min-1}})).rejects.toThrow()
})

test('a backup brings both images back, and a restore clears the ones it replaces',async()=>{
  const h=launch(),chat=await h.play(),red=await h.upload('red'),blue=await h.upload('blue')
  await h.save({backdrop:{image:red,veil:60}});await h.label(chat,blue)
  const {ticket,manifest}=await h.call<{ticket:string;manifest:BackupManifest}>('POST','/backup/start')
  expect(manifest.images).toEqual(expect.arrayContaining([red,blue]))
  const parts=await Promise.all(manifest.parts.map(async(_,index)=>(await h.call<{body:Uint8Array}>('GET','/backup/part/'+ticket+'/'+index))))
  const bytes=(value:unknown)=>Object.values(value as object).find(item=>item instanceof Uint8Array) as Uint8Array
  const images=[red,blue].map(id=>h.assets.read(id))

  const target=launch(),green=await target.upload('green')
  await target.save({backdrop:{image:green,veil:80}})
  const started=await target.call<{ticket:string;images:string[]}>('POST','/backup/restore/start',manifest)
  expect(started.images).toEqual(expect.arrayContaining([red,blue]))
  for(const part of [...parts.map(bytes),...images])await target.call('POST','/backup/restore/part',Buffer.from(part))
  await target.call('POST','/backup/restore/commit',started.ticket)
  expect(await target.behind(chat)).toBe(blue)
  expect((await target.call<WorkspacePreferences>('GET','/workspace/preferences')).backdrop).toEqual({image:red,veil:60})
  expect([red,blue,green].map(id=>target.assets.has(id))).toEqual([true,true,false])
})
