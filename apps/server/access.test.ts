import { test,expect } from 'vitest'
import { randomUUID } from 'node:crypto'
import { execFileSync } from 'node:child_process'
import { join } from 'node:path'
import { mkdtempSync,renameSync,existsSync,writeFileSync } from 'node:fs'
import { defaults,operations } from '@tavern/contracts'
import {reference} from './src/profiles.ts'
import { hash } from './src/index.ts'
import { powershell } from './src/vault.ts'
import {desktopProfiles} from './src/desktop-platform.ts'
import {desktopAccess} from './src/desktop-platform.ts'

async function setup(){
  const dir=mkdtempSync(join(process.env.TAVERN_TEST_ROOT!,'access-'))
  const profiles=desktopProfiles(dir)
  const profile={...defaults(randomUUID()),name:'Test',base:'https://mock.example.invalid/v1',model:'mock',auth:'optional' as const}
  profiles.save(profile);profiles.select(profile.id)
  let time=1
  // A restart, after what was remembered is on the disk.
  const opened:ReturnType<typeof desktopAccess>[]=[]
  const fresh=async()=>{
    for(const other of opened)await other.settled()
    const access=desktopAccess(dir,profiles,()=>time)
    opened.push(access)
    return access
  }
  const access=await fresh()
  await access.pair('one')
  const input={profile,provisioned:false,settings:{operations:['normal'],requests:2,tokens:1200,minutes:1,remember:false,billing:'free',transient:false},consent:'confirmed-free'}
  return {access,dir,input,profile,profiles,fresh,expire:()=>{time+=60000}}
}
test.each(['model','auth','base','parameters','protocol','prompt-cache','credential','revoke','expiry','selection'])('invalidate owner access on %s',async change=>{
  const {access,dir,input,profile,profiles,expire}=await setup()
  access.activate('one',input)
  if(change==='expiry')expire()
  if(change==='selection')profiles.select('demo')
  if(change==='model')profiles.save({...profile,model:'new'})
  if(change==='base')profiles.save({...profile,base:'https://other.example.invalid'})
  if(change==='auth')profiles.save({...profile,auth:'keyless'})
  if(change==='parameters')profiles.save({...profile,temperature:1.2})
  if(change==='protocol')profiles.save({...profile,protocol:'anthropic-messages'})
  if(change==='prompt-cache')profiles.save({...profile,promptCache:false})
  if(change==='credential')writeFileSync(join(dir,reference(profile)+'.dpapi'),'fixture')
  if(change==='revoke')access.revoke()
  expect(access.describe('one')).toEqual({scope:null,reason:change==='expiry'?'expired':change==='revoke'?'revoked':change==='credential'?'credential-changed':'profile-changed'})
  expect(access.status('one')).toBeNull()
  expect(()=>access.reserve('one',profile.id,'normal',1)).toThrow()
})
test('credential replacement, stale approval and invalid destinations fail closed',async ()=>{
  const {access,dir,input,profile,profiles}=await setup()
  const path=join(dir,reference(profile)+'.dpapi')
  writeFileSync(path,'first')
  expect(()=>access.activate('one',input)).toThrow('stale')
  access.activate('one',{...input,provisioned:true})
  writeFileSync(path,'replacement')
  expect(access.status('one')).toBeNull()
  expect(()=>profiles.save({...profile,base:'http://192.168.0.2:9999'})).toThrow()
})
test('scope checks paid consent, session, operation and both remaining budgets',async ()=>{
  const {access,input,profile}=await setup()
  const paid={...input,settings:{...input.settings,billing:'paid'}}
  expect(()=>access.activate('one',paid)).toThrow()
  access.activate('one',{...paid,consent:'approve-charges'})
  expect(()=>access.status('two')).toThrow()
  expect(()=>access.reserve('one',profile.id,'continue',50)).toThrow()
  access.reserve('one',profile.id,'normal',700)
  expect(()=>access.reserve('one',profile.id,'normal',501)).toThrow('budget-exhausted')
  expect(access.status('one')?.available).toBe(500)
  access.reserve('one',profile.id,'normal',100)
  expect(access.status('one')).toBeNull()
})
test('restart restores remembered limits and never widens limited or disconnected access to the standing default',async ()=>{
  const {access,input,profile,fresh}=await setup()
  access.activate('one',input)
  const other=await fresh();await other.pair('other')
  // The limited grant was not remembered: a restart pauses instead of granting unlimited access.
  expect(other.describe('other')).toEqual({scope:null,reason:'revoked'})
  access.activate('one',{...input,settings:{...input.settings,remember:true}})
  access.reserve('one',profile.id,'normal',600)
  const restored=await fresh()
  expect(()=>restored.status('one')).toThrow()
  await restored.pair('new')
  expect(restored.status('new')).toMatchObject({remaining:1,available:600})
  restored.revoke()
  const end=await fresh();await end.pair('last')
  expect(end.describe('last')).toEqual({scope:null,reason:'revoked'})
})
test('an explicit disconnect survives a restart until the owner connects again',async ()=>{
  const {access,input,fresh}=await setup()
  const unlimited={...input,settings:{...input.settings,requests:null,tokens:null,minutes:null,operations:[...operations]}}
  access.activate('one',unlimited)
  const first=await fresh();await first.pair('first')
  expect(first.status('first')).toMatchObject({requests:null,tokens:null,minutes:null,remaining:null,available:null})
  first.revoke()
  const second=await fresh();await second.pair('second')
  expect(second.describe('second')).toEqual({scope:null,reason:'revoked'})
  second.activate('second',unlimited)
  const third=await fresh();await third.pair('third')
  expect(third.status('third')).toMatchObject({requests:null,tokens:null,minutes:null,remaining:null,available:null})
})
test('an isolated validation root cannot enable persistent access',async ()=>{
  const {dir,input,fresh}=await setup()
  writeFileSync(join(dir,'owner-validation.lock'),'reserved')
  const isolated=await fresh()
  await isolated.pair('owner')
  expect(()=>isolated.activate('owner',input)).toThrow('forbidden')
})

test('persistent ordinary access has explicit unlimited limits and preserves exact billing consent',async ()=>{
  const {access,input,profile,profiles,fresh,expire}=await setup()
  const ordinary={...input,settings:{operations:[...operations],requests:null,tokens:null,minutes:null,billing:'paid',remember:true}}
  expect(()=>access.activate('one',ordinary)).toThrow('forbidden')
  const scope=access.activate('one',{...ordinary,consent:'approve-charges'})
  expect(scope).toMatchObject({requests:null,tokens:null,minutes:null,remaining:null,available:null,expires:null,consent:'approve-charges'})
  expire()
  for(const operation of operations)access.reserve('one',profile.id,operation,24576)
  const restored=await fresh();await restored.pair('new')
  expect(restored.status('new')).toEqual(scope)
  profiles.save({...profile,model:'changed-model'})
  // An unlimited grant has nothing to widen: a profile edit moves to standing access instead of pausing.
  const next=restored.status('new')
  expect(next).toMatchObject({profileId:profile.id,requests:null,tokens:null,minutes:null})
  expect(next?.version).not.toBe(scope.version)
  const later=await fresh();await later.pair('later')
  expect(later.status('later')?.version).toBe(next?.version)
})

test('standing access records no billing consent the owner never gave',async ()=>{
  const {access}=await setup()
  const standing=access.status('one')
  expect(standing).not.toBeNull()
  expect(standing).not.toHaveProperty('consent')
})

test('restores the exact remaining limits and permissions from a pre-hotfix v4 record',async ()=>{
  const {dir,input,profile,profiles,fresh}=await setup()
  const scope={...input.settings,remember:true,operations:['normal'],version:randomUUID(),profileId:profile.id,
    expires:60001,remaining:1,available:650}
  const body={scope,profileHash:hash(profile),binding:hash([dir,profiles.catalog().profiles[0],null])}
  const script=`$ErrorActionPreference='Stop'
    Add-Type -AssemblyName System.Security
    $data=[Convert]::FromBase64String([Console]::In.ReadToEnd())
    $out=[Security.Cryptography.ProtectedData]::Protect($data,[Text.Encoding]::UTF8.GetBytes('Tavern live authorization v1'),'CurrentUser')
    [Console]::OpenStandardOutput().Write($out,0,$out.Length)`
  writeFileSync(join(dir,'live-access.v4.dpapi'),execFileSync(powershell,['-NoProfile','-NonInteractive','-Command',script],{
    windowsHide:true,timeout:5000,input:Buffer.from(JSON.stringify(body)).toString('base64')
  }))
  const restored=await fresh();await restored.pair('new')
  expect(restored.status('new')).toEqual(scope)
  expect(()=>restored.reserve('new',profile.id,'continue',50)).toThrow('authorization-required')
  expect(()=>restored.reserve('new',profile.id,'normal',651)).toThrow('budget-exhausted')
  restored.reserve('new',profile.id,'normal',600)
  expect(restored.describe('new')).toEqual({scope:null,reason:'requests-exhausted'})
})

test('phase 2.4 pairing ignores an otherwise valid remembered grant in the legacy file',async ()=>{
  const {access,dir,input,fresh}=await setup()
  access.activate('one',{...input,settings:{...input.settings,remember:true}})
  const legacy=join(dir,'live-access.dpapi')
  await access.settled()
  renameSync(join(dir,'live-access.v4.dpapi'),legacy)
  const restored=await fresh()
  await restored.pair('new')
  // The legacy grant is not adopted, and its owner-chosen limits do not widen to the standing default.
  expect(restored.describe('new')).toEqual({scope:null,reason:'revoked'})
  expect(existsSync(legacy)).toBe(true)
})

test('a ready profile is connected by default and an explicit disconnect pauses it',async ()=>{
  const {access,dir,profile,profiles}=await setup()
  const standing=access.status('one')
  expect(standing).toMatchObject({profileId:profile.id,requests:null,tokens:null,minutes:null,expires:null})
  expect(access.reserve('one',profile.id,'normal',100_000).version).toBe(standing!.version)
  profiles.save({...profile,temperature:1.1})
  expect(access.status('one')?.version).not.toBe(standing!.version)
  access.revoke()
  expect(access.describe('one')).toEqual({scope:null,reason:'revoked'})
  profiles.save({...profile,model:'missing-key'.slice(0,0)})
  expect(access.status('one')).toBeNull()
  void dir
})

test('reconnecting without limits clears a persisted pause',async ()=>{
  const {access,input,profile,fresh}=await setup()
  access.revoke()
  const restarted=await fresh();await restarted.pair('two')
  expect(restarted.describe('two')).toEqual({scope:null,reason:'revoked'})
  restarted.activate('two',input)
  const limited=await fresh();await limited.pair('three')
  expect(limited.status('three')).toBeNull()
  limited.activate('three',{...input,settings:{...input.settings,operations:[...operations],requests:null,tokens:null,minutes:null}})
  const free=await fresh();await free.pair('four')
  expect(free.status('four')).toMatchObject({requests:null,tokens:null,minutes:null,remaining:null,available:null})
  expect(free.reserve('four',profile.id,'normal',100).version).toBeTruthy()
})
