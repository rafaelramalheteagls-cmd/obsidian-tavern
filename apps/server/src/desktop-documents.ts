import { randomUUID } from 'node:crypto'
import { existsSync,readFileSync,renameSync,rmSync,writeFileSync } from 'node:fs'
import { basename,join } from 'node:path'
import type { DocumentStore } from './platform.ts'

/** Desktop documents: owner-only files directly in the data folder, replaced through a temporary file. */
export class DesktopDocuments implements DocumentStore{
  constructor(private root:string){}
  private path(name:string){
    if(!name||basename(name)!==name||name.startsWith('.'))throw Error('invalid-document')
    return join(this.root,name)
  }
  read(name:string){
    const path=this.path(name)
    return existsSync(path)?readFileSync(path,'utf8'):null
  }
  write(name:string,text:string){
    const path=this.path(name),temporary=path+'.'+randomUUID()
    writeFileSync(temporary,text,{flag:'wx',mode:0o600})
    try{renameSync(temporary,path)}catch(error){rmSync(temporary,{force:true});throw error}
  }
  create(name:string,text:string){writeFileSync(this.path(name),text,{flag:'wx',flush:true,mode:0o600})}
  exists(name:string){return existsSync(this.path(name))}
  remove(name:string){rmSync(this.path(name),{force:true})}
}
