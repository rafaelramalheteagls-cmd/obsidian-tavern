import {lstatSync,rmSync} from 'node:fs'
import {basename,join} from 'node:path'
import {DatabaseSync} from 'node:sqlite'
import type {IndexFiles} from './platform.ts'

const sidecars=['','-journal','-wal','-shm']

/** Desktop index files: node:sqlite files directly in the data folder. Never follows a link. */
export class DesktopIndexFiles implements IndexFiles{
  constructor(private root:string){}
  private paths(name:string){
    if(!name||basename(name)!==name||name.startsWith('.'))throw Error('invalid-index-name')
    return sidecars.map(suffix=>join(this.root,name)+suffix)
  }
  stat(name:string,unsafe:string){
    const stats=this.paths(name).map(path=>{
      const stat=lstatSync(path,{throwIfNoEntry:false})
      if(stat&&(!stat.isFile()||stat.nlink!==1))throw Error(unsafe)
      return stat
    })
    return {exists:!!stats[0],bytes:stats.reduce((sum,stat)=>sum+(stat?.size??0),0)}
  }
  open(name:string){return new DatabaseSync(this.paths(name)[0]!,{enableForeignKeyConstraints:true})}
  remove(name:string){for(const path of this.paths(name))rmSync(path,{force:true})}
}
