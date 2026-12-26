import type {ExperimentalDecision} from '@tavern/contracts'
import {LocalDisplay} from './src/local-display.ts'
import {DisplayPermissions} from './src/display-permissions.ts'
import type {DocumentStore} from './src/platform.ts'
import {engineFixture} from '../../test/fixtures/engine-reference.ts'
import {beforeAll,expect,test,vi} from 'vitest'
import {MemoryRepository} from '@tavern/database'
import {move} from '@tavern/core'
import {Narrative} from './src/index.ts'
import {EngineManager} from './src/engine.ts'
import {openLocal} from './src/http.ts'
import {RegexConsent} from './src/regex-consent.ts'
import * as service from './src/regex-service.ts'
import {nodeRegexSandbox} from './src/regex-sandbox.ts'

// Real worker processes: start one outside the display deadline so a cold runner
// cannot turn the first display into a timeout fallback.
beforeAll(async()=>{expect(await service.warmRegexWorker(30_000,nodeRegexSandbox)).toBe(true)},60_000)

function setup(){
  const repo=new MemoryRepository(),engine=new EngineManager(repo,Date.now,nodeRegexSandbox),app=new Narrative(repo,()=>42)
  const initial=engine.create({name:'Harbor'})
  const create={name:'Light',pattern:'lamp',replacement:'star',flags:'gu',enabled:true,min:null,max:3,placement:[2],edit:false}
  const {base}=engine.saveRegex({base:initial.base,remove:[],rows:[{create}]})
  const bind=(target:string,pin:typeof base|null)=>engine.bind({kind:'session',target,
    expected:app.view(target).configuration!.id,binding:pin&&{...pin,order:engine.read(pin).draft.orders[0]!.id,strategy:'native'}})
  const branch=app.createSession('owner',{key:'first',title:'Harbor'})
  bind(branch,base)
  const consent=new RegexConsent(repo)
  const inspect=(id=branch)=>consent.request({action:'inspect',branch:id})
  const change=(view:ReturnType<typeof inspect>,action='grant')=>consent.request({action,scope:view.scope,expected:view.version})
  return {repo,app,engine,base,bind,branch,inspect,change,consent}
}

test('dormant display consent never runs rules, changes plans, pins or canonical state, or survives pairing',()=>{
  const {repo,engine,base,branch,inspect,change}=setup()
  const preview=()=>engine.preview({base,order:'default',strategy:'native',mode:'normal',group:false})
  const before=[repo.read(),repo.readPresets(),preview()]
  const run=vi.spyOn(service,'runDisplay')
  try{
    const off=inspect()
    expect(off).toMatchObject({dormant:true,granted:false,scope:{...base,session:branch,profile:'regex-display-v1'}})
    const on=change(off)
    expect(on.granted).toBe(true)
    expect(inspect()).toEqual(on)
    expect(new RegexConsent(repo).request({action:'inspect',branch}).granted).toBe(false)
    const revoked=change(on,'revoke')
    expect(revoked.granted).toBe(false)
    expect(()=>change(off)).toThrow('stale')
    expect(()=>change(on)).toThrow('stale')
    expect(change(revoked).version).not.toBe(on.version)
    expect([repo.read(),repo.readPresets(),preview()]).toEqual(before)
    expect(run).not.toHaveBeenCalled()
  }finally{run.mockRestore()}
})

test('rejects foreign scopes, privileges and stale guards and never inherits on forks or other sessions',()=>{
  const {repo,app,base,branch,bind,inspect,change,consent}=setup()
  const on=change(inspect()),scope=on.scope!,guard=scope.guard
  const other=app.createSession('owner',{key:'second',title:'Harbor'})
  expect(inspect(other).scope).toBeNull()
  bind(other,base)
  const fork=app.execute('owner',{op:'fork',key:'fork',guard,target:guard.head})
  for(const id of [other,fork]){
    const fresh=inspect(id)
    expect(fresh.granted).toBe(false)
    expect(()=>consent.request({action:'grant',expected:on.version,scope:fresh.scope})).toThrow('stale')
  }
  for(const patch of [{session:other},{configuration:'foreign'},{preset:'foreign'},{revision:'foreign'},
    {guard:{...guard,head:'foreign'}},{guard:{...guard,epoch:1}},{profile:'synthetic-display-v2'},{prompt:true}]){
    expect(()=>consent.request({action:'grant',scope:{...scope,...patch},expected:on.version})).toThrow()
  }
  expect(inspect()).toEqual(on)
  repo.write(state=>move(state,guard,guard.head))
  expect(()=>change(on)).toThrow('stale')
  expect(inspect().granted).toBe(false)
})

test('repinning, saving and importing cannot transfer a grant or move a historical pin',()=>{
  const {engine,base,branch,bind,inspect,change}=setup()
  const first=change(inspect())
  bind(branch,null)
  bind(branch,base)
  expect(()=>change(first)).toThrow('stale')
  expect(inspect().granted).toBe(false)
  const on=change(inspect()),pins=engine.bindings()
  const next=engine.saveRegex({base,rows:[],remove:engine.inspectRegex(base).rules.map(rule=>rule.id)})
  expect(()=>change(on)).toThrow('stale')
  expect(inspect()).toMatchObject({scope:null,granted:false})
  expect(engine.bindings()).toEqual(pins)
  bind(branch,next.base)
  expect(inspect().granted).toBe(false)
  change(inspect())
  const {ticket}=engine.stage('owner',engineFixture)
  const imported=engine.confirm('owner',{ticket,name:'Imported'})
  expect(inspect().granted).toBe(true)
  bind(branch,imported.base)
  expect(inspect().granted).toBe(false)
})

test('paired loopback protects consent, rejects ambiguous bodies and serializes competing updates',async()=>{
  const {repo,branch,app}=setup()
  const host=await openLocal(repo,undefined,false)
  try{
    const headers:Record<string,string>={origin:host.origin,'content-type':'application/json'}
    const post=(body:unknown,path='engine/regex/consent')=>fetch(host.origin+'/api/'+path,
      {method:'POST',headers,body:typeof body==='string'?body:JSON.stringify(body)})
    const local='engine/regex/display'
    const query={action:'inspect',branch}
    expect((await post(query)).status).toBe(401)
    expect((await post(query,local)).status).toBe(401)
    const pair=await post({code:host.link.split('=')[1]},'pair')
    headers.cookie=pair.headers.get('set-cookie')!.split(';')[0]!
    expect((await post(query)).status).toBe(403)
    expect((await post(query,local)).status).toBe(403)
    headers['x-csrf']=(await (await fetch(host.origin+'/api/session',{headers})).json()).csrf
    const off=await (await post(query)).json()
    const grant={action:'grant',scope:off.scope,expected:off.version}
    const csrf=headers['x-csrf']!
    headers['x-csrf']='wrong'
    expect((await post(grant)).status).toBe(403)
    headers['x-csrf']=csrf
    expect((await post('{"action":"revoke",'+JSON.stringify(grant).slice(1))).status).toBe(400)
    const responses=await Promise.all([post(grant),post(grant)])
    expect(responses.map(r=>r.status).sort()).toEqual([200,409])
    const on=await (await post(query)).json()
    expect(on.granted).toBe(true)
    expect((await (await post({...grant,action:'revoke',expected:on.version})).json()).granted).toBe(false)
    expect((await post(grant)).status).toBe(409)
    const fresh=await (await post(query)).json()
    expect((await post({...grant,expected:fresh.version})).status).toBe(200)
    const d=await (await post(query,local)).json()
    expect((await post({action:'grant',guard:app.view(branch).guard,scope:d.scope,expected:d.version},local)).status).toBe(200)
    const renewed=await post({},'renew')
    expect((await post(query)).status).toBe(401)
    headers.cookie=renewed.headers.get('set-cookie')!.split(';')[0]!
    headers['x-csrf']=(await renewed.json()).csrf
    expect((await (await post(query,local)).json()).granted).toBe(false)
    expect((await (await post(query)).json()).granted).toBe(false)
  }finally{await host.close()}
})

function experiment(){
  const fixture=setup()
  const {repo,app,branch,consent}=fixture
  const display=new LocalDisplay(repo,consent,nodeRegexSandbox)
  const request=(body:unknown)=>display.request(body,new AbortController().signal,()=>true)
  const inspect=()=>request({action:'inspect',branch}) as Promise<ExperimentalDecision>
  const change=(d:ExperimentalDecision,action='grant')=>request({action,scope:d.scope,expected:d.version,...(action==='grant'?{guard:app.view(branch).guard}:{})}) as Promise<ExperimentalDecision>
  const run=(d:ExperimentalDecision,guard=app.view(branch).guard,message=guard.head)=>
    request({action:'display',scope:d.scope,expected:d.version,guard,message})
  function append(key:string){
    const attempt=app.execute('owner',{op:'begin',key,guard:app.view(branch).guard,mode:'normal',text:'light'})
    app.finish('owner',attempt,'lamp','stop')
    app.execute('owner',{op:'accept',key:key+'-accept',attempt})
    return app.view(branch).guard
  }
  return {...fixture,display,request,localInspect:inspect,localChange:change,run,append}
}

test('automatic v3 binds canonical complete history, retains consent on append and rejects stale paths and pin drift',async()=>{
  const {app,repo,inspect,change,localInspect,localChange,run,append,engine,base,request,branch}=experiment()
  const dormant=change(inspect())
  const off=await localInspect()
  expect(off).toMatchObject({granted:false,scope:{profile:'regex-display-auto-v3'}})
  await expect(run(off)).rejects.toThrow('stale')
  await expect(request({action:'display',scope:dormant.scope,expected:dormant.version,guard:app.view(branch).guard,
    message:app.view(branch).guard.head})).rejects.toThrow()
  const on=await localChange(off)
  const first=append('one')
  expect(await localInspect()).toEqual(on)
  const preview=()=>engine.preview({base,order:'default',strategy:'native',mode:'normal',group:false})
  const before=[repo.read(),repo.readPresets(),preview()]
  expect(await run(on)).toEqual({status:'ok',text:'star'})
  expect([repo.read(),repo.readPresets(),preview()]).toEqual(before)
  await expect(run(on,first,'foreign')).rejects.toThrow('stale')
  await expect(request({action:'display',guard:first,scope:on.scope,message:first.head,expected:on.version,input:'lamp'})).rejects.toThrow()
  const second=append('two')
  await expect(run(on,first)).rejects.toThrow('stale')
  expect(await run(on,second,first.head)).toEqual({status:'ok',text:'star'})
  const third=append('three')
  expect(await run(on,third,first.head)).toEqual({status:'original'})
  const fork=app.execute('owner',{op:'fork',key:'split',guard:third,target:first.head})
  expect(await request({action:'inspect',branch:fork})).toMatchObject({granted:false})
  await expect(run(on,app.view(fork).guard)).rejects.toThrow('stale')
  app.execute('owner',{op:'rollback',key:'back',guard:third,target:first.head})
  expect((await localInspect()).granted).toBe(false)
  await expect(run(on,app.view(branch).guard,second.head)).rejects.toThrow('stale')
  const fresh=await localChange(await localInspect())
  engine.saveRegex({base,rows:[],remove:engine.inspectRegex(base).rules.map(rule=>rule.id)})
  await expect(run(fresh)).rejects.toThrow('stale')
  // The chat keeps its revision; the decision for it does not survive the edit.
  expect(await localInspect()).toMatchObject({granted:false,scope:{revision:base.revision}})
})

test('manual grants, delayed writes and pre-append grant requests cannot authorize automatic work',async()=>{
  const {app,branch,localInspect,localChange,request,append,run}=experiment()
  const off=await localInspect()
  const grant={action:'grant',guard:app.view(branch).guard,scope:off.scope,expected:off.version}
  await expect(request({...grant,scope:{...off.scope,profile:'regex-display-local-v2'}})).rejects.toThrow()
  append('advance')
  await expect(request(grant)).rejects.toThrow('stale')
  const revoked=await localChange(off,'revoke')
  await expect(localChange(off)).rejects.toThrow('stale')
  const first=await localChange(revoked)
  const latest=await localChange(await localChange(first,'revoke'))
  await expect(localChange(first,'revoke')).rejects.toThrow('stale')
  await expect(run(first)).rejects.toThrow('stale')
  expect(await localInspect()).toEqual(latest)
})

test('expiry during execution withdraws even a completed result',async()=>{
  const {display,localInspect,localChange,append}=experiment()
  const guard=append('expiry')
  const {scope,version}=await localChange(await localInspect())
  let paired=true
  const worker=vi.spyOn(service,'runDisplay').mockImplementationOnce(async()=>{
    paired=false
    display.check()
    return {status:'ok',text:'late',trace:[]}
  })
  try{
    await expect(display.request({action:'display',scope,expected:version,guard,message:guard.head},
      new AbortController().signal,()=>paired)).rejects.toThrow('stale')
    expect(worker.mock.calls[0]![0].signal!.aborted).toBe(true)
  }finally{worker.mockRestore()}
})

test('revocation and epoch drift abort work and discard even successful late replies',async()=>{
  const {localInspect,localChange,run,append,display}=experiment()
  append('initial')
  let decision=await localChange(await localInspect())
  const worker=vi.spyOn(service,'runDisplay')
  try{
    for(const event of ['revoke','append']){
      let resolve!:(value:service.DisplayResult)=>void
      worker.mockReturnValueOnce(new Promise(done=>{resolve=done}))
      const result=run(decision)
      const signal=worker.mock.calls.at(-1)![0].signal!
      expect(signal.aborted).toBe(false)
      if(event==='revoke')decision=await localChange(await localChange(decision,'revoke'))
      else{append('next');display.check()}
      expect(signal.aborted).toBe(true)
      resolve({status:'ok',text:'late',trace:[]})
      await expect(result).rejects.toThrow('stale')
    }
    worker.mockResolvedValueOnce({status:'queue-full',text:'partial',trace:[]})
    expect(await run(decision)).toEqual({status:'original'})
  }finally{worker.mockRestore()}
})

test('rejects unselected alternatives, accepted partials and stale configuration decisions',async()=>{
  const {repo,branch,append,run,localChange,localInspect,bind,base,request}=experiment()
  const app=new Narrative(repo,()=>43,true)
  const first=append('first-message')
  const original=await localChange(await localInspect())
  const attempt=app.execute('owner',{op:'begin',mode:'alternative',guard:first,key:'alt',text:''})
  app.finish('owner',attempt,'lamp','length')
  app.execute('owner',{op:'acceptPartial',key:'accept-short',attempt})
  const partial=app.view(branch).guard
  await expect(run(original,partial)).rejects.toThrow('stale')
  const next=await localChange(await localInspect())
  await expect(run(next,partial,first.head)).rejects.toThrow('stale')
  await expect(run(next,partial)).rejects.toThrow('invalid-request')
  app.execute('owner',{op:'select',guard:partial,key:'select',target:first.head})
  await expect(request({action:'inspect',branch,guard:first})).rejects.toThrow('stale')
  expect((await localInspect()).granted).toBe(false)
  const selected=await localChange(await localInspect())
  bind(branch,null)
  bind(branch,base)
  await expect(run(selected)).rejects.toThrow('stale')
  expect((await localInspect()).granted).toBe(false)
})

test('a preset allowed always covers its other chats, later revisions and a new pairing until revoked',async()=>{
  const {repo,app,engine,base,bind,branch,append,localInspect,localChange}=experiment()
  const files=new Map<string,string>()
  const documents:DocumentStore={read:name=>files.get(name)??null,write:(name,text)=>{files.set(name,text)},
    create:(name,text)=>{files.set(name,text)},exists:name=>files.has(name),remove:name=>{files.delete(name)}}
  const permissions=new DisplayPermissions(documents)
  const start=(allowed=new DisplayPermissions(documents))=>{
    const display=new LocalDisplay(repo,new RegexConsent(repo),nodeRegexSandbox,allowed)
    return (body:unknown)=>display.request(body,new AbortController().signal,()=>true) as Promise<ExperimentalDecision>
  }
  const first=start(permissions),second=start(permissions)
  const other=app.createSession('owner',{key:'other',title:'Harbor'})
  bind(other,base)
  const inspect=(ask:typeof first,id=branch)=>ask({action:'inspect',branch:id})
  const off=await inspect(first)
  expect((await inspect(second,other)).granted).toBe(false)
  const on=await first({action:'grant',scope:off.scope,expected:off.version,guard:app.view(branch).guard,lasting:true})
  expect(on).toMatchObject({granted:true,lasting:true})
  // Only ids are kept, and the library itself does not carry the decision.
  expect(JSON.parse([...files.values()][0]!)).toEqual({version:1,presets:[base.preset],cards:[]})
  expect(await inspect(second,other)).toMatchObject({granted:true,lasting:true})
  const guard=append('one')
  expect(await first({action:'display',scope:on.scope,expected:on.version,guard,message:guard.head})).toEqual({status:'ok',text:'star'})
  expect((await inspect(first)).version).toBe(on.version)

  const next=engine.saveRegex({base,remove:[],rows:engine.inspectRegex(base).rules.map(rule=>({id:rule.id}))})
  // A chat keeps its pinned revision until the preset is chosen again there, and its look with it.
  const kept=await inspect(first)
  expect(kept).toMatchObject({granted:true,lasting:true,scope:{revision:base.revision}})
  const at=app.view(branch).guard
  expect(await first({action:'display',scope:kept.scope,expected:kept.version,guard:at,message:at.head})).toEqual({status:'ok',text:'star'})
  bind(branch,next.base)
  bind(other,next.base)
  expect(await inspect(start(),other)).toMatchObject({granted:true,lasting:true,scope:{revision:next.base.revision}})
  const copy=engine.create({name:'Another'})
  bind(other,copy.base)
  expect((await inspect(first,other)).granted).toBe(false)
  bind(other,next.base)

  // Revoking in one window withdraws the others, including work under way.
  let resolve!:(value:service.DisplayResult)=>void
  const worker=vi.spyOn(service,'runDisplay').mockReturnValueOnce(new Promise(done=>{resolve=done}))
  try{
    const latest=await inspect(first),guard=app.view(branch).guard
    const late=first({action:'display',scope:latest.scope,expected:latest.version,guard,message:guard.head})
    const view=await inspect(second,other)
    expect(await second({action:'revoke',scope:view.scope,expected:view.version})).toMatchObject({granted:false})
    resolve({status:'ok',text:'late',trace:[]})
    await expect(late).rejects.toThrow('stale')
  }finally{worker.mockRestore()}
  expect(await inspect(first)).not.toHaveProperty('lasting')
  expect((await inspect(start())).granted).toBe(false)
  // A decision for one chat stays there.
  await localChange(await localInspect())
  expect((await localInspect()).granted).toBe(true)
  files.set('display-permissions.json','{"version":1,"presets":"all"}')
  expect((await inspect(start())).granted).toBe(false)
})
