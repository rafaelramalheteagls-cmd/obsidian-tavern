import {backupImage,backupManifest,backupPartLimit,type BackupManifest} from './backup.ts'
import {ZipReader,ZipWriter,type FileSource} from './zip.ts'

type Bytes=Uint8Array<ArrayBuffer>
export type BackupProgress=(done:number,total:number)=>void
export type OpenBackup={manifest:BackupManifest;zip:ZipReader}

/** Packs a snapshot into one file, reading each part and image only when its turn comes. */
export async function packBackup(manifest:BackupManifest,part:(index:number)=>Bytes|Promise<Bytes>,image:(id:string)=>Bytes|Promise<Bytes>,
  progress?:BackupProgress){
  const zip=new ZipWriter(),total=manifest.parts.length+manifest.images.length
  let done=0
  await zip.add('manifest.json',new TextEncoder().encode(JSON.stringify(manifest,null,1)),true)
  for(const [index,name] of manifest.parts.entries()){
    await zip.add(name,await part(index),true)
    progress?.(++done,total)
  }
  for(const id of manifest.images){
    await zip.add(backupImage(id),await image(id),false)
    progress?.(++done,total)
  }
  return zip.finish()
}

/** Reads what a backup file holds. Nothing is sent or changed. */
export async function openBackup(file:Blob|FileSource):Promise<OpenBackup>{
  let zip:ZipReader,value:unknown
  try{
    zip=await ZipReader.open(file)
    value=JSON.parse(new TextDecoder().decode(await zip.read('manifest.json',8*1024*1024)))
  }catch{throw Error('backup-format')}
  const manifest=backupManifest.safeParse(value)
  if(manifest.success)return {manifest:manifest.data,zip}
  const {format,version}=(value??{}) as {format?:unknown;version?:unknown}
  throw Error(format!=='obsidian-tavern-backup'?'backup-format':version!==1?'backup-version':'backup-damaged')
}

/** One entry of an opened backup, checked against its size and checksum. */
export async function backupEntry({zip}:OpenBackup,name:string){
  try{return await zip.read(name,backupPartLimit)}catch{throw Error('backup-damaged')}
}
