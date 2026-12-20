import type { Connection } from '@tavern/contracts'
import { ProductionGateway,isWritingOperation,type Permit } from '@tavern/provider-gateway'
import { ensure,type TokenEstimator } from '@tavern/core'
import { Profiles } from './profiles.ts'
import { DesktopVault } from './desktop-vault.ts'
import type { CredentialVault } from './platform.ts'

// Only the host can mint a permit after consuming a reviewed operation.
export function production(root:string,permit:Permit,check?:(p:Connection)=>void,effective?:Connection,counter?:TokenEstimator,
  vault:CredentialVault=new DesktopVault(root)) {
  const profiles=new Profiles(root)
  const selected=()=>{
    const catalog=profiles.catalog()
    const p=catalog.profiles.find(p=>p.id===catalog.selected)
    ensure(p && p.id===permit.profileId && p.base===permit.base && p.model===permit.model,'authorization-required')
    check?.(p)
    return p
  }
  const snapshot=selected()
  const projected=effective??snapshot
  ensure(projected.id===snapshot.id&&projected.base===snapshot.base&&projected.model===snapshot.model&&
    projected.contextLimit<=snapshot.contextLimit&&projected.maxOutput<=snapshot.maxOutput&&(!projected.streaming||snapshot.streaming),'stale')
  return new ProductionGateway(projected,()=>{
    ensure(JSON.stringify(selected())===JSON.stringify(snapshot),'authorization-required')
    if(snapshot.auth==='optional' && !snapshot.provisioned) return null
    return vault.unlock(snapshot)
  },permit,counter)
}

// A separate constructor keeps the selected-profile rule above unconditional.
// Recheck even keyless bindings and recheck after DNS before opening a socket.
export function productionGrammar(root:string,permit:import('@tavern/provider-gateway').GrammarPermit,
  effective:Connection,verify:()=>void,counter:TokenEstimator,vault:CredentialVault=new DesktopVault(root)){
  const profiles=new Profiles(root)
  const saved=()=>{
    ensure(isWritingOperation(permit.operation)&&permit.expires>Date.now()&&permit.bodyHash,'authorization-required')
    const profile=profiles.catalog().profiles.find(item=>item.id===permit.profileId)
    ensure(profile&&profile.model===permit.model&&profile.base===permit.base,'stale')
    verify()
    return profile
  }
  const initial=saved()
  ensure(effective.id===initial.id&&effective.model===initial.model&&effective.base===initial.base&&
    effective.auth===initial.auth&&effective.contextLimit<=initial.contextLimit&&effective.maxOutput<=initial.maxOutput&&
    effective.timeoutMs<=initial.timeoutMs&&effective.supported.every(k=>initial.supported.includes(k)),'stale')
  return new ProductionGateway(effective,()=>{
    const current=saved()
    if(current.auth==='keyless'||current.auth==='optional'&&!current.provisioned)return null
    return vault.unlock(current)
  },permit,counter,event=>{if(event==='dnsResolved')saved()})
}
