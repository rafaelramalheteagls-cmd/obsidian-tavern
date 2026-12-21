import { randomUUID } from 'node:crypto'
import { execFileSync } from 'node:child_process'
import { existsSync,readFileSync,renameSync,unlinkSync,writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { powershell } from './vault.ts'
import type { GrantStore } from './platform.ts'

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
