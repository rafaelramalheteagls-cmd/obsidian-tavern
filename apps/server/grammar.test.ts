import {expect,test,vi,beforeEach} from 'vitest'
import {randomUUID} from 'node:crypto'
import {Readable} from 'node:stream'
import {mkdtempSync,writeFileSync} from 'node:fs'
import {join} from 'node:path'
import {request} from 'node:http'
import {ModelLibrary} from './src/models.ts'
import {defaults,modelDefaults,grammarRuns,type GrammarInput,type View} from '@tavern/contracts'
import {MemoryRepository} from '@tavern/database'
import {ProductionGateway,FakeGateway,projectRequest} from '@tavern/provider-gateway'
import { nodeTransport } from '@tavern/provider-gateway/node'
import {GrammarService,parseCorrections} from './src/grammar.ts'
import {Narrative,hash} from './src/index.ts'
import {openLocal} from './src/http.ts'
import {desktopProfiles} from './src/desktop-platform.ts'
import {DesktopDocuments} from './src/desktop-documents.ts'

const io=vi.hoisted(()=>({lookup:vi.fn(),request:vi.fn(),unlock:vi.fn()}))
vi.mock('node:dns/promises',()=>({lookup:io.lookup}))
vi.mock('node:https',()=>({request:io.request}))
vi.mock('./src/vault.ts',()=>({unlock:io.unlock}))
const fixtureText='🙂 **She do not** know Aeltharyn.\r\nThey is here.\n<obs_world>\nSecret fields\n</obs_world>\n{{secret}}\n/roll secret'
const correction={original:'She do not',replacement:'She does not'}
const valid=JSON.stringify({corrections:[correction,{original:'They is',replacement:'They are'}]})
function setup(){
  const root=mkdtempSync(join(process.env.TAVERN_TEST_ROOT!,'grammar-'))
  const profiles=desktopProfiles(root)
  const p={...defaults(randomUUID()),name:'Dedicated',base:'https://writing.example.invalid/v1',model:'fiction',timeoutMs:1000}
  const rp={...p,id:randomUUID(),name:'Tavern',auth:'keyless' as const}
  profiles.save(p);profiles.save(rp);profiles.select(rp.id)
  const file=join(root,profiles.catalog().profiles[0]!.credentialRef+'.dpapi')
  writeFileSync(file,'fixture')
  const repo=new MemoryRepository()
  const app=new Narrative(repo,Date.now)
  const branch=app.createSession('fixture',{key:'initial',title:'Private story'})
  const guard=app.view(branch).guard
  const session=repo.read().sessions[repo.read().branches[branch]!.story]!
  const input:GrammarInput={operation:'writing-grammar',guard,session:session.id,configuration:session.configuration,
    locale:'en-US',billing:'free',profileId:p.id,text:fixtureText,dictionary:['Aeltharyn']}
  const actor={owner:'paired',expires:Date.now()+500000}
  let now=Date.now()
  const service=new GrammarService(root,profiles,repo,new FakeGateway(),()=>false,undefined,[],()=>now)
  const review=()=>({input,key:service.review(actor,input).key,consent:'confirmed-free'})
  const confirm=(raw:unknown,who=actor)=>service.confirm(who,raw,new AbortController().signal)
  return {root,repo,profiles,p,rp,file,app,input,actor,review,confirm,service,expire(){now+=120001}}
}
const secret='synthetic-'+randomUUID()
function simulate(content:string,finish:string|null='stop',status=200){
  io.request.mockImplementation((opts,reply)=>({
    body:'',once(){},on(_event:string,fail:()=>void){opts.signal.addEventListener('abort',()=>fail(),{once:true})},
    end(body:string){
      this.body=body
      if(content==='hold')return
      const response={choices:[{index:0,finish_reason:finish,message:{content,reasoning_content:secret}}],
        usage:{prompt_tokens:112,completion_tokens:57,total_tokens:169}}
      reply(Object.assign(Readable.from([Buffer.from(JSON.stringify(response))]),{statusCode:status,headers:{}}))
    }
  }))
}
beforeEach(()=>{
  vi.resetAllMocks()
  io.lookup.mockResolvedValue([{address:'8.8.8.8'}])
  io.unlock.mockReturnValue(secret)
  simulate(valid)
})

test('resolves exact whole phrases across Unicode and rejects the entire unsafe response',()=>{
  const {input}=setup()
  expect(grammarRuns(input).map(x=>x.original)).toEqual(['She do not','know','They is here'])
  expect(grammarRuns({...input,text:"Aeltharyn’s bell Aeltharyn-blue"}).map(x=>x.original)).toEqual(['bell'])
  const edits=parseCorrections(input,valid)
  expect(edits[0]?.start).toBe(5)
  for(const edit of ['She','Secret fields','Aeltharyn','She do not** know','hey','🙂','e','code','secret','hidden','visit','é','سلام','\ud800']){
    const text=input.text+'\n`code`\n[hidden](https://example.invalid)\nhttps://visit.invalid\ne\u0301 سلام'
    expect(()=>parseCorrections({...input,text},JSON.stringify({corrections:[correction,{original:edit,replacement:'test'}]}))).toThrow()
  }
  for(const replacement of ['<script>','{{macro}}','Aeltharyn','a\nb','/cmd','x'.repeat(121),'a '.repeat(13),'She do not']){
    expect(()=>parseCorrections(input,JSON.stringify({corrections:[{...correction,replacement}]}))).toThrow()
  }
  for(const body of ['{','null','{"corrections":[],"corrections":[]}','{"corrections":[],"other":1}',
    JSON.stringify({corrections:[{...correction,start:0}]}),JSON.stringify({corrections:Array(17).fill(correction)}),' '.repeat(16385)+valid]){
    expect(()=>parseCorrections(input,body)).toThrow()
  }
  expect(()=>parseCorrections({...input,text:input.text+' She do not'},valid)).toThrow()
  expect(()=>parseCorrections({...input,text:input.text.padEnd(8000)},valid)).toThrow()
})

test('no narrative or grammar permit can cross operations, change the body or replay',async()=>{
  const {p}=setup()
  const request={mode:'normal' as const,id:'a',stream:false,output:64,model:p.model,reasoning:'disabled' as const,
    messages:[{role:'user' as const,content:'test'}]}
  const permit={operation:'writing-grammar' as const,model:p.model,profileId:p.id,base:p.base,
    expires:Date.now()+60000,bodyHash:hash(projectRequest(p,request))}
  const signal=new AbortController().signal
  const gateway=new ProductionGateway(p,nodeTransport,io.unlock,permit)
  const chat=new ProductionGateway(p,nodeTransport,io.unlock,{...permit,operation:'chat'})
  const translation=new ProductionGateway(p,nodeTransport,io.unlock,{...permit,operation:'writing-translation'})
  for(const events of [gateway.generate(request,signal),chat.grammar(request,signal),
    translation.grammar(request,signal,'writing-natural'),translation.grammar(request,signal),
    gateway.grammar({...request,output:32},signal),gateway.grammar(request,signal)]){
    let last
    for await(const event of events)last=event
    expect(last).toMatchObject({type:'failed',code:'authorization-required'})
  }
  expect(io.lookup).not.toHaveBeenCalled()
  expect(io.unlock).not.toHaveBeenCalled()
})

test('checks actor, operation, binding, consent, expiry, draft, configuration and caps before dispatch',async()=>{
  const f=setup()
  const {service,actor,input,p,review,confirm}=f
  const first=review()
  await expect(confirm(first,{...actor,owner:'other'})).rejects.toThrow()
  await expect(confirm(first,{...actor})).rejects.toThrow()
  for(const extra of [{operation:'normal'},{messages:[]},{base:p.base},{model:p.model},{text:'x'.repeat(8001)}])
    expect(()=>service.review(actor,{...input,...extra})).toThrow()
  await expect(confirm({...first,consent:'approve-charges'})).rejects.toThrow()
  for(const change of [{billing:'paid'},{profileId:f.rp.id},{text:'new'},{configuration:'other'},{locale:'pt-BR'},{dictionary:[]}]){
    await expect(confirm({...review(),input:{...input,...change}})).rejects.toThrow()
  }
  const old=review();f.expire()
  await expect(confirm(old)).rejects.toThrow()
  const changed=review();writeFileSync(f.file,'rotated')
  await expect(confirm(changed)).rejects.toThrow('stale')
  const prior=review();f.profiles.save({...p,model:'updated'})
  await expect(confirm(prior)).rejects.toThrow('stale')
  f.profiles.save({...p,inputCeiling:10})
  expect(review).toThrow('context-overflow')
  f.profiles.save({...p,contextLimit:700})
  expect(review).toThrow('context-overflow')
  f.profiles.save({...p,contextLimit:30000,maxOutput:5000})
  expect(service.review(actor,input).output).toBe(1024)
  const branch=review()
  f.app.execute('fixture',{op:'begin',guard:input.guard,mode:'normal',text:'new turn',key:'next'})
  await expect(confirm(branch)).rejects.toThrow()
  expect(io.lookup).not.toHaveBeenCalled()
})

test('advanced reviews bind exact language and mode, and send only projected prose once',async()=>{
  const f=setup()
  const input={...f.input,operation:'writing-translation',sourceLanguage:'pt-BR',targetLanguage:'en',
    text:'Aeltharyn chegou cedo!\r\n{{private macro}}\r\nOutra pessoa saiu.'}
  const confirm=(changes:object={})=>{
    const review=f.service.review(f.actor,input)
    return f.confirm({input:{...input,...changes},key:review.key,consent:'confirmed-free'})
  }
  for(const changes of [{sourceLanguage:'en',targetLanguage:'pt-BR'},{targetLanguage:'pt-BR'},
    {operation:'writing-natural',sourceLanguage:undefined,targetLanguage:undefined}]){
    await expect(confirm(changes)).rejects.toThrow()
  }
  expect(io.request).not.toHaveBeenCalled()
  const review=f.service.review(f.actor,input)
  expect(JSON.parse(review.payload)).toEqual({sourceLanguage:'pt-BR',targetLanguage:'en',blocks:[
    {id:1,text:'[[TAVERN_1]] chegou cedo!'},{id:2,text:'Outra pessoa saiu.'}
  ]})
  const proposal={block:1,original:'[[TAVERN_1]] chegou cedo!',replacement:'[[TAVERN_1]] arrived early!'}
  simulate(JSON.stringify({proposals:[proposal]}))
  const request={input,key:review.key,consent:'confirmed-free'}
  const state=f.repo.read()
  await expect(f.confirm(request)).resolves.toMatchObject({proposals:[proposal],requests:1})
  await expect(f.confirm(request)).rejects.toThrow('authorization-required')
  expect(io.request).toHaveBeenCalledTimes(1)
  const transmitted=io.request.mock.results[0]!.value.body
  expect(transmitted).toBe(review.requestBody)
  const wire=JSON.parse(transmitted)
  expect(wire.messages[1].content).toBe(review.payload)
  expect(JSON.stringify(wire)).not.toMatch(/Aeltharyn|private macro|Private story/)
  expect(f.repo.read()).toEqual(state)
  expect(f.profiles.catalog().selected).toBe(f.rp.id)
})

test('parses mode-specific output and rejects malformed learning, block markers and partial output',async()=>{
  const f=setup()
  const correction={block:1,original:'They is',replacement:'They are'}
  const prose={...f.input,text:'They is here, Aeltharyn.'}
  const learning={...prose,operation:'writing-learning',explanationLanguage:'pt-BR'}
  const natural={...prose,operation:'writing-natural'}
  const contextual={...prose,operation:'writing-context-grammar'}
  const labeled={...correction,explanation:'O sujeito está no plural.'}
  const proposal={block:1,original:'They is here, [[TAVERN_1]].',replacement:'They are already here, [[TAVERN_1]].'}
  for(const [input,body,expected,finish] of [
    [learning,{corrections:[labeled]},{proposals:[labeled]},'stop'],
    [learning,{corrections:[correction]},{error:'invalid-response'},'stop'],
    [learning,{corrections:[{...labeled,explanation:'<script>bad</script>'}]},{error:'invalid-response'},'stop'],
    [contextual,{corrections:[labeled]},{error:'invalid-response'},'stop'],
    [contextual,{corrections:[correction]},{proposals:[correction]},'stop'],
    [natural,{proposals:[proposal]},{proposals:[proposal]},'stop'],
    [natural,{proposals:[{...proposal,replacement:'They are already here.'}]},{error:'invalid-response'},'stop'],
    [natural,{proposals:[proposal]},{error:'context-overflow'},'length']
  ] as const){
    simulate(JSON.stringify(body),finish)
    const review=f.service.review(f.actor,input)
    await expect(f.confirm({input,key:review.key,consent:'confirmed-free'})).resolves.toMatchObject(expected)
  }
  expect(io.request).toHaveBeenCalledTimes(8)
})
test.each(['owner-validation.json','owner-validation.lock','first-nim-attempt.lock','second-nim-streaming.lock'])(
  'refuses restricted roots even if %s appears after review',async file=>{
    const f=setup(),approval=f.review()
    writeFileSync(join(f.root,file),'reserved')
    await expect(f.confirm(approval)).rejects.toThrow('forbidden')
    expect(f.review).toThrow('forbidden')
    expect(io.lookup).not.toHaveBeenCalled()
  })
test('revalidates the encrypted record after DNS before opening the socket',async()=>{
  const f=setup()
  io.lookup.mockImplementation(async()=>{writeFileSync(f.file,'changed');return [{address:'8.8.8.8'}]})
  expect(await f.confirm(f.review())).toHaveProperty('error')
  expect(io.request).not.toHaveBeenCalled()
})
test.each([
  ['invalid','{','stop',200],['partial',valid,null,200],['length',valid,'length',200],
  ['unknown',valid,'other',200],['reasoning only','','stop',200],['provider',valid,'stop',500],['timeout','hold','stop',200]
] as const)('fails closed on %s, spends one reservation and releases the gate',async(_,text,finish,status)=>{
  const f=setup()
  simulate(text,finish,status)
  const ticket=f.review()
  const result=await f.confirm(ticket)
  expect(result).toMatchObject({requests:1,error:expect.any(String)})
  expect(result).not.toHaveProperty('edits')
  expect(JSON.stringify(result)).not.toContain(secret)
  await expect(f.confirm(ticket)).rejects.toThrow()
  expect(f.service.busy).toBe(false)
  expect(io.request).toHaveBeenCalledTimes(1)
})

async function paired(){
  const f=setup()
  const host=await openLocal(f.repo,undefined,false,f.root)
  const headers:Record<string,string>={origin:host.origin,'content-type':'application/json'}
  const api=(path:string,body?:unknown,extra:Record<string,string>={},signal?:AbortSignal)=>
    fetch(host.origin+'/api/'+path,{headers:{...headers,...extra},...(signal?{signal}:{}),
      ...(body===undefined?{}:{method:'POST',body:JSON.stringify(body)})})
  headers.cookie=(await api('pair',{code:host.link.split('=')[1]})).headers.get('set-cookie')!.split(';')[0]!
  headers['x-csrf']=(await (await api('session')).json()).csrf
  const grammar=(route:string,body:unknown,extra?:Record<string,string>,signal?:AbortSignal)=>api('writing/grammar/'+route,body,extra,signal)
  const review=async()=>{
    const res=await grammar('review',f.input)
    expect(res.ok).toBe(true)
    const {key}=await res.json()
    return {key,input:f.input,consent:'confirmed-free'}
  }
  return {...f,host,api,grammar,review,headers}
}
test('paired grammar uses only the reviewed dedicated profile and leaves RP access and story intact',async()=>{
  const {input,repo,host,api,grammar,review,rp,profiles}=await paired()
  try{
    const memory=await (await api('sessions/manual-memory',{guard:input.guard,session:input.session,
      expectedConfiguration:input.configuration,text:'MEMORY-EXCLUDED-FROM-WRITING-23',enabled:true})).json()
    input.configuration=memory.configuration.id
    for(const header of [{cookie:''},{origin:'https://wrong.invalid'},{'x-csrf':'bad'}] as Record<string,string>[]){
      expect((await grammar('review',input,header)).ok).toBe(false)
    }
    const access=await (await api('access',{profile:rp,provisioned:false,consent:'confirmed-free',
      settings:{operations:['normal'],billing:'free',tokens:10000,requests:2,minutes:10,remember:false}})).json()
    expect(access.remaining).toBe(2)
    expect((await grammar('confirm',{version:access.version,input})).ok).toBe(false)
    const before=repo.read(),approved=await review()
    expect(io.request).not.toHaveBeenCalled()
    expect((await api('live/send',approved)).ok).toBe(false)
    const ticket=await review()
    const result=await (await grammar('confirm',ticket)).json()
    expect(result).toMatchObject({requests:1,usage:{input:112,output:57,total:169},edits:[correction,{original:'They is'}]})
    expect(JSON.stringify(result)).not.toContain(secret)
    expect((await grammar('confirm',ticket)).ok).toBe(false)
    expect(await (await api('access')).json()).toEqual(access)
    expect(profiles.catalog().selected).toBe(rp.id)
    expect(repo.read()).toEqual(before)
    expect(io.request).toHaveBeenCalledTimes(1)
    expect(io.request.mock.calls[0]![0]).toMatchObject({servername:'writing.example.invalid',path:'/v1/chat/completions',rejectUnauthorized:true})
    const wire=JSON.parse(io.request.mock.results[0]!.value.body)
    expect(JSON.stringify(wire)).not.toContain('MEMORY-EXCLUDED-FROM-WRITING-23')
    expect(wire).toEqual({model:'fiction',max_tokens:512,stream:false,messages:[
      {role:'system',content:expect.stringMatching(/^Tavern grammar v1/)},
      {role:'user',content:JSON.stringify({locale:'en-US',fragments:['She do not','know','They is here']})}]})
    const cancel=await review()
    await grammar('cancel',{key:cancel.key,operation:input.operation})
    expect((await grammar('confirm',cancel)).ok).toBe(false)
    const paid={...input,billing:'paid',profileId:rp.id}
    const {key}=await (await grammar('review',paid)).json()
    expect((await (await grammar('confirm',{key,input:paid,consent:'approve-charges'})).json()).requests).toBe(1)
    expect(io.request).toHaveBeenCalledTimes(2)
    expect(await (await api('access')).json()).toEqual(access)
  }finally{await host.close()}
})

test('RP reviews block grammar without losing authorization and grammar cannot cancel RP',async()=>{
  const {api,grammar,host,input,rp}=await paired()
  try{
    const command={guard:input.guard,mode:'normal',key:randomUUID(),text:'Ordinary draft'}
    const {key,revision}=await (await api('live/review',{profileId:rp.id,command})).json()
    expect(key).toBe(command.key)
    expect((await grammar('review',input)).ok).toBe(false)
    await grammar('cancel',{operation:input.operation,key})
    expect((await grammar('review',input)).ok).toBe(false)
    await api('live/dismiss',{key,revision})
    expect((await grammar('review',input)).ok).toBe(true)
    expect(io.request).not.toHaveBeenCalled()
  }finally{await host.close()}
})
test.each(['cancel','disconnect','shutdown'])('paired busy gate and %s abort only the active grammar operation',async scenario=>{
  const {review,host,grammar,api,input}=await paired()
  try{
    simulate('hold')
    const ticket=await review()
    const controller=new AbortController()
    const pending=grammar('confirm',ticket,{},controller.signal).then(r=>r.json()).catch(()=>null)
    await vi.waitFor(()=>expect(io.request).toHaveBeenCalledTimes(1))
    const signal=io.request.mock.calls[0]![0].signal as AbortSignal
    expect((await grammar('confirm',ticket)).ok).toBe(false)
    expect((await grammar('review',input)).ok).toBe(false)
    expect((await (await api('generate',{guard:input.guard,key:randomUUID(),mode:'normal',text:'test'})).json()).code).toBe('session-busy')
    await api('cancel',{attempt:ticket.key})
    await grammar('cancel',{operation:input.operation,key:randomUUID()})
    expect(signal.aborted).toBe(false)
    if(scenario==='disconnect')controller.abort()
    else if(scenario==='shutdown')await host.close()
    else await grammar('cancel',{operation:input.operation,key:ticket.key})
    await vi.waitFor(()=>expect(signal.aborted).toBe(true))
    const result=await pending
    if(scenario==='cancel')expect(result.error).toBe('cancelled')
    if(scenario!=='shutdown')expect((await grammar('review',input)).ok).toBe(true)
    expect(io.request).toHaveBeenCalledTimes(1)
  }finally{await host.close()}
})

test('wrong Host, expired or renewed sessions cannot consume an auxiliary approval',async()=>{
  const {headers,host,input,review,api,grammar}=await paired()
  try{
    const status=await new Promise<number|undefined>((resolve,reject)=>{
      const req=request(host.origin+'/api/writing/grammar/review',{method:'POST',headers:{...headers,host:'other.invalid'}},res=>{
        res.resume()
        resolve(res.statusCode)
      })
      req.once('error',reject)
      req.end(JSON.stringify(input))
    })
    expect(status).toBe(403)
    const previous=await review()
    const renewed=await api('renew',{})
    headers.cookie=renewed.headers.get('set-cookie')!.split(';')[0]!
    headers['x-csrf']=(await renewed.json()).csrf
    expect((await grammar('confirm',previous)).ok).toBe(false)
    expect(io.lookup).not.toHaveBeenCalled()
  }finally{await host.close()}
})

test('connection model ceilings and separate reasoning count against the one-shot budget',()=>{
  const f=setup()
  const models=new ModelLibrary(new DesktopDocuments(f.root),f.app)
  const service=new GrammarService(f.root,f.profiles,f.repo,new FakeGateway(),()=>false,models)
  function bind(reasoningReserve:number){
    const model=models.save({id:randomUUID(),expected:null,fields:{...modelDefaults(),name:'Quill',model:f.p.model,
      maxOutput:256,reasoning:'available',reasoningAccounting:'separate',reasoningReserve}})
    f.profiles.save({...f.p,modelProfile:{id:model.id,revision:model.revision}})
  }
  bind(900)
  const approval=service.review(f.actor,f.input)
  expect(approval).toMatchObject({output:256,reasoning:900,reserved:approval.input+256+900})
  bind(3700)
  expect(()=>service.review(f.actor,f.input)).toThrow('context-overflow')
  expect(io.lookup).not.toHaveBeenCalled()
})
test('ongoing narrative and unresolved candidates block review, scoped abort checks the paired owner',async()=>{
  const f=setup()
  simulate('hold')
  const ticket=f.review(),cancel={key:ticket.key,operation:f.input.operation}
  const pending=f.confirm(ticket)
  await vi.waitFor(()=>expect(io.request).toHaveBeenCalledTimes(1))
  f.service.cancel({...f.actor,owner:'other'},cancel)
  expect(io.request.mock.calls[0]![0].signal.aborted).toBe(false)
  f.service.cancel(f.actor,cancel)
  expect(await pending).toMatchObject({error:'cancelled',requests:1})
  const id=f.app.execute('fixture',{op:'begin',guard:f.input.guard,mode:'normal',text:'New turn',key:'turn'})
  f.input.guard=f.app.view(f.input.guard.branch).guard
  expect(f.review).toThrow('session-busy')
  f.app.finish('fixture',id,'Synthetic reply','stop')
  f.input.guard=f.app.view(f.input.guard.branch).guard
  expect(f.review).toThrow('session-busy')
})
