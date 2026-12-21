import {expect,test} from 'vitest'
import {MemoryRepository} from '@tavern/database'
import {nodeTransport} from '@tavern/provider-gateway/node'
import type {View} from '@tavern/contracts'
import {createHost,type HostSession} from './src/host.ts'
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
