import {afterEach,expect,test} from 'vitest'
import {createServer,type IncomingMessage,type ServerResponse} from 'node:http'
import {randomUUID} from 'node:crypto'
import {connection,defaults,type Connection} from '@tavern/contracts'
import type {Completion,ProviderEvent} from '@tavern/core'
import {ProductionGateway,chatPath,geminiDecode,geminiModel,geminiRequest,projectRequest,wireTurns,type Permit} from '@tavern/provider-gateway'
import { nodeTransport } from '@tavern/provider-gateway/node'

// Synthetic data only: no request leaves this computer.
const key='synthetic-'+randomUUID()
function profile(model='gemini-3.6-flash',extra:Partial<Connection>={}):Connection {
  return connection.parse({...defaults(randomUUID()),name:'Gemini',base:'https://generativelanguage.googleapis.com/v1beta',model,
    protocol:'gemini-generate-content',contextLimit:1000000,maxOutput:1024,...extra})
}
const request=(messages:Completion['messages'],extra:Partial<Completion>={}):Completion=>
  ({id:'op-1',mode:'normal',model:'gemini-3.6-flash',messages,output:512,stream:true,reasoning:'disabled',...extra})
type Body={systemInstruction?:{parts:{text:string}[]};contents:{role:string;parts:{text:string}[]}[];generationConfig:Record<string,unknown>}
const wire=(model:string,messages:Completion['messages'],extra:Partial<Completion>={},p:Partial<Connection>={})=>
  geminiRequest(profile(model,p),request(messages,{model,...extra})) as Body
const user=(...t:string[])=>({role:'user',parts:t.map(text=>({text}))})
const model=(...t:string[])=>({role:'model',parts:t.map(text=>({text}))})

// The shape the prompt engine emits for role-play: card and scenario, a greeting, history, an author's note at
// depth, post-history instructions after the latest user message.
const scene:Completion['messages']=[
  {role:'system',content:'Card: Mira, ferry keeper.'},{role:'system',content:'Scenario: the last ferry at dusk.'},
  {role:'assistant',content:'Mira ties a silver rope to the dock.'},{role:'user',content:'I ask about the crossing.'},
  {role:'system',content:'[Author note: keep it tense.]'},{role:'assistant',content:'“Two flashes for the far bank.”'},
  {role:'user',content:'  '},{role:'user',content:'I raise the lantern.'},{role:'system',content:'Stay in character; write one reply.'}]

test('role-play order: leading instructions become systemInstruction, later ones stay in place as user text',()=>{
  expect(wire('gemini-3.6-flash',scene)).toEqual({
    systemInstruction:{parts:[{text:'Card: Mira, ferry keeper.'},{text:'Scenario: the last ferry at dusk.'}]},
    contents:[user('[Start]'),model('Mira ties a silver rope to the dock.'),
      user('I ask about the crossing.','[Author note: keep it tense.]'),model('“Two flashes for the far bank.”'),
      user('I raise the lantern.','Stay in character; write one reply.')],
    generationConfig:{maxOutputTokens:512}})
  // Gemma has no system instruction: everything travels in order as user text.
  expect(wire('gemma-3-27b-it',[{role:'system',content:'Card'},{role:'user',content:'Hi'}])).toEqual({
    contents:[user('Card','Hi')],generationConfig:{maxOutputTokens:512}})
  expect(chatPath(profile())).toBe('/models/gemini-3.6-flash:generateContent')
  expect(chatPath(profile('models/gemini-3.6-flash'),true)).toBe('/models/gemini-3.6-flash:streamGenerateContent?alt=sse')
  expect(()=>chatPath(profile('../../v1/files'))).toThrow('unsupported')
  const body=projectRequest(profile(),request(scene))
  expect(wireTurns(profile(),body).map(turn=>turn.role)).toEqual(['user','model','user','model','user'])
})

test('Continue, Regenerate, Swipe and Impersonate keep a final user turn',()=>{
  const history:Completion['messages']=[{role:'system',content:'Card'},{role:'user',content:'Where is the lamp?'},
    {role:'system',content:'Keep the scene grounded.'},{role:'assistant',content:'The lamp shines'}]
  // The engine's own continue nudge is kept as the last user turn.
  expect(wire('gemini-3.6-flash',[...history,{role:'user',content:'Continue the final reply without repeating it.'}],{mode:'continue'}).contents)
    .toEqual([user('Where is the lamp?','Keep the scene grounded.'),model('The lamp shines'),user('Continue the final reply without repeating it.')])
  // A trailing partial reply becomes an explicit continuation request.
  expect(wire('gemini-3.6-flash',history,{mode:'continue'}).contents).toEqual([user('Where is the lamp?','Keep the scene grounded.',
    'Your previous reply was cut off. It ended with:\n\nThe lamp shines\n\nContinue from exactly where it stopped, without repeating any of it.')])
  for(const mode of ['regenerate','alternative','normal'] as const)
    expect(wire('gemini-3.6-flash',[{role:'user',content:'Hi'}],{mode}).contents).toEqual([user('Hi')])
  // Impersonation ends with the instruction to write the user's line; a trailing model turn gets a nudge.
  expect(wire('gemini-3.6-flash',[{role:'user',content:'Hi'},{role:'assistant',content:'Hello.'}],{mode:'impersonate'}).contents)
    .toEqual([user('Hi'),model('Hello.'),user('Continue.')])
})

test('sampling and thinking levels are sent only to models that accept them',()=>{
  const all:Partial<Connection>={supported:['temperature','top_p','top_k','reasoning_effort'],temperature:1.4,top_p:0.9,top_k:40,reasoning_effort:'low'}
  expect(wire('gemini-3.1-pro-preview',[{role:'user',content:'Hi'}],{},all).generationConfig)
    .toEqual({maxOutputTokens:512,temperature:1.4,topP:0.9,topK:40,thinkingConfig:{thinkingLevel:'low'}})
  // Gemini 3.6 Flash ignores sampling; its thinking level is supported.
  expect(wire('gemini-3.6-flash',[{role:'user',content:'Hi'}],{},all).generationConfig)
    .toEqual({maxOutputTokens:512,thinkingConfig:{thinkingLevel:'low'}})
  // Levels a model does not list are omitted, so the model default applies.
  expect(wire('gemini-3-pro-preview',[{role:'user',content:'Hi'}],{},{...all,reasoning_effort:'medium'}).generationConfig)
    .toEqual({maxOutputTokens:512,temperature:1.4,topP:0.9,topK:40})
  // Gemini 2.5 keeps sampling and its own thinking default; unknown models get neither.
  expect(wire('gemini-2.5-flash-lite',[{role:'user',content:'Hi'}],{},all).generationConfig).toEqual({maxOutputTokens:512,temperature:1.4,topP:0.9,topK:40})
  expect(wire('gemini-flash-latest',[{role:'user',content:'Hi'}],{},all).generationConfig).toEqual({maxOutputTokens:512})
  expect(geminiModel('gemini-4-neon')).toEqual({sampling:false,system:true,levels:['low','medium','high','xhigh']})
  // Models missing from the documented thinking table keep their own default.
  expect(geminiModel('gemini-3.7-flash').levels).toEqual([])
  expect(()=>geminiRequest(profile(),request([{role:'user',content:'Hi'}],{seed:1}))).toThrow('unsupported')
})

test('responses decode into text, separate thinking, usage with cache and thinking tokens, and stop reasons',()=>{
  expect(geminiDecode({candidates:[{content:{role:'model',parts:[{text:'Plan the scene.',thought:true},{text:'Mira waves.',thoughtSignature:'sig'}]},
    finishReason:'STOP'}],usageMetadata:{promptTokenCount:1240,cachedContentTokenCount:900,candidatesTokenCount:9,thoughtsTokenCount:30,totalTokenCount:1279},
  modelVersion:'gemini-3.6-flash'},false)).toEqual([{type:'model',id:'gemini-3.6-flash'},{type:'thinking',text:'Plan the scene.'},
    {type:'text',text:'Mira waves.'},{type:'usage',input:1240,output:39,reasoning:30,cacheRead:900},{type:'stop',reason:'stop'},{type:'end'}])
  expect(geminiDecode({candidates:[{content:{parts:[{text:'Half'}]}}]},true)).toEqual([{type:'text',text:'Half'}])
  expect(()=>geminiDecode({candidates:[{content:{parts:[{text:'Half'}]}}]},false)).toThrow('protocol')
  expect(geminiDecode({candidates:[{finishReason:'MAX_TOKENS'}]},true).slice(-2)).toEqual([{type:'stop',reason:'length'},{type:'end'}])
  expect(geminiDecode({candidates:[{finishReason:'SAFETY'}]},true).at(-2)).toEqual({type:'stop',reason:'filtered'})
  expect(geminiDecode({promptFeedback:{blockReason:'PROHIBITED_CONTENT'}},false).slice(-2)).toEqual([{type:'stop',reason:'filtered'},{type:'end'}])
  expect(()=>geminiDecode({error:{code:503,message:'overloaded',status:'UNAVAILABLE'}},true)).toThrow('busy')
})

type Handler=(req:IncomingMessage,body:string,res:ServerResponse)=>void
const servers:ReturnType<typeof createServer>[]=[]
afterEach(()=>{for(const s of servers.splice(0))s.close()})
async function endpoint(handler:Handler) {
  const server=createServer((req,res)=>{let body='';req.on('data',c=>body+=c);req.on('end',()=>handler(req,body,res))})
  servers.push(server)
  await new Promise<void>(resolve=>server.listen(0,'127.0.0.1',resolve))
  return 'http://127.0.0.1:'+(server.address() as {port:number}).port+'/v1beta'
}
const sse=(chunks:object[])=>chunks.map(c=>'data: '+JSON.stringify(c)+'\r\n\r\n').join('')
function gateway(base:string,operation:Permit['operation']='chat',extra:Partial<Connection>={},transient=false) {
  const p={...profile('gemini-3.6-flash',extra),base}
  const permit:Permit={profileId:p.id,base,model:p.model,operation,expires:Date.now()+60000,transient}
  return new ProductionGateway(p,nodeTransport,()=>key,permit)
}
async function collect(events:AsyncIterable<ProviderEvent>) {
  const out:ProviderEvent[]=[]
  for await(const e of events)out.push(e)
  return out
}
const turn=(stream=true)=>request([{role:'system',content:'Card'},{role:'user',content:'Hello'}],{stream})
const chunk=(parts:object[],extra:object={})=>({candidates:[{content:{role:'model',parts},index:0,...extra}],modelVersion:'gemini-3.6-flash'})

test('streams a native reply with the Gemini key header and keeps thinking out of the text',async()=>{
  const seen:{url?:string;headers?:IncomingMessage['headers'];body?:unknown}={}
  const base=await endpoint((req,body,res)=>{
    Object.assign(seen,{url:req.url,headers:req.headers,body:JSON.parse(body)})
    res.writeHead(200,{'content-type':'text/event-stream'})
    res.end(sse([chunk([{text:'Consider the dock.',thought:true}]),chunk([{text:'Mira '}]),
      chunk([{text:'waves.'}],{finishReason:'STOP'}),
      {usageMetadata:{promptTokenCount:50,cachedContentTokenCount:30,candidatesTokenCount:12,thoughtsTokenCount:8,totalTokenCount:70}}]))
  })
  const g=gateway(base,'chat',{},true)
  const events=await collect(g.generate(turn(),new AbortController().signal))
  expect(seen.url).toBe('/v1beta/models/gemini-3.6-flash:streamGenerateContent?alt=sse')
  expect(seen.headers).toMatchObject({'x-goog-api-key':key,'content-type':'application/json'})
  expect(seen.headers).not.toHaveProperty('authorization')
  expect(seen.body).toEqual({systemInstruction:{parts:[{text:'Card'}]},contents:[user('Hello')],generationConfig:{maxOutputTokens:512}})
  expect(events.flatMap(e=>e.type==='textDelta'?[e.text]:[]).join('')).toBe('Mira waves.')
  expect(events.filter(e=>e.type==='reasoningDelta').map(e=>'exposed' in e?e.exposed:undefined)).toEqual(['Consider the dock.'])
  expect(events.find(e=>e.type==='usage')).toMatchObject({usage:{source:'provider',input:50,output:20,reasoning:8,total:70,cacheRead:30}})
  expect(events.slice(-2).map(e=>e.type==='choiceEnd'?e.reason:e.type)).toEqual(['stop','completed'])
  expect(g.delivery).toMatchObject({returnedModel:'gemini-3.6-flash',httpStatus:200})
})

test('non-streaming replies, provider errors, blocked prompts and truncated streams',async()=>{
  let mode='json'
  const base=await endpoint((req,_body,res)=>{
    if(mode==='json'){
      expect(req.url).toBe('/v1beta/models/gemini-3.6-flash:generateContent')
      res.setHeader('content-type','application/json')
      res.end(JSON.stringify({...chunk([{text:'Ahoy.'}],{finishReason:'STOP'}),usageMetadata:{promptTokenCount:4,candidatesTokenCount:2}}));return}
    const fail=(status:number,error:object)=>{res.writeHead(status,{'content-type':'application/json'});res.end(JSON.stringify({error}))}
    if(mode==='busy')return fail(503,{code:503,message:'The model is overloaded.',status:'UNAVAILABLE'})
    const violation=(quotaId:string)=>[{'@type':'type.googleapis.com/google.rpc.QuotaFailure',violations:[{quotaId}]},
      {'@type':'type.googleapis.com/google.rpc.RetryInfo',retryDelay:'30s'}]
    // Gemini words per-minute limits and daily quotas alike; only the violated quota differs.
    if(mode==='quota')return fail(429,{code:429,message:'You exceeded your current quota.',status:'RESOURCE_EXHAUSTED',
      details:violation('GenerateRequestsPerDayPerProjectPerModel-FreeTier')})
    if(mode==='rate')return fail(429,{code:429,message:'You exceeded your current quota.',status:'RESOURCE_EXHAUSTED',
      details:violation('GenerateRequestsPerMinutePerProjectPerModel-FreeTier')})
    if(mode==='late'){res.end(sse([chunk([{text:'Done.'}],{finishReason:'STOP'}),
      {...chunk([{text:'',thoughtSignature:'sig'}],{finishReason:'STOP'}),usageMetadata:{promptTokenCount:4,candidatesTokenCount:2,totalTokenCount:6}}]));return}
    if(mode==='after'){res.end(sse([chunk([{text:'Done.'}],{finishReason:'STOP'}),chunk([{text:' More'}])]));return}
    if(mode==='auth')return fail(403,{code:403,message:'API key not valid.',status:'PERMISSION_DENIED'})
    if(mode==='invalid')return fail(400,{code:400,message:'Invalid JSON payload.',status:'INVALID_ARGUMENT'})
    if(mode==='blocked'){res.end(sse([{promptFeedback:{blockReason:'SAFETY'},usageMetadata:{promptTokenCount:3}}]));return}
    if(mode==='midstream'){res.end(sse([chunk([{text:'Half'}]),{error:{code:503,message:'overloaded',status:'UNAVAILABLE'}}]));return}
    if(mode==='echo'){res.end(sse([chunk([{text:'leak '+key}],{finishReason:'STOP'})]));return}
    res.end(sse([chunk([{text:'Cut'}])]))
  })
  const run=async(stream=true)=>collect(gateway(base).generate(turn(stream),new AbortController().signal))
  const json=await run(false)
  expect(json.flatMap(e=>e.type==='textDelta'?[e.text]:[])).toEqual(['Ahoy.'])
  expect(json.at(-1)?.type).toBe('completed')
  // Metadata repeated after the finish chunk (model version, finish reason, usage) keeps the reply.
  mode='late'
  const late=await run()
  expect(late.flatMap(e=>e.type==='textDelta'?[e.text]:[])).toEqual(['Done.'])
  expect(late.find(e=>e.type==='usage')).toMatchObject({usage:{input:4,output:2,total:6}})
  expect(late.at(-1)?.type).toBe('completed')
  for(const [name,code] of [['busy','busy'],['quota','quota'],['rate','rate-limit'],['auth','permission'],['invalid','invalid-request'],
    ['blocked','empty'],['after','protocol'],['midstream','busy'],['echo','unsafe-response'],['truncated','interrupted']] as const){
    mode=name
    const events=await run()
    expect(events.at(-1),name).toMatchObject({type:'failed',code})
    expect(JSON.stringify(events)).not.toContain(key)
  }
})

test('cancellation stops a native stream',async()=>{
  const base=await endpoint((_req,_body,res)=>{res.write(sse([chunk([{text:'Once'}])]))})
  const abort=new AbortController()
  const events:ProviderEvent[]=[]
  for await(const e of gateway(base).generate(turn(),abort.signal)){
    events.push(e)
    if(e.type==='textDelta')abort.abort()
  }
  expect(events.at(-1)?.type).toBe('cancelled')
})

test('model discovery and connection tests use the native models endpoint',async()=>{
  const seen:string[]=[]
  const base=await endpoint((req,_body,res)=>{
    seen.push(req.url+' '+req.headers['x-goog-api-key']+' '+(req.headers.authorization??'-'))
    res.setHeader('content-type','application/json')
    res.end(JSON.stringify({models:[
      {name:'models/gemini-3.6-flash',displayName:'Gemini 3.6 Flash',inputTokenLimit:1048576,outputTokenLimit:65536,
        supportedGenerationMethods:['generateContent','countTokens'],thinking:true},
      {name:'models/text-embedding-005',supportedGenerationMethods:['embedContent']}],nextPageToken:'next'}))
  })
  expect(await gateway(base,'models',{discovery:true}).discoverModels(new AbortController().signal)).toEqual(['gemini-3.6-flash'])
  expect((await gateway(base,'models',{discovery:true}).discoverInventory(new AbortController().signal)).models)
    .toEqual([expect.objectContaining({id:'gemini-3.6-flash',context:1048576,maxOutput:65536})])
  expect(await gateway(base,'test').testConnection(new AbortController().signal)).toEqual({status:200})
  expect(seen).toEqual(Array(3).fill('/v1beta/models?pageSize=1000 '+key+' -'))
})
