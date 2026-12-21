import { expect, test, vi } from 'vitest'
import { randomUUID } from 'node:crypto'
import { PassThrough, Readable } from 'node:stream'
import type { Completion } from '@tavern/core'
import { defaults } from '@tavern/contracts'
import { ProductionGateway } from '@tavern/provider-gateway'
import { nodeTransport } from '@tavern/provider-gateway/node'
import { production } from './src/production.ts'
import {desktopProfiles} from './src/desktop-platform.ts'

const io=vi.hoisted(()=>({lookup:vi.fn(),request:vi.fn()}))
vi.mock('node:dns/promises',()=>({lookup:io.lookup}))
vi.mock('node:https',()=>({request:io.request}))
const profile={...defaults(randomUUID()),base:'https://api.example.invalid/v1',name:'Fixture',model:'sample',discovery:true}
const grant=()=>({profileId:profile.id,base:profile.base,model:profile.model,expires:Date.now()+30000,operation:'models' as const})
const signal=new AbortController().signal

test('host rejects changed selection before decryption',async()=>{
  const root=process.env.TAVERN_TEST_ROOT!
  const profiles=desktopProfiles(root)
  profiles.save(profile)
  expect(()=>production(profiles,grant())).toThrow('authorization-required')
  profiles.select(profile.id)
  const gateway=production(profiles,grant())
  profiles.save({...profile,timeoutMs:10000})
  await expect(gateway.discoverModels(signal)).rejects.toThrow('authorization-required')
  expect(io.lookup).not.toHaveBeenCalled()
})
test('mock DNS and HTTPS pin a single vetted address and never follow redirects or retry',async()=>{
  const key='synthetic-'+randomUUID()
  const make=()=>new ProductionGateway(profile,nodeTransport,()=>key,grant())
  io.lookup.mockResolvedValueOnce([{address:'127.0.0.1'}]).mockResolvedValue([{address:'8.8.8.8'}])
  await expect(make().discoverModels(signal)).rejects.toThrow('destination')
  expect(io.request).not.toHaveBeenCalled()
  let status=302
  io.request.mockImplementation((_opts,reply)=>({
    on(){},end(){reply(Object.assign(Readable.from([Buffer.from(JSON.stringify({data:[{id:'sample'}]}))]),
      {statusCode:status,headers:{location:'https://elsewhere.invalid/'}}))}
  }))
  const gateway=make()
  await expect(gateway.discoverModels(signal)).rejects.toThrow('redirect')
  await expect(gateway.discoverModels(signal)).rejects.toThrow('authorization-required')
  expect(io.request).toHaveBeenCalledTimes(1)
  const opts=io.request.mock.calls[0]![0]
  expect(opts).toMatchObject({hostname:'8.8.8.8',servername:'api.example.invalid',port:443,method:'GET',
    path:'/v1/models',agent:false,rejectUnauthorized:true,headers:{host:'api.example.invalid'}})
  expect(opts.headers.Authorization==='Bearer '+key).toBe(true)
  status=200
  expect(await make().discoverModels(signal)).toEqual(['sample'])
  expect(io.request).toHaveBeenCalledTimes(2)
  expect(io.lookup).toHaveBeenCalledTimes(3)
})

test.each(['required','optional','keyless'] as const)('authentication %s never emits an empty bearer',async auth=>{
  const calls:Record<string,string>[]=[]
  io.lookup.mockResolvedValue([{address:'8.8.8.8'}])
  io.request.mockImplementation((opts,reply)=>({on(){},end(){
    calls.push(opts.headers)
    reply(Object.assign(Readable.from([Buffer.from('{"data":[{"id":"public"}]}')]),{statusCode:200,headers:{}}))
  }}))
  const resolve=vi.fn(()=>null)
  const gateway=new ProductionGateway({...profile,auth},nodeTransport,resolve,grant())
  if(auth==='required'){
    await expect(gateway.discoverModels(signal)).rejects.toThrow('credential-unavailable')
    expect(calls).toHaveLength(0)
  } else {
    expect(await gateway.discoverModels(signal)).toEqual(['public'])
    expect(calls[0]).not.toHaveProperty('Authorization')
    expect(resolve).toHaveBeenCalledTimes(auth==='optional'?1:0)
  }
})

test('authorized inventory projects bounded metadata and omits unsafe rows and upstream text',async()=>{
  const key='synthetic-'+randomUUID()
  const data=[{id:'router/model',unstable:false,allow_anonymous:false,limits:{context_length:64000,max_tokens:null},
    anonymous:{max_tokens:512},rate_limits:{per_minute:4,per_hour:'untrusted',unknown:32},note:'PRIVATE_UPSTREAM_TEXT'},
    {id:'router/display name',limits:{context_length:-1},unstable:'untrusted'},null,{id:key},{id:'provider/bn-test'}]
  io.lookup.mockResolvedValue([{address:'8.8.8.8'}])
  io.request.mockImplementation((_opts,reply)=>({on(){},end(){
    reply(Object.assign(Readable.from([Buffer.from(JSON.stringify({data}))]),{statusCode:200,headers:{}}))
  }}))
  const gateway=new ProductionGateway(profile,nodeTransport,()=>key,grant())
  const result=await gateway.discoverInventory(signal)
  expect(result).toMatchObject({rowsReceived:5,rowsOmitted:3,models:[
    {id:'router/model',compatibleId:true,unstable:false,allowAnonymous:false,context:64000,maxOutput:null,
      anonymousMaxOutput:512,rateLimits:{per_minute:4}},
    {id:'router/display name',compatibleId:false,rateLimits:{}}]})
  expect(JSON.stringify(result)).not.toMatch(new RegExp(`${key}|PRIVATE_UPSTREAM_TEXT|unknown|per_hour`))
  await expect(gateway.discoverInventory(signal)).rejects.toThrow('authorization-required')
  expect(io.request).toHaveBeenCalledTimes(1)
})

test.each(['complete','cancel','timeout','disconnect'] as const)('mock HTTPS body %s settles once and releases its abort listener',async outcome=>{
  const controller=new AbortController()
  const source=Object.assign(new PassThrough(),{statusCode:200,headers:{}})
  const abort=vi.fn(()=>source.destroy(Error('synthetic-abort')))
  const detach=vi.fn()
  io.lookup.mockResolvedValue([{address:'8.8.8.8'}])
  io.request.mockImplementation((options,reply)=>({once(){},on(){},end(){
    options.signal.addEventListener('abort',abort,{once:true})
    source.once('close',()=>{
      options.signal.removeEventListener('abort',abort)
      detach()
    })
    reply(source)
    source.write('data: {"choices":[{"index":0,"delta":{"content":"Fictional reply"},"finish_reason":null}]}\n\n')
    if(outcome==='complete')source.end('data: {"choices":[{"index":0,"delta":null,"finish_reason":"stop"}]}\n\ndata: [DONE]\n\n')
  }}))
  const gateway=new ProductionGateway({...profile,timeoutMs:1000,auth:'keyless'},nodeTransport,()=>null,{...grant(),operation:'chat'})
  const request:Completion={id:'fixture',model:profile.model,mode:'normal',messages:[{role:'user',content:'Fixture'}],
    output:12,stream:true,reasoning:'disabled'}
  const terminals=[]
  for await(const event of gateway.generate(request,controller.signal)){
    if(event.type==='textDelta'){
      if(outcome==='cancel')controller.abort()
      if(outcome==='disconnect')source.destroy(Error('synthetic-disconnect'))
    }
    if(event.type==='completed'||event.type==='cancelled'||event.type==='failed')terminals.push(event)
  }
  expect(terminals).toHaveLength(1)
  expect(terminals[0]).toMatchObject(outcome==='complete'?{type:'completed'}:outcome==='cancel'?{type:'cancelled'}:
    {type:'failed',code:outcome==='timeout'?'timeout':'interrupted'})
  await vi.waitFor(()=>expect(detach).toHaveBeenCalledTimes(1))
  expect(source.destroyed).toBe(true)
  expect(io.request).toHaveBeenCalledTimes(1)
})
