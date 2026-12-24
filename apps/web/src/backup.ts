import {backupEntry,backupImage,openBackup,packBackup,type BackupProgress,type BackupStart,type OpenBackup,type RestoreStart} from '@tavern/contracts'
import {api,download,upload} from './api.ts'

export {openBackup,type OpenBackup}

export async function createBackup(progress:BackupProgress){
  const {ticket,manifest}=await api<BackupStart>('backup/start',{})
  try{
    const file=await packBackup(manifest,index=>download('backup/part/'+ticket+'/'+index),id=>download('character-assets/'+id),progress)
    const day=new Date(manifest.created),two=(value:number)=>String(value).padStart(2,'0')
    return {file,manifest,name:'obsidian-tavern-backup-'+day.getFullYear()+'-'+two(day.getMonth()+1)+'-'+two(day.getDate())+
      '-'+two(day.getHours())+two(day.getMinutes())+'.zip'}
  }finally{void api('backup/finish',ticket).catch(()=>{/* It expires on its own. */})}
}

/** Sends the whole backup first; the library changes only in the last step, all at once. */
export async function restoreBackup(backup:OpenBackup,progress:BackupProgress){
  const {ticket,images}=await api<RestoreStart>('backup/restore/start',backup.manifest)
  try{
    const names=[...backup.manifest.parts,...images.map(backupImage)]
    for(const [index,name] of names.entries()){
      await upload('backup/restore/part',await backupEntry(backup,name))
      progress(index+1,names.length)
    }
    await api('backup/restore/commit',ticket)
  }catch(error){
    void api('backup/restore/cancel',ticket).catch(()=>{/* It expires on its own. */})
    throw error
  }
}
