import type {FileSource} from '@tavern/contracts'
import type {BackupFile,BackupFolder} from '@tavern/server/platform'
import {base64,piece} from '../save-file.ts'
import type {Native} from './native-client.ts'

const partial='.partial'
const bytesOf=(text:string)=>Uint8Array.from(atob(text),letter=>letter.charCodeAt(0))

/** Android backup folder: the app's own files, or one folder the owner picked on the system screen. */
export class NativeBackupFolder implements BackupFolder{
  /** The native side reads an empty name as the app's own files. */
  readonly usual=''
  readonly inside=true
  constructor(private native:Native){}
  /** The system names a picked folder by address. Local storage ends in the path the owner saw, such as primary:Documents/Tavern. */
  name(folder:string){
    let id=''
    try{id=decodeURIComponent(folder.split('/').at(-1)!)}catch{/* Not readable; shown without a name. */}
    return /^[\w-]+:(.+)$/s.exec(id)?.[1]??''
  }
  async check(folder:string){
    await this.native.call('copiesCheck',{folder})
    return folder
  }
  async settled(folder:string){await this.native.call('copiesKeep',{folder})}
  async list(folder:string){return (await this.native.call('copiesList',{folder}) as {files:BackupFile[]}).files}
  async write(folder:string,name:string,file:Blob,check:(written:FileSource)=>Promise<void>){
    await this.native.call('copiesBegin',{folder,name})
    try{
      for(let at=0;at<file.size;at+=piece)
        await this.native.call('copiesWrite',{data:base64(new Uint8Array(await file.slice(at,at+piece).arrayBuffer()))})
      await this.native.call('copiesEnd',{step:'written'})
      await check(await this.open(folder,name+partial))
      await this.native.call('copiesEnd',{step:'keep'})
    }catch(error){
      await this.native.call('copiesEnd',{step:'drop'}).catch(()=>{/* Already failing; report the first error. */})
      throw error
    }
  }
  async open(folder:string,name:string):Promise<FileSource>{
    const size=(await this.list(folder)).find(file=>file.name===name)?.bytes
    if(size===undefined)throw Error('copies')
    return {size,read:async(from,to)=>{
      const out=new Uint8Array(Math.max(0,Math.min(to,size)-from))
      for(let at=0;at<out.length;){
        const {data}=await this.native.call('copiesRead',{folder,name,at:from+at,length:Math.min(piece,out.length-at)}) as {data:string}
        const bytes=bytesOf(data)
        if(!bytes.length||at+bytes.length>out.length)throw Error('copies')
        out.set(bytes,at)
        at+=bytes.length
      }
      return out
    }}
  }
  async remove(folder:string,name:string){await this.native.call('copiesRemove',{folder,name})}
}
