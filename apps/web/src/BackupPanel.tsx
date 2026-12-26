import {useEffect,useRef,useState} from 'react'
import type {AutomaticBackupSettings,AutomaticBackupStatus,AutomaticCopy,BackupManifest} from '@tavern/contracts'
import {api} from './api.ts'
import {createBackup,openBackup,restoreBackup,type OpenBackup} from './backup.ts'
import {phoneApp,saveFile} from './platform.ts'
import type {Translator} from './workspace.tsx'

const size=(bytes:number,language:string)=>(bytes<1e6?Math.max(1,Math.round(bytes/1e3)):bytes/1e6).toLocaleString(language,{maximumFractionDigits:1})+(bytes<1e6?' KB':' MB')

/** Settings section: save everything to one file, or replace everything with a saved file. */
export function BackupPanel({t,language,hidden}:{t:Translator;language:string;hidden:boolean}){
  const input=useRef<HTMLInputElement>(null)
  const [work,setWork]=useState<{kind:'save'|'restore';percent:number}>()
  const [notice,setNotice]=useState(''),[error,setError]=useState(''),[opened,setOpened]=useState<OpenBackup>()
  const [automatic,setAutomatic]=useState<AutomaticBackupStatus|null>(null),[folder,setFolder]=useState<string>()
  const [picked,setPicked]=useState<AutomaticCopy>(),[busy,setBusy]=useState(false),[saved,setSaved]=useState('')
  // Copies are made while this screen is closed, so they are read each time it opens.
  useEffect(()=>{
    if(hidden)return
    let open=true
    api<AutomaticBackupStatus|null>('backup/automatic').then(status=>{if(open)setAutomatic(status)}).catch(()=>{/* The manual backup still works. */})
    return ()=>{open=false}
  },[hidden])
  const problem=(cause:unknown)=>{
    const code=cause instanceof Error?cause.message:''
    return ({
      'backup-format':t('This file is not an Obsidian Tavern backup.','Este arquivo não é um backup do Obsidian Tavern.'),
      'backup-version':t('This backup comes from a newer version of the app. Update the app and try again.','Este backup é de uma versão mais nova do app. Atualize o app e tente de novo.'),
      'backup-damaged':t('This backup is incomplete or damaged. Nothing was changed.','Este backup está incompleto ou danificado. Nada foi alterado.'),
      'session-busy':t('Wait for the current reply to finish and try again. Nothing was changed.','Espere a resposta atual terminar e tente de novo. Nada foi alterado.'),
      'backup-folder':automatic?.picked?t('This folder cannot be used. Choose another one.','Esta pasta não pode ser usada. Escolha outra.'):t('This folder cannot be used. Choose a folder on this computer, with its full path, such as D:\\Backups.','Esta pasta não pode ser usada. Escolha uma pasta deste computador, com o caminho completo, como D:\\Backups.'),
      'backup-copy':t('What is here now could not be copied first, so nothing was changed. Check the folder of the automatic copies.','Não foi possível copiar antes o que está aqui, então nada foi alterado. Confira a pasta das cópias automáticas.'),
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
  /** Asks about the automatic copies; the reply is always their new state. */
  async function ask(path:string,body:unknown,done:(status:AutomaticBackupStatus)=>string,code=''){
    setBusy(true);setSaved('');setNotice('');setError('')
    try{
      const status=await api<AutomaticBackupStatus>(path,body)
      setAutomatic(status);setSaved(done(status))
      return true
    }catch(cause){
      setError(cause instanceof Error&&cause.message==='backup-copy'&&code?code:problem(cause)??t('The change could not be saved.','Não foi possível salvar a mudança.'))
      return false
    }finally{setBusy(false)}
  }
  const configure=(change:Partial<AutomaticBackupSettings>)=>{
    const {enabled,folder,usualFolder}=automatic!
    return ask('backup/automatic',{enabled,folder:folder===usualFolder?null:folder,...change},()=>t('Saved.','Salvo.'))
  }
  async function pickFolder(){
    try{
      const folder=await globalThis.tavernPickFolder?.()
      if(folder)await configure({folder})
    }catch{setError(t('This folder cannot be used. Choose another one.','Esta pasta não pode ser usada. Escolha outra.'))}
  }
  const copyNow=()=>ask('backup/automatic/run',{},status=>status.copies.length?t('The copies are up to date.','As cópias estão em dia.'):
    t('There is nothing to copy yet.','Ainda não há nada para copiar.'),t('The copy could not be made. Check the folder and the free space.','Não foi possível fazer a cópia. Confira a pasta e o espaço livre.'))
  const moveCopies=()=>ask('backup/automatic/move',{},status=>status.left?t('Some copies still could not move. Check the free space of the phone.','Algumas cópias ainda não puderam ir. Confira o espaço livre do celular.'):
    t('The copies are in the folder.','As cópias estão na pasta.'))
  async function bringBack(copy:AutomaticCopy){
    setBusy(true);setSaved('');setNotice('');setError('')
    try{
      await api('backup/automatic/restore',{name:copy.name})
      location.hash='#home'
      location.reload()
    }catch(cause){
      setError(problem(cause)??t('The backup could not be restored. Nothing was changed.','Não foi possível restaurar o backup. Nada foi alterado.'))
      setBusy(false)
    }
  }
  const working=!!work||busy
  const review=(manifest:Pick<BackupManifest,'created'|'counts'>,confirm:()=>void,cancel:()=>void)=>
    <div className="backupReview" role="group" aria-label={t('Restore this backup','Restaurar este backup')}>
      <p><strong>{t('Backup from','Backup de')} {new Date(manifest.created).toLocaleString(language)}</strong><br/>{contents(manifest)}</p>
      <p>{automatic?.enabled?t('Restoring replaces everything in this app with the backup. A copy of what is here now is made first, so you can go back.',
        'Restaurar troca tudo o que está neste app pelo backup. Antes, o app copia o que está aqui agora, para você poder voltar atrás.'):
        t('Restoring replaces everything in this app with the backup. What is here now and not in the backup is lost. If in doubt, save a backup first.',
          'Restaurar troca tudo o que está neste app pelo backup. O que está aqui agora e não está no backup se perde. Na dúvida, salve um backup antes.')}</p>
      <div className="backupActions">
        <button type="button" className="primary" disabled={working} onClick={confirm}>{t('Replace everything and restore','Trocar tudo e restaurar')}</button>
        <button type="button" className="outline" disabled={working} onClick={cancel}>{t('Cancel','Cancelar')}</button>
      </div>
    </div>
  const contents=({counts}:Pick<BackupManifest,'counts'>)=>[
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
      <button type="button" className="primary" disabled={working} onClick={()=>void save()}>{t('Save a backup','Salvar um backup')}</button>
      <button type="button" className="outline" disabled={working} onClick={()=>input.current?.click()}>{t('Restore a backup…','Restaurar um backup…')}</button>
      <input ref={input} type="file" accept=".zip,application/zip" hidden aria-label={t('Backup file','Arquivo de backup')} onChange={event=>{
        const file=event.target.files?.[0]
        event.target.value=''
        setOpened(undefined);setPicked(undefined)
        if(file)void choose(file)
      }}/>
    </div>
    {opened&&review(opened.manifest,()=>void restore(opened),()=>setOpened(undefined))}
    {work&&<p role="status">{work.kind==='save'?t('Creating the backup…','Criando o backup…'):t('Reading the backup…','Lendo o backup…')} {work.percent}%</p>}
    {notice&&<p role="status">{notice}</p>}
    {error&&<p role="alert">{error}</p>}
    {automatic&&<div className="automaticCopies" role="group" aria-label={t('Automatic copies','Cópias automáticas')}>
      <h4>{t('Automatic copies','Cópias automáticas')}</h4>
      <label className="fieldToggle"><input type="checkbox" checked={automatic.enabled} disabled={working}
        onChange={event=>{
          const enabled=event.target.checked
          setAutomatic({...automatic,enabled})
          void configure({enabled}).then(done=>{if(!done)setAutomatic(now=>now&&{...now,enabled:!enabled})})
        }}/>{t('Copy everything once a day','Copiar tudo uma vez por dia')}</label>
      <p>{t('Only while the app is open and when something changed. It keeps the last 7 days with a copy, one for each of the 4 weeks before them, and removes older ones. Deleted chats stay in the copies until those are removed.',
        'Só com o app aberto e quando algo mudou. Ficam os últimos 7 dias com cópia e uma de cada uma das 4 semanas anteriores; as mais antigas são apagadas. Conversas apagadas continuam nas cópias até elas saírem.')}</p>
      {automatic.problem&&<p role="alert">{automatic.problem.code==='folder'?t('The last copy failed: the folder cannot be used.','A última cópia falhou: não foi possível usar a pasta.'):
        t('The last copy failed: the file could not be written. Check the free space.','A última cópia falhou: não foi possível gravar o arquivo. Confira o espaço livre.')}</p>}
      {!!automatic.left&&<div className="notice" role="alert"><p>{automatic.left===1?t('1 older copy could not move to the folder and is still inside the app. Uninstalling the app would delete it.',
        '1 cópia antiga não pôde ir para a pasta e continua dentro do app. Desinstalar o app apagaria essa cópia.'):automatic.left+' '+t('older copies could not move to the folder and are still inside the app. Uninstalling the app would delete them.',
        'cópias antigas não puderam ir para a pasta e continuam dentro do app. Desinstalar o app apagaria essas cópias.')}</p>
        <button type="button" className="outline" disabled={working} onClick={()=>void moveCopies()}>{t('Try to move again','Tentar mover de novo')}</button></div>}
      {automatic.picked?<div className="copyFolder">
        <p><strong>{t('Folder','Pasta')}:</strong> {automatic.picked.name===null?t('inside the app','dentro do app'):automatic.picked.name||t('the one you chose','a que você escolheu')}</p>
        <p>{automatic.picked.name===null?t('Uninstalling the app also deletes these copies. Choose a folder of the phone to keep them apart; those already made move there.',
          'Desinstalar o app também apaga estas cópias. Escolha uma pasta do celular para guardá-las à parte; as já feitas vão para lá.'):
          t('The app can only use this folder. If another app syncs it, the copies go to the cloud too.','O app só tem acesso a esta pasta. Se outro app sincronizar a pasta, as cópias também vão para a nuvem.')}</p>
        <div className="backupActions">
          <button type="button" className={automatic.picked.name===null?'primary':'outline'} disabled={working} onClick={()=>void pickFolder()}>
            {automatic.picked.name===null?t('Choose a folder…','Escolher uma pasta…'):t('Choose another folder…','Escolher outra pasta…')}</button>
          {automatic.picked.name!==null&&<button type="button" className="outline" disabled={working} onClick={()=>void configure({folder:null})}>{t('Keep inside the app','Guardar dentro do app')}</button>}
        </div>
      </div>:<form className="copyFolder" onSubmit={event=>{
        event.preventDefault()
        const value=(folder??automatic.folder).trim()
        void configure({folder:value&&value!==automatic.usualFolder?value:null}).then(done=>{if(done)setFolder(undefined)})
      }}>
        <label className="editorField">{t('Folder','Pasta')}<input value={folder??automatic.folder} maxLength={1000} spellCheck={false} disabled={working}
          onChange={event=>setFolder(event.target.value)}/></label>
        {folder!==undefined&&folder!==automatic.folder&&<>
          <p>{t('It is created if it does not exist. Copies already made stay in the current folder. If a service such as OneDrive syncs the new folder, it will upload them.',
            'Ela é criada se não existir. As cópias já feitas ficam na pasta atual. Se um serviço como o OneDrive sincronizar a pasta nova, ele vai enviar as cópias para a nuvem.')}</p>
          <div className="backupActions"><button className="primary" disabled={working}>{t('Use this folder','Usar esta pasta')}</button>
            <button type="button" className="outline" disabled={working} onClick={()=>setFolder(undefined)}>{t('Cancel','Cancelar')}</button></div>
        </>}
      </form>}
      <div className="backupActions"><button type="button" className="outline" disabled={working} onClick={()=>void copyNow()}>{t('Copy now','Copiar agora')}</button></div>
      {busy&&<p role="status">{t('Working…','Trabalhando…')}</p>}
      {saved&&<p role="status">{saved}</p>}
      {automatic.copies.length?<ul className="copyList">{automatic.copies.map(copy=>{
        const when=copy.manifest?new Date(copy.manifest.created).toLocaleString(language,{dateStyle:'medium',timeStyle:'short'}):copy.name
        return <li key={copy.name}>
          <div><strong>{when}</strong>{copy.kind==='before-restore'&&<span className="count">{t('Made before a restore','Feita antes de restaurar')}</span>}
            <span className="count">{copy.manifest?contents(copy.manifest)+' · '+size(copy.bytes,language):t('This file cannot be read.','Este arquivo não pode ser lido.')}</span></div>
          {copy.manifest&&<button type="button" className="outline" disabled={working} aria-label={t('Restore the copy from ','Restaurar a cópia de ')+when}
            aria-expanded={picked?.name===copy.name} onClick={()=>{setOpened(undefined);setPicked(picked?.name===copy.name?undefined:copy)}}>{t('Restore','Restaurar')}</button>}
          {copy.manifest&&picked?.name===copy.name&&review(copy.manifest,()=>void bringBack(copy),()=>setPicked(undefined))}
        </li>
      })}</ul>:<p>{t('No copies yet.','Nenhuma cópia ainda.')}</p>}
    </div>}
  </section>
}
