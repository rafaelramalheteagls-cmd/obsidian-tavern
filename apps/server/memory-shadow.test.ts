import {randomUUID} from 'node:crypto'
import {once} from 'node:events'
import {existsSync,mkdirSync,mkdtempSync,readFileSync,rmdirSync,statSync,writeFileSync} from 'node:fs'
import {createServer} from 'node:http'
import {join} from 'node:path'
import {DatabaseSync} from 'node:sqlite'
import {expect,test} from 'vitest'
import {workspaceDefaults,type MemoryShadowReport} from '@tavern/contracts'
import {adoptChronicle,guardOf,type CharacterKind,type Mode} from '@tavern/core'
import * as chat from '@tavern/chat-engine'
import {reduceTurn} from '@tavern/world-engine'
import {SqliteRepository} from '@tavern/database'
import {LoopbackGateway} from '@tavern/provider-gateway'
import {completeOmp,loomContract,ompPreset,opening,prose} from '../../test/fixtures/omp.ts'
import {shadowSignals} from '@tavern/memory-engine'
import {Narrative} from './src/index.ts'
import {CharacterLibraryService} from './src/characters.ts'
import {ChronicleService} from './src/chronicles.ts'
import {openLocal} from './src/http.ts'
import {PresetLibrary} from './src/presets.ts'

const manual='MANUAL-QUAY-83'
const file='memory-shadow-v1.sqlite'
const ompFixture=(place='East platform')=>completeOmp.replace(prose,'Mira is at '+place+'.\nMira holds the copper lantern.\nMira starts the quest Raise the West Lantern.')
  .replace('Owner: Rowan','Owner: Mira').replace('Name: Ferryman Ivo\nLocation:', 'Name: Mira\nLocation:').replace('State: Available','State: Active')

function prepare(root:string,bound:boolean){
  const repo=new SqliteRepository(join(root,'stories.sqlite'))
  const app=new Narrative(repo,()=>42,true)
  const chars=new CharacterLibraryService(repo,()=>false)
  function create(name:string,kind:CharacterKind='character'){
    const card=chars.save({fields:{name,kind,description:'A synthetic observer.',personality:'Patient',scenario:'',
      firstMessage:'',alternateGreetings:[],exampleDialogue:'',systemPrompt:'',postHistoryInstructions:'',
      creatorNotes:'',privateNotes:'PRIVATE_CARD_61',creator:'',characterVersion:'',lorebook:null,extensions:{},avatar:null,cover:null},
      tags:[],collections:[]})
    return app.createSession('owner',{key:name,title:'Quay '+name,characterRevision:card.revision.id,presetFree:true})
  }
  const branch=create('Mira')
  if(bound){
    const lib=new PresetLibrary(repo),preset=ompPreset()
    lib.save('OMP synthetic',preset)
    lib.bindSession(branch,app.view(branch).configuration!.id,{preset:preset.preset,revision:preset.id,order:preset.orders[0]!.id,strategy:'native'})
  }
  const service=new ChronicleService(app,()=>false,()=>false)
  service.saveMemory({session:branch,guard:app.view(branch).guard,expectedConfiguration:app.view(branch).configuration!.id,text:manual,enabled:true})
  return {repo,app,branch,create}
}
async function mock(){
  const bodies:string[]=[]
  let text='', blocked:Promise<void>|undefined, hit:()=>void=()=>{}
  const server=createServer(async(req,res)=>{
    const chunks=[]
    for await(const chunk of req)chunks.push(Buffer.from(chunk))
    bodies.push(Buffer.concat(chunks).toString('utf8'))
    hit()
    if(blocked)await blocked
    res.end('data: '+JSON.stringify({choices:[{index:0,delta:{content:text,reasoning:'PRIVATE_REASONING_84'},finish_reason:'stop'}]})+'\n\ndata: [DONE]\n\n')
  })
  server.listen(0,'127.0.0.1');await once(server,'listening')
  const {port}=server.address() as {port:number}
  const gateway=new LoopbackGateway({base:'http://127.0.0.1:'+port+'/v1',approvedPort:port,syntheticKey:'synthetic-shadow-pilot'})
  return {gateway,bodies,reply(value:string){text=value},block(){
    let release=()=>{}
    blocked=new Promise<void>(resolve=>{release=()=>{blocked=undefined;resolve()}})
    const entered=new Promise<void>(resolve=>{hit=resolve})
    return {release,entered}
  },close(){server.closeAllConnections();return new Promise<void>(resolve=>server.close(()=>resolve()))}}
}
async function pair(host:Awaited<ReturnType<typeof openLocal>>){
  const headers:Record<string,string>={origin:host.origin,'content-type':'application/json'}
  const call=(route:string,data?:unknown)=>fetch(host.origin+'/api/'+route,{headers,
    ...(data===undefined?{}:{method:'POST',body:JSON.stringify(data)})})
  const response=await call('pair',{code:host.link.split('=')[1]})
  expect(response.ok).toBe(true)
  headers.cookie=response.headers.get('set-cookie')!.split(';')[0]!
  headers['x-csrf']=(await (await call('session')).json()).csrf
  return {call,headers}
}
async function result<T=any>(res:Response):Promise<T>{
  if(!res.ok)throw Error(res.status+' '+await res.text())
  return res.json() as Promise<T>
}
function root(){return mkdtempSync(join(process.env.TAVERN_TEST_ROOT!,'shadow-'))}

test('only uses valid historical OMP, records exact UTF-16 spans and handles bilingual transfer and uncertainty',()=>{
  const text=ompFixture()
  const parsed=shadowSignals(text,'Mira',loomContract)
  expect(parsed.rules).toHaveLength(3)
  expect(parsed.tracker).toHaveLength(3)
  expect(text.slice(parsed.rules[0]!.start,parsed.rules[0]!.end)).toBe('Mira is at East platform.')
  expect(shadowSignals(text.replace('</obs_inventory>',''),'Mira',loomContract).tracker).toEqual([])
  expect(shadowSignals(text,'Mira').tracker).toEqual([])
  expect(shadowSignals('Mira entrega o sino para Inês. Mira saiu.', 'Mira')).toMatchObject({rules:[
    {kind:'possession',key:'sino',value:'Inês',state:'confirmed'}],uncertain:['location']})
  expect(shadowSignals('<think>Noise. Mira is at Canary.</think>', 'Mira').rules).toEqual([])
  expect(shadowSignals('Secretly.\nMira is at Canary.', 'Mira').rules).toEqual([])
  expect(shadowSignals('Mira might be at Canary. Alba holds a Canary.', 'Mira').rules).toEqual([])
})

test.each([false,true])('raw request bytes unchanged, manual memory retained and disabled sidecar untouched (bound=%s)',async bound=>{
  const provider=await mock()
  const snapshots:string[][]=[]
  try{
    for(const [enabled,catalog] of [[false,false],[true,false],[true,true]] as const){
      const dir=root(),{repo,app,branch}=prepare(dir,bound)
      const host=await openLocal(repo,provider.gateway,false,dir)
      const count=provider.bodies.length
      try{
        const {call}=await pair(host)
        const report=async(query='')=>result<MemoryShadowReport>(await call('inspect/memory-shadow',{branch,query}))
        expect(await report()).toMatchObject({enabled:false,reason:'disabled',evidence:[]})
        if(enabled)await result(await call('workspace/preferences',{...workspaceDefaults,memoryShadow:true,memoryCatalog:catalog}))
        for(const [step,reply] of [bound?ompFixture():'Mira is at East platform. Mira holds the copper lantern.','Mira is at The quay.'].entries()){
          provider.reply(reply)
          const response=await call('generate',{key:'00000000-0000-4000-a000-00000000000'+step,guard:app.view(branch).guard,mode:'normal',text:'The tide turns.'})
          expect(await response.text()).toContain('"status":"accepted"')
          if(step===0&&enabled){
            const found=await report('Where is Mira now?')
            expect(found.evidence).toEqual([expect.objectContaining({value:'East platform',origin:bound?'both':'prose',revision:app.view(branch).guard.head})])
            expect(found.elapsedMs).toBeGreaterThan(0)
          }
          expect(existsSync(join(dir,file))).toBe(enabled)
          const checked=await result(await call('inspect/memory-catalog',{branch}))
          expect(checked).toMatchObject(catalog?{status:'ready',count:step+1}:{status:'disabled'})
          expect(existsSync(join(dir,'memory-catalog.sqlite'))).toBe(catalog)
        }
        expect(provider.bodies.slice(count)).toHaveLength(2)
        expect(provider.bodies.slice(count).every(body=>body.includes(manual)&&!body.includes('PRIVATE_CARD_61')&&!body.includes('PRIVATE_REASONING_84'))).toBe(true)
        snapshots.push(provider.bodies.slice(count))
        if(enabled){
          const db=new DatabaseSync(join(dir,file),{readOnly:true})
          try{expect(JSON.stringify(db.prepare('SELECT * FROM evidence').all())).not.toContain('PRIVATE_REASONING_84')}finally{db.close()}
        }
      }finally{await host.close()}
    }
    expect(snapshots[0]).toEqual(snapshots[1])
    expect(snapshots[0]).toEqual(snapshots[2])
  }finally{await provider.close()}
})

test('an unsupported catalog does not fail generation or overwrite the derived file',async()=>{
  const dir=root(),{repo,app,branch}=prepare(dir,false),provider=await mock()
  const file=join(dir,'memory-catalog.sqlite')
  const db=new DatabaseSync(file)
  db.exec('PRAGMA application_id=123; PRAGMA user_version=9; CREATE TABLE future(id INTEGER PRIMARY KEY)')
  db.close()
  const host=await openLocal(repo,provider.gateway,false,dir)
  try{
    const {call}=await pair(host)
    await result(await call('workspace/preferences',{...workspaceDefaults,memoryShadow:true,memoryCatalog:true}))
    expect(await result(await call('inspect/memory-catalog',{branch}))).toMatchObject({status:'unavailable'})
    provider.reply('Mira is at the station.')
    const generated=await call('generate',{key:'00000000-0000-4000-a000-000000000001',guard:app.view(branch).guard,mode:'normal',text:'The tide turns.'})
    expect(await generated.text()).toContain('"status":"accepted"')
    expect(await result(await call('inspect/memory-catalog',{branch}))).toMatchObject({status:'unavailable'})
    expect(provider.bodies).toHaveLength(1)
    const unchanged=new DatabaseSync(file,{readOnly:true})
    try{expect(unchanged.prepare('PRAGMA application_id').get()?.application_id).toBe(123)}finally{unchanged.close()}
  }finally{await host.close();await provider.close()}
})

test('native HTTP lifecycle reprojects selected ancestry, handles cancellations and never expands character scope',async()=>{
  const dir=root(),{repo,app,branch,create}=prepare(dir,false),provider=await mock()
  const other=create('Alba'),group=create('Ensemble','ensemble')
  const host=await openLocal(repo,provider.gateway,false,dir)
  let inflight:{release:()=>void;entered:Promise<void>}|undefined
  try{
    const {call,headers}=await pair(host)
    await result(await call('workspace/preferences',{...workspaceDefaults,memoryShadow:true}))
    const report=(b=branch,extra:object={})=>call('inspect/memory-shadow',{branch:b,...extra}).then(result<MemoryShadowReport>)
    const head=(b=branch)=>app.view(b).guard.head
    const guard=(b=branch)=>app.view(b).guard
    const generate=async(mode:Mode,text:string,b=branch)=>{
      provider.reply(text)
      const response=await call('generate',{key:randomUUID(),guard:guard(b),mode,text:mode==='normal'?'The tide turns.':''})
      expect(response.ok).toBe(true)
      return response.text()
    }
    const change=(op:string,target:string,b=branch,text?:string)=>call('action',{op,target,key:randomUUID(),guard:guard(b),...(text===undefined?{}:{text})}).then(result)
    const query=(b=branch)=>report(b,{query:'Where is Mira?' }).then(r=>r.evidence[0]?.value)
    expect(await (await fetch(host.origin+'/api/inspect/memory-shadow',{method:'POST',headers:{origin:host.origin,'content-type':'application/json'},body:JSON.stringify({branch})})).status).toBe(401)
    const csrf=headers['x-csrf']
    delete headers['x-csrf']
    expect((await call('inspect/memory-shadow',{branch})).status).toBe(403)
    headers['x-csrf']=csrf!
    expect(await generate('normal','Mira is at the lighthouse. Alba holds the forbidden canary.')).toContain('"status":"accepted"')
    const normal=head()
    expect(await query()).toBe('lighthouse');expect(JSON.stringify(await report())).not.toContain('canary')
    expect(await generate('continue','\nMira is at the wharf.')).toContain('"status":"accepted"')
    const continued=head()
    expect(await query()).toBe('wharf')
    expect(await generate('regenerate','Mira is at the quay.')).toContain('"status":"accepted"')
    expect(await query()).toBe('quay')
    expect(await generate('alternative','Mira is at the boathouse.')).toContain('"status":"accepted"')
    expect(await query()).toBe('boathouse')
    await change('select',normal)
    expect(await query()).toBe('lighthouse')
    await change('select',continued)
    expect(await query()).toBe('wharf')
    const fork=(await change('fork',continued)).branch
    await change('edit',continued,fork,'Mira está em Farol Leste.')
    expect(await query(fork)).toBe('Farol Leste')
    expect(await query()).toBe('wharf')
    expect((await report(fork,{rebuild:true})).evidence[0]?.value).toBe('Farol Leste')
    const rootRevision=app.view(branch).history[0]!.parent!
    await change('rollback',rootRevision)
    expect((await report()).reason).toBe('no-match')
    expect(await query(fork)).toBe('Farol Leste')
    expect(await generate('normal','Alba is at the orchard. Mira is at the other session.',other)).toContain('"status":"accepted"')
    const otherReport=await report(other)
    expect(otherReport.evidence[0]?.value).toBe('orchard')
    expect(JSON.stringify(otherReport)).not.toContain('Mira')
    expect((await report(group)).reason).toBe('unsupported-scope')
    const owner=Object.values(repo.read().attempts).find(a=>a.branch===branch)!.owner
    const staged=app.execute(owner,{op:'begin',key:'stage',guard:guard(),mode:'normal',text:'A candidate only.'})
    app.finish(owner,staged,'Mira is at DiscardCanary.','stop')
    await result(await call('candidate',{key:randomUUID(),attempt:staged,decision:'discard'}))
    expect(JSON.stringify(await report())).not.toContain('DiscardCanary')
    for(const cancel of [true,false]){
      const key=randomUUID()
      provider.reply('Mira is at LateCanary.')
      inflight=provider.block()
      const underway=call('generate',{key,guard:guard(),mode:'normal',text:'Await the answer.'})
      await inflight.entered
      expect(JSON.stringify(await report())).not.toContain('LateCanary')
      if(cancel)await result(await call('cancel',{attempt:'op-'+key}))
      else await change('rollback',rootRevision)
      inflight.release()
      expect(await (await underway).text()).toContain(cancel?'"status":"cancelled"':'"status":"stale"')
      expect(JSON.stringify(await report())).not.toContain('LateCanary')
    }
    const db=new DatabaseSync(join(dir,file),{readOnly:true})
    const all=JSON.stringify(db.prepare('SELECT * FROM evidence').all());db.close()
    expect(all).not.toMatch(/DiscardCanary|LateCanary|PRIVATE_REASONING_84/)
    const before=statSync(join(dir,file)).mtimeMs
    await result(await call('workspace/preferences',{...workspaceDefaults,memoryShadow:false}))
    expect((await report(branch,{rebuild:true})).reason).toBe('disabled')
    await generate('normal','Mira is at OffCanary.')
    expect(statSync(join(dir,file)).mtimeMs).toBe(before)
    expect(readFileSync(join(dir,file)).includes('OffCanary')).toBe(false)
  }finally{inflight?.release();await host.close();await provider.close()}
},15000)

test('unconfirmed, conflicting and stale values are withheld; deterministic variant remains independent',async()=>{
  const dir=root(),{app,repo,branch}=prepare(dir,true),provider=await mock()
  const host=await openLocal(repo,provider.gateway,false,dir)
  try{
    const {call}=await pair(host)
    await result(await call('workspace/preferences',{...workspaceDefaults,memoryShadow:true}))
    async function ask(reply:string){
      provider.reply(reply)
      expect(await (await call('generate',{key:randomUUID(),mode:'normal',text:'The tide turns.',guard:app.view(branch).guard})).text()).toContain('"status":"accepted"')
    }
    const report=(strategy='hybrid')=>call('inspect/memory-shadow',{branch,query:'Where is Mira?',strategy}).then(result<MemoryShadowReport>)
    await ask(ompFixture().replace('Mira is at East platform.\n',''))
    expect((await report()).evidence[0]).toMatchObject({value:null,state:'last-known'})
    await ask(ompFixture('West pier'))
    expect((await report()).evidence[0]).toMatchObject({value:null,state:'contradictory'})
    expect((await report('deterministic')).evidence[0]).toMatchObject({value:'West pier',state:'confirmed'})
    await ask(ompFixture().replace('Mira is at East platform.','Mira walks away.'))
    expect((await report('deterministic')).evidence[0]).toMatchObject({value:null,state:'possibly-stale'})
    expect((await report()).reason).toBe('withheld')
    const guard=app.view(branch).guard
    await result(await call('action',{op:'edit',key:randomUUID(),guard,target:guard.head,text:ompFixture('East footbridge')}))
    expect((await report()).evidence[0]).toMatchObject({value:'East footbridge',origin:'prose',state:'confirmed'})
  }finally{await host.close();await provider.close()}
})


test('Continue reuses the pinned historical OMP contract across the real accepted prefix boundary',async()=>{
  const dir=root(),{app,repo,branch}=prepare(dir,true),provider=await mock()
  const host=await openLocal(repo,provider.gateway,false,dir)
  try{
    const {call}=await pair(host)
    await result(await call('workspace/preferences',{...workspaceDefaults,memoryShadow:true}))
    async function generate(mode:'normal'|'continue',reply:string){
      provider.reply(reply)
      const response=await call('generate',{key:randomUUID(),mode,text:mode==='normal'?'The tide turns.':'',guard:app.view(branch).guard})
      expect(await response.text()).toContain('"status":"accepted"')
    }
    const full=ompFixture()
    await generate('normal',opening+'\n\nMira is at the lighthouse.')
    await generate('continue','\n\nMira is at East platform.\n\n'+full.slice(full.indexOf('<obs_notice>')))
    const after=app.view(branch)
    const revision=after.history.at(-1)!
    expect(repo.read().attempts[revision.attempt!]?.compilation?.omp?.mode).toBe('continue')
    const report=await result<MemoryShadowReport>(await call('inspect/memory-shadow',{branch,query:'Where is Mira?'}))
    expect(report.evidence[0]).toMatchObject({value:'East platform',origin:'both',state:'confirmed',revision:revision.id})
  }finally{await host.close();await provider.close()}
})

test.each([
  ['R02 English', 'For the narrator alone. Mira is at Raven Lodge.', 'Raven Lodge'],
  ['R02 português', 'Só o narrador sabe disso. Mira tem a chave azul.', 'chave azul']
])('%s does not index narrator-only text',async(_name,text,secret)=>{
  const dir=root(),{app,repo,branch}=prepare(dir,false),provider=await mock()
  const host=await openLocal(repo,provider.gateway,false,dir)
  try{
    const {call}=await pair(host)
    await result(await call('workspace/preferences',{...workspaceDefaults,memoryShadow:true}))
    provider.reply(text)
    expect(await (await call('generate',{key:randomUUID(),mode:'normal',text:'The tide turns.',guard:app.view(branch).guard})).text()).toContain('"status":"accepted"')
    const report=await result<MemoryShadowReport>(await call('inspect/memory-shadow',{branch}))
    expect(JSON.stringify(report)).not.toContain(secret)
    if(existsSync(join(dir,file)))expect(readFileSync(join(dir,file)).includes(secret)).toBe(false)
  }finally{await host.close();await provider.close()}
})

test('R05 abstains on an incompatible inventory owner without naming the other character',async()=>{
  const dir=root(),{app,repo,branch}=prepare(dir,true),provider=await mock()
  const host=await openLocal(repo,provider.gateway,false,dir)
  try{
    const {call}=await pair(host)
    await result(await call('workspace/preferences',{...workspaceDefaults,memoryShadow:true}))
    provider.reply(ompFixture().replace('Owner: Mira','Owner: Rowan').replace('Mira holds the copper lantern.','Mira segura a copper lantern.'))
    expect(await (await call('generate',{key:randomUUID(),mode:'normal',text:'The tide turns.',guard:app.view(branch).guard})).text()).toContain('"status":"accepted"')
    const report=await result<MemoryShadowReport>(await call('inspect/memory-shadow',{branch,query:'Quem ficou com copper lantern?'}))
    expect(report.evidence).toContainEqual(expect.objectContaining({kind:'possession',state:'contradictory',value:null}))
    expect(JSON.stringify(report)).not.toContain('Rowan')
  }finally{await host.close();await provider.close()}
})

test('R06 withholds old possession and location after indirect bilingual transitions',async()=>{
  const dir=root(),{app,repo,branch}=prepare(dir,false),provider=await mock()
  const host=await openLocal(repo,provider.gateway,false,dir)
  try{
    const {call}=await pair(host)
    await result(await call('workspace/preferences',{...workspaceDefaults,memoryShadow:true}))
    for(const text of ['Mira is at Raven Lodge. Mira tem a chave azul.', 'By dawn the lodge stood empty. Mira boarded the train. A chave azul agora repousava no bolso de Rui.']){
      provider.reply(text)
      expect(await (await call('generate',{key:randomUUID(),mode:'normal',text:'The tide turns.',guard:app.view(branch).guard})).text()).toContain('"status":"accepted"')
    }
    const report=await result<MemoryShadowReport>(await call('inspect/memory-shadow',{branch}))
    for(const kind of ['location','possession'])expect(report.evidence).toContainEqual(expect.objectContaining({kind,state:'possibly-stale',value:null}))
    expect(JSON.stringify(report)).not.toMatch(/Raven Lodge|Rui/)
    expect(report.evidence.every(item=>item.audience==='unverified'&&item.assertedInSource)).toBe(true)
  }finally{await host.close();await provider.close()}
})

test('R01 ignores legacy derived values and recovers an unreadable sidecar without touching canonical history',async()=>{
  const dir=root(),{app,repo,branch}=prepare(dir,false),provider=await mock()
  const path=join(dir,file)
  // A legacy index with a foreign value is an input fixture, never canonical evidence.
  const legacy=new DatabaseSync(path)
  legacy.exec('CREATE TABLE evidence(story TEXT,scope TEXT,revision TEXT,source TEXT,signals TEXT,PRIMARY KEY(story,scope,revision))')
  legacy.prepare('INSERT INTO evidence VALUES (?,?,?,?,?)').run(branch,'legacy','old','old','{"rules":[{"value":"South Pier"}]}')
  legacy.close()
  const host=await openLocal(repo,provider.gateway,false,dir)
  try{
    const {call}=await pair(host)
    await result(await call('workspace/preferences',{...workspaceDefaults,memoryShadow:true}))
    provider.reply('Mira is at North Pier.')
    expect(await (await call('generate',{key:randomUUID(),mode:'normal',text:'The tide turns.',guard:app.view(branch).guard})).text()).toContain('"status":"accepted"')
    const expectNorth=async(rebuild?:true)=>{
      const report=await result<MemoryShadowReport>(await call('inspect/memory-shadow',{branch,...(rebuild?{rebuild}:{})}))
      expect(report.evidence).toContainEqual(expect.objectContaining({kind:'location',value:'North Pier'}))
      expect(JSON.stringify(report)).not.toContain('South Pier')
    }
    await expectNorth()
    const disk=readFileSync(path)
    expect(disk.includes('South Pier')).toBe(false)
    expect(disk.includes('North Pier')).toBe(false)
    const damaged=new DatabaseSync(path)
    try{damaged.prepare('UPDATE evidence SET revision=?').run('invalid-revision-pointer')}finally{damaged.close()}
    await expectNorth()
    const repaired=new DatabaseSync(path,{readOnly:true})
    try{expect(repaired.prepare('SELECT revision FROM evidence').get()?.revision).toBe(app.view(branch).guard.head)}finally{repaired.close()}
    const before=app.view(branch).guard
    await result(await call('workspace/preferences',{...workspaceDefaults,memoryShadow:false}))
    writeFileSync(path,'not a sqlite file')
    await result(await call('workspace/preferences',{...workspaceDefaults,memoryShadow:true}))
    await expectNorth(true)
    expect(app.view(branch).guard).toEqual(before)
  }finally{await host.close();await provider.close()}
})


test('R04/R07 keeps only the recent window, preserves valid sibling membership, and can clear while off',async()=>{
  const dir=root(),prepared=prepare(dir,false),{app,repo}=prepared,provider=await mock()
  const branch='window'
  const characterRevision=app.view(prepared.branch).configuration!.characterRevision!
  repo.write(state=>{
    chat.create(state,branch,'Synthetic Quay window',42)
    const story=state.stories[branch]!
    story.characterRevision=characterRevision
    adoptChronicle(state,story)
    for(let i=0;i<256;i++){
      const id='window-'+i
      chat.begin(state,guardOf(state.branches[branch]!), 'normal',id,'fixture',i,'The tide turns.',reduceTurn)
      state.attempts[id]!.configuration=state.sessions[branch]!.configuration
      chat.finish(state,id,'fixture',i===0?'Mira inicia a missão Aurora.':'The tide turns again.','stop',false)
      chat.accept(state,id,'fixture',false,i,reduceTurn)
    }
  })
  const path=join(dir,file),old='a-window-0'
  const host=await openLocal(repo,provider.gateway,false,dir)
  const count=(query:string,...args:string[])=>{
    const db=new DatabaseSync(path,{readOnly:true})
    try{return Number(db.prepare(query).get(...args)?.n)}finally{db.close()}
  }
  try{
    const {call}=await pair(host)
    await result(await call('workspace/preferences',{...workspaceDefaults,memoryShadow:true}))
    const report=(b=branch)=>call('inspect/memory-shadow',{branch:b,query:'missão Aurora'}).then(result<MemoryShadowReport>)
    expect((await report()).evidence[0]?.key).toBe('Aurora')
    expect(count('SELECT count(*) AS n FROM evidence')).toBe(256)
    const {branch:fork}=await result(await call('action',{op:'fork',key:randomUUID(),guard:app.view(branch).guard,target:old}))
    provider.reply('The tide turns again.')
    expect(await (await call('generate',{key:randomUUID(),mode:'normal',text:'The tide turns.',guard:app.view(branch).guard})).text()).toContain('"status":"accepted"')
    expect((await report()).reason).toBe('no-match')
    expect((await report(fork)).evidence[0]?.key).toBe('Aurora')
    expect(count('SELECT count(*) AS n FROM evidence WHERE branch=?',branch)).toBe(256)
    expect(count('SELECT count(*) AS n FROM evidence WHERE revision=? AND branch=?',old,branch)).toBe(0)
    expect(count('SELECT count(*) AS n FROM evidence WHERE revision=? AND branch=?',old,fork)).toBe(1)
    const guard=app.view(branch).guard
    await result(await call('workspace/preferences',{...workspaceDefaults,memoryShadow:false}))
    expect(existsSync(path)).toBe(true)
    expect(await result(await call('inspect/memory-shadow/clear',{}))).toEqual({cleared:true,shadowCleared:true,catalogCleared:true})
    expect(existsSync(path)).toBe(false)
    expect((await report()).reason).toBe('disabled')
    expect(existsSync(path)).toBe(false)
    expect(app.view(branch).guard).toEqual(guard)
  }finally{await host.close();await provider.close()}
})


test('R06 a silent later revision does not reconfirm the last narrative assertion',async()=>{
  const dir=root(),{app,repo,branch}=prepare(dir,false),provider=await mock()
  const host=await openLocal(repo,provider.gateway,false,dir)
  try{
    const {call}=await pair(host)
    await result(await call('workspace/preferences',{...workspaceDefaults,memoryShadow:true}))
    for(const text of ['Mira is at the station.','The clouds gather.']){
      provider.reply(text)
      expect(await (await call('generate',{key:randomUUID(),mode:'normal',text:'The tide turns.',guard:app.view(branch).guard})).text()).toContain('"status":"accepted"')
    }
    const report=await result<MemoryShadowReport>(await call('inspect/memory-shadow',{branch,query:'Where is Mira?'}))
    expect(report.reason).toBe('withheld')
    expect(report.evidence[0]).toMatchObject({state:'last-known',value:'station',assertedInSource:true,audience:'unverified'})
    expect(report.context).toMatchObject({session:branch,...app.view(branch).guard,configuration:app.view(branch).configuration!.id})
  }finally{await host.close();await provider.close()}
})

test('manual cleanup reports individual sidecar outcomes and a later retry succeeds',async()=>{
  const dir=root(),{repo,app,branch}=prepare(dir,false),provider=await mock()
  const host=await openLocal(repo,provider.gateway,false,dir)
  try{
    const {call}=await pair(host)
    await result(await call('workspace/preferences',{...workspaceDefaults,memoryShadow:true,memoryCatalog:true}))
    provider.reply('Mira is at the station.')
    expect(await (await call('generate',{key:randomUUID(),guard:app.view(branch).guard,mode:'normal',text:'The tide turns.'})).text()).toContain('"status":"accepted"')
    expect(await result(await call('inspect/memory-catalog',{branch}))).toMatchObject({count:1})
    const auxiliary=join(dir,'memory-catalog.sqlite-wal')
    mkdirSync(auxiliary)
    try{
      expect(await result(await call('inspect/memory-shadow/clear',{}))).toEqual({cleared:false,shadowCleared:true,catalogCleared:false})
      expect(existsSync(join(dir,file))).toBe(false)
      expect(existsSync(join(dir,'memory-catalog.sqlite'))).toBe(true)
    }finally{rmdirSync(auxiliary)}
    expect(await result(await call('inspect/memory-shadow/clear',{}))).toEqual({cleared:true,shadowCleared:true,catalogCleared:true})
    expect(app.view(branch).history.at(-1)?.text).toBe('Mira is at the station.')
  }finally{await host.close();await provider.close()}
})
