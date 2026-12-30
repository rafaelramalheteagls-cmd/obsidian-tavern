import {useCallback,useEffect,useId,useState} from 'react'
import type {StoryListView} from '@tavern/contracts'
import {api} from './api.ts'
import {Modal} from './Modal.tsx'
import type {Translator} from './workspace.tsx'
import {attributeNames,waitReasons} from './world-words.ts'

type Entry=StoryListView['entries'][number]
type Value=Entry['values'][number]
/** What says most about an entry in one line. */
const first=['owner','bond','state','condition','location','quantity','affinity','trust']
const order=({attribute}:Value)=>{const at=first.indexOf(attribute);return at<0?first.length:at}

/** What the app remembers of the story, only to look at. Nothing here asks for anything. */
export default function StoryList({branch,version,enabled,t,close,openMessage}:{
  branch:string;version:string;enabled:boolean;t:Translator;close:()=>void;openMessage:(id:string)=>void
}){
  const field=useId(),[list,setList]=useState<StoryListView>(),[failed,setFailed]=useState(false)
  const load=useCallback(async(signal?:AbortSignal)=>{
    setFailed(false)
    try{const next=await api<StoryListView>('sessions/story/'+encodeURIComponent(branch),undefined,signal);if(!signal?.aborted)setList(next)}
    catch{if(!signal?.aborted)setFailed(true)}
  },[branch])
  useEffect(()=>{const request=new AbortController();void load(request.signal);return()=>request.abort()},[load,version])

  const names=attributeNames(t),reasons=waitReasons(t)
  const label=(attribute:string)=>{const name=names[attribute]??attribute;return name.charAt(0).toUpperCase()+name.slice(1)}
  // Who has a thing is true whether it was given or only lent.
  const maybe=({attribute,maybe}:Value)=>(attribute==='owner'?t('probably with ','provavelmente com '):t('probably ','provavelmente '))+maybe!.value
  const short=(row:Value)=>{
    const value=row.value&&(row.likely?t('probably ','provavelmente '):'')+row.value
    if(!row.maybe)return value
    return row.maybe.probable?[value,maybe(row)].filter(Boolean).join(', '):[value,row.maybe.value].filter(Boolean).join(t(' or ',' ou '))+'?'
  }
  const source=(id:string,place:number)=><button type="button" className="link" onClick={()=>openMessage(id)}>{t('Message','Mensagem')} {place}</button>
  const line=(entry:Entry)=>{
    const values=entry.values.toSorted((a,b)=>order(a)-order(b)),doubts=values.filter(row=>row.maybe||row.likely)
    const mark=doubts.some(row=>row.maybe&&!row.maybe.probable)?t('In conflict','Em conflito'):doubts.length?t('Probable','Provável'):''
    return <li key={entry.id}><details><summary><strong>{entry.name}</strong> <span>{values.slice(0,entry.kind==='pair'?1:2).map(short).join(' · ')}</span>{mark&&<em>{mark}</em>}</summary>
      <dl>{values.map(row=><div key={row.attribute}><dt>{label(row.attribute)}</dt><dd>
        {row.value!==undefined&&<p>{row.likely&&t('Probably ','Provavelmente ')}{row.value} · {source(row.source!,row.place!)}
          {row.likely&&<small>{t('Only the trackers name it.','Só os trackers dizem isso.')}</small>}</p>}
        {row.maybe&&<p>{row.maybe.probable?t('Since then ','Desde então ')+maybe(row):t('Another reply says ','Outra resposta diz ')+row.maybe.value} · {source(row.maybe.source,row.maybe.place)}
          <small>{t('Why it is not sure: ','Por que não é certo: ')+reasons[row.maybe.why]}.</small></p>}
      </dd></div>)}</dl></details></li>
  }
  const groups:[string,Entry[]][]=(['person','item','quest','pair'] as const).map(kind=>[
    {person:t('People','Pessoas'),item:t('Things','Itens'),quest:t('Quests','Missões'),pair:t('Relationships','Relacionamentos')}[kind],
    (list?.entries??[]).filter(entry=>entry.kind===kind&&!entry.over)])
  const over=(list?.entries??[]).filter(entry=>entry.over)
  return <Modal title={t('What the app remembers of the story','O que o app lembra da história')} close={close} className="memoryScreen storyList">
    <button type="button" className="icon close" aria-label={t('Close','Fechar')} onClick={close}>×</button>
    <p>{t('The app reads this by itself from the trackers in the replies. You do not have to check it, and it can be wrong. Notes are left out, because they may give a secret away.',
      'O app lê isto sozinho nos trackers das respostas. Você não precisa conferir, e ele pode errar. As notas ficam de fora, porque podem revelar um segredo.')}
      {' '+(enabled?t('The AI is reminded of what matters when the messages that said it no longer fit.','A IA é lembrada do que importa quando as mensagens que diziam isso não cabem mais.'):
        t('In this chat the AI is not reminded of it.','Nesta conversa a IA não é lembrada disto.'))}</p>
    {failed?<div className="notice" role="alert">{t('The list could not be read.','Não foi possível ler a lista.')} <button type="button" className="outline" onClick={()=>void load()}>{t('Try again','Tentar de novo')}</button></div>:
      <p role="status">{!list?t('Reading the story…','Lendo a história…'):!list.entries.length?t('Nothing yet. The list fills up when the replies of this chat have trackers.','Nada ainda. A lista se enche quando as respostas desta conversa têm trackers.'):''}</p>}
    {groups.map(([title,rows],index)=>!!rows.length&&<section key={title} aria-labelledby={field+index}><h3 id={field+index}>{title}</h3><ul>{rows.map(line)}</ul></section>)}
    {!!over.length&&<details className="storyOver"><summary>{t('Over','Terminados')} ({over.length})</summary><ul>{over.map(line)}</ul></details>}
    {!!list?.more&&<p>{t(`${list.more} older entries are not shown.`,`${list.more} entradas mais antigas não aparecem.`)}</p>}
  </Modal>
}
