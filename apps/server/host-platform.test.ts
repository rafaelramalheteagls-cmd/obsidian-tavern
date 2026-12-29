import {expect,test} from 'vitest'
import {randomUUID} from 'node:crypto'
import {existsSync,mkdtempSync,readdirSync} from 'node:fs'
import {join} from 'node:path'
import {defaults,type Connection} from '@tavern/contracts'
import {MemoryRepository} from '@tavern/database'
import {OwnerAccess} from './src/access.ts'
import {Profiles} from './src/profiles.ts'
import {production} from './src/production.ts'
import {DesktopDocuments} from './src/desktop-documents.ts'
import {openLocal} from './src/http.ts'
import type {CredentialVault,DocumentStore,GrantStore} from './src/platform.ts'
import {desktopProfiles} from './src/desktop-platform.ts'
import {nodeTransport} from '@tavern/provider-gateway/node'

// In-memory platform services, shaped like the ones the Android host will inject.
function memoryGrants():GrantStore&{data:Uint8Array|null;tampered:boolean}{
  return {durable:true,data:null,tampered:false,
    async load(){if(this.tampered)throw Error('tampered');return this.data},
    save(data){this.data=new Uint8Array(data)},
    clear(){this.data=null},
    async settled(){}}
}
function memoryVault():CredentialVault&{keys:Map<string,string>}{
  const id=(p:Connection)=>p.id+'\n'+p.base
  const keys=new Map<string,string>()
  return {keys,
    async store(p,key){keys.set(id(p),key)},
    async remove(p){keys.delete(id(p))},
    async unlock(p){const key=keys.get(id(p));if(!key)throw Error('credential-unavailable');return key},
    has:p=>keys.has(id(p)),
    fingerprint(p){const key=keys.get(id(p));if(!key)throw Error('credential-unavailable');return 'v:'+key.length+':'+key.slice(-4)}}
}
function memoryDocuments():DocumentStore&{files:Map<string,string>}{
  const files=new Map<string,string>()
  return {files,
    read:name=>files.get(name)??null,
    write(name,text){files.set(name,text)},
    create(name,text){if(files.has(name))throw Error('exists');files.set(name,text)},
    exists:name=>files.has(name),
    remove(name){files.delete(name)}}
}
function setup(){
  const dir=mkdtempSync(join(process.env.TAVERN_TEST_ROOT!,'platform-'))
  const profiles=desktopProfiles(dir)
  const profile={...defaults(randomUUID()),name:'Test',base:'https://mock.example.invalid/v1',model:'mock',auth:'optional' as const}
  profiles.save(profile);profiles.select(profile.id)
  const grants=memoryGrants(),vault=memoryVault()
  const fresh=()=>new OwnerAccess(dir,profiles,()=>1,grants,vault)
  const input={profile,provisioned:false,settings:{operations:['normal'],requests:3,tokens:1200,minutes:null,
    remember:true,billing:'free',transient:false},consent:'confirmed-free'}
  return {profile,grants,vault,fresh,input}
}

test('a remembered grant is kept in the injected store and restored on the next pairing',async()=>{
  const {grants,fresh,input,profile}=setup()
  const first=fresh()
  await first.pair('one')
  const scope=first.activate('one',input)
  expect(grants.data).not.toBeNull()
  first.reserve('one',profile.id,'normal',100)
  const restored=fresh()
  await restored.pair('two')
  expect(restored.status('two')).toEqual({...scope,remaining:2,available:1100})
})

test('an unreadable grant store fails closed',async()=>{
  const {grants,fresh,input}=setup()
  const first=fresh()
  await first.pair('one')
  first.activate('one',input)
  grants.tampered=true
  const restored=fresh()
  await restored.pair('two')
  expect(restored.describe('two').reason).toBe('expired')
  expect(grants.data).toBeNull()
})

test('a non-durable grant store never keeps a remembered grant',async()=>{
  const {grants,fresh,input}=setup()
  Object.defineProperty(grants,'durable',{value:false})
  const access=fresh()
  await access.pair('one')
  access.activate('one',input)
  expect(grants.data).toBeNull()
})

test('connections, provisioning and access markers live in the injected documents and vault',async()=>{
  const dir=mkdtempSync(join(process.env.TAVERN_TEST_ROOT!,'platform-'))
  const documents=memoryDocuments(),vault=memoryVault()
  const profiles=new Profiles({documents,vault,transport:nodeTransport})
  const profile={...defaults(randomUUID()),name:'Phone',base:'https://mock.example.invalid/v1',model:'mock',auth:'required' as const}
  profiles.save(profile);profiles.select(profile.id)
  expect(JSON.parse(documents.files.get('connections.json')!).selected).toBe(profile.id)
  expect(profiles.catalog().profiles[0]?.provisioned).toBe(false)
  await vault.store(profile,'synthetic-key-0001')
  expect(profiles.catalog().profiles[0]?.provisioned).toBe(true)
  // A stored key binds the destination until it is deleted.
  expect(()=>profiles.save({...profile,base:'https://other.example.invalid/v1'})).toThrow('delete-credential-first')
  const access=new OwnerAccess(dir,profiles,()=>1,memoryGrants())
  await access.pair('one')
  access.revoke()
  expect(documents.files.has('live-access.paused')).toBe(true)
  documents.files.set('owner-validation.lock','reserved')
  const restricted=new OwnerAccess(dir,profiles,()=>1,memoryGrants())
  await restricted.pair('two')
  expect(restricted.describe('two').reason).toBe('restricted')
  // Nothing reached the data folder.
  expect(readdirSync(dir)).toEqual([])
})

test('a fresh host writes first-run preferences to the injected documents only',async()=>{
  const dir=mkdtempSync(join(process.env.TAVERN_TEST_ROOT!,'platform-'))
  const documents=memoryDocuments()
  const host=await openLocal(new MemoryRepository(),undefined,false,dir,undefined,[],{welcome:true,documents,vault:memoryVault(),grants:memoryGrants()})
  try{
    expect(JSON.parse(documents.files.get('workspace-preferences.json')!).welcome).toBe('pending')
    expect(existsSync(join(dir,'workspace-preferences.json'))).toBe(false)
  }finally{await host.close()}
})

test('a slow key save leaves the host answering, and later connection changes wait for it',async()=>{
  const dir=mkdtempSync(join(process.env.TAVERN_TEST_ROOT!,'platform-'))
  const vault=memoryVault(),store=vault.store.bind(vault)
  let started!:()=>void,finish!:()=>void
  const saving=new Promise<void>(done=>{started=done}),encrypted=new Promise<void>(done=>{finish=done})
  vault.store=async(p,key)=>{started();await encrypted;await store(p,key)}
  const host=await openLocal(new MemoryRepository(),undefined,false,dir,undefined,[],{documents:memoryDocuments(),vault,grants:memoryGrants()})
  const headers:Record<string,string>={origin:host.origin,'content-type':'application/json'}
  const api=(path:string,body?:unknown)=>fetch(host.origin+'/api/'+path,{headers,...(body===undefined?{}:{method:'POST',body:JSON.stringify(body)})})
  const profile={...defaults(randomUUID()),name:'Slow',base:'https://mock.example.invalid/v1',model:'mock'}
  try{
    headers.cookie=(await api('pair',{code:host.link.split('=')[1]})).headers.get('set-cookie')!.split(';')[0]!
    headers['x-csrf']=(await (await api('session')).json()).csrf
    expect((await api('connections',profile)).ok).toBe(true)
    const target={profileId:profile.id,base:profile.base}
    const saved=api('connections/credential',{...target,provisioned:false,operation:'save',key:'synthetic-key-0001'})
    await saving
    const moved=api('connections',{...profile,base:'https://other.example.invalid/v1'})
    // Reading still works while the key is being encrypted, and the new destination has to wait.
    expect((await (await api('connections')).json()).profiles[0]).toMatchObject({base:profile.base,provisioned:false})
    finish()
    expect((await (await saved).json()).profiles[0].provisioned).toBe(true)
    expect(await (await moved).json()).toEqual({code:'delete-credential-first'})
    // A refused change does not hold back the next one.
    expect((await api('connections/credential',{...target,provisioned:true,operation:'delete'})).ok).toBe(true)
    expect(vault.keys.size).toBe(0)
  }finally{finish();await host.close()}
})

test.each(['nothing','another connection','a deleted key','a replaced key'])('a request whose key opens slowly, with %s meanwhile',async change=>{
  const vault=memoryVault(),unlock=vault.unlock.bind(vault),sent:string[]=[]
  let started!:()=>void,finish!:()=>void
  const opening=new Promise<void>(done=>{started=done}),opened=new Promise<void>(done=>{finish=done})
  vault.unlock=async p=>{const key=await unlock(p);started();await opened;return key}
  const profiles=new Profiles({documents:memoryDocuments(),vault,transport:{async request({url}){
    sent.push(url.host)
    return new Response('data: {"choices":[{"index":0,"delta":{"content":"Hi"},"finish_reason":"stop"}]}\n\ndata: [DONE]\n\n',{headers:{'Content-Type':'text/event-stream'}})
  }}})
  const profile={...defaults(randomUUID()),name:'Slow',base:'https://mock.example.invalid/v1',model:'mock',auth:'required' as const,streaming:true}
  profiles.save(profile);profiles.select(profile.id);await vault.store(profile,'synthetic-key-0001')
  const gateway=production(profiles,{operation:'chat',profileId:profile.id,base:profile.base,model:profile.model,expires:Date.now()+60000})
  const run=(async()=>{const types:string[]=[];for await(const event of gateway.generate({id:'r',model:'mock',mode:'normal',messages:[{role:'user',content:'Hello'}],output:100,stream:true,reasoning:'disabled'},
    new AbortController().signal))types.push(event.type==='failed'?event.code:event.type);return types})()
  await opening
  if(change==='another connection')profiles.select('demo')
  if(change==='a deleted key')await vault.remove(profile)
  if(change==='a replaced key')await vault.store(profile,'synthetic-key-0002')
  finish()
  expect((await run).at(-1)).toBe(change==='nothing'?'completed':'authorization-required')
  expect(sent).toEqual(change==='nothing'?['mock.example.invalid']:[])
})

test('desktop documents stay inside the data folder and replace files atomically',()=>{
  const dir=mkdtempSync(join(process.env.TAVERN_TEST_ROOT!,'platform-'))
  const documents=new DesktopDocuments(dir)
  for(const name of ['','../x.json','a/b.json','.hidden'])expect(()=>documents.write(name,'x')).toThrow('invalid-document')
  documents.write('a.json','one')
  documents.write('a.json','two')
  expect(documents.read('a.json')).toBe('two')
  expect(readdirSync(dir)).toEqual(['a.json'])
  documents.create('lock','reserved')
  expect(()=>documents.create('lock','again')).toThrow()
  documents.remove('a.json');documents.remove('missing.json')
  expect(documents.exists('a.json')).toBe(false)
  expect(documents.read('a.json')).toBeNull()
})

test('provider requests go through the injected transport with the approved destination only',async()=>{
  const {ProductionGateway}=await import('@tavern/provider-gateway')
  const {production}=await import('./src/production.ts')
  const seen:import('@tavern/provider-gateway').HttpRequest[]=[]
  const transport:import('@tavern/provider-gateway').HttpTransport={async request(request){
    seen.push(request)
    request.observe?.(null)
    request.mark?.('dnsResolved')
    request.observe?.(200)
    return new Response(JSON.stringify({data:[{id:'phone-model'}]}),{status:200})
  }}
  const dir=mkdtempSync(join(process.env.TAVERN_TEST_ROOT!,'platform-'))
  const vault=memoryVault()
  const profiles=new Profiles({documents:memoryDocuments(),vault,transport})
  const profile={...defaults(randomUUID()),name:'Phone',base:'https://api.example.invalid/v1',model:'phone-model',discovery:true}
  profiles.save(profile);profiles.select(profile.id)
  await vault.store(profile,'synthetic-key-0001')
  const permit=()=>({profileId:profile.id,base:profile.base,model:profile.model,expires:Date.now()+30000,operation:'models' as const})
  const gateway=production(profiles,permit())
  expect(await gateway.discoverModels(new AbortController().signal)).toEqual(['phone-model'])
  expect(seen).toHaveLength(1)
  expect(seen[0]).toMatchObject({path:'/models',method:'GET',headers:{Authorization:'Bearer synthetic-key-0001','Accept-Encoding':'identity'}})
  expect(seen[0]!.url.href).toBe('https://api.example.invalid/v1')
  expect(gateway instanceof ProductionGateway&&gateway.transport).toEqual({attempts:1,httpStatus:200})
  // A grant is consumed by its one request, and unapproved destinations never reach the transport.
  await expect(gateway.discoverModels(new AbortController().signal)).rejects.toThrow('authorization-required')
  expect(()=>new ProductionGateway({...profile,base:'https://10.0.0.1/v1'},transport,()=>null,permit()))
    .toThrow('destination')
  expect(seen).toHaveLength(1)
})

test('memory indexes use the injected index files and leave the data folder alone',async()=>{
  const {DatabaseSync}=await import('node:sqlite')
  const {SqliteRepository}=await import('@tavern/database')
  const {MemoryCatalog}=await import('./src/memory-catalog.ts')
  const {Narrative}=await import('./src/index.ts')
  const {CharacterLibraryService}=await import('./src/characters.ts')
  // Shaped like the Android adapter: named in-memory databases that survive close until removed.
  const open=new Map<string,InstanceType<typeof DatabaseSync>>(),calls:string[]=[]
  const indexes:import('./src/platform.ts').IndexFiles={
    stat(name,unsafe){calls.push('stat:'+name+':'+unsafe);return {exists:open.has(name),bytes:open.has(name)?4096:0}},
    open(name){
      calls.push('open:'+name)
      if(!open.has(name))open.set(name,new DatabaseSync(':memory:',{enableForeignKeyConstraints:true}))
      const db=open.get(name)!
      return {exec:sql=>{db.exec(sql)},prepare:sql=>db.prepare(sql),close(){}}
    },
    remove(name){calls.push('remove:'+name);open.get(name)?.close();open.delete(name)}
  }
  const dir=mkdtempSync(join(process.env.TAVERN_TEST_ROOT!,'platform-'))
  // The canonical history stays a desktop file here; only the derived index is injected.
  const repo=new SqliteRepository(join(dir,'stories.sqlite')),app=new Narrative(repo,()=>42)
  const card=new CharacterLibraryService(repo,()=>false).save({fields:{
    name:'Mira',kind:'character',description:'Synthetic',personality:'',scenario:'',firstMessage:'',
    alternateGreetings:[],exampleDialogue:'',systemPrompt:'',postHistoryInstructions:'',
    creatorNotes:'',privateNotes:'',creator:'',characterVersion:'',lorebook:null,extensions:{},avatar:null,cover:null
  },tags:[],collections:[]})
  const branch=app.createSession('owner',{key:'start',title:'Lab',characterRevision:card.revision.id,presetFree:true})
  const catalog=new MemoryCatalog(repo,indexes,()=>true)
  const attempt=app.execute('owner',{op:'begin',key:'one',mode:'normal',guard:app.view(branch).guard,text:'A boat crosses.'})
  app.finish('owner',attempt,'Synthetic notice','stop')
  app.execute('owner',{op:'accept',key:'end-one',attempt})
  expect(await catalog.inspect(branch)).toMatchObject({status:'ready',change:'built',count:1,bytes:4096})
  expect(calls).toContain('stat:memory-catalog.sqlite:unsafe-memory-catalog-path')
  expect(calls).toContain('open:memory-catalog.sqlite')
  catalog.clear()
  expect(calls.at(-1)).toBe('remove:memory-catalog.sqlite')
  expect(open.size).toBe(0)
  expect(readdirSync(dir).filter(name=>name.startsWith('memory-'))).toEqual([])
  repo.close()
})

test('character images are stored in the injected asset files under their checked SHA-256',async()=>{
  const {CharacterAssets}=await import('./src/character-assets.ts')
  const {sha256Hex}=await import('@tavern/core')
  const stored=new Map<string,Uint8Array>()
  const files:import('./src/platform.ts').AssetFiles={
    size:id=>stored.get(id)?.length??null,
    read:id=>stored.get(id)!,
    create(id,bytes){if(stored.has(id))return false;stored.set(id,new Uint8Array(bytes));return true},
    remove(id){stored.delete(id)}
  }
  const webp=new TextEncoder().encode('RIFF\0\0\0\0WEBPpixels')
  const codec:import('./src/platform.ts').ImageCodec={async normalize(){return webp},async png(){return new Uint8Array([137,80,78,71])}}
  const assets=new CharacterAssets(files,codec)
  const {id}=await assets.upload(Uint8Array.from([137,80,78,71,13,10,26,10,0]))
  expect(id).toBe(sha256Hex(webp))
  expect(assets.has(id)).toBe(true)
  expect(assets.read(id)).toEqual(webp)
  expect(assets.storeNormalized(webp)).toEqual({id,created:false})
  // A stored body that no longer matches its name is refused, whatever the adapter returns.
  stored.set(id,new TextEncoder().encode('RIFF\0\0\0\0WEBPforged'))
  expect(()=>assets.read(id)).toThrow('unsafe-asset-path')
  expect(()=>assets.remove(id,()=>true)).toThrow('asset-in-use')
  assets.remove(id,()=>false)
  expect(assets.has(id)).toBe(false)
  expect(()=>assets.read(id)).toThrow('unknown-asset')
  expect(()=>assets.has('../escape')).toThrow()
})
