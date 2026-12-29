import { randomUUID } from 'node:crypto'
import { existsSync,readFileSync,renameSync,rmSync,unlinkSync,writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { runPowershell } from './vault.ts'
import type { GrantStore } from './platform.ts'

export type Protect=(bytes:Buffer,action:'Protect'|'Unprotect')=>Promise<Buffer>
const dpapi:Protect=(bytes,action)=>runPowershell(`$ErrorActionPreference='Stop'
    Add-Type -AssemblyName System.Security
    $data=[Convert]::FromBase64String([Console]::In.ReadToEnd())
    $out=[Security.Cryptography.ProtectedData]::${action}($data,[Text.Encoding]::UTF8.GetBytes('Tavern live authorization v1'),'CurrentUser')
    [Console]::OpenStandardOutput().Write($out,0,$out.Length)`,bytes.toString('base64'))
/** Desktop grant store: a DPAPI-protected file on Windows; not kept across restarts elsewhere. */
export class DesktopGrantStore implements GrantStore{
  readonly durable=process.platform==='win32'
  private file:string
  /** What still has to be written. Newer ones replace it, and clearing takes it away. */
  private next:Buffer|undefined
  /** Counts saves and clears: whatever was encrypted for an older one is thrown away. */
  private version=0
  private writing:Promise<void>|undefined
  // Earlier grants did not cover the campaign/session workflow. Preserve their files and require fresh consent.
  constructor(root:string,private protect:Protect=dpapi){this.file=join(root,'live-access.v4.dpapi')}
  async load(){
    if(!existsSync(this.file))return null
    try{return await this.protect(readFileSync(this.file),'Unprotect')}
    catch(error){throw (error as {killed?:boolean}).killed?Error('grant-timeout'):error}
  }
  save(data:Uint8Array){
    this.clear()
    this.next=Buffer.from(data)
    this.writing??=this.write().finally(()=>{this.writing=undefined})
  }
  private async write(){
    while(this.next){
      const data=this.next,version=this.version,tmp=this.file+'.'+randomUUID()
      this.next=undefined
      try{
        const cipher=await this.protect(data,'Protect')
        if(version!==this.version)continue
        writeFileSync(tmp,cipher,{flag:'wx',flush:true,mode:0o600})
        renameSync(tmp,this.file)
      }catch{
        // The grant holds for this session and is asked for again after a restart.
        try{rmSync(tmp,{force:true})}catch{ /* Only ciphertext could remain. */ }
      }
    }
  }
  clear(){
    this.version++;this.next=undefined
    if(existsSync(this.file))unlinkSync(this.file)
  }
  async settled(){await this.writing}
}
