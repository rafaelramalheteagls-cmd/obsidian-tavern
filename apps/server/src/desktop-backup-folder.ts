import {randomUUID} from 'node:crypto'
import {existsSync,mkdirSync,openAsBlob,readdirSync,renameSync,rmSync,statSync,writeFileSync} from 'node:fs'
import {open} from 'node:fs/promises'
import {basename,isAbsolute,join,normalize} from 'node:path'
import type {BackupFolder} from './platform.ts'

const partial='.partial'
const plain=(name:string)=>{
  if(!name||basename(name)!==name||name.startsWith('.'))throw Error('backup-folder')
  return name
}
/** Windows backup folder: ordinary files the owner can also copy by hand. */
export class DesktopBackupFolder implements BackupFolder{
  constructor(readonly usual:string){}
  check(folder:string){
    // Only a local or mapped drive: opening \\server\share would send the Windows sign-in to that server.
    if(!isAbsolute(folder)||process.platform==='win32'&&!/^[a-z]:[\\/]/i.test(folder))throw Error('backup-folder')
    const place=normalize(folder)
    mkdirSync(place,{recursive:true})
    const probe=join(place,'obsidian-tavern-'+randomUUID()+partial)
    try{writeFileSync(probe,'',{flag:'wx'})}finally{rmSync(probe,{force:true})}
    return place
  }
  list(folder:string){
    return readdirSync(folder,{withFileTypes:true}).filter(entry=>entry.isFile())
      .map(({name})=>({name,bytes:statSync(join(folder,name)).size}))
  }
  async write(folder:string,name:string,file:Blob,check:(written:Blob)=>Promise<void>){
    const path=join(folder,plain(name)),temporary=path+partial
    if(existsSync(path))throw Error('backup-folder')
    try{
      const out=await open(temporary,'w',0o600)
      try{
        for await(const chunk of file.stream())await out.writeFile(chunk)
        await out.sync()
      }finally{await out.close()}
      await check(await openAsBlob(temporary))
      renameSync(temporary,path)
    }catch(error){rmSync(temporary,{force:true});throw error}
  }
  async open(folder:string,name:string){return openAsBlob(join(folder,plain(name)))}
  remove(folder:string,name:string){rmSync(join(folder,plain(name)),{force:true})}
}
