import {type SavedConnection,connectionSettings} from './connection-settings.ts'
import type {Connection} from '@tavern/contracts'
import type {Translator} from './workspace.tsx'

/** The same connection asking for little reasoning, or nothing when that would change nothing or may not be sent.
 * A model profile decides by itself what is sent, and the native protocols have levels of their own. */
export function withLowReasoning(profile:SavedConnection|undefined):Connection|undefined{
  if(!profile||profile.modelProfile||(profile.protocol??'openai-compatible')!=='openai-compatible')return
  if(profile.supported.includes('reasoning_effort')&&profile.reasoning_effort==='low')return
  const settings=connectionSettings(profile)
  return {...settings,reasoning_effort:'low',supported:[...settings.supported.filter(name=>name!=='reasoning_effort'),'reasoning_effort']}
}

/** Why a model that only reasoned gave no text, and the way out. `lower` is absent when the app cannot change it here. */
export function ThinkingAdvice({t,lower,disabled}:{t:Translator;lower:(()=>void)|undefined;disabled:boolean}){
  if(!lower)return <p>{t('Lower the Reasoning effort or raise the Response limit in API Connections, or choose another model.',
    'Diminua o Esforço de raciocínio ou aumente o Limite da resposta em Conexões de API, ou escolha outro modelo.')}</p>
  return <>
    <p>{t('Less reasoning often solves it and makes replies faster. It changes this connection for every chat, and you can undo it in API Connections.',
      'Menos raciocínio costuma resolver e deixa as respostas mais rápidas. Isso muda esta conexão em todas as conversas, e você pode desfazer em Conexões de API.')}</p>
    <div className="libraryActions"><button type="button" className="primary" disabled={disabled} onClick={lower}>{t('Use low reasoning','Usar pouco raciocínio')}</button></div>
  </>
}
