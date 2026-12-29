import {expect,test} from 'vitest'
import {randomUUID} from 'node:crypto'
import {existsSync,mkdtempSync,readdirSync,readFileSync,writeFileSync} from 'node:fs'
import {join} from 'node:path'
import {defaults,operations} from '@tavern/contracts'
import {MemoryRepository} from '@tavern/database'
import {DesktopGrantStore,type Protect} from './src/desktop-grant-store.ts'
import {OwnerAccess} from './src/access.ts'
import {desktopProfiles} from './src/desktop-platform.ts'
import {openLocal} from './src/http.ts'
import type {GrantStore} from './src/platform.ts'

const folder=()=>mkdtempSync(join(process.env.TAVERN_TEST_ROOT!,'grants-')),file=(root:string)=>join(root,'live-access.v4.dpapi')
/** Stands for Windows: every call waits until the test lets it end. */
function slow(){
  const calls:{text:string;end:(error?:Error)=>void}[]=[]
  const protect:Protect=(bytes,action)=>new Promise((done,fail)=>calls.push({text:bytes.toString(),
    end:error=>error?fail(error):done(Buffer.from(action==='Protect'?'sealed:'+bytes:String(bytes).slice(7)))}))
  return {calls,protect}
}
const turn=()=>new Promise(done=>setImmediate(done)),bytes=(text:string)=>new TextEncoder().encode(text)

test('keeps only the newest grant, and never the older one while it is being written',async()=>{
  const root=folder(),{calls,protect}=slow(),store=new DesktopGrantStore(root,protect)
  writeFileSync(file(root),'sealed:three left')
  store.save(bytes('two left'))
  // A crash here forgets the grant. It does not bring back the one with more left.
  expect(existsSync(file(root))).toBe(false)
  store.save(bytes('one left'));store.save(bytes('none left'))
  expect(calls.map(call=>call.text)).toEqual(['two left'])
  calls[0]!.end();await turn();expect(existsSync(file(root))).toBe(false)
  expect(calls.map(call=>call.text)).toEqual(['two left','none left'])
  calls[1]!.end();await store.settled()
  expect(readFileSync(file(root),'utf8')).toBe('sealed:none left');expect(readdirSync(root)).toHaveLength(1)
})
test('a grant that was taken back does not return when its write ends late',async()=>{
  const root=folder(),{calls,protect}=slow(),store=new DesktopGrantStore(root,protect)
  store.save(bytes('one'));store.clear();calls[0]!.end();await store.settled()
  expect(readdirSync(root)).toEqual([])
  // A new one after it counts again.
  store.save(bytes('two'));store.clear();store.save(bytes('three'))
  calls[1]!.end();await turn();calls[2]!.end();await store.settled()
  expect(readFileSync(file(root),'utf8')).toBe('sealed:three')
})
test('a write that fails leaves no grant and no part of one, and the next one is written',async()=>{
  const root=folder(),{calls,protect}=slow(),store=new DesktopGrantStore(root,protect)
  store.save(bytes('one'));calls[0]!.end(Error('PowerShell'));await store.settled()
  expect(readdirSync(root)).toEqual([])
  store.save(bytes('two'));calls[1]!.end();await store.settled()
  expect(readFileSync(file(root),'utf8')).toBe('sealed:two')
})
test('tells a system that was too slow from a grant that cannot be read',async()=>{
  const root=folder();writeFileSync(file(root),'x')
  await expect(new DesktopGrantStore(root,async()=>{throw Object.assign(Error('stopped'),{killed:true})}).load()).rejects.toThrow('grant-timeout')
  await expect(new DesktopGrantStore(root,async()=>{throw Error('altered')}).load()).rejects.toThrow('altered')
})
test.skipIf(process.platform!=='win32')('the host keeps running while Windows seals and opens a grant',async()=>{
  const root=folder(),store=new DesktopGrantStore(root);let ticks=0
  const timer=setInterval(()=>ticks++,5)
  try{
    store.save(bytes('synthetic grant'));await store.settled();expect(ticks).toBeGreaterThan(3)
    expect(readFileSync(file(root)).includes('synthetic')).toBe(false)
    ticks=0;expect(new TextDecoder().decode((await store.load())!)).toBe('synthetic grant');expect(ticks).toBeGreaterThan(3)
  }finally{clearInterval(timer)}
})

function owner(load:()=>Promise<Uint8Array|null>){
  const root=folder(),profiles=desktopProfiles(root),profile={...defaults(randomUUID()),name:'Test',base:'https://mock.example.invalid/v1',model:'mock',auth:'optional' as const}
  profiles.save(profile);profiles.select(profile.id)
  let cleared=0
  const grants:GrantStore={durable:true,load,save(){},clear(){cleared++},async settled(){}},access=new OwnerAccess(root,profiles,()=>1,grants)
  const input={profile,provisioned:false,settings:{operations:[...operations],requests:null,tokens:null,minutes:null,remember:true,billing:'free',transient:false},consent:'confirmed-free'}
  return {profile,profiles,access,input,cleared:()=>cleared}
}
test('allows nothing until the remembered grant was read, and then what is right',async()=>{
  let end!:(data:null)=>void
  const {access,profile}=owner(()=>new Promise(done=>{end=done})),paired=access.pair('one')
  expect(access.status('one')).toBeNull();expect(()=>access.reserve('one',profile.id,'normal',1)).toThrow('authorization-required')
  end(null);await paired
  expect(access.status('one')).toMatchObject({requests:null})
})
test.each(['revoked','replaced'])('a grant that is read late does not undo that it was %s',async change=>{
  // A remembered grant of this very connection, so that nothing but the order can refuse it.
  let kept:Uint8Array|undefined
  const first=owner(async()=>null);await first.access.pair('one')
  const saved=first.access.activate('one',first.input)
  let end!:(data:Uint8Array)=>void
  const grants:GrantStore={durable:true,load:()=>new Promise(done=>{end=done}),save(data){kept=data},clear(){},async settled(){}}
  const again=new OwnerAccess('root',first.profiles,()=>1,grants);const writer=new OwnerAccess('root',first.profiles,()=>1,{...grants,load:async()=>null});await writer.pair('w')
  const old=writer.activate('w',first.input);expect(kept).toBeDefined()
  const paired=again.pair('two')
  const now=change==='replaced'?again.activate('two',first.input):undefined
  if(!now)again.revoke()
  end(kept!);await paired
  expect(again.status('two')?.version).toBe(now?.version);expect(now?.version).not.toBe(old.version);expect(saved.version).not.toBe(old.version)
})
test('a system that is too slow keeps the grant for the next start, and one that was altered goes',async()=>{
  const late=owner(async()=>{throw Error('grant-timeout')});await late.access.pair('one');expect(late.cleared()).toBe(0)
  const altered=owner(async()=>{throw Error('altered')});await altered.access.pair('one');expect(altered.cleared()).toBe(1)
})
test('pairing answers when the grant was read, and the host goes on meanwhile',async()=>{
  let end!:(data:null)=>void,asked!:()=>void
  const asking=new Promise<void>(done=>{asked=done}),grants:GrantStore={durable:true,load:()=>new Promise(done=>{end=done;asked()}),save(){},clear(){},async settled(){}}
  const host=await openLocal(new MemoryRepository(),undefined,false,folder(),undefined,[],{grants})
  try{
    let answered=false
    const pairing=fetch(host.origin+'/api/pair',{method:'POST',headers:{origin:host.origin,'content-type':'application/json'},body:JSON.stringify({code:host.link.split('=')[1]})}).then(reply=>{answered=true;return reply})
    await asking
    expect((await fetch(host.origin+'/api/session')).status).toBeGreaterThanOrEqual(400);expect(answered).toBe(false)
    end(null);expect((await pairing).ok).toBe(true)
  }finally{end(null);await host.close()}
})
