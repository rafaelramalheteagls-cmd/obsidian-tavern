import { constants,copyFileSync,existsSync,readFileSync,statSync } from 'node:fs'
import { join } from 'node:path'

/**
 * Settings files that live beside the database but belong with it: model profiles are bound to sessions by id,
 * and workspace preferences carry the owner's layout and language. Credentials (`connections.json` and the
 * encrypted vault files) are never copied; they stay with the device and account that created them.
 */
export const backupSidecars=['model-profiles.json','workspace-preferences.json'] as const
const sidecarLimit=16*1024*1024

const sidecar=(backup:string,name:string)=>backup+'.'+name
function verified(path:string){
  if(statSync(path).size>sidecarLimit)throw Error('Backup settings file is too large: '+path)
  JSON.parse(readFileSync(path,'utf8'))
  return path
}

/**
 * Writes the database backup with `database`, then copies the settings files present in `root` next to it.
 * Every destination is checked first, so an existing file stops the backup before anything is written.
 */
export function backupWithSettings(root:string,backup:string,database:(destination:string)=>void){
  const present=backupSidecars.filter(name=>existsSync(join(root,name)))
  for(const name of present)if(existsSync(sidecar(backup,name)))throw Error('Backup settings file already exists: '+sidecar(backup,name))
  database(backup)
  for(const name of present){
    copyFileSync(verified(join(root,name)),sidecar(backup,name),constants.COPYFILE_EXCL)
    verified(sidecar(backup,name))
  }
  return present
}

/** Restores the settings files saved next to `backup` into the new data `root`, refusing to overwrite. */
export function restoreSettings(backup:string,root:string){
  const present=backupSidecars.filter(name=>existsSync(sidecar(backup,name)))
  for(const name of present)copyFileSync(verified(sidecar(backup,name)),join(root,name),constants.COPYFILE_EXCL)
  return present
}
