import { inflateSync } from 'node:zlib'
import { nodeTransport } from '@tavern/provider-gateway/node'
import { DesktopDocuments } from './desktop-documents.ts'
import { DesktopGrantStore } from './desktop-grant-store.ts'
import { DesktopVault } from './desktop-vault.ts'
import { OwnerAccess } from './access.ts'
import { Profiles } from './profiles.ts'
import type { CredentialVault,DocumentStore } from './platform.ts'

/** Windows composition of saved connections: JSON documents, the DPAPI vault and Node HTTPS, all in `root`. */
export function desktopProfiles(root:string,options:{documents?:DocumentStore;vault?:CredentialVault}={}){
  return new Profiles({documents:options.documents??new DesktopDocuments(root),vault:options.vault??new DesktopVault(root),transport:nodeTransport})
}
/** Windows composition of owner access: the DPAPI grant file in `root`. */
export const desktopAccess=(root:string,profiles:Profiles,now:()=>number=Date.now)=>
  new OwnerAccess(root,profiles,now,new DesktopGrantStore(root))
/** zlib inflate for compressed PNG card chunks, bounded by the caller's output limit. */
export const nodeInflate=(data:Uint8Array,maxOutputLength:number)=>new Uint8Array(inflateSync(data,{maxOutputLength}))
