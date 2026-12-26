import {DatabaseSync} from 'node:sqlite'
import {expect,test} from 'vitest'
import type {View} from '@tavern/contracts'
import {overviewState,storyState,type Repository,type State} from '@tavern/core'
import {SqlRepository} from '@tavern/database/portable'
import {captureGateway,literalPreset} from '../../test/fixtures/compilation.ts'
import {countedDatabase,fillLibrary} from '../../test/large-library.ts'
import {listChats} from './src/chat-list.ts'
import {chatView} from './src/chat-view.ts'
import {createHost} from './src/host.ts'
import {Narrative} from './src/index.ts'
import {PresetLibrary} from './src/presets.ts'

// The desktop database; android-host.test.ts asks the same of the WASM one.
function launch(chats=6,size=8){
  const {database,reads}=countedDatabase(new DatabaseSync(':memory:'))
  const repo=new SqlRepository(database)
  fillLibrary(repo,chats,size)
  return {repo,reads}
}

test('opening a chat and sending a message read only its own story',async()=>{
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
  expect((await counted('POST','/sessions/resume',{id:'chat-3',branch:'chat-3'})).full).toBe(0)
  const send=await counted('POST','/generate',{key:crypto.randomUUID(),guard:view.result.guard,mode:'normal',text:'And then?'})
  expect(send.full).toBe(0)
  // Five reads of the story: the check of the request, begin, the prompt, finish and accept.
  expect(send.rows).toBeLessThan(350)
  expect((await counted<View>('GET','/chats/chat-3')).result.history).toHaveLength(10)
  await host.close()
})

test('sending with a preset, stopping and resolving an alternative read only the story too',async()=>{
  const {repo,reads}=launch(),presets=new PresetLibrary(repo),fixture=literalPreset(),app=new Narrative(repo,()=>50)
  presets.save('Fixture',fixture)
  presets.bindSession('chat-2',app.view('chat-2').configuration!.id,{preset:fixture.preset,revision:fixture.id,strategy:'native',order:'main'})
  const host=createHost(repo,{} as Parameters<typeof createHost>[1],{gateway:captureGateway([],16000)}),session=host.pair('owner')
  const call=(method:'GET'|'POST',path:string,body?:unknown)=>host.dispatch({method,path,session:()=>session,body,open:()=>({closed:false,write:async()=>{},end(){}})})
  const chat=async()=>await call('GET','/chats/chat-2') as View
  const {guard}=await chat()
  reads.full=0
  await call('POST','/generate',{key:crypto.randomUUID(),guard,mode:'normal',text:'And then?'})
  const next=await chat()
  expect(next.history.at(-1)!.text).toContain('A synthetic ferry reply.')
  const key=crypto.randomUUID()
  await call('POST','/inspect/preview',{key,guard:next.guard,mode:'alternative',text:''})
  const attempt=app.execute('owner',{op:'begin',guard:next.guard,mode:'alternative',text:'',key})
  app.finish('owner',attempt,'Another reply.','stop')
  await call('POST','/candidate',{key:crypto.randomUUID(),attempt,decision:'accept'})
  const last=await chat()
  expect(last.history.at(-1)!.text).toBe('Another reply.')
  const stopped=app.execute('owner',{op:'begin',guard:last.guard,mode:'normal',text:'Wait.',key:'stopped'})
  expect(await call('POST','/cancel',{attempt:stopped})).toEqual({status:'cancelled'})
  await call('GET','/inspect/history/chat-2')
  await call('GET','/inspect/history/chat-2/'+attempt)
  expect(reads.full).toBe(0)
  await host.close()
})

test('writes to one story leave the library exactly as writes to all of it do',()=>{
  const play=(whole:boolean)=>{
    const {repo}=launch(3,6)
    const target:Repository=whole?{read:()=>repo.read(),write:change=>repo.write(change),close(){}}:repo
    const app=new Narrative(target,()=>50),head=(branch='chat-1')=>app.view(branch).guard,log:unknown[]=[]
    const tried=(work:()=>unknown)=>{try{log.push(work())}catch(error){log.push(String(error))}}
    const reply=(key:string,mode:'normal'|'alternative'|'continue',text='')=>tried(()=>{
      const id=app.execute('owner',{op:'begin',guard:head(),mode,text,key})
      app.finish('owner',id,'Reply '+key,'stop')
      return app.execute('owner',{op:'accept',attempt:id,key:'keep-'+key})
    })
    const first=head()
    reply('one','normal','Hello');reply('two','alternative');reply('three','continue')
    // Repeated, late, unknown and foreign requests.
    tried(()=>app.execute('owner',{op:'accept',attempt:'op-one',key:'keep-one'}))
    reply('one','normal','Hello')
    tried(()=>app.execute('owner',{op:'begin',guard:head('chat-2'),mode:'normal',text:'Hello',key:'one'}))
    tried(()=>app.execute('owner',{op:'begin',guard:first,mode:'normal',text:'Late',key:'late'}))
    tried(()=>app.execute('owner',{op:'begin',guard:{branch:'none',head:'x',epoch:0},mode:'normal',text:'Hi',key:'none'}))
    tried(()=>app.execute('owner',{op:'accept',attempt:'none',key:'none-2'}))
    tried(()=>app.execute('other',{op:'discard',attempt:'op-one',key:'theirs'}))
    // Refused either way; only a read of the whole library can tell that the message exists elsewhere.
    expect(()=>app.execute('owner',{op:'edit',guard:head(),target:app.view('chat-2').history[0]!.id,text:'Foreign',key:'foreign'})).toThrow(whole?'invalid-fork':'invalid-edit')
    tried(()=>app.finish('owner','none','x','stop'));tried(()=>app.cancel('owner','none'))
    const old=app.view('chat-1').history
    tried(()=>app.execute('owner',{op:'edit',guard:head(),target:old[2]!.id,text:'Changed',key:'edit'}))
    tried(()=>app.execute('owner',{op:'hide',guard:head(),target:old[1]!.id,key:'hide'}))
    tried(()=>app.execute('owner',{op:'remove',guard:head(),target:old[3]!.id,key:'remove'}))
    tried(()=>app.execute('owner',{op:'restore',guard:head(),target:old[3]!.id,key:'restore'}))
    tried(()=>app.execute('owner',{op:'rollback',guard:head(),target:old[4]!.id,key:'rollback'}))
    tried(()=>app.execute('owner',{op:'fork',guard:head(),target:old[2]!.id,key:'fork'}))
    return {log,state:repo.read()}
  }
  const story=play(false),whole=play(true)
  expect(story.log).toEqual(whole.log)
  expect(story.state).toEqual(whole.state)
  expect(story.log.filter(row=>typeof row==='string'&&row.startsWith('Error')).length).toBe(8)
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
