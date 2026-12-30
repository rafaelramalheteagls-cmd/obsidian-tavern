import {useState} from 'react'
import type {ChatExportFormat} from '@tavern/contracts'
import {download} from './api.ts'
import {saveFile} from './platform.ts'
import type {Translator} from './workspace.tsx'

/** Session details: saves the open branch as a file. */
export function ChatExport({t,branch,title,empty}:{t:Translator;branch:string;title:string;empty:boolean}){
  const [busy,setBusy]=useState(false),[failed,setFailed]=useState(false)
  async function save(format:ChatExportFormat){
    setBusy(true);setFailed(false)
    try{
      const name=title.replace(/[\\/:*?"<>|\p{Cc}]/gu,' ').replace(/\s+/g,' ').trim().replace(/^\.+|[. ]+$/g,'').slice(0,80)||'chat'
      const text=format==='text'
      await saveFile(new Blob([await download('chats/'+branch+'/export/'+format)],{type:text?'text/plain':'application/octet-stream'}),
        name+(text?'.txt':'.jsonl'))
    }catch{setFailed(true)}finally{setBusy(false)}
  }
  return <section className="chatExport" aria-label={t('Export this chat','Exportar esta conversa')}>
    <h3>{t('Export this chat','Exportar esta conversa')}</h3>
    <p>{t('The memory, the facts and your corrections of the story do not go along. A full backup has them.','A memória, os fatos e as suas correções da história não vão junto. O backup completo leva tudo.')}</p>
    <div>
      <button type="button" className="outline" disabled={busy||empty} onClick={()=>void save('text')}>{t('Text file','Arquivo de texto')}</button>
      <button type="button" className="outline" disabled={busy||empty} onClick={()=>void save('sillytavern')}>SillyTavern</button>
    </div>
    {failed&&<p role="alert">{t('The chat could not be exported.','Não foi possível exportar a conversa.')}</p>}
  </section>
}
