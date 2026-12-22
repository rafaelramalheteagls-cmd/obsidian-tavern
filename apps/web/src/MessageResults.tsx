import {useEffect,useState} from 'react'
import {foldText,messageQueryMinimum,type MessageHit,type MessageHits,type MessageScope} from '@tavern/contracts'
import {api} from './api.ts'
import {Icon} from './icons.tsx'
import type {Translator} from './workspace.tsx'

/** Finder results for the text of messages. The host searches, since the UI holds only the open chat. */
export function MessageResults({t,language,query,scope,branch,opening,version,open}:{
  t:Translator;language:string;query:string;scope:MessageScope;branch:string;opening:boolean;version:number;open:(hit:MessageHit)=>void
}){
  const [found,setFound]=useState<{key:string;hits:MessageHits|'failed'}>()
  const [attempt,setAttempt]=useState(0)
  const short=foldText(query).length<messageQueryMinimum
  const key=JSON.stringify([query,scope,version,attempt])
  useEffect(()=>{
    if(short)return
    const control=new AbortController()
    // Wait for a pause in typing.
    const timer=setTimeout(()=>void api<MessageHits>('messages/search',{query,scope,branch},control.signal).catch(()=>'failed' as const)
      .then(hits=>{if(!control.signal.aborted)setFound({key,hits})}),250)
    return ()=>{clearTimeout(timer);control.abort()}
  },[key,short,branch])
  const hits=!short&&found?.key===key?found.hits:undefined
  const names:Record<string,string>={Main:t('Main','Principal'),Branch:t('Branch','Ramificação'),Recovery:t('Recovery','Recuperação'),Edit:t('Edit','Edição')}
  return <>
    <div className="finderStatus" role="status">
      {opening?t('Opening…','Abrindo…'):short?t('Type at least 2 letters','Digite pelo menos 2 letras'):!hits?t('Searching…','Buscando…'):
        hits!=='failed'&&t('Results','Resultados')+' · '+hits.total.toLocaleString(language)}
      {hits&&hits!=='failed'&&hits.total>hits.results.length&&<span>{t('Showing the newest','Mostrando as mais recentes')} · {hits.results.length}</span>}
    </div>
    {hits==='failed'&&<div className="finderFailure" role="alert">{t('The search did not finish.','A busca não terminou.')}
      <button className="outline" onClick={()=>setAttempt(value=>value+1)}>{t('Retry','Tentar novamente')}</button></div>}
    <div className="finderResults" role="group" aria-label={t('Messages found','Mensagens encontradas')}>
      {hits&&hits!=='failed'&&!hits.total&&<p>{t('No message has these words.','Nenhuma mensagem tem essas palavras.')}</p>}
      {hits&&hits!=='failed'&&hits.results.map(hit=><button className="finderRow" key={hit.branch+':'+hit.revision} disabled={opening} onClick={()=>open(hit)}>
        <span className="finderIcon"><Icon name={hit.role==='user'?'persona':'chat'}/></span>
        <span className="finderText">
          <span className="finderMeta"><bdi>{hit.title}</bdi>{hit.branch!==hit.session&&<> · <bdi>{names[hit.branchName]??hit.branchName}</bdi></>}
            {' · '}{new Date(hit.at).toLocaleDateString(language)}</span>
          <span className="finderExcerpt" dir="auto">{hit.excerpt.before}<mark>{hit.excerpt.match}</mark>{hit.excerpt.after}</span>
          <small>{hit.speaker??(hit.role==='user'?t('You','Você'):t('Reply','Resposta'))}{hit.revision===null&&' · '+t('Opening greeting','Saudação de abertura')}</small>
        </span><Icon name="right"/>
      </button>)}
    </div>
  </>
}
