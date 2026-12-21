import {randomUUID} from 'node:crypto'
import {lstatSync,mkdirSync,readFileSync,realpathSync,renameSync,unlinkSync,writeFileSync} from 'node:fs'
import {join} from 'node:path'
import {ensure} from '@tavern/core'
import {CharacterAssets} from './character-assets.ts'
import type {AssetFiles,ImageCodec} from './platform.ts'
import {sharpCodec} from './sharp-codec.ts'

/** Desktop asset files: `character-assets/<id>.webp` under the real data folder. Never follows a link. */
export class DesktopAssetFiles implements AssetFiles{
  private readonly directory:string
  constructor(dataRoot:string){this.directory=join(realpathSync(dataRoot),'character-assets')}
  private path(id:string,create=false){
    ensure(/^[0-9a-f]{64}$/.test(id),'unsafe-asset-path')
    if(create)mkdirSync(this.directory,{recursive:true,mode:0o700})
    const directory=lstatSync(this.directory,{throwIfNoEntry:false})
    ensure(!directory||(directory.isDirectory()&&!directory.isSymbolicLink()&&realpathSync(this.directory)===this.directory),'unsafe-asset-path')
    return join(this.directory,id+'.webp')
  }
  private file(path:string){
    const stat=lstatSync(path,{throwIfNoEntry:false})
    ensure(!stat||(stat.isFile()&&!stat.isSymbolicLink()&&stat.nlink===1),'unsafe-asset-path')
    return stat
  }
  size(id:string){return this.file(this.path(id))?.size??null}
  read(id:string){return readFileSync(this.path(id))}
  create(id:string,bytes:Uint8Array){
    const path=this.path(id,true)
    if(this.file(path))return false
    const temp=path+'.'+randomUUID()
    writeFileSync(temp,bytes,{flag:'wx',mode:0o600})
    try {renameSync(temp,path)}catch(error){unlinkSync(temp);throw error}
    return true
  }
  remove(id:string){
    const path=this.path(id)
    if(this.file(path))unlinkSync(path)
  }
}

/** The Windows composition of character assets: desktop files and the sharp codec. */
export const desktopAssets=(dataRoot:string,codec:ImageCodec=sharpCodec)=>new CharacterAssets(new DesktopAssetFiles(dataRoot),codec)
