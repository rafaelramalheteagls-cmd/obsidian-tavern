import { expect,test,vi } from 'vitest'
import { randomUUID } from 'node:crypto'
import { Readable } from 'node:stream'
import { mkdtempSync,writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { approval, defaults, type Review, type View } from '@tavern/contracts'
import { MemoryRepository } from '@tavern/database'
import { openLocal } from './src/http.ts'
import { LiveReviews } from './src/live.ts'
import { Narrative,hash } from './src/index.ts'
import { FakeGateway } from '@tavern/provider-gateway'
import {ChronicleService} from './src/chronicles.ts'
import {generate} from './src/generation.ts'
import {desktopProfiles} from './src/desktop-platform.ts'
import {desktopAccess} from './src/desktop-platform.ts'

const io=vi.hoisted(()=>({request:vi.fn(),unlock:vi.fn()}))
vi.mock('node:dns/promises',()=>({lookup:async()=>[{address:'8.8.8.8'}]}))
vi.mock('node:https',()=>({request:io.request}))
vi.mock('./src/vault.ts',()=>({unlock:io.unlock}))
const root=()=>mkdtempSync(join(process.env.TAVERN_TEST_ROOT!,'chat-'))
const profile=()=>({...defaults(randomUUID()),name:'Synthetic',base:'https://mock.example.invalid/v1',
  model:'sample',discovery:true,timeoutMs:1000,maxOutput:256,temperature:0,supported:['temperature' as const]})
test('review refuses changed branch, profile, session, expired or mismatched approval before dispatch',()=>{
  const dir=root(),profiles=desktopProfiles(dir),p=profile(),app=new Narrative(new MemoryRepository(),Date.now)
  profiles.save(p);profiles.select(p.id)
  const branch=app.execute('a',{op:'create',title:'Offline',key:'new'})
  let time=10
  const live=new LiveReviews(dir,profiles,app,new FakeGateway(),()=>time)
  const review=()=>{const {key,revision}=live.review('a',{profileId:p.id,command:{
    key:randomUUID(),mode:'normal',text:'Test',guard:app.view(branch).guard}})
    return approval.parse({key,revision})}
  let item=review()
  live.dismiss('a',item)
  expect(()=>live.consume('a',item,'chat')).toThrow()
  item=review()
  expect(()=>live.consume('b',item,'chat')).toThrow()
  item=review();time+=120001
  expect(()=>live.consume('a',item,'chat')).toThrow()
  item=review()
  expect(()=>live.consume('a',{...item,revision:'a'.repeat(64)},'chat')).toThrow()
  item=review();profiles.save({...p,base:'https://changed.example.invalid/v1'})
  expect(()=>live.consume('a',item,'chat')).toThrow('stale')
  item=review();profiles.save({...p,temperature:1})
  expect(()=>live.consume('a',item,'chat')).toThrow('stale')
  item=review()
  app.execute('a',{op:'begin',key:'another',mode:'normal',text:'Different',guard:app.view(branch).guard})
  expect(()=>live.consume('a',item,'chat')).toThrow('stale')
  expect(io.request).not.toHaveBeenCalled()
})
test('memory changes invalidate review and the legacy live adapter sends the exact newly reviewed body',async()=>{
  io.request.mockReset()
  const dir=root(),profiles=desktopProfiles(dir),p={...profile(),auth:'keyless' as const}
  profiles.save(p);profiles.select(p.id)
  const app=new Narrative(new MemoryRepository(),Date.now)
  const branch=app.createSession('owner',{key:'manual-memory-review',title:'Synthetic',presetFree:true})
  const chronicles=new ChronicleService(app,()=>false,()=>false)
  const live=new LiveReviews(dir,profiles,app,new FakeGateway())
  const save=(text:string)=>{
    const view=app.view(branch)
    chronicles.saveMemory({session:branch,guard:view.guard,expectedConfiguration:view.configuration!.id,text,enabled:true})
  }
  const review=()=>live.review('owner',{profileId:p.id,command:{
    key:randomUUID(),mode:'normal',text:'Where is the lamp?',guard:app.view(branch).guard}})
  save('The lamp is green.')
  const old=review()
  save('The lamp is blue.\r\n{{char}}')
  expect(()=>live.consume('owner',{key:old.key,revision:old.revision},'chat')).toThrow('stale')
  expect(io.request).not.toHaveBeenCalled()
  const latest=review()
  const confirmed=live.consume('owner',{key:latest.key,revision:latest.revision},'chat')
  expect(confirmed.prepared!.inspection.digest).toBe(latest.inspection.digest)
  let body:unknown
  io.request.mockImplementation((_options,reply)=>({once(){},on(){},end(value:string){
    body=JSON.parse(value)
    const frame={choices:[{index:0,delta:{content:'The lamp shines.'},finish_reason:'stop'}]}
    // Sockets deliver bytes; a string chunk would trip the body-size accounting and fail the attempt.
    reply(Object.assign(Readable.from([Buffer.from('data: '+JSON.stringify(frame)+'\n\ndata: [DONE]\n\n')]),{headers:{},statusCode:200}))
  }}))
  const attempt=app.execute('owner',confirmed.prepared!.command)
  const result=await generate(app,confirmed.gateway,'owner',attempt,new AbortController().signal,async()=>{},true,undefined,confirmed.prepared!.inspection)
  expect(result).toMatchObject({status:'accepted',completed:true,finishReason:'stop',visible:'The lamp shines.'})
  expect(app.view(branch).history.at(-1)).toMatchObject({role:'assistant',text:'The lamp shines.'})
  expect(io.request).toHaveBeenCalledTimes(1)
  expect(hash(body)).toBe(latest.bodyHash)
  expect(body).toMatchObject({messages:latest.inspection.messages})
  expect(latest.inspection.messages[0]!.content).toContain('The lamp is blue.\r\n{{char}}')
})
function nativeFixture(){
  io.request.mockReset()
  const dir=root(),profiles=desktopProfiles(dir),secret='synthetic-'+randomUUID()
  const p={...defaults(randomUUID()),name:'Claude',base:'https://api.anthropic.com/v1',model:'claude-opus-5',
    protocol:'anthropic-messages' as const,timeoutMs:1000,maxOutput:256,contextLimit:200000}
  profiles.save(p);profiles.select(p.id)
  writeFileSync(join(dir,profiles.catalog().profiles[0]!.credentialRef+'.dpapi'),'mock')
  io.unlock.mockReturnValue(secret)
  const app=new Narrative(new MemoryRepository(),Date.now)
  const branch=app.createSession('owner',{key:'anthropic-native-'+randomUUID(),title:'Synthetic',presetFree:true})
  const live=new LiveReviews(dir,profiles,app,new FakeGateway())
  const sent:{options:{servername?:string;path?:string;headers?:Record<string,string>};body:{messages:{role:string;content:{text:string}[]}[]}}[]=[]
  const reply=(text:string)=>io.request.mockImplementationOnce((options,respond)=>({once(){},on(){},end(value:string){
    sent.push({options,body:JSON.parse(value)})
    const events=[{type:'message_start',message:{model:'claude-opus-5',usage:{input_tokens:40,cache_creation_input_tokens:300,cache_read_input_tokens:900,output_tokens:1}}},
      {type:'content_block_delta',index:0,delta:{type:'thinking_delta',thinking:'Where was it?'}},
      {type:'content_block_delta',index:1,delta:{type:'text_delta',text}},
      {type:'message_delta',delta:{stop_reason:'end_turn'},usage:{output_tokens:9}},{type:'message_stop'}]
    respond(Object.assign(Readable.from([Buffer.from(events.map(e=>'event: '+e.type+'\ndata: '+JSON.stringify(e)+'\n\n').join(''))]),{headers:{},statusCode:200}))
  }}))
  const run=async(mode:'normal'|'continue',text:string,answer:string)=>{
    const review=live.review('owner',{profileId:p.id,command:{key:randomUUID(),mode,text,guard:app.view(branch).guard}})
    const confirmed=live.consume('owner',{key:review.key,revision:review.revision},'chat')
    reply(answer)
    const attempt=app.execute('owner',confirmed.prepared!.command)
    const result=await generate(app,confirmed.gateway,'owner',attempt,new AbortController().signal,async()=>{},true,undefined,confirmed.prepared!.inspection)
    return {review,result}
  }
  return {dir,profiles,p,secret,app,branch,live,sent,run,reply}
}
test('a native Gemini profile sends the reviewed generateContent body with its key header and persists the reply',async()=>{
  io.request.mockReset()
  const dir=root(),profiles=desktopProfiles(dir),secret='synthetic-'+randomUUID()
  const p={...defaults(randomUUID()),name:'Gemini',base:'https://generativelanguage.googleapis.com/v1beta',model:'gemini-3.6-flash',
    protocol:'gemini-generate-content' as const,timeoutMs:1000,maxOutput:256,contextLimit:1000000}
  profiles.save(p);profiles.select(p.id)
  writeFileSync(join(dir,profiles.catalog().profiles[0]!.credentialRef+'.dpapi'),'mock')
  io.unlock.mockReturnValue(secret)
  const app=new Narrative(new MemoryRepository(),Date.now)
  const branch=app.createSession('owner',{key:'gemini-native-'+randomUUID(),title:'Synthetic',presetFree:true})
  const live=new LiveReviews(dir,profiles,app,new FakeGateway())
  const sent:{options:{servername?:string;path?:string;headers?:Record<string,string>};body:{contents:{role:string}[]}}[]=[]
  io.request.mockImplementationOnce((options,respond)=>({once(){},on(){},end(value:string){
    sent.push({options,body:JSON.parse(value)})
    const chunks=[{candidates:[{content:{role:'model',parts:[{text:'Where was it?',thought:true}]}}],modelVersion:'gemini-3.6-flash'},
      {candidates:[{content:{role:'model',parts:[{text:'The lamp shines.'}]},finishReason:'STOP'}],
        usageMetadata:{promptTokenCount:1240,cachedContentTokenCount:900,candidatesTokenCount:9,thoughtsTokenCount:5,totalTokenCount:1254}}]
    respond(Object.assign(Readable.from([Buffer.from(chunks.map(c=>'data: '+JSON.stringify(c)+'\r\n\r\n').join(''))]),{headers:{},statusCode:200}))
  }}))
  const review=live.review('owner',{profileId:p.id,command:{key:randomUUID(),mode:'normal',text:'Where is the lamp?',guard:app.view(branch).guard}})
  const confirmed=live.consume('owner',{key:review.key,revision:review.revision},'chat')
  const attempt=app.execute('owner',confirmed.prepared!.command)
  const result=await generate(app,confirmed.gateway,'owner',attempt,new AbortController().signal,async()=>{},true,undefined,confirmed.prepared!.inspection)
  expect(review.inspection.pro?.request?.roles).toEqual(sent[0]!.body.contents.map(m=>m.role))
  expect(review.parameters).toMatchObject({model:'gemini-3.6-flash',stream:true,max_tokens:256,systemInstruction:{parts:expect.any(Array)}})
  expect(review.inspection.pro?.request?.parameters).toEqual({model:'gemini-3.6-flash',stream:true,max_tokens:256})
  expect(result).toMatchObject({status:'accepted',completed:true,finishReason:'stop',
    accounting:{reportedInput:1240,reportedOutput:14,reportedReasoning:5,reportedCacheRead:900}})
  expect(sent).toHaveLength(1)
  expect(hash(sent[0]!.body)).toBe(review.bodyHash)
  expect(sent[0]!.options).toMatchObject({servername:'generativelanguage.googleapis.com',
    path:'/v1beta/models/gemini-3.6-flash:streamGenerateContent?alt=sse',headers:{'x-goog-api-key':secret}})
  expect(sent[0]!.options.headers).not.toHaveProperty('Authorization')
  expect(sent[0]!.body).toMatchObject({contents:[{role:'user'}],generationConfig:{maxOutputTokens:256}})
  expect(app.view(branch).history.at(-1)).toMatchObject({role:'assistant',text:'The lamp shines.'})
  const text=JSON.stringify(app.view(branch))
  expect(text).not.toContain('Where was it?')
  expect(text).not.toContain(secret)
})

test('a native Anthropic profile sends the reviewed Messages body with its own headers and persists the reply',async()=>{
  const {secret,app,branch,sent,run}=nativeFixture()
  const {review,result}=await run('normal','Where is the lamp?','The lamp shines.')
  expect(review.parameters).toMatchObject({model:'claude-opus-5',max_tokens:256})
  expect(review.inspection.pro?.request?.roles).toEqual(sent[0]!.body.messages.map(m=>m.role))
  expect(result).toMatchObject({status:'accepted',completed:true,finishReason:'stop',
    accounting:{reportedInput:1240,reportedOutput:9,reportedCacheRead:900,reportedCacheWrite:300}})
  expect(sent).toHaveLength(1)
  expect(hash(sent[0]!.body)).toBe(review.bodyHash)
  expect(sent[0]!.options).toMatchObject({servername:'api.anthropic.com',path:'/v1/messages',
    headers:{'x-api-key':secret,'anthropic-version':'2026-10-21'}})
  expect(sent[0]!.options.headers).not.toHaveProperty('Authorization')
  expect(sent[0]!.body).toMatchObject({model:'claude-opus-5',max_tokens:256,messages:[{role:'user'}]})
  expect(app.view(branch).history.at(-1)).toMatchObject({role:'assistant',text:'The lamp shines.'})
  const text=JSON.stringify(app.view(branch))
  expect(text).not.toContain('Where was it?')
  expect(text).not.toContain(secret)
})
test('native Continue resumes the accepted reply without prefill and appends the continuation',async()=>{
  const {dir,profiles,app,branch,live,sent,run,reply}=nativeFixture()
  await run('normal','Where is the lamp?','The lamp shines')
  // Continue is dispatched under an owner access grant, as the chat composer does.
  const access=desktopAccess(dir,profiles)
  access.pair('owner')
  const {credentialRef:_ref,provisioned:_present,...stored}=profiles.catalog().profiles[0]!
  const scope=access.activate('owner',{profile:stored,provisioned:true,consent:'approve-charges',
    settings:{operations:['normal','continue'],requests:null,tokens:null,minutes:null,remember:false,billing:'paid',transient:false}})
  const permit=live.direct('owner',{version:scope.version,profileId:stored.id,
    command:{key:randomUUID(),mode:'continue',text:'',guard:app.view(branch).guard}},access)
  reply(' over the water.')
  const attempt=app.execute('owner',permit.prepared!.command)
  const result=await generate(app,permit.gateway,'owner',attempt,new AbortController().signal,async()=>{},true,undefined,permit.prepared!.inspection)
  expect(result).toMatchObject({status:'accepted',completed:true})
  expect(hash(sent[1]!.body)).toBe(permit.chat!.bodyHash)
  // The engine sends the partial reply, then its continue nudge. After a reply the nudge cannot be a native
  // system turn, so it is the final user turn and Claude Opus 5 never receives a prefill.
  const turns=sent[1]!.body.messages
  // The scene instruction sits between the user turn and the reply, so it stays a native system turn.
  expect(turns.slice(-4).map(m=>[m.role,m.content.map(c=>c.text).join('|')])).toEqual([
    ['user','Where is the lamp?'],['system','Keep the scene grounded in the river valley.'],
    ['assistant','The lamp shines'],['user','Continue the final reply without repeating it.']])
  expect(app.view(branch).history.at(-1)).toMatchObject({role:'assistant',text:'The lamp shines over the water.'})
})
test('protocol and prompt-cache changes invalidate a reviewed native request before dispatch',()=>{
  const {profiles,p,app,branch,live}=nativeFixture()
  const review=()=>live.review('owner',{profileId:p.id,command:{key:randomUUID(),mode:'normal',text:'Hello',guard:app.view(branch).guard}})
  const native=review()
  profiles.save({...p,promptCache:false})
  expect(()=>live.consume('owner',{key:native.key,revision:native.revision},'chat')).toThrow('stale')
  const uncached=review()
  expect(uncached.bodyHash).not.toBe(native.bodyHash)
  const {protocol:_,...compatible}=p
  profiles.save(compatible)
  expect(()=>live.consume('owner',{key:uncached.key,revision:uncached.revision},'chat')).toThrow('stale')
  const switched=review()
  expect(switched.bodyHash).not.toBe(native.bodyHash)
  expect(switched.inspection.pro?.request?.roles?.[0]).toBe('system')
  expect(io.request).not.toHaveBeenCalled()
})
test.each(['stop','cancel-before','cancel-during','timeout','length','interrupted','echo','discover'])(
  'paired interactive production flow with simulated HTTPS %s',async scenario=>{
    const dir=root(),repo=new MemoryRepository(),host=await openLocal(repo,undefined,false,dir)
    const p=profile(),secret='synthetic-'+randomUUID()
    const headers:Record<string,string>={origin:host.origin,'content-type':'application/json'}
    const api=(route:string,body?:unknown)=>fetch(host.origin+'/api/'+route,{headers,...(body?{method:'POST',body:JSON.stringify(body)}:{})})
    const calls:unknown[]=[]
    io.unlock.mockReturnValue(secret)
    io.request.mockImplementation((opts,reply)=>{
      const frame=(content:string,finish_reason:string|null)=>'data: '+JSON.stringify({choices:[{index:0,delta:{content,reasoning_content:secret},finish_reason}]})+'\n\n'
      let failure=()=>{}
      return {once(){},on(_:string,fn:()=>void){failure=fn},end(body:string){
        calls.push(body?JSON.parse(body):opts.path)
        if(scenario==='cancel-before'||scenario==='timeout'){
          opts.signal.addEventListener('abort',()=>failure());return
        }
        const stream=new Readable({read(){}})
        opts.signal.addEventListener('abort',()=>stream.destroy())
        reply(Object.assign(stream,{headers:{},statusCode:200}))
        if(!body)stream.push('{"data":[{"id":"sample"}]}')
        else {
          stream.push(frame(scenario==='echo'?secret:scenario==='cancel-during'?'':'Across the river.',null))
          if(scenario==='cancel-during')return
          stream.push(frame('',scenario==='length'?'length':'stop'))
          if(scenario!=='interrupted')stream.push('data: [DONE]\n\n')
        }
        stream.push(null)
      }}
    })
    try {
      headers.cookie=(await api('pair',{code:host.link.split('=')[1]})).headers.get('set-cookie')!.split(';')[0]!
      headers['x-csrf']=(await (await api('session')).json() as {csrf:string}).csrf
      const {branch}=await (await api('chats',{key:'new',title:'Synthetic'})).json() as {branch:string}
      const view=async()=>await (await api('chats/'+branch)).json() as View
      await api('connections',p);await api('connections/select',p.id)
      const saved=desktopProfiles(dir).catalog().profiles[0]!
      writeFileSync(join(dir,saved.credentialRef+'.dpapi'),'fixture')
      if(scenario==='discover'){
        const {key,revision}=await (await api('live/models/review',p.id)).json() as Review
        expect(await (await api('live/models/confirm',{key,revision})).json()).toEqual([{id:'sample'}])
        expect((await api('live/models/confirm',{key,revision})).ok).toBe(false)
        expect(calls).toEqual(['/v1/models']);return
      }
      const command={guard:(await view()).guard,key:randomUUID(),mode:'normal',text:'When is the ferry?'}
      const reviewed=await (await api('live/review',{profileId:p.id,command})).json() as Review
      expect(reviewed.inspection.messages.at(-1)?.content).toBe(command.text)
      expect((await view()).history).toHaveLength(0)
      expect(calls).toHaveLength(0)
      const confirm={key:command.key,revision:reviewed.revision}
      expect((await api('live/send',{...confirm,base:p.base})).ok).toBe(false)
      const response=await api('live/send',confirm)
      await expect.poll(()=>calls.length).toBe(1)
      expect(calls[0]).toEqual({...reviewed.parameters,messages:reviewed.inspection.messages})
      expect((await api('live/send',confirm)).ok).toBe(false)
      if(scenario.startsWith('cancel')) await api('cancel',{attempt:'op-'+command.key})
      const wire=await response.text()
      expect(wire).toContain(scenario.startsWith('cancel')?'cancelled':scenario==='stop'?'accepted':scenario==='echo'?'unsafe-response':scenario)
      if(scenario==='stop')expect(wire).toContain('reasoning')
      expect((await view()).history.map(m=>m.text)).toEqual(scenario==='stop'?[command.text,'Across the river.']:[command.text])
      expect(JSON.stringify([reviewed,wire,repo.read()]).includes(secret)).toBe(false)
      expect(calls).toHaveLength(1)
    } finally {await host.close()}
  })

test('owner-only scope pins a single body and blocks discovery and another approval after restart',()=>{
  const dir=root(),profiles=desktopProfiles(dir),p={...profile(),auth:'keyless' as const}
  profiles.save(p)
  const saved=profiles.select(p.id).profiles[0]!
  const app=new Narrative(new MemoryRepository(),Date.now)
  const branch=app.execute('owner',{op:'create',title:'Fixture',key:'create'})
  const request={profileId:p.id,command:{guard:app.view(branch).guard,key:randomUUID(),mode:'normal',text:'Test'}}
  const create=()=>new LiveReviews(dir,profiles,app,new FakeGateway())
  const {bodyHash}=create().review('owner',request)
  writeFileSync(join(dir,'owner-validation.json'),JSON.stringify({profileHash:hash(saved),bodyHash}))
  const live=create()
  expect(()=>live.models('owner',p.id)).toThrow('authorization-required')
  expect(()=>live.review('owner',{...request,command:{...request.command,text:'Changed'}})).toThrow('authorization-required')
  const {key,revision}=live.review('owner',request)
  expect(live.consume('owner',{key,revision},'chat').limited).toBe(true)
  expect(()=>create().review('owner',request)).toThrow('authorization-required')
})

test('connection tests and model listings require separate approvals and honor authentication on a setup profile',async()=>{
  const dir=root(),host=await openLocal(new MemoryRepository(),undefined,false,dir)
  const p={...profile(),model:''}
  const vaultKey='synthetic-'+randomUUID()
  const calls:{path:string;authorized:boolean;body:boolean}[]=[]
  io.unlock.mockClear()
  io.unlock.mockReturnValue(vaultKey)
  io.request.mockImplementation((opts,reply)=>({once(){},on(){},end(body?:string){
    calls.push({path:opts.path,authorized:opts.headers.Authorization==='Bearer '+vaultKey,body:!!body})
    const stream=new Readable({read(){}})
    reply(Object.assign(stream,{headers:{},statusCode:200}))
    if(!opts.signal.aborted){stream.push('{"data":[{"id":"sample-model"}]}');stream.push(null)}
  }}))
  const headers:Record<string,string>={origin:host.origin,'content-type':'application/json'}
  const api=(route:string,body?:unknown)=>fetch(host.origin+'/api/'+route,{headers,...(body===undefined?{}:{method:'POST',body:JSON.stringify(body)})})
  const review=async(route:string)=>{
    const {key,revision}=await (await api(route+'/review',p.id)).json()
    return {key,revision}
  }
  const connect='connections/test',discovery='live/models'
  try{
    headers.cookie=(await api('pair',{code:host.link.split('=')[1]})).headers.get('set-cookie')!.split(';')[0]!
    headers['x-csrf']=(await (await api('session')).json()).csrf
    expect((await api('connections',p)).ok).toBe(true)
    expect((await api('connections/select',p.id)).ok).toBe(true)
    const branch=(await (await api('chats',{key:'missing-model',title:'Offline probe'})).json()).branch
    const {guard}=await (await api('chats/'+branch)).json()
    expect(await (await api('live/review',{profileId:p.id,command:{key:randomUUID(),mode:'normal',text:'Synthetic',guard}})).json())
      .toEqual({code:'model-required'})
    expect(await (await api(connect+'/confirm',await review(connect))).json()).toEqual({code:'credential-unavailable'})
    expect(calls).toHaveLength(0)
    expect(io.unlock).not.toHaveBeenCalled()

    expect((await api('connections',{...p,auth:'optional',discovery:false})).ok).toBe(true)
    expect(await (await api(discovery+'/review',p.id)).json()).toEqual({code:'authorization-required'})
    const test=await review(connect)
    expect(calls).toHaveLength(0)
    expect(await (await api(discovery+'/confirm',test)).json()).toEqual({code:'authorization-required'})
    expect(await (await api(connect+'/confirm',test)).json()).toEqual({code:'authorization-required'})
    expect(await (await api(connect+'/confirm',await review(connect))).json()).toEqual({status:200})
    expect(io.unlock).not.toHaveBeenCalled()

    const stored=desktopProfiles(dir).catalog().profiles[0]!
    writeFileSync(join(dir,stored.credentialRef+'.dpapi'),'mock-encrypted-record')
    expect((await api('connections',{...p,auth:'optional'})).ok).toBe(true)
    expect(await (await api(discovery+'/confirm',await review(discovery))).json()).toEqual([{id:'sample-model'}])
    expect((await api('connections',p)).ok).toBe(true)
    expect(await (await api(connect+'/confirm',await review(connect))).json()).toEqual({status:200})
    expect((await api('connections',{...p,auth:'keyless'})).ok).toBe(true)
    expect(await (await api(connect+'/confirm',await review(connect))).json()).toEqual({status:200})
    expect(calls).toEqual([false,true,true,false].map(authorized=>({path:'/v1/models',authorized,body:false})))
    expect(io.unlock).toHaveBeenCalledTimes(2)
  }finally{await host.close()}
})

test('unlimited connection keeps per-request context checks and reasoning opt-in transient',async()=>{
  const dir=root(),repo=new MemoryRepository(),host=await openLocal(repo,undefined,false,dir)
  const p={...profile(),auth:'keyless',contextLimit:1024}
  const marker='private fixture thought'
  let dispatches=0
  io.request.mockImplementation((_opts,reply)=>({once(){},on(){},end(){
    dispatches++
    const stream=new Readable({read(){}})
    reply(Object.assign(stream,{headers:{},statusCode:200}))
    stream.push('data: '+JSON.stringify({choices:[{index:0,delta:{reasoning_content:marker,content:'Across the quay.'},finish_reason:'stop'}]})+'\n\ndata: [DONE]\n\n')
    stream.push(null)
  }}))
  const headers:Record<string,string>={origin:host.origin,'content-type':'application/json'}
  const api=(route:string,body?:unknown)=>fetch(host.origin+'/api/'+route,{headers,...(body===undefined?{}:{method:'POST',body:JSON.stringify(body)})})
  try{
    headers.cookie=(await api('pair',{code:host.link.split('=')[1]})).headers.get('set-cookie')!.split(';')[0]!
    headers['x-csrf']=(await (await api('session')).json()).csrf
    expect((await api('connections',p)).ok).toBe(true)
    expect((await api('connections/select',p.id)).ok).toBe(true)
    const access=await (await api('access',{profile:p,provisioned:false,consent:'approve-charges',
      settings:{operations:['normal'],requests:null,tokens:null,minutes:null,billing:'paid',remember:false}})).json()
    expect(access).toMatchObject({remaining:null,available:null,expires:null})
    expect(dispatches).toBe(0)
    const {branch}=await (await api('chats',{key:'unlimited',title:'Offline access'})).json()
    const send=async(text:string,exposedReasoning:boolean)=>{
      const {guard}=await (await api('chats/'+branch)).json()
      return api('live/direct',{version:access.version,profileId:p.id,exposedReasoning,
        command:{key:randomUUID(),mode:'normal',text,guard}})
    }
    const oversized=await send('A'.repeat(7500),false)
    expect(oversized.ok).toBe(false)
    expect(await oversized.json()).toMatchObject({code:'compilation-blocked',inspection:{dispatchEligible:false,messages:[],
      diagnostics:[{code:'context-overflow',severity:'blocked'}]}})
    expect(dispatches).toBe(0)
    const first=await (await send('Where is the boat?',false)).text()
    expect(first).toContain('Across the quay.')
    expect(first).not.toContain(marker)
    const second=await (await send('And the rope?',true)).text()
    expect(second).toContain('"type":"exposed"')
    expect(second).toContain(marker)
    expect(JSON.stringify(repo.read())).not.toContain(marker)
    expect((await (await api('access')).json()).available).toBeNull()
    expect(dispatches).toBe(2)
  }finally{await host.close()}
})
