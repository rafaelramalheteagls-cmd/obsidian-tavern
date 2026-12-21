import {afterEach,expect,test} from 'vitest'
import {createServer,type IncomingMessage,type ServerResponse} from 'node:http'
import {randomUUID} from 'node:crypto'
import {connection,defaults,type Connection} from '@tavern/contracts'
import type {Completion,ProviderEvent} from '@tavern/core'
import {ProductionGateway,anthropicDecode,anthropicModel,anthropicRequest,chatPath,projectRequest,type Permit} from '@tavern/provider-gateway'
import { nodeTransport } from '@tavern/provider-gateway/node'

// Synthetic data only: no request leaves this computer.
const key='synthetic-'+randomUUID()
function profile(model='claude-opus-5',extra:Partial<Connection>={}):Connection {
  return connection.parse({...defaults(randomUUID()),name:'Anthropic',base:'https://api.anthropic.com/v1',model,
    protocol:'anthropic-messages',contextLimit:200000,maxOutput:1024,...extra})
}
const request=(messages:Completion['messages'],extra:Partial<Completion>={}):Completion=>
  ({id:'op-1',mode:'normal',model:'claude-opus-5',messages,output:512,stream:true,reasoning:'disabled',...extra})

test('profiles without a protocol keep the OpenAI-compatible body',()=>{
  const {protocol:_,...legacy}=profile('gpt-4.1-mini',{supported:['temperature']})
  const body=projectRequest(legacy,request([{role:'system',content:'S'},{role:'user',content:'Hi'}],{model:'gpt-4.1-mini'}))
  expect(body).toEqual({temperature:0.7,model:'gpt-4.1-mini',stream:true,max_tokens:512,
    messages:[{role:'system',content:'S'},{role:'user',content:'Hi'}]})
  expect(chatPath({protocol:undefined,model:'m'})).toBe('/chat/completions')
  expect(chatPath(profile())).toBe('/messages')
})

const text=(t:string,cache=false)=>({type:'text',text:t,...(cache?{cache_control:{type:'ephemeral'}}:{})})
type Body={system?:unknown;messages:{role:string;content:unknown[]}[]}
const wire=(model:string,messages:Completion['messages'],extra:Partial<Completion>={},p:Partial<Connection>={})=>
  anthropicRequest(profile(model,p),request(messages,{model,...extra})) as Body
// The shape the prompt engine emits for role-play: card and scenario, a greeting, history, an author's note at
// depth, post-history instructions after the latest user message.
const scene:Completion['messages']=[
  {role:'system',content:'Card: Mira, ferry keeper.'},{role:'system',content:'Scenario: the last ferry at dusk.'},
  {role:'assistant',content:'Mira ties a silver rope to the dock.'},{role:'user',content:'I ask about the crossing.'},
  {role:'system',content:'[Author note: keep it tense.]'},{role:'assistant',content:'“Two flashes for the far bank.”'},
  {role:'user',content:'  '},{role:'user',content:'I raise the lantern.'},{role:'system',content:'Stay in character; write one reply.'}]

test('role-play order is kept; native system turns are used only where the model and position allow',()=>{
  const system=[text('Card: Mira, ferry keeper.'),text('Scenario: the last ferry at dusk.',true)]
  expect(wire('claude-opus-5',scene)).toEqual({model:'claude-opus-5',stream:true,max_tokens:512,system,messages:[
    {role:'user',content:[text('[Start]')]},
    {role:'assistant',content:[text('Mira ties a silver rope to the dock.')]},
    {role:'user',content:[text('I ask about the crossing.')]},
    {role:'system',content:[text('[Author note: keep it tense.]')]},
    {role:'assistant',content:[text('“Two flashes for the far bank.”')]},
    {role:'user',content:[text('I raise the lantern.',true)]},
    {role:'system',content:[text('Stay in character; write one reply.')]}]})
  // Claude Sonnet 5 has no mid-conversation system role: the same text stays in place as user content.
  expect(wire('claude-sonnet-5',scene).messages).toEqual([
    {role:'user',content:[text('[Start]')]},
    {role:'assistant',content:[text('Mira ties a silver rope to the dock.')]},
    {role:'user',content:[text('I ask about the crossing.'),text('[Author note: keep it tense.]')]},
    {role:'assistant',content:[text('“Two flashes for the far bank.”')]},
    {role:'user',content:[text('I raise the lantern.'),text('Stay in character; write one reply.',true)]}])
  // A note followed by another user turn would be rejected as a system turn, so it is folded in order.
  expect(wire('claude-opus-5-5',[{role:'user',content:'A'},{role:'system',content:'Note'},{role:'user',content:'B'}]).messages)
    .toEqual([{role:'user',content:[text('A'),text('Note'),text('B',true)]}])
})

test('continue: prefill where allowed, otherwise a continuation request that keeps the instructions in order',()=>{
  // Continue as the engine builds it: the partial reply, then the continue nudge.
  const nudged:Completion['messages']=[...scene.slice(0,8),{role:'assistant',content:'Mira lifts the lantern  '},
    {role:'system',content:'Continue the final reply without repeating it.'}]
  expect(wire('claude-opus-5',nudged,{mode:'continue'}).messages.slice(-2)).toEqual([
    {role:'assistant',content:[text('Mira lifts the lantern  ')]},
    {role:'user',content:[text('Continue the final reply without repeating it.',true)]}])
  // Continue prefill: the partial reply is last.
  const prefilled:Completion['messages']=[...scene,{role:'assistant',content:'Mira lifts the lantern  '}]
  expect(wire('claude-sonnet-4-5',prefilled,{mode:'continue'}).messages.slice(-2)).toEqual([
    {role:'user',content:[text('I raise the lantern.'),text('Stay in character; write one reply.')]},
    {role:'assistant',content:[text('Mira lifts the lantern',true)]}])
  const recent=wire('claude-opus-5',prefilled,{mode:'continue'}).messages
  expect(recent.slice(-1)).toEqual([{role:'user',content:[text('I raise the lantern.'),text('Stay in character; write one reply.'),
    text('Your previous reply was cut off. It ended with:\n\nMira lifts the lantern  \n\nContinue from exactly where it stopped, without repeating any of it.',true)]}])
  // The author's note stays a native system turn; the trailing instructions fold into the final user turn.
  expect(recent.filter(turn=>turn.role==='system')).toEqual([{role:'system',content:[text('[Author note: keep it tense.]')]}])
  // Other modes never end on an assistant turn for models without prefill.
  expect(wire('claude-opus-5',prefilled,{mode:'impersonate'}).messages.at(-1)).toEqual({role:'user',content:[text('Continue.',true)]})
})

test('prompt caching is on by default and can be turned off',()=>{
  const off=wire('claude-opus-5',scene,{},{promptCache:false})
  expect(JSON.stringify(off)).not.toContain('cache_control')
  expect(JSON.stringify(wire('claude-opus-5',scene)).match(/cache_control/g)).toHaveLength(2)
  expect(connection.parse({...profile(),promptCache:false}).promptCache).toBe(false)
  expect(profile()).not.toHaveProperty('promptCache')
})

test('sampling and effort are sent only to models that accept them',()=>{
  const supported=['temperature','top_p','top_k','reasoning_effort'] as Connection['supported']
  const extra={supported,temperature:1.4,top_p:0.9,top_k:40,reasoning_effort:'low' as const}
  const hi=[{role:'user' as const,content:'Hi'}]
  const recent=wire('claude-opus-5',hi,{},extra)
  expect(recent).not.toHaveProperty('temperature')
  expect(recent).not.toHaveProperty('top_p')
  expect(recent).not.toHaveProperty('thinking')
  expect(recent).toMatchObject({output_config:{effort:'low'}})
  expect(wire('claude-sonnet-4-6',hi,{},extra)).toMatchObject({temperature:1,top_p:0.9,top_k:40,output_config:{effort:'low'}})
  const legacy=wire('claude-sonnet-4-5',hi,{},extra)
  expect(legacy).toMatchObject({temperature:1,top_p:0.9,top_k:40})
  expect(legacy).not.toHaveProperty('output_config')
  expect(wire('claude-haiku-4-5-20251001',hi,{},extra)).not.toHaveProperty('output_config')
  expect(wire('claude-opus-4-5-20251101',hi,{},extra)).toMatchObject({output_config:{effort:'low'}})
  expect(wire('claude-future-9',hi,{},extra)).toEqual({model:'claude-future-9',stream:true,max_tokens:512,messages:[{role:'user',content:[text('Hi',true)]}]})
  const caps=(prefill:boolean,sampling:boolean,effort:boolean,system:boolean)=>({prefill,sampling,effort,system})
  expect(anthropicModel('claude-3-7-sonnet-20250219')).toEqual(caps(true,true,false,false))
  expect(anthropicModel('claude-opus-4-20250514')).toEqual(caps(true,true,false,false))
  expect(anthropicModel('claude-sonnet-4-6')).toEqual(caps(false,true,true,false))
  expect(anthropicModel('claude-opus-4-7')).toEqual(caps(false,false,true,false))
  expect(anthropicModel('claude-opus-4-8')).toEqual(caps(false,false,true,true))
  expect(anthropicModel('claude-sonnet-5')).toEqual(caps(false,false,true,false))
  expect(anthropicModel('claude-mythos-preview')).toEqual(caps(false,false,true,false))
  expect(anthropicModel('anthropic/claude-fable-5-2')).toEqual(caps(false,false,true,true))
  // Settings projection runs with no messages.
  expect(wire('claude-opus-5',[])).toEqual({model:'claude-opus-5',stream:true,max_tokens:512,messages:[]})
})

test('stream records decode into text, separate thinking, usage and stop reasons',()=>{
  expect(anthropicDecode({type:'message_start',message:{model:'claude-opus-5',usage:{input_tokens:10,cache_creation_input_tokens:5,cache_read_input_tokens:100,output_tokens:1}}},true))
    .toEqual([{type:'model',id:'claude-opus-5'},{type:'usage',input:115,output:1,cacheRead:100,cacheWrite:5}])
  expect(anthropicDecode({type:'content_block_delta',index:0,delta:{type:'thinking_delta',thinking:'plan'}},true)).toEqual([{type:'thinking',text:'plan'}])
  expect(anthropicDecode({type:'content_block_delta',index:0,delta:{type:'signature_delta',signature:'sig'}},true)).toEqual([])
  expect(anthropicDecode({type:'content_block_start',index:1,content_block:{type:'redacted_thinking',data:'x'}},true)).toEqual([{type:'thinking',text:''}])
  expect(anthropicDecode({type:'message_delta',delta:{stop_reason:'max_tokens'},usage:{output_tokens:7}},true))
    .toEqual([{type:'usage',output:7},{type:'stop',reason:'length'}])
  expect(anthropicDecode({type:'ping'},true)).toEqual([])
  expect(anthropicDecode({type:'future_event'},true)).toEqual([])
  expect(()=>anthropicDecode({type:'error',error:{type:'overloaded_error',message:'Overloaded'}},true)).toThrow('busy')
  expect(()=>anthropicDecode({type:'content_block_delta',delta:{type:'text_delta',text:4}},true)).toThrow('protocol')
  expect(anthropicDecode({type:'message',model:'claude-opus-5',stop_reason:'refusal',usage:{input_tokens:3,output_tokens:0},
    content:[{type:'thinking',thinking:'t',signature:'s'},{type:'text',text:'No.'}]},false)).toEqual([
    {type:'model',id:'claude-opus-5'},{type:'thinking',text:'t'},{type:'text',text:'No.'},{type:'usage',input:3,output:0},
    {type:'stop',reason:'filtered'},{type:'end'}])
})

// A loopback stand-in for the Messages endpoint exercises the real gateway: permit, headers, SSE, limits and cancellation.
type Handler=(req:IncomingMessage,body:string,res:ServerResponse)=>void
const servers:ReturnType<typeof createServer>[]=[]
afterEach(()=>{for(const s of servers.splice(0))s.close()})
async function endpoint(handler:Handler) {
  const server=createServer((req,res)=>{let body='';req.on('data',c=>body+=c);req.on('end',()=>handler(req,body,res))})
  servers.push(server)
  await new Promise<void>(resolve=>server.listen(0,'127.0.0.1',resolve))
  return 'http://127.0.0.1:'+(server.address() as {port:number}).port+'/v1'
}
const sse=(events:object[])=>events.map(e=>'event: '+(e as {type:string}).type+'\ndata: '+JSON.stringify(e)+'\n\n').join('')
function gateway(base:string,operation:Permit['operation']='chat',extra:Partial<Connection>={},transient=false) {
  const p={...profile('claude-opus-5',extra),base}
  const permit:Permit={profileId:p.id,base,model:p.model,operation,expires:Date.now()+60000,transient}
  return {g:new ProductionGateway(p,nodeTransport,()=>key,permit),p}
}
async function collect(events:AsyncIterable<ProviderEvent>) {
  const out:ProviderEvent[]=[]
  for await(const e of events)out.push(e)
  return out
}
const turn=(stream=true)=>request([{role:'system',content:'Card'},{role:'user',content:'Hello'}],{stream})

test('streams a native reply with the Anthropic headers and keeps thinking out of the text',async()=>{
  const seen:{url?:string;headers?:IncomingMessage['headers'];body?:unknown}={}
  const base=await endpoint((req,body,res)=>{
    Object.assign(seen,{url:req.url,headers:req.headers,body:JSON.parse(body)})
    res.writeHead(200,{'content-type':'text/event-stream'})
    res.end(sse([
      {type:'message_start',message:{id:'msg_1',type:'message',role:'assistant',content:[],model:'claude-opus-5',usage:{input_tokens:20,cache_read_input_tokens:30,output_tokens:1}}},
      {type:'content_block_start',index:0,content_block:{type:'thinking',thinking:'',signature:''}},
      {type:'content_block_delta',index:0,delta:{type:'thinking_delta',thinking:'Consider the dock.'}},
      {type:'content_block_delta',index:0,delta:{type:'signature_delta',signature:'abc'}},
      {type:'content_block_stop',index:0},
      {type:'ping'},
      {type:'content_block_start',index:1,content_block:{type:'text',text:''}},
      {type:'content_block_delta',index:1,delta:{type:'text_delta',text:'Mira '}},
      {type:'content_block_delta',index:1,delta:{type:'text_delta',text:'waves.'}},
      {type:'content_block_stop',index:1},
      {type:'message_delta',delta:{stop_reason:'end_turn',stop_sequence:null},usage:{output_tokens:12}},
      {type:'message_stop'}]))
  })
  const {g}=gateway(base,'chat',{},true)
  const events=await collect(g.generate(turn(),new AbortController().signal))
  expect(seen.url).toBe('/v1/messages')
  expect(seen.headers).toMatchObject({'x-api-key':key,'anthropic-version':'2026-10-21','content-type':'application/json'})
  expect(seen.headers).not.toHaveProperty('authorization')
  expect(seen.body).toEqual({model:'claude-opus-5',stream:true,max_tokens:512,
    system:[{type:'text',text:'Card',cache_control:{type:'ephemeral'}}],
    messages:[{role:'user',content:[{type:'text',text:'Hello',cache_control:{type:'ephemeral'}}]}]})
  const text=events.flatMap(e=>e.type==='textDelta'?[e.text]:[]).join('')
  expect(text).toBe('Mira waves.')
  expect(events.filter(e=>e.type==='reasoningDelta').map(e=>'exposed' in e?e.exposed:undefined)).toEqual([undefined,'Consider the dock.'])
  expect(events.find(e=>e.type==='usage')).toMatchObject({usage:{source:'provider',input:50,output:12,reasoning:null,total:62,cacheRead:30}})
  expect(events.slice(-2).map(e=>e.type==='choiceEnd'?e.reason:e.type)).toEqual(['stop','completed'])
  expect(g.delivery).toMatchObject({returnedModel:'claude-opus-5',httpStatus:200})
})

test('hidden thinking is reported without text when the reader has not opted in',async()=>{
  const base=await endpoint((_req,_body,res)=>{
    res.end(sse([{type:'message_start',message:{model:'claude-opus-5',usage:{input_tokens:5,output_tokens:1}}},
      {type:'content_block_delta',index:0,delta:{type:'thinking_delta',thinking:'secret plan'}},
      {type:'message_delta',delta:{stop_reason:'max_tokens'},usage:{output_tokens:512}},{type:'message_stop'}]))
  })
  const events=await collect(gateway(base).g.generate(turn(),new AbortController().signal))
  expect(events.filter(e=>e.type==='reasoningDelta')).toEqual([expect.not.objectContaining({exposed:expect.anything()})])
  expect(JSON.stringify(events)).not.toContain('secret plan')
  expect(events.at(-1)).toMatchObject({type:'failed',code:'reasoning-only'})
})

test('non-streaming replies, provider errors and truncated streams',async()=>{
  let mode='json'
  const base=await endpoint((_req,_body,res)=>{
    if(mode==='json'){res.setHeader('content-type','application/json');res.end(JSON.stringify({type:'message',model:'claude-opus-5',
      content:[{type:'text',text:'Ahoy.'}],stop_reason:'end_turn',usage:{input_tokens:4,output_tokens:2}}));return}
    if(mode==='overloaded'){res.writeHead(529);res.end(JSON.stringify({type:'error',error:{type:'overloaded_error',message:'Overloaded'}}));return}
    if(mode==='spend'){res.writeHead(429);res.end(JSON.stringify({type:'error',error:{type:'rate_limit_error',message:'limit',details:{error_code:'enforced_spend_limit_reached'}}}));return}
    if(mode==='auth'){res.writeHead(401);res.end(JSON.stringify({type:'error',error:{type:'authentication_error',message:'bad key'}}));return}
    if(mode==='prefill'){res.writeHead(400);res.end(JSON.stringify({type:'error',error:{type:'invalid_request_error',message:'no prefill'}}));return}
    if(mode==='midstream'){res.end(sse([{type:'message_start',message:{usage:{input_tokens:1}}},
      {type:'content_block_delta',index:0,delta:{type:'text_delta',text:'Half'}},{type:'error',error:{type:'overloaded_error',message:'Overloaded'}}]));return}
    if(mode==='echo'){res.end(sse([{type:'content_block_delta',index:0,delta:{type:'text_delta',text:'leak '+key}},{type:'message_stop'}]));return}
    res.end(sse([{type:'content_block_delta',index:0,delta:{type:'text_delta',text:'Cut'}}]))
  })
  const run=async(stream=true)=>collect(gateway(base).g.generate(turn(stream),new AbortController().signal))
  const json=await run(false)
  expect(json.flatMap(e=>e.type==='textDelta'?[e.text]:[])).toEqual(['Ahoy.'])
  expect(json.at(-1)?.type).toBe('completed')
  for(const [name,code] of [['overloaded','busy'],['spend','quota'],['auth','permission'],['prefill','invalid-request'],
    ['midstream','busy'],['echo','unsafe-response'],['truncated','interrupted']] as const){
    mode=name
    const events=await run()
    expect(events.at(-1),name).toMatchObject({type:'failed',code})
    expect(JSON.stringify(events)).not.toContain(key)
  }
})

test('cancellation stops a native stream',async()=>{
  const base=await endpoint((_req,_body,res)=>{
    res.write(sse([{type:'message_start',message:{usage:{input_tokens:1}}},{type:'content_block_delta',index:0,delta:{type:'text_delta',text:'Once'}}]))
  })
  const abort=new AbortController()
  const events:ProviderEvent[]=[]
  for await(const e of gateway(base).g.generate(turn(),abort.signal)){
    events.push(e)
    if(e.type==='textDelta')abort.abort()
  }
  expect(events.at(-1)?.type).toBe('cancelled')
})

test('model discovery and connection tests use the native models endpoint',async()=>{
  const seen:string[]=[]
  const base=await endpoint((req,_body,res)=>{
    seen.push(req.url+' '+req.headers['x-api-key']+' '+req.headers['anthropic-version'])
    res.setHeader('content-type','application/json')
    res.end(JSON.stringify({data:[{type:'model',id:'claude-opus-5',display_name:'Claude Opus 5',max_input_tokens:200000,max_tokens:64000}],has_more:false}))
  })
  expect(await gateway(base,'models',{discovery:true}).g.discoverModels(new AbortController().signal)).toEqual(['claude-opus-5'])
  expect((await gateway(base,'models',{discovery:true}).g.discoverInventory(new AbortController().signal)).models)
    .toEqual([expect.objectContaining({id:'claude-opus-5',context:200000,maxOutput:64000})])
  expect(await gateway(base,'test').g.testConnection(new AbortController().signal)).toEqual({status:200})
  expect(seen).toEqual(Array(3).fill('/v1/models?limit=1000 '+key+' 2026-10-21'))
})

test('a sampled legacy request is sent with the API version that still accepts sampling',async()=>{
  let version:unknown
  const base=await endpoint((req,_body,res)=>{
    version=req.headers['anthropic-version']
    res.end(sse([{type:'content_block_delta',index:0,delta:{type:'text_delta',text:'Hi'}},{type:'message_delta',delta:{stop_reason:'end_turn'}},{type:'message_stop'}]))
  })
  const p={...profile('claude-sonnet-4-5',{supported:['temperature']}),base}
  const g=new ProductionGateway(p,nodeTransport,()=>key,{profileId:p.id,base,model:p.model,operation:'chat',expires:Date.now()+60000})
  const events=await collect(g.generate({...turn(),model:'claude-sonnet-4-5'},new AbortController().signal))
  expect(events.at(-1)?.type).toBe('completed')
  expect(version).toBe('2023-06-01')
})
