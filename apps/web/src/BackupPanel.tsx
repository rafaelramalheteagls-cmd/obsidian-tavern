import {useRef,useState} from 'react'
import type {BackupManifest} from '@tavern/contracts'
import {createBackup,openBackup,restoreBackup,type OpenBackup} from './backup.ts'
import {phoneApp,saveFile} from './platform.ts'
import type {Translator} from './workspace.tsx'

/** Settings section: save everything to one file, or replace everything with a saved file. */
export function BackupPanel({t,language,hidden}:{t:Translator;language:string;hidden:boolean}){
  const input=useRef<HTMLInputElement>(null)
  const [work,setWork]=useState<{kind:'save'|'restore';percent:number}>()
  const [notice,setNotice]=useState(''),[error,setError]=useState(''),[opened,setOpened]=useState<OpenBackup>()
  const problem=(cause:unknown)=>{
    const code=cause instanceof Error?cause.message:''
    return ({
      'backup-format':t('This file is not an Obsidian Tavern backup.','Este arquivo não é um backup do Obsidian Tavern.'),
      'backup-version':t('This backup comes from a newer version of the app. Update the app and try again.','Este backup é de uma versão mais nova do app. Atualize o app e tente de novo.'),
      'backup-damaged':t('This backup is incomplete or damaged. Nothing was changed.','Este backup está incompleto ou danificado. Nada foi alterado.'),
      'session-busy':t('Wait for the current reply to finish and try again. Nothing was changed.','Espere a resposta atual terminar e tente de novo. Nada foi alterado.'),
      'zip-size':t('The library is too large for one backup file.','A biblioteca é grande demais para um arquivo de backup.')
    } as Record<string,string>)[code]
  }
  const progress=(kind:'save'|'restore')=>(done:number,total:number)=>setWork({kind,percent:Math.round(done/total*100)})
  async function run(kind:'save'|'restore',task:()=>Promise<void>,fallback:string){
    setWork({kind,percent:0});setNotice('');setError('')
    try{await task()}catch(cause){setError(problem(cause)??fallback)}finally{setWork(undefined)}
  }
  const save=()=>run('save',async()=>{
    const {file,name,manifest}=await createBackup(progress('save'))
    if(!await saveFile(file,name))return
    setNotice((phoneApp()?t('Backup saved: ','Backup salvo: '):t('Backup sent to your Downloads folder: ','Backup enviado para a pasta Downloads: '))+name+
      (manifest.missing?' · '+manifest.missing+' '+t('images were already missing and are not in it','imagens já estavam faltando e não estão nele'):''))
  },t('The backup could not be created.','Não foi possível criar o backup.'))
  const choose=(file:File)=>run('restore',async()=>{setOpened(await openBackup(file))},
    t('This file could not be read.','Não foi possível ler este arquivo.'))
  const restore=(backup:OpenBackup)=>run('restore',async()=>{
    await restoreBackup(backup,progress('restore'))
    // Everything on screen came from the previous library.
    location.hash='#home'
    location.reload()
  },t('The backup could not be restored. Nothing was changed.','Não foi possível restaurar o backup. Nada foi alterado.'))
  const contents=({counts}:BackupManifest)=>[
    [counts.chats,t('chats','conversas')],[counts.characters,t('characters','personagens')],[counts.personas,t('personas','personas')],
    [counts.lorebooks,t('lorebooks','livros de mundo')],[counts.presets,t('presets','presets')]
  ].map(([count,label])=>label+': '+count).join(' · ')
  return <section id="settings-backup" hidden={hidden} tabIndex={-1} className="panel personalSetting backupPanel">
    <h3>{t('Backup','Backup')}</h3>
    <p>{t('One file with all your chats, characters, personas, lorebooks, presets, images and settings. Use it to be safe or to move to another device.',
      'Um arquivo com todas as suas conversas, personagens, personas, livros de mundo, presets, imagens e configurações. Use para se proteger ou para mudar de aparelho.')}</p>
    <p>{t('API keys and connections are not included. The file is not encrypted, so keep it somewhere private.',
      'Chaves de API e conexões não vão junto. O arquivo não é criptografado, então guarde em um lugar privado.')}</p>
    <div className="backupActions">
      <button type="button" className="primary" disabled={!!work} onClick={()=>void save()}>{t('Save a backup','Salvar um backup')}</button>
      <button type="button" className="outline" disabled={!!work} onClick={()=>input.current?.click()}>{t('Restore a backup…','Restaurar um backup…')}</button>
      <input ref={input} type="file" accept=".zip,application/zip" hidden aria-label={t('Backup file','Arquivo de backup')} onChange={event=>{
        const file=event.target.files?.[0]
        event.target.value=''
        setOpened(undefined)
        if(file)void choose(file)
      }}/>
    </div>
    {opened&&<div className="backupReview" role="group" aria-label={t('Restore this backup','Restaurar este backup')}>
      <p><strong>{t('Backup from','Backup de')} {new Date(opened.manifest.created).toLocaleString(language)}</strong><br/>{contents(opened.manifest)}</p>
      <p>{t('Restoring replaces everything in this app with the backup. What is here now and not in the backup is lost. If in doubt, save a backup first.',
        'Restaurar troca tudo o que está neste app pelo backup. O que está aqui agora e não está no backup se perde. Na dúvida, salve um backup antes.')}</p>
      <div className="backupActions">
        <button type="button" className="primary" disabled={!!work} onClick={()=>void restore(opened)}>{t('Replace everything and restore','Trocar tudo e restaurar')}</button>
        <button type="button" className="outline" disabled={!!work} onClick={()=>setOpened(undefined)}>{t('Cancel','Cancelar')}</button>
      </div>
    </div>}
    {work&&<p role="status">{work.kind==='save'?t('Creating the backup…','Criando o backup…'):t('Reading the backup…','Lendo o backup…')} {work.percent}%</p>}
    {notice&&<p role="status">{notice}</p>}
    {error&&<p role="alert">{error}</p>}
  </section>
}
