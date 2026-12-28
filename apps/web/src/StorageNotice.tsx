import {useEffect,useState} from 'react'
import {storageCodes} from './api.ts'
import {phoneApp} from './platform.ts'
import './storage-notice.css'

type Code=typeof storageCodes[number]
export function StorageNotice(){
  const [code,setCode]=useState<Code>()
  useEffect(()=>{
    // A later, milder problem does not hide that the app has to restart.
    const show=(event:Event)=>{const next=(event as CustomEvent<Code>).detail;setCode(now=>now&&storageCodes.indexOf(now)>storageCodes.indexOf(next)?now:next)}
    window.addEventListener('tavernstorage',show)
    return ()=>window.removeEventListener('tavernstorage',show)
  },[])
  if(!code)return null
  const t=(en:string,pt:string)=>document.documentElement.lang==='pt-BR'?pt:en,phone=phoneApp()
  const restart=phone?t('Reopen the app below.','Reabra o app abaixo.'):t('Close Obsidian Tavern and open it again.','Feche o Obsidian Tavern e abra de novo.')
  const [title,text]={
    'database-busy':[t('Your library is busy','Sua biblioteca está ocupada'),t('The last action was not saved. Wait a moment and try again. If it goes on, close the app and open it again.','A última ação não foi salva. Espere um momento e tente de novo. Se continuar, feche o app e abra de novo.')],
    'database-unsafe':[t('The app needs to restart','O app precisa reiniciar'),t('The connection to your library failed, so nothing new is saved until then. What was saved before is not affected. ','A conexão com sua biblioteca falhou, então nada novo é salvo até lá. O que já estava salvo não é afetado. ')+restart],
    'database-damaged':[t('Part of your library cannot be read','Parte da sua biblioteca não pode ser lida'),t('It may be damaged. Save a backup now if you still can, and do not delete earlier ones. ','Ela pode estar danificada. Salve um backup agora, se ainda der, e não apague os anteriores. ')+
      (phone?t('Do not uninstall the app: that deletes your chats.','Não desinstale o app: isso apaga suas conversas.'):'')],
    'storage-full':[t('There is no space left','Não há mais espaço'),t('The last action was not saved. Free some space on this device and try again.','A última ação não foi salva. Libere espaço neste aparelho e tente de novo.')],
    'save-unconfirmed':[t('The last action may not have been saved','A última ação pode não ter sido salva'),t('The storage failed at the very end. Look at the chat again before you repeat it. ','O armazenamento falhou bem no fim. Olhe a conversa de novo antes de repetir. ')+restart]
  }[code] as [string,string]
  return <div role="alert" className="storageNotice"><strong>{title}</strong><p>{text}</p><div>
    {phone&&code!=='storage-full'&&code!=='database-damaged'&&<button type="button" className="primary" onClick={()=>location.reload()}>{t('Reopen the app','Reabrir o app')}</button>}
    <button type="button" className="outline" onClick={()=>setCode(undefined)}>{t('Close this notice','Fechar este aviso')}</button>
  </div></div>
}
