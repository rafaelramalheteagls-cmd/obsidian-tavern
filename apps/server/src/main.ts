import { execFile } from 'node:child_process'
import { existsSync, mkdirSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { SqliteRepository, restore } from '@tavern/database'
import { openLocal } from './http.ts'
import { FakeGateway, UnconnectedGateway } from '@tavern/provider-gateway'
import { backupWithSettings,restoreSettings } from './backup-files.ts'

import { practiceRoot } from './practice.ts'
import { phaseThreePractice } from './phase-three-practice.ts'

const [command,path]=process.argv.slice(2)
const practice=command==='practice'||command==='prepare-practice'
const preparePhaseThree=command==='prepare-phase3-practice'
const phaseThree=preparePhaseThree||command==='phase3-practice'
if(preparePhaseThree&&!path)throw Error('Pass the reviewed Obsidian reference file path.')
const root=practice?practiceRoot(resolve('.data'),command==='prepare-practice'):
  phaseThree?phaseThreePractice(resolve('.data'),preparePhaseThree?resolve(path!):undefined):resolve(process.env.TAVERN_DATA_ROOT || '.data')
mkdirSync(root,{recursive:true})
const db=resolve(root,'stories.sqlite')
if(command==='prepare-practice'){
  console.log('Synthetic practice ready in demo mode. Launch with tavern.cmd start practice.')
} else if(preparePhaseThree){
  console.log('Synthetic Phase 3 practice ready in demo mode. Launch with tavern.cmd start phase3-practice.')
} else if(command==='restore' && path) {
  restore(resolve(path),db)
  const settings=restoreSettings(resolve(path),root)
  console.log('Restored and verified in a new data root.'+(settings.length?' Settings restored: '+settings.join(', ')+'.':''))
} else if (command==='backup' && path) {
  if(!existsSync(db)) throw Error('Backup requires an existing stories.sqlite')
  const repo=new SqliteRepository(db,undefined,true)
  try {
    const settings=backupWithSettings(root,resolve(path),destination=>repo.backup(destination))
    console.log('Backup verified.'+(settings.length?' Settings saved beside it: '+settings.join(', ')+'.':''))
  } finally { repo.close() }
} else if (!command || ((command==='open'||command==='practice'||command==='phase3-practice') && process.platform==='win32')) {
  const preset=new URL('../../../bundled/obsidian-preset.json',import.meta.url)
  const host=await openLocal(new SqliteRepository(db,undefined,true),practice||phaseThree?new FakeGateway():new UnconnectedGateway(),true,root,()=>console.log('Local browser paired.'),[],{welcome:true,bundledPreset:!practice&&!phaseThree&&existsSync(preset)?readFileSync(preset,'utf8'):undefined})
  console.log('Tavern is listening on '+host.origin+' · Ctrl+C to stop')
  const printLink=()=>console.log('Open this single-use local link within ten minutes. Keep it private.\n'+host.link)
  if(command==='open'||command==='practice'||command==='phase3-practice') {
    const shell=resolve(process.env.SystemRoot??'C:\\Windows','System32/WindowsPowerShell/v1.0/powershell.exe')
    const launcher=execFile(shell,['-NoProfile','-NonInteractive','-Command',
      "$ErrorActionPreference='Stop'; Start-Process -FilePath ([Console]::In.ReadToEnd())"],
      {windowsHide:true,timeout:10000},error=>{if(error)console.error('Browser launch failed. Stop with Ctrl+C and check the default browser.')})
    launcher.stdin?.on('error',()=>{}).end(host.link)
  } else printLink()
  const close=async()=>{ await host.close(); process.exit(0) }
  process.once('SIGINT',close)
  process.once('SIGTERM',close)
} else throw Error('Expected open, practice, phase3-practice, a preparation command, or backup/restore with a file path.')
