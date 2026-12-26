import {afterEach,expect,test} from 'vitest'
import {mkdtempSync} from 'node:fs'
import {join} from 'node:path'
import type {ChatItem,View} from '@tavern/contracts'
import {SqliteRepository} from '@tavern/database'
import {nodeTransport} from '@tavern/provider-gateway/node'
import {createHost} from './src/host.ts'
import {desktopAssets} from './src/desktop-asset-files.ts'
import {DesktopDocuments} from './src/desktop-documents.ts'
import {Narrative} from './src/index.ts'
import {starterFields,starters} from '../web/src/starters.ts'

const closers:(()=>Promise<void>)[]=[]
afterEach(async()=>{for(const close of closers.splice(0))await close()})

function launch(){
  const root=mkdtempSync(join(process.env.TAVERN_TEST_ROOT!,'chat-list-'))
  let now=1_000
  const repo=new SqliteRepository(join(root,'stories.sqlite')),story=new Narrative(repo,()=>now+=1_000)
  const host=createHost(repo,{root,documents:new DesktopDocuments(root),assets:desktopAssets(root),transport:nodeTransport,regex:{run:async text=>({text})}})
  closers.push(()=>host.close())
  const session=host.pair('owner')
  const call=async<T=unknown>(method:'GET'|'POST',path:string,body?:unknown)=>await host.dispatch({method,path,session:()=>session,body}) as T
  const character=async(name:string,firstMessage='The lamp is lit.')=>(await call<{character:{id:string}}>('POST','/characters',
    {fields:{...starterFields(starters[0]!,'en').fields,name,firstMessage},tags:[],collections:[]})).character.id
  const play=async(id:string,extra={})=>(await call<{branch:string}>('POST','/characters/play',{id,key:crypto.randomUUID(),...extra})).branch
  const later=(branch:string,text:string,reply:string)=>{
    const id=story.execute('mock',{op:'begin',guard:story.view(branch).guard,key:crypto.randomUUID(),mode:'normal',text})
    story.finish('mock',id,reply,'stop')
    story.execute('mock',{op:'accept',attempt:id,key:crypto.randomUUID()})
  }
  // The host has the real clock for new chats, so the messages of these tests must come after it.
  now=Date.now()+60_000
  return {repo,story,call,character,play,later,list:()=>call<ChatItem[]>('GET','/chats'),label:(branch:string,change:object)=>call('POST','/chats/label',{branch,...change})}
}

test('the list tells where each chat stopped, newest first, with pinned chats on top',async()=>{
  const {character,play,later,list,label}=launch()
  const mira=await play(await character('Mira','*She waves.* Hello, {{user}}.')),rowan=await play(await character('Rowan'))
  expect((await list()).map(item=>item.title)).toEqual(['Rowan','Mira'])
  expect((await list())[1]).toMatchObject({preview:expect.stringMatching(/^She waves\. Hello/) as string,again:true})
  later(mira,'Hi.','**The harbor** <i>sleeps</i>.\n\n<obs_nexus>mood: calm</obs_nexus>')
  expect((await list())[0]).toMatchObject({title:'Mira',preview:'The harbor sleeps.'})
  later(mira,'Hi.','Long. '.repeat(60))
  expect((await list())[0]!.preview.length).toBeLessThanOrEqual(91)
  await label(rowan,{pinned:true})
  expect((await list()).map(item=>[item.title,!!item.pinned])).toEqual([['Rowan',true],['Mira',false]])
  await label(rowan,{pinned:false})
  expect((await list())[0]!.title).toBe('Mira')
})

test('a chat and its branches get names of their own',async()=>{
  const {story,character,play,later,list,label,repo}=launch()
  const chat=await play(await character('Mira'))
  later(chat,'Hi.','Hello.')
  const guard=story.view(chat).guard,fork=story.execute('mock',{op:'fork',key:'fork',guard,target:guard.head})
  await label(chat,{title:'  The harbor  '})
  await label(fork,{title:'She says no'})
  expect((await list()).map(item=>[item.title,item.branchName])).toEqual([['The harbor','Main'],['The harbor','She says no']])
  expect(story.view(chat).guard).toEqual(guard)
  await expect(label(chat,{title:' '})).rejects.toThrow()
  await expect(label('missing',{title:'x'})).rejects.toThrow('unknown-branch')
  expect(repo.read().branches[fork]!.name).toBe('Branch')
})

test('starting again keeps the character, persona, preset and lorebooks, and nothing of the story',async()=>{
  const {call,character,play,later,repo}=launch()
  const mira=await character('Mira')
  const {persona}=await call<{persona:{id:string}}>('POST','/personas',{fields:{name:'Ash',avatar:null,description:'A sailor.',background:'',appearance:'',personality:'',privateNotes:''},tags:[]})
  const source=await play(mira,{persona:persona.id})
  later(source,'Hi.','Hello.')
  await call('POST','/chats/label',{branch:source,title:'The harbor'})
  const configOf=(id:string)=>repo.read().sessionConfigurations[repo.read().sessions[id]!.configuration]!
  await call('POST','/sessions/author-note',{session:source,expectedConfiguration:configOf(source).id,note:{text:'Rain.',depth:4,role:'system',enabled:true}})
  const key=crypto.randomUUID(),again=await call<{branch:string}>('POST','/chats/again',{session:source,key})
  expect(await call('POST','/chats/again',{session:source,key})).toEqual(again)
  expect(again.branch).not.toBe(source)
  const view=await call<View>('GET','/chats/'+again.branch),before=configOf(source),after=configOf(again.branch)
  expect(view).toMatchObject({character:{name:'Mira'},persona:{name:'Ash'},history:[]})
  expect(after).toMatchObject({persona:before.persona,characterRevision:before.characterRevision})
  for(const field of ['preset','model','lorebooks','loreSettings','automaticMemory'] as const)expect(after[field]).toEqual(before[field])
  expect(after.authorNote).toBeUndefined()
  expect(repo.read().sessions[again.branch]!.title).toBe('Mira')
  await expect(call('POST','/chats/again',{session:'missing',key})).rejects.toThrow('campaign-unavailable')
})
