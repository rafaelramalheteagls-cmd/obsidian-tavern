import {DatabaseSync} from 'node:sqlite'
import {expect,test} from 'vitest'
import type {View} from '@tavern/contracts'
import {overviewState,storyState,type Repository,type State} from '@tavern/core'
import {SqlRepository} from '@tavern/database/portable'
import {countedDatabase,fillLibrary} from '../../test/large-library.ts'
import {listChats} from './src/chat-list.ts'
import {chatView} from './src/chat-view.ts'
import {createHost} from './src/host.ts'
import {Narrative} from './src/index.ts'

// The desktop database; android-host.test.ts asks the same of the WASM one.
function launch(chats=6,size=8){
  const {database,reads}=countedDatabase(new DatabaseSync(':memory:'))
  const repo=new SqlRepository(database)
  fillLibrary(repo,chats,size)
  return {repo,reads}
}

test('opening a chat reads only its own story, and a write reads the library once',async()=>{
  const {repo,reads}=launch(),host=createHost(repo,{} as Parameters<typeof createHost>[1]),session=host.pair('owner')
  const counted=async<T>(method:'GET'|'POST',path:string,body?:unknown)=>{
    reads.full=0;reads.rows=0
    const result=await host.dispatch({method,path,session:()=>session,body,open:()=>({closed:false,write:async()=>{},end(){}})}) as T
    return {result,...reads}
  }
  const view=await counted<View>('GET','/chats/chat-3')
  expect(view.result.history).toHaveLength(8)
  expect(view.full).toBe(0)
  // One read of 8 messages with their attempts and jobs, whatever the size of the library.
  expect(view.rows).toBeLessThan(60)
  for(const path of ['/chats','/chronicles','/drafts/chat-3','/budget/chat-3','/inspect/chat-3','/roleplay/default','/engine/bindings','/sessions/automatic-memory/chat-3'])
    expect([path,(await counted('GET',path)).full]).toEqual([path,0])
  expect((await counted('POST','/drafts',{branch:'chat-3',text:'Wait'})).full).toBe(0)
  expect((await counted('POST','/engine/regex/display',{action:'inspect',branch:'chat-3'})).full).toBe(0)
  expect((await counted('POST','/sessions/resume',{id:'chat-3',branch:'chat-3'})).full).toBe(1)
  // The check of the request and the prompt read it too; begin, finish and accept are one write each.
  expect((await counted('POST','/generate',{key:crypto.randomUUID(),guard:view.result.guard,mode:'normal',text:'And then?'})).full).toBe(5)
  expect((await counted<View>('GET','/chats/chat-3')).result.history).toHaveLength(10)
  await host.close()
})

test('a view from the records of one story is the view from the whole library',()=>{
  const {repo}=launch(3,6),app=new Narrative(repo,()=>50),head=()=>app.view('chat-1').guard
  const turn=(mode:'alternative'|'normal',text:string,key:string,keep=true)=>{
    const id=app.execute('owner',{op:'begin',guard:head(),mode,text,key})
    app.finish('owner',id,'Reply '+key,'stop')
    if(keep)app.execute('owner',{op:'accept',attempt:id,key:'keep-'+key})
  }
  turn('alternative','','swipe-b')
  turn('alternative','','swipe-a')
  const job=Object.values(repo.read().jobs).find(row=>row.head===head().head)!
  app.evidence(job.id,'The ferry is late.','*',[job.source])
  const other=Object.values(repo.read().jobs).find(row=>row.branch==='chat-2'&&row.head===repo.read().branches['chat-2']!.head)!
  app.evidence(other.id,'Another story.','*',[other.source])
  const fork=app.execute('owner',{op:'edit',guard:head(),target:app.view('chat-1').history[2]!.id,text:'Changed.',key:'edit'})
  app.execute('owner',{op:'hide',guard:head(),target:app.view('chat-1').history[1]!.id,key:'hide'})
  turn('alternative','','pending',false)

  const whole:Repository={read:()=>repo.read(),write:change=>repo.write(change),close(){}}
  const reference=new Narrative(whole,()=>50),all=repo.read(),story=repo.readStory('chat-1')
  for(const branch of ['chat-1',fork,'chat-2'])expect(chatView(app,repo,branch,'owner')).toEqual(chatView(reference,whole,branch,'owner'))
  expect(chatView(app,repo,'chat-1','owner').candidate?.text).toBe('Reply pending')
  expect(listChats(repo)).toEqual(listChats(whole))
  for(const missing of ['nothing','__proto__'])expect(()=>app.view(missing)).toThrow('unknown-branch')

  // Every record of the story, in the same order, and nothing of the others.
  const own=(row:Record<string,unknown>):boolean=>row.story==='chat-1'||row.session==='chat-1'||row.id==='chat-1'||
    typeof row.branch==='string'&&all.branches[row.branch]?.story==='chat-1'||
    typeof row.attempt==='string'&&own(all.attempts[row.attempt]!)||typeof row.revision==='string'&&all.revisions[row.revision]?.story==='chat-1'||
    Array.isArray(row.sources)&&all.revisions[String(row.sources[0])]?.story==='chat-1'
  for(const table of Object.keys(all) as (keyof State)[]){
    const expected=table==='receipts'?[]:Object.entries(all[table]).filter(([,row])=>table==='campaigns'||own(row as Record<string,unknown>))
    expect([table,Object.entries(story[table])]).toEqual([table,expected])
  }
  expect(Object.keys(story.memories)).toHaveLength(1)
  expect(storyState(whole,'chat-1')).toEqual(all)
  expect(overviewState(whole)).toEqual(all)
})
