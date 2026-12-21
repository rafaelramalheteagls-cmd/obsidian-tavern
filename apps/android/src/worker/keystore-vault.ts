import type {Connection} from '@tavern/contracts'
import {ensure} from '@tavern/core'
import type {SqlDatabase} from '@tavern/database'
import type {CredentialVault} from '@tavern/server/platform'
import {reference} from '@tavern/server/profiles'
import type {Native} from './native-client.ts'

/**
 * Android vault: the key is sealed by the Android Keystore (AES-GCM, key not exportable) with the profile
 * id and destination as associated data, so a sealed key cannot be opened for another profile or base.
 * Only the sealed text is stored, in the app's files database.
 */
export class KeystoreVault implements CredentialVault{
  constructor(private db:SqlDatabase,private native:Native){
    db.exec('CREATE TABLE IF NOT EXISTS credentials(reference TEXT PRIMARY KEY,sealed TEXT NOT NULL) STRICT')
  }
  private sealed(p:Connection){
    const row=this.db.prepare('SELECT sealed FROM credentials WHERE reference=?').get(reference(p))
    return row?String(row.sealed):null
  }
  async store(p:Connection,key:string){
    ensure(/^[!-~]{8,1024}$/.test(key),'credential-storage')
    const binding=reference(p)
    let sealed:string
    try{sealed=String((await this.native.call('seal',{text:key,binding}) as {sealed:string}).sealed)}
    catch{throw Error('credential-storage')}
    this.db.prepare('INSERT INTO credentials(reference,sealed) VALUES(?,?) ON CONFLICT(reference) DO UPDATE SET sealed=excluded.sealed').run(binding,sealed)
  }
  async remove(p:Connection){
    this.db.prepare('DELETE FROM credentials WHERE reference=?').run(reference(p))
  }
  async unlock(p:Connection){
    const sealed=this.sealed(p)
    ensure(sealed,'credential-unavailable')
    let key:string
    try{key=String((await this.native.call('open',{sealed,binding:reference(p)}) as {text:string}).text)}
    catch{throw Error('credential-unavailable')}
    ensure(/^[!-~]{8,1024}$/.test(key),'credential-unavailable')
    return key
  }
  has(p:Connection){return this.sealed(p)!==null}
  fingerprint(p:Connection){
    const sealed=this.sealed(p)
    ensure(sealed,'credential-unavailable')
    return sealed
  }
}
