import {afterEach,expect,test} from 'vitest'
import {MemoryRepository} from '@tavern/database'
import type {StreamItem,View} from '@tavern/contracts'
import type {Gateway,Mode} from '@tavern/core'
import {opening} from '../../test/fixtures/omp.ts'
import {reviewOmpPreset} from '../../test/fixtures/omp-reference.ts'
import {createHost} from './src/host.ts'
import {Narrative} from './src/index.ts'
import {PresetLibrary} from './src/presets.ts'

const hosts:ReturnType<typeof createHost>[]=[]
afterEach(async()=>{for(const host of hosts.splice(0))await host.close()})

/** A provider that writes `first` and then waits, also after the request was cut, to write `late`. */
function setup(preset=false){
  const repo=new MemoryRepository(),app=new Narrative(repo,()=>50),branch=app.createSession('owner',{key:'quay',title:'Quay',presetFree:true})
  if(preset){
    const presets=new PresetLibrary(repo),{preset:source}=reviewOmpPreset()
    presets.save('Structures',source)
    presets.bindSession(branch,app.view(branch).configuration!.id,{preset:source.preset,revision:source.id,strategy:'native',order:source.orders[0]!.id})
  }
  const script={first:'The ferry leaves. The bell',wait:true}
  let release=()=>{},held=Promise.resolve()
  const gateway:Gateway={capabilities:{model:'synthetic-model',contextLimit:128000,maxOutput:256,streaming:true,maxChoices:1},responseTokens:128,
    async discoverModels(){return []},
    async *generate(request){
      const {first,wait}=script
      if(first)yield {version:1,id:request.id,seq:1,type:'textDelta',choice:0,text:first}
      if(wait){
        await held
        yield {version:1,id:request.id,seq:2,type:'textDelta',choice:0,text:' LATE'}
      }
      yield {version:1,id:request.id,seq:3,type:'choiceEnd',choice:0,reason:'stop'}
      yield {version:1,id:request.id,seq:4,type:'completed'}
    }}
  const host=createHost(repo,{} as Parameters<typeof createHost>[1],{gateway}),session=host.pair('owner')
  hosts.push(host)
  const call=<T,>(method:'GET'|'POST',path:string,body?:unknown)=>host.dispatch({method,path,session:()=>session,body,
    open:()=>{throw Error('no stream')}}) as Promise<T>
  const view=()=>call<View>('GET','/chats/'+branch)
  /** Asks for a reply and resolves once its first words, or the request itself, are out. */
  async function ask(mode:Mode='normal',text='Is it late?'){
    const {guard}=await view(),key=crypto.randomUUID(),events:StreamItem[]=[],leave=new AbortController()
    let begun=()=>{}
    held=new Promise(done=>{release=done})
    const started=new Promise<void>(done=>{begun=done})
    const done=host.dispatch({method:'POST',path:'/generate',session:()=>session,body:{key,guard,mode,text:mode==='normal'?text:''},signal:leave.signal,
      open:()=>({closed:false,write:async(event:StreamItem)=>{events.push(event);if(event.type==='text')begun()},end(event?:StreamItem){if(event)events.push(event)}})} as Parameters<typeof host.dispatch>[0])
    if(script.first)await started
    else await new Promise(wait=>setTimeout(wait,20))
    return {attempt:'op-'+key,events,leave,finished:async()=>{release();await done;return events.at(-1)}}
  }
  const stop=(attempt:string)=>call<{status:string}>('POST','/cancel',{attempt})
  return {repo,app,script,view,ask,stop,call}
}

test('Stop keeps what was written, and nothing that comes later',async()=>{
  const h=setup(),run=await h.ask()
  expect(await h.stop(run.attempt)).toEqual({status:'accepted'})
  // Kept before the provider has let go of the request.
  expect((await h.view()).history.map(row=>row.text)).toEqual(['Is it late?','The ferry leaves. The bell'])
  expect(await run.finished()).toMatchObject({type:'end',status:'accepted'})
  const view=await h.view()
  expect(view.history.map(row=>row.text)).toEqual(['Is it late?','The ferry leaves. The bell'])
  expect(view.candidate).toBeUndefined()
  expect(h.repo.read().attempts[run.attempt]).toMatchObject({status:'accepted',reason:'interrupted'})
  // A second press changes nothing.
  expect(await h.stop(run.attempt)).toEqual({status:'accepted'})

  // The next requests start from it.
  h.script.wait=false;h.script.first=' rings twice.'
  await (await h.ask('continue')).finished()
  expect((await h.view()).history.at(-1)!.text).toBe('The ferry leaves. The bell rings twice.')
})

test('a stopped new version leaves the one before in its place',async()=>{
  const h=setup()
  h.script.wait=false;h.script.first='A whole reply.'
  await (await h.ask()).finished()
  h.script.wait=true;h.script.first='Another'
  const run=await h.ask('regenerate')
  await h.stop(run.attempt);await run.finished()
  const view=await h.view()
  expect(view.history.map(row=>row.text)).toEqual(['Is it late?','Another'])
  expect(view.alternatives).toHaveLength(2)
  await h.call('POST','/action',{op:'select',key:crypto.randomUUID(),guard:view.guard,target:view.alternatives[0]})
  expect((await h.view()).history.at(-1)!.text).toBe('A whole reply.')
})

test('Stop before any word, and a page that goes away, keep nothing',async()=>{
  const h=setup()
  h.script.first=''
  const early=await h.ask()
  expect(await h.stop(early.attempt)).toEqual({status:'cancelled'})
  expect(await early.finished()).toMatchObject({status:'cancelled'})
  h.script.first='Some words'
  const left=await h.ask()
  left.leave.abort();await left.finished()
  expect(h.repo.read().attempts[left.attempt]!.status).toBe('cancelled')
  expect((await h.view()).history.every(row=>row.role==='user')).toBe(true)
})

test('a stopped draft stays as the text to send',async()=>{
  const h=setup()
  h.script.first='I look at the'
  const run=await h.ask('impersonate')
  expect(await h.stop(run.attempt)).toEqual({status:'draft'})
  expect(await run.finished()).toMatchObject({status:'draft'})
  expect((await h.view()).history).toEqual([])
})

test('with a preset, trackers without a word of the story are not a reply',async()=>{
  const h=setup(true)
  h.script.first=opening
  const run=await h.ask()
  expect(await h.stop(run.attempt)).toEqual({status:'cancelled'})
  await run.finished()
  expect((await h.view()).history.map(row=>row.role)).toEqual(['user'])
  h.script.first=opening+'\nMira lifts the lantern and'
  const next=await h.ask()
  expect(await h.stop(next.attempt)).toEqual({status:'accepted'})
  await next.finished()
  const view=await h.view()
  expect(view.history.at(-1)!.text).toBe(h.script.first)
  // Cut in the middle of the story, so Continue is offered.
  expect(view.ompContinue).not.toBe('ambiguous')
  expect(view).not.toHaveProperty('tailFinished')
})
