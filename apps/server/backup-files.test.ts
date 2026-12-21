import {expect,test} from 'vitest'
import {existsSync,mkdirSync,mkdtempSync,readFileSync,writeFileSync} from 'node:fs'
import {join} from 'node:path'
import {SqliteRepository,restore} from '@tavern/database'
import {backupWithSettings,restoreSettings} from './src/backup-files.ts'

test('a backup keeps model profiles and workspace preferences, never credentials, and restores them',()=>{
  const base=mkdtempSync(join(process.env.TAVERN_TEST_ROOT!,'backup-'))
  const root=join(base,'source'),fresh=join(base,'restored'),backup=join(base,'before-upgrade.sqlite')
  mkdirSync(root);mkdirSync(fresh)
  const profiles=JSON.stringify([{id:'synthetic-profile'}]),preferences=JSON.stringify({language:'pt-BR'})
  writeFileSync(join(root,'model-profiles.json'),profiles)
  writeFileSync(join(root,'workspace-preferences.json'),preferences)
  writeFileSync(join(root,'connections.json'),'{"synthetic":true}')
  const repo=new SqliteRepository(join(root,'stories.sqlite'))
  try{expect(backupWithSettings(root,backup,destination=>repo.backup(destination))).toEqual(['model-profiles.json','workspace-preferences.json'])}
  finally{repo.close()}
  expect(existsSync(backup+'.connections.json')).toBe(false)
  restore(backup,join(fresh,'stories.sqlite'))
  expect(restoreSettings(backup,fresh)).toEqual(['model-profiles.json','workspace-preferences.json'])
  expect(readFileSync(join(fresh,'model-profiles.json'),'utf8')).toBe(profiles)
  expect(readFileSync(join(fresh,'workspace-preferences.json'),'utf8')).toBe(preferences)
  expect(existsSync(join(fresh,'connections.json'))).toBe(false)
  // Nothing is overwritten: a second backup to the same name stops before writing the database.
  const again=new SqliteRepository(join(root,'stories.sqlite'))
  let wrote=false
  try{expect(()=>backupWithSettings(root,backup,()=>{wrote=true})).toThrow('already exists')}finally{again.close()}
  expect(wrote).toBe(false)
  expect(()=>restoreSettings(backup,fresh)).toThrow()
})

test('a damaged settings file in the backup is refused',()=>{
  const base=mkdtempSync(join(process.env.TAVERN_TEST_ROOT!,'backup-'))
  const backup=join(base,'old.sqlite'),fresh=join(base,'restored')
  mkdirSync(fresh)
  writeFileSync(backup+'.model-profiles.json','{not json')
  expect(()=>restoreSettings(backup,fresh)).toThrow()
  expect(existsSync(join(fresh,'model-profiles.json'))).toBe(false)
})
