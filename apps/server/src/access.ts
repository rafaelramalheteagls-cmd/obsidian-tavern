import { randomUUID } from 'node:crypto'
import { execFileSync } from 'node:child_process'
import { existsSync,readFileSync,renameSync,unlinkSync,writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { accessScope,activation,operations,type Access,type AccessReason,type AccessState,type Catalog } from '@tavern/contracts'
import { ensure } from '@tavern/core'
import { hash } from './index.ts'
import type { Profiles } from './profiles.ts'
import { powershell } from './vault.ts'
import { DesktopVault } from './desktop-vault.ts'
import type { CredentialVault,GrantStore } from './platform.ts'

type Saved=Catalog['profiles'][number]
type Stored={scope:Access;binding:string;profileHash?:string;standing?:true}
// Owner-chosen limits must never silently widen into unlimited standing access.
const limitedScope=(s:Access)=>s.requests!==null||s.tokens!==null||s.minutes!==null||operations.some(op=>!s.operations.includes(op))
function protect(bytes:Buffer,action:'Protect'|'Unprotect'){
  const script=`$ErrorActionPreference='Stop'
    Add-Type -AssemblyName System.Security
    $data=[Convert]::FromBase64String([Console]::In.ReadToEnd())
    $out=[Security.Cryptography.ProtectedData]::${action}($data,[Text.Encoding]::UTF8.GetBytes('Tavern live authorization v1'),'CurrentUser')
    [Console]::OpenStandardOutput().Write($out,0,$out.Length)`
  return execFileSync(powershell,['-NoProfile','-NonInteractive','-Command',script],
    {windowsHide:true,timeout:5000,input:bytes.toString('base64'),stdio:['pipe','pipe','ignore']})
}
/** Desktop grant store: a DPAPI-protected file on Windows; not kept across restarts elsewhere. */
export class DesktopGrantStore implements GrantStore{
  readonly durable=process.platform==='win32'
  private file:string
  // Earlier grants did not cover the campaign/session workflow. Preserve their files and require fresh consent.
  constructor(root:string){this.file=join(root,'live-access.v4.dpapi')}
  load(){return existsSync(this.file)?protect(readFileSync(this.file),'Unprotect'):null}
  save(data:Uint8Array){
    const tmp=this.file+'.'+randomUUID()
    writeFileSync(tmp,protect(Buffer.from(data),'Protect'),{flag:'wx',flush:true,mode:0o600})
    renameSync(tmp,this.file)
  }
  clear(){if(existsSync(this.file))unlinkSync(this.file)}
}
export class OwnerAccess {
  private current:Stored|undefined
  private owner=''
  private reason:AccessReason='not-enabled'
  // A ready profile is connected by default, like SillyTavern. Only an explicit disconnect pauses it.
  private paused=false
  // Holds no secret. While present, a restart never brings back unlimited standing access on its own:
  // it records an explicit disconnect, or owner-chosen limits that must not widen after a restart.
  private pauseFile:string
  private restricted:boolean
  constructor(private root:string,private profiles:Profiles,private now=Date.now,
    private grants:GrantStore=new DesktopGrantStore(root),private vault:CredentialVault=new DesktopVault(root)) {
    this.pauseFile=join(root,'live-access.paused')
    if(existsSync(this.pauseFile)){this.paused=true;this.reason='revoked'}
    this.restricted=['owner-validation.json','owner-validation.lock','first-nim-attempt.lock','second-nim-streaming.lock']
      .some(name=>existsSync(join(root,name)))
  }
  private selected(){
    const c=this.profiles.catalog()
    return c.profiles.find(p=>p.id===c.selected)
  }
  private binding(p:Saved){
    const cipher=p.provisioned?this.vault.fingerprint(p):null
    return hash([this.root,p,cipher])
  }
  // Called only on a fresh successful pairing. Never adopt a running session's grant.
  pair(owner:string){
    ensure(!this.owner,'forbidden')
    this.owner=owner
    if(this.restricted||!this.grants.durable)return
    try {
      const data=this.grants.load()
      if(!data)return
      const saved=JSON.parse(Buffer.from(data).toString())
      const scope=accessScope.parse(saved.scope)
      ensure(scope.remember===true,'forbidden')
      this.current={...saved,scope}
      this.status(owner)
    }catch{this.revoke('expired')}
  }
  revoke(reason:AccessReason='revoked'){
    // Ending owner-chosen limits pauses access instead of silently widening it to the unlimited default.
    if(reason==='revoked'||this.current&&!this.current.standing&&limitedScope(this.current.scope))this.pause(true)
    this.current=undefined
    this.reason=reason
    this.grants.clear()
  }
  private save(next:Stored){
    if(next.scope.remember&&this.grants.durable)this.grants.save(Buffer.from(JSON.stringify(next)))
    this.current=next
  }
  status(owner:string):Access|null {
    ensure(owner===this.owner && !!owner,'forbidden')
    const record=this.current
    if(!record)return this.standing()
    const p=this.selected()
    if(record.scope.expires!==null&&record.scope.expires<=this.now()) this.revoke('expired')
    else if(!p || p.id!==record.scope.profileId || (record.profileHash && record.profileHash!==this.profileHash(p))) this.revoke('profile-changed')
    else {
      try {
        if(record.binding!==this.binding(p)) this.revoke('credential-changed')
      } catch { this.revoke('credential-changed') }
    }
    if(!this.current)return this.standing()
    return structuredClone(record.scope)
  }
  /** Unlimited standing access for the selected ready profile. Changing the profile or key yields a new version. */
  private standing():Access|null{
    const p=this.selected()
    if(this.restricted||this.paused||!p||!p.model||(p.auth==='required'&&!p.provisioned))return null
    let binding:string
    try{binding=this.binding(p)}catch{return null}
    const digest=hash(['standing',binding,this.profileHash(p)])
    const version=[digest.slice(0,8),digest.slice(8,12),'4'+digest.slice(13,16),'8'+digest.slice(17,20),digest.slice(20,32)].join('-')
    const scope:Access={operations:['normal','continue','regenerate','alternative','impersonate','resume'],requests:null,tokens:null,
      // No consent field: the owner never acknowledged charges here, so none is recorded.
      minutes:null,remember:true,billing:'paid',version,profileId:p.id,expires:null,remaining:null,available:null}
    this.current={scope,binding,profileHash:this.profileHash(p),standing:true}
    this.reason='not-enabled'
    return structuredClone(scope)
  }
  private pause(persist:boolean){
    this.paused=persist
    if(persist)writeFileSync(this.pauseFile,'',{mode:0o600})
    else if(existsSync(this.pauseFile))unlinkSync(this.pauseFile)
  }
  private profileHash({credentialRef,provisioned,...profile}:Saved){return hash(profile)}
  describe(owner:string):AccessState {
    const scope=this.status(owner)
    return {scope,reason:scope?null:this.restricted?'restricted':this.reason}
  }
  activate(owner:string,input:unknown){
    ensure(!this.restricted && this.owner===owner && !!owner,'forbidden')
    const {profile,settings,consent,provisioned}=activation.parse(input)
    const p=this.selected()
    ensure(p && p.provisioned===provisioned,'stale')
    ensure(p.model,'model-required')
    const {credentialRef,provisioned:present,...stored}=p
    ensure(hash(stored)===hash(profile),'stale')
    ensure(p.auth!=='required'||present,'credential-unavailable')
    ensure(consent===(settings.billing==='paid'?'approve-charges':'confirmed-free'),'forbidden')
    ensure(settings.tokens===null||settings.tokens>p.maxOutput,'context-overflow')
    this.revoke();this.pause(false)
    // A grant with limits keeps the marker so that a restart pauses instead of falling back to unlimited access.
    if(limitedScope({...settings,consent,version:'',profileId:'',expires:null,remaining:null,available:null}))writeFileSync(this.pauseFile,'',{mode:0o600})
    const scope={...settings,consent,version:randomUUID(),profileId:p.id,expires:settings.minutes===null?null:this.now()+settings.minutes*60000,
      remaining:settings.requests,available:settings.tokens}
    this.save({scope,binding:this.binding(p),profileHash:this.profileHash(p)})
    return scope
  }
  reserve(owner:string,id:string,op:Access['operations'][number],tokens:number) {
    const s=this.status(owner)
    ensure(s && s.profileId===id && s.operations.includes(op),'authorization-required')
    ensure(Number.isSafeInteger(tokens)&&tokens>0&&(s.available===null||s.available>=tokens),'budget-exhausted')
    const remaining=s.remaining===null?null:s.remaining-1
    const available=s.available===null?null:s.available-tokens
    if(remaining===0)this.revoke('requests-exhausted')
    else if(available===0)this.revoke('tokens-exhausted')
    else if(remaining!==null||available!==null)this.save({...this.current!,scope:{...s,remaining,available}})
    return s
  }
}
