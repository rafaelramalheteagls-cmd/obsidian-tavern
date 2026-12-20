import {expect,test} from 'vitest'
import {randomUUID} from 'node:crypto'
import {mkdtempSync} from 'node:fs'
import {join} from 'node:path'
import {defaults,type Connection} from '@tavern/contracts'
import {OwnerAccess} from './src/access.ts'
import {Profiles} from './src/profiles.ts'
import type {CredentialVault,GrantStore} from './src/platform.ts'

// In-memory platform services, shaped like the ones the Android host will inject.
function memoryGrants():GrantStore&{data:Uint8Array|null;tampered:boolean}{
  return {durable:true,data:null,tampered:false,
    load(){if(this.tampered)throw Error('tampered');return this.data},
    save(data){this.data=new Uint8Array(data)},
    clear(){this.data=null}}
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
function setup(){
  const dir=mkdtempSync(join(process.env.TAVERN_TEST_ROOT!,'platform-'))
  const profiles=new Profiles(dir)
  const profile={...defaults(randomUUID()),name:'Test',base:'https://mock.example.invalid/v1',model:'mock',auth:'optional' as const}
  profiles.save(profile);profiles.select(profile.id)
  const grants=memoryGrants(),vault=memoryVault()
  const fresh=()=>new OwnerAccess(dir,profiles,()=>1,grants,vault)
  const input={profile,provisioned:false,settings:{operations:['normal'],requests:3,tokens:1200,minutes:null,
    remember:true,billing:'free',transient:false},consent:'confirmed-free'}
  return {profile,grants,vault,fresh,input}
}

test('a remembered grant is kept in the injected store and restored on the next pairing',()=>{
  const {grants,fresh,input,profile}=setup()
  const first=fresh()
  first.pair('one')
  const scope=first.activate('one',input)
  expect(grants.data).not.toBeNull()
  first.reserve('one',profile.id,'normal',100)
  const restored=fresh()
  restored.pair('two')
  expect(restored.status('two')).toEqual({...scope,remaining:2,available:1100})
})

test('an unreadable grant store fails closed',()=>{
  const {grants,fresh,input}=setup()
  const first=fresh()
  first.pair('one')
  first.activate('one',input)
  grants.tampered=true
  const restored=fresh()
  restored.pair('two')
  expect(restored.describe('two').reason).toBe('expired')
  expect(grants.data).toBeNull()
})

test('a non-durable grant store never keeps a remembered grant',()=>{
  const {grants,fresh,input}=setup()
  Object.defineProperty(grants,'durable',{value:false})
  const access=fresh()
  access.pair('one')
  access.activate('one',input)
  expect(grants.data).toBeNull()
})
