import {backupImage,backupManifest,backupPartLimit,type BackupManifest,type BackupStart,type RestoreStart} from '@tavern/contracts'
import {api,download,upload} from './api.ts'
import {ZipReader,ZipWriter} from './zip.ts'

export type Progress=(done:number,total:number)=>void

export async function createBackup(progress:Progress){
  const {ticket,manifest}=await api<BackupStart>('backup/start',{})
  try{
    const zip=new ZipWriter(),total=manifest.parts.length+manifest.images.length
    let done=0
    await zip.add('manifest.json',new TextEncoder().encode(JSON.stringify(manifest,null,1)),true)
    for(const [index,name] of manifest.parts.entries()){
      await zip.add(name,await download('backup/part/'+ticket+'/'+index),true)
      progress(++done,total)
    }
    for(const id of manifest.images){
      await zip.add(backupImage(id),await download('character-assets/'+id),false)
      progress(++done,total)
    }
    const day=new Date(manifest.created),two=(value:number)=>String(value).padStart(2,'0')
    return {file:zip.finish(),manifest,name:'obsidian-tavern-backup-'+day.getFullYear()+'-'+two(day.getMonth()+1)+'-'+two(day.getDate())+
      '-'+two(day.getHours())+two(day.getMinutes())+'.zip'}
  }finally{void api('backup/finish',ticket).catch(()=>{/* It expires on its own. */})}
}

export type OpenBackup={manifest:BackupManifest;zip:ZipReader}
/** Reads what a backup file holds. Nothing is sent or changed. */
export async function openBackup(file:Blob):Promise<OpenBackup>{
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

/** Sends the whole backup first; the library changes only in the last step, all at once. */
export async function restoreBackup({manifest,zip}:OpenBackup,progress:Progress){
  const {ticket,images}=await api<RestoreStart>('backup/restore/start',manifest)
  try{
    const names=[...manifest.parts,...images.map(backupImage)]
    for(const [index,name] of names.entries()){
      let bytes
      try{bytes=await zip.read(name,backupPartLimit)}catch{throw Error('backup-damaged')}
      await upload('backup/restore/part',bytes)
      progress(index+1,names.length)
    }
    await api('backup/restore/commit',ticket)
  }catch(error){
    void api('backup/restore/cancel',ticket).catch(()=>{/* It expires on its own. */})
    throw error
  }
}
