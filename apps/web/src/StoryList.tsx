import {useCallback,useEffect,useId,useRef,useState} from 'react'
import {storyFields,storyTextLimit,type StoryChoiceSave,type StoryListView} from '@tavern/contracts'
import {api} from './api.ts'
import {Modal} from './Modal.tsx'
import type {Translator} from './workspace.tsx'
import {StoryAdd} from './StoryAdd.tsx'
import {attributeNames,waitReasons} from './world-words.ts'

type Entry=StoryListView['entries'][number]
type Value=Entry['values'][number]
/** What says most about an entry in one line. */
const first=['owner','holder','bond','state','condition','location','quantity','affinity','trust']
const order=({attribute}:Value)=>{const at=first.indexOf(attribute);return at<0?first.length:at}

/** What the app remembers of the story. The player may correct it, and nothing here asks for that. */
export default function StoryList({branch,version,enabled,t,close,openMessage}:{
  branch:string;version:string;enabled:boolean;t:Translator;close:()=>void;openMessage:(id:string)=>void
}){
  const field=useId(),[list,setList]=useState<StoryListView>(),[failed,setFailed]=useState(false)
  const [editing,setEditing]=useState<{key:string;text:string}>(),[busy,setBusy]=useState(false),[note,setNote]=useState<{text:string;error?:true}>()
  /** Where something is being added: the ID of an entry, or an empty text for a new one. */
  const [adding,setAdding]=useState<string>(),adder=useRef<HTMLButtonElement>(null)
  const body=useRef<HTMLDivElement>(null),after=useRef<string>(undefined)
  const load=useCallback(async(signal?:AbortSignal)=>{
    setFailed(false)
    try{const next=await api<StoryListView>('sessions/story/'+encodeURIComponent(branch),undefined,signal);if(!signal?.aborted)setList(next)}
    catch{if(!signal?.aborted)setFailed(true)}
  },[branch])
  useEffect(()=>{const request=new AbortController();void load(request.signal);return()=>request.abort()},[load,version])

  const form=editing?.key.split('\n')[0]??adding,left=useRef<string>(undefined)
  // The button or field that had the focus may be gone. It goes to the entry it was in, or to the button that adds a new one.
  useEffect(()=>{
    const id=after.current??(form===undefined?left.current:undefined),active=document.activeElement
    after.current=undefined;left.current=form
    if(id===undefined||form!==undefined||active&&active!==document.body&&active.tagName!=='DIALOG')return
    const entry=[...body.current?.querySelectorAll<HTMLElement>('li[data-entry]')??[]].find(row=>row.dataset.entry===id)
    ;(entry?.querySelector<HTMLElement>('summary')??adder.current)?.focus()
  },[list,form])
  async function save(entry:string,input:StoryChoiceSave){
    if(busy)return
    setBusy(true);setNote(undefined)
    try{
      after.current=entry
      setList(await api<StoryListView>('sessions/story',input));setEditing(undefined);setAdding(undefined)
      setNote({text:'undo' in input?t('Taken back.','Desfeito.'):enabled?t('Saved. The AI is told with the next message, and may still get it wrong.','Salvo. A IA fica sabendo na próxima mensagem, e ainda pode errar.'):
        t('Saved. In this chat the AI is not reminded of it.','Salvo. Nesta conversa a IA não é lembrada disto.')})
    }catch(error){
      after.current=undefined
      const stale=error instanceof Error&&error.message==='stale'
      setNote({error:true,text:stale?t('The story changed meanwhile. Look at the list again.','A história mudou nesse meio-tempo. Olhe a lista de novo.'):t('It could not be saved. Try again.','Não foi possível salvar. Tente de novo.')})
      if(stale){setEditing(undefined);setAdding(undefined);await load()}
    }finally{setBusy(false)}
  }

  const names=attributeNames(t),reasons=waitReasons(t)
  const label=(attribute:string)=>{const name=names[attribute]??attribute;return name.charAt(0).toUpperCase()+name.slice(1)}
  // Who has a thing is true whether it was given or only lent.
  const maybe=({attribute,maybe}:Value)=>(attribute==='owner'?t('probably with ','provavelmente com '):t('probably ','provavelmente '))+maybe!.value
  const short=(row:Value)=>{
    if(row.value===undefined&&!row.maybe)return t('unknown','desconhecido')
    const value=row.value&&(row.likely?t('probably ','provavelmente '):'')+row.value
    if(!row.maybe)return value
    return row.maybe.probable?[value,maybe(row)].filter(Boolean).join(', '):[value,row.maybe.value].filter(Boolean).join(t(' or ',' ou '))+'?'
  }
  const source=(id:string,place:number)=><button type="button" className="link" onClick={()=>openMessage(id)}>{t('Message','Mensagem')} {place}</button>
  const line=(entry:Entry)=>{
    const values=entry.values.toSorted((a,b)=>order(a)-order(b)),doubts=values.filter(row=>row.maybe||row.likely)
    const mark=doubts.some(row=>row.maybe&&!row.maybe.probable)?t('In conflict','Em conflito'):doubts.length?t('Probable','Provável'):''
    return <li key={entry.id} data-entry={entry.id}><details><summary><strong>{entry.name}</strong> <span>{values.slice(0,entry.kind==='pair'?1:2).map(short).join(' · ')}</span>{mark&&<em>{mark}</em>}</summary>
      <dl>{values.map(row=>{
        const key=entry.id+'\n'+row.attribute,about=entry.name+', '+label(row.attribute),{player}=row,open=editing?.key===key
        const decide=(choice:Extract<StoryChoiceSave,{choice:unknown}>['choice'])=>void save(entry.id,{branch,entity:entry.id,attribute:row.attribute,...(row.value===undefined?{}:{value:row.value}),...(row.maybe?{maybe:row.maybe.value}:{}),choice})
        const button=(text:string,run:()=>void,of=about)=><button type="button" className="outline" disabled={busy} aria-label={text+': '+of} onClick={run}>{text}</button>
        return <div key={row.attribute}><dt>{label(row.attribute)}</dt><dd>
        {row.value!==undefined&&<p>{row.likely&&t('Probably ','Provavelmente ')}{row.value} · {player?.said==='added'&&t('from ','a partir de ')}{source(row.source!,row.place!)}
          {row.likely&&<small>{t('Only the trackers name it.','Só os trackers dizem isso.')}</small>}</p>}
        {player&&<p className="storyWord">{player.said==='confirmed'?t('You said that this is right.','Você disse que está certo.'):player.said==='corrected'?t('You corrected this.','Você corrigiu isto.'):player.said==='added'?t('You added this.','Você acrescentou isto.'):
          player.said==='rejected'?t(`You said that it is not “${player.was}”.`,`Você disse que não é “${player.was}”.`):t(`You said that “${player.was}” is no longer true.`,`Você disse que “${player.was}” não vale mais.`)}
          {player.again!==undefined&&<small>{t(`Message ${player.again} said it wrong again. Your word counts.`,`A mensagem ${player.again} repetiu o erro. Vale a sua palavra.`)}</small>}</p>}
        {row.maybe&&<p>{row.maybe.probable?t('Since then ','Desde então ')+maybe(row):t('Another reply says ','Outra resposta diz ')+row.maybe.value} · {source(row.maybe.source,row.maybe.place)}
          <small>{t('Why it is not sure: ','Por que não é certo: ')+reasons[row.maybe.why]}.</small></p>}
        {open?<form className="storyFix" onSubmit={event=>{event.preventDefault();const text=editing.text.trim();if(text)decide({value:text})}}>
          <label>{t('What it is','O que é')}<input autoFocus dir="auto" value={editing.text} maxLength={storyTextLimit} readOnly={busy} aria-describedby={field+'-fix'} onChange={event=>setEditing({key,text:event.target.value})}
            onKeyDown={event=>{if(event.key==='Escape'&&!event.nativeEvent.isComposing){event.preventDefault();event.stopPropagation();setEditing(undefined)}}}/></label>
          <small id={field+'-fix'}>{t('The AI reads this. Do not write a secret of the story here.','A IA lê isto. Não escreva aqui um segredo da história.')}</small>
          <div className="storyActions"><button type="submit" className="primary" disabled={busy||!editing.text.trim()||editing.text.trim()===row.value}>{t('Save','Salvar')}</button>
            {row.value!==undefined&&!row.maybe&&player?.said!=='corrected'&&player?.said!=='added'&&button(t('Not that','Não é isso'),()=>decide({not:row.value!}))}
            {row.value!==undefined&&button(t('No longer true','Não vale mais'),()=>decide({over:true}))}
            <button type="button" className="outline" disabled={busy} onClick={()=>setEditing(undefined)}>{t('Cancel','Cancelar')}</button></div>
        </form>:row.open&&<div className="storyActions">
          {row.maybe?<>{button(t('It is right','Está certo'),()=>decide({value:row.maybe!.value}),about+' '+row.maybe.value)}{button(t('Not that','Não é isso'),()=>decide({not:row.maybe!.value}),about+' '+row.maybe.value)}</>:
            row.likely&&button(t('It is right','Está certo'),()=>decide({value:row.value!}))}
          {button(t('Correct','Corrigir'),()=>{setNote(undefined);setEditing({key,text:(row.value??'').slice(0,storyTextLimit)})})}
          {player&&button(t('Undo','Desfazer'),()=>void save(entry.id,{branch,undo:player.undo}))}</div>}
      </dd></div>})}</dl>
      {list?.open&&storyFields[entry.kind].some(attribute=>!entry.values.some(row=>row.attribute===attribute))&&(adding===entry.id?
        <StoryAdd entry={entry} entries={[]} label={label} t={t} busy={busy} close={()=>setAdding(undefined)} save={add=>void save(entry.id,{branch,...add})}/>:
        <button type="button" className="link storyMore" aria-label={t('Add something to ','Acrescentar algo a ')+entry.name} onClick={()=>{setNote(undefined);setAdding(entry.id)}}>{t('Add something','Acrescentar algo')}</button>)}
    </details></li>
  }
  const groups:[string,Entry[]][]=(['person','item','quest','pair'] as const).map(kind=>[
    {person:t('People','Pessoas'),item:t('Things','Itens'),quest:t('Quests','Missões'),pair:t('Relationships','Relacionamentos')}[kind],
    (list?.entries??[]).filter(entry=>entry.kind===kind&&!entry.over)])
  const over=(list?.entries??[]).filter(entry=>entry.over)
  return <Modal title={t('What the app remembers of the story','O que o app lembra da história')} close={close} className="memoryScreen storyList">
    <button type="button" className="icon close" aria-label={t('Close','Fechar')} onClick={close}>×</button>
    <p>{t('The app reads this by itself from the trackers in the replies. You do not have to check it. If something is wrong, open it and correct it. Notes are left out, because they may give a secret away.',
      'O app lê isto sozinho nos trackers das respostas. Você não precisa conferir. Se algo estiver errado, abra e corrija. As notas ficam de fora, porque podem revelar um segredo.')}
      {' '+(enabled?t('The AI is reminded of what matters when the messages that said it no longer fit. What is only probable is not told until you say that it is right. The AI may still miss a correction, so look at its next reply.',
        'A IA é lembrada do que importa quando as mensagens que diziam isso não cabem mais. O que é só provável não vai para ela até você dizer que está certo. A IA ainda pode não seguir uma correção, então confira a próxima resposta.'):
        t('In this chat the AI is not reminded of it.','Nesta conversa a IA não é lembrada disto.'))}</p>
    {failed?<div className="notice" role="alert">{t('The list could not be read.','Não foi possível ler a lista.')} <button type="button" className="outline" onClick={()=>void load()}>{t('Try again','Tentar de novo')}</button></div>:
      <p role="status">{!list?t('Reading the story…','Lendo a história…'):!list.entries.length?t('Nothing yet. The list fills up when the replies of this chat have trackers. Without them, only what you add is here.','Nada ainda. A lista se enche quando as respostas desta conversa têm trackers. Sem eles, só aparece aqui o que você acrescentar.'):''}</p>}
    {list&&(!list.open?<p>{t('Something can be added after the first reply.','Dá para acrescentar algo depois da primeira resposta.')}</p>:adding===''?
      <StoryAdd entries={list.entries} label={label} t={t} busy={busy} close={()=>setAdding(undefined)} save={add=>void save('',{branch,...add})}/>:
      <button ref={adder} type="button" className="outline" onClick={()=>{setNote(undefined);setAdding('')}}>{t('Add to the story','Acrescentar à história')}</button>)}
    <div ref={body}>{groups.map(([title,rows],index)=>!!rows.length&&<section key={title} aria-labelledby={field+index}><h3 id={field+index}>{title}</h3><ul>{rows.map(line)}</ul></section>)}
    {!!over.length&&<details className="storyOver"><summary>{t('Over','Terminados')} ({over.length})</summary><ul>{over.map(line)}</ul></details>}</div>
    {!!list?.dropped&&<p>{list.dropped===1?t('One of your corrections no longer counts, because its message was edited.','Uma correção sua não vale mais, porque a mensagem dela foi editada.'):
      t(`${list.dropped} of your corrections no longer count, because their messages were edited.`,`${list.dropped} correções suas não valem mais, porque as mensagens delas foram editadas.`)}</p>}
    <p className="storyNote" role={note?.error?'alert':'status'}>{note?.text}</p>
    {!!list?.more&&<p>{t(`${list.more} older entries are not shown.`,`${list.more} entradas mais antigas não aparecem.`)}</p>}
  </Modal>
}
