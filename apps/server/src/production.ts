import type { Connection } from '@tavern/contracts'
import { ProductionGateway,isWritingOperation,type Permit } from '@tavern/provider-gateway'
import { ensure,type TokenEstimator } from '@tavern/core'
import type { Profiles } from './profiles.ts'
import type { CredentialVault } from './platform.ts'

// Only the host can mint a permit after consuming a reviewed operation.
export function production(profiles:Profiles,permit:Permit,check?:(p:Connection)=>void,effective?:Connection,counter?:TokenEstimator,
  vault:CredentialVault=profiles.vault) {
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
  const unchanged=()=>ensure(JSON.stringify(selected())===JSON.stringify(snapshot),'authorization-required')
  return new ProductionGateway(projected,profiles.transport,async()=>{
    unchanged()
    if(snapshot.auth==='optional' && !snapshot.provisioned) return null
    const stored=()=>vault.has(snapshot)?vault.fingerprint(snapshot):null,before=stored(),key=await vault.unlock(snapshot)
    // Opening a key can take seconds. Nothing is sent for a connection or key that was changed or deleted meanwhile.
    unchanged()
    ensure(stored()===before,'authorization-required')
    return key
  },permit,counter)
}

// A separate constructor keeps the selected-profile rule above unconditional.
// Recheck even keyless bindings and recheck after DNS before opening a socket.
export function productionGrammar(profiles:Profiles,permit:import('@tavern/provider-gateway').GrammarPermit,
  effective:Connection,verify:()=>void,counter:TokenEstimator,vault:CredentialVault=profiles.vault){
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
  return new ProductionGateway(effective,profiles.transport,async()=>{
    const current=saved()
    if(current.auth==='keyless'||current.auth==='optional'&&!current.provisioned)return null
    const key=await vault.unlock(current)
    saved()
    return key
  },permit,counter,event=>{if(event==='dnsResolved')saved()})
}
