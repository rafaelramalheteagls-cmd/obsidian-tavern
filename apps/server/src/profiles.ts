import { connection, type Connection, type Catalog } from '@tavern/contracts'
import { ensure } from '@tavern/core'
import { destination,type HttpTransport } from '@tavern/provider-gateway'
import { nodeTransport } from '@tavern/provider-gateway/node'
import { hash } from './index.ts'
import type { CredentialVault,DocumentStore } from './platform.ts'
import { DesktopDocuments } from './desktop-documents.ts'
import { DesktopVault } from './desktop-vault.ts'

export function approved(value:unknown) {
  const profile=connection.parse(value)
  destination(profile.base)
  return profile
}
export const reference=(p:Connection)=>hash([p.id,p.base])
/** Owner validation and practice runs mark their data folder; such folders refuse ordinary provider use. */
export const restrictedRoot=(documents:DocumentStore)=>
  ['owner-validation.json','owner-validation.lock','first-nim-attempt.lock','second-nim-streaming.lock'].some(name=>documents.exists(name))
const file='connections.json'
/** Saved connections. Also carries the platform services that every connection consumer shares. */
export class Profiles {
  constructor(root:string,readonly documents:DocumentStore=new DesktopDocuments(root),
    readonly vault:CredentialVault=new DesktopVault(root),readonly transport:HttpTransport=nodeTransport) {}
  private read():{selected:string;profiles:Connection[]} {
    const text=this.documents.read(file)
    if(text===null) return {selected:'demo',profiles:[]}
    const data=JSON.parse(text)
    const profiles:Connection[]=data.profiles.map(approved)
    ensure(data.selected==='demo'||profiles.some(p=>p.id===data.selected),'invalid-profile')
    return {selected:data.selected,profiles}
  }
  private write(data:ReturnType<Profiles['read']>) {
    this.documents.write(file,JSON.stringify(data))
  }
  catalog():Catalog {
    const data=this.read()
    return {...(this.documents.exists('practice-v1')?{practice:true}:{}),selected:data.selected,profiles:data.profiles.map(p=>({...p,credentialRef:reference(p),
      provisioned:this.vault.has(p)}))}
  }
  save(value:unknown) {
    const p=approved(value), data=this.read()
    const prev=data.profiles.find(v=>v.id===p.id)
    ensure(prev || data.profiles.length<32,'profile-limit')
    if(prev && prev.base!==p.base) ensure(!this.vault.has(prev),'delete-credential-first')
    data.profiles=[...data.profiles.filter(v=>v.id!==p.id),p]
    this.write(data)
    return this.catalog()
  }
  select(id:string) {
    const data=this.read()
    ensure(id==='demo'||data.profiles.some(p=>p.id===id),'invalid-profile')
    this.write({...data,selected:id})
    return this.catalog()
  }
}
