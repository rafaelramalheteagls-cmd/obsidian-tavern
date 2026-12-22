import {expect,test} from 'vitest'
import {MemoryRepository} from '@tavern/database'
import {readFileSync} from 'node:fs'
import {UnconnectedGateway} from '@tavern/provider-gateway'
import {nodeTransport} from '@tavern/provider-gateway/node'
import {playCharacter,type View} from '@tavern/contracts'
import {createHost,type HostSession} from './src/host.ts'
import {Narrative} from './src/index.ts'
import type {EventSink} from './src/host-routes.ts'
import type {RegexSandbox} from './src/platform.ts'

// The Android app has no HTTP server: it pairs one owner session and calls the host routes in process.
const sandbox:RegexSandbox={run:async payload=>({text:payload})}

function sink(){
  const events:unknown[]=[]
  let closed=false
  const channel:EventSink={
    get closed(){return closed},
    async write(event,signal){signal.throwIfAborted();if(!closed)events.push(event)},
    end(event){if(closed)return;if(event!==undefined)events.push(event);closed=true}
  }
  return {events,channel}
}

test('an in-process host pairs, creates a chat and streams a generation without a transport',async()=>{
  const host=createHost(new MemoryRepository(),{transport:nodeTransport,regex:sandbox})
  const owner:HostSession=host.pair('owner-a')
  const call=(method:'GET'|'POST',path:string,body?:unknown)=>host.dispatch({method,path,session:()=>owner,body})
  try{
    const {branch}=await call('POST','/chats',{key:'new',title:'Fixture'}) as {branch:string}
    const view=await call('GET','/chats/'+branch) as View
    expect(view.history).toEqual([])
    const {events,channel}=sink()
    const done=await host.dispatch({method:'POST',path:'/generate',session:()=>owner,open:()=>channel,
      body:{key:crypto.randomUUID(),mode:'normal',text:'Hello there.',guard:view.guard}})
    expect(done).toBeUndefined()
    expect(channel.closed).toBe(true)
    expect(events.some(event=>(event as {type:string}).type==='text')).toBe(true)
    expect(events.at(-1)).toMatchObject({type:'end'})
    const after=await call('GET','/chats/'+branch) as View
    expect(after.history.length+(after.candidate?1:0)).toBeGreaterThan(0)
    expect(await call('GET','/chats')).toEqual([expect.objectContaining({branch,title:'Fixture'})])
    await expect(call('GET','/missing')).rejects.toThrow('not-found')
  }finally{await host.close()}
})

test('renewing a session replaces it and keeps the owner',async()=>{
  const host=createHost(new MemoryRepository(),{transport:nodeTransport,regex:sandbox})
  try{
    const first=host.pair('owner-a',Date.now()+1000)
    const second=host.renew(first,Date.now()+2000)
    expect(second).not.toBe(first)
    expect(second.owner).toBe('owner-a')
    expect(second.expires).toBeGreaterThan(first.expires)
  }finally{await host.close()}
})

test('after a restart a new owner sees the pending reply from before, and a live session keeps its own',async()=>{
  const repo=new MemoryRepository()
  const call=(host:ReturnType<typeof createHost>,session:HostSession,method:'GET'|'POST',path:string,body?:unknown)=>
    host.dispatch({method,path,session:()=>session,body})
  // Before the restart: a reply cut by the output limit is left pending (partial) by the earlier owner.
  const app=new Narrative(repo,Date.now,true)
  const branch=app.createSession('owner-before-restart',{key:'restart',title:'Restart',presetFree:true})
  const attempt=app.execute('owner-before-restart',{op:'begin',key:'restart-turn',mode:'normal',guard:app.view(branch).guard,text:'Hello there.'})
  expect(app.finish('owner-before-restart',attempt,'The ferry waits at the','length')).toBe('partial')
  const pending=repo.read().attempts[attempt]!
  expect(pending.status).toBe('partial')
  // A restart pairs a different owner (desktop derives it from the new pairing secret).
  const after=createHost(repo,{transport:nodeTransport,regex:sandbox})
  try{
    const owner=after.pair('owner-after-restart')
    const shown=await call(after,owner,'GET','/chats/'+branch) as View
    expect(shown.candidate).toMatchObject({attempt,partial:true})
    // Shown again, not decided: it stays pending until the owner accepts or discards it.
    expect(repo.read().attempts[attempt]?.status).toBe('partial')
    // A second, concurrent session never takes a live session's reply.
    const other=after.pair('another-live-owner')
    expect((await call(after,other,'GET','/chats/'+branch) as View).candidate).toBeUndefined()
    expect((await call(after,owner,'GET','/chats/'+branch) as View).candidate?.attempt).toBe(attempt)
  }finally{await after.close()}
})

test('with no AI connected the host refuses to generate and leaves the chat as it was',async()=>{
  const repo=new MemoryRepository()
  const host=createHost(repo,{transport:nodeTransport,regex:sandbox},{gateway:new UnconnectedGateway()})
  const owner=host.pair('owner-a')
  const call=(method:'GET'|'POST',path:string,body?:unknown)=>host.dispatch({method,path,session:()=>owner,body})
  try{
    expect(await call('GET','/replies')).toEqual({scripted:false})
    const {branch}=await call('POST','/chats',{key:'new',title:'Fixture'}) as {branch:string}
    const view=await call('GET','/chats/'+branch) as View,before=structuredClone(repo.read())
    for(const mode of ['normal','impersonate']){
      const {events,channel}=sink()
      await expect(host.dispatch({method:'POST',path:'/generate',session:()=>owner,open:()=>channel,
        body:{key:crypto.randomUUID(),mode,text:mode==='normal'?'Hello there.':'',guard:view.guard}})).rejects.toThrow('connection-required')
      expect(events).toEqual([])
    }
    expect(repo.read()).toEqual(before)
  }finally{await host.close()}
})

test('a chat with a character keeps the name and preset choice the owner gave it',()=>{
  const id=crypto.randomUUID(),key='new'
  expect(playCharacter.parse({id,key,title:' Rainy day ',presetFree:true})).toEqual({id,key,title:'Rainy day',presetFree:true})
  expect(playCharacter.safeParse({id,key,title:' '}).success).toBe(false)
})

test('the installed apps never answer with scripted replies; only the practice commands do',()=>{
  const source=(path:string)=>readFileSync(new URL(path,import.meta.url),'utf8')
  for(const entry of ['./src/desktop.ts','../android/src/worker/host-worker.ts']){
    expect(source(entry)).toContain('new UnconnectedGateway()')
    expect(source(entry)).not.toContain('FakeGateway')
  }
  expect(source('./src/main.ts')).toContain('practice||phaseThree?new FakeGateway():new UnconnectedGateway()')
})
