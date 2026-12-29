import { existsSync,readFileSync } from 'node:fs'
import { join } from 'node:path'
import type { Connection } from '@tavern/contracts'
import type { CredentialVault } from './platform.ts'
import { reference } from './profiles.ts'
import { deleteCredential,storeCredential,unlock } from './vault.ts'

// The ciphertext file name matches vault.ts; it is computed here so tests can replace the vault functions alone.
const pathFor=(root:string,p:Connection)=>join(root,reference(p)+'.dpapi')

/** Desktop vault: DPAPI ciphertext files in the data folder (owner-only plain files outside Windows). */
export class DesktopVault implements CredentialVault{
  constructor(private root:string){}
  async store(p:Connection,key:string){await storeCredential(this.root,p,key)}
  async remove(p:Connection){deleteCredential(this.root,p)}
  async unlock(p:Connection){return unlock(this.root,p)}
  has(p:Connection){return existsSync(pathFor(this.root,p))}
  fingerprint(p:Connection){return readFileSync(pathFor(this.root,p)).toString('base64')}
}
