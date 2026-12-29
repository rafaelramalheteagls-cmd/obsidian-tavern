import { execFile } from 'node:child_process'
import { join } from 'node:path'
import { randomUUID } from 'node:crypto'
import { readFileSync,renameSync,rmSync,writeFileSync } from 'node:fs'
import type { Connection } from '@tavern/contracts'
import { reference } from './profiles.ts'

export const powershell=join(process.env.SystemRoot??'C:\\Windows','System32','WindowsPowerShell','v1.0','powershell.exe')
const pathFor=(root:string,p:Connection)=>join(root,reference(p)+'.dpapi')
// Starting PowerShell usually takes under a second, but a busy computer can need much longer. The host keeps
// serving everything else meanwhile, so a slow start only delays this key instead of refusing it.
const timeout=30000
// Outside Windows there is no DPAPI. Like SillyTavern's secrets.json, the key is kept in an
// owner-only file (mode 0600) in the data folder and never sent to the browser.
const plainPrefix=Buffer.from('tavern-local-v1:')
/** Runs a script of the app in Windows PowerShell. The host goes on meanwhile. */
export function runPowershell(command:string,input:string):Promise<Buffer>{
  return new Promise((done,fail)=>{
    const child=execFile(powershell,['-NoProfile','-NonInteractive','-Command',command],
      {windowsHide:true,timeout,encoding:'buffer',maxBuffer:65536},(error,output)=>error?fail(error):done(output))
    // A process that ends early closes its input; its exit already reports the failure.
    child.stdin!.on('error',()=>{})
    child.stdin!.end(input)
  })
}
async function dpapi(action:'Protect'|'Unprotect',data:Buffer,p:Connection):Promise<Buffer>{
  if(process.platform!=='win32'){
    if(action==='Protect')return Buffer.concat([plainPrefix,Buffer.from(data.toString('base64'))])
    if(!data.subarray(0,plainPrefix.length).equals(plainPrefix))throw Error('credential-unavailable')
    return Buffer.from(data.subarray(plainPrefix.length).toString(),'base64')
  }
  const input=JSON.stringify([data.toString('base64'),Buffer.from(JSON.stringify([p.id,p.base])).toString('base64')])
  const command=`$ErrorActionPreference='Stop'
    Add-Type -AssemblyName System.Security
    $v = [Console]::In.ReadToEnd() | ConvertFrom-Json
    $data = [Convert]::FromBase64String($v[0])
    $entropy = [Convert]::FromBase64String($v[1])
    try {
      $result = [Security.Cryptography.ProtectedData]::${action}($data,$entropy,'CurrentUser')
      [Console]::OpenStandardOutput().Write($result,0,$result.Length)
    } finally {
      [Array]::Clear($data,0,$data.Length)
      if ($result) { [Array]::Clear($result,0,$result.Length) }
    }`
  return runPowershell(command,input)
}

// The host accepts new input but never exposes an unlock operation to the browser.
export async function storeCredential(root:string,p:Connection,key:string){
  const path=pathFor(root,p),temp=path+'.'+randomUUID()
  const plain=Buffer.from(key,'utf16le')
  try {
    writeFileSync(temp,await dpapi('Protect',plain,p),{flag:'wx',flush:true,mode:0o600})
    renameSync(temp,path)
  }catch{
    try{rmSync(temp,{force:true})}catch{ /* Only ciphertext could remain. */ }
    throw Error('credential-storage')
  }finally{plain.fill(0)}
}

export function deleteCredential(root:string,p:Connection){
  try{rmSync(pathFor(root,p),{force:true})}catch{throw Error('credential-storage')}
}

export async function unlock(root:string,p:Connection) {
  try {
    const bytes=await dpapi('Unprotect',readFileSync(pathFor(root,p)),p)
    try {
      const key=bytes.toString('utf16le')
      if(!/^[!-~]{8,1024}$/.test(key)) throw Error()
      return key
    } finally { bytes.fill(0) }
  } catch { throw Error('credential-unavailable') }
}

