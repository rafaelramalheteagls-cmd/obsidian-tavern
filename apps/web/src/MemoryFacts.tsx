import {TextArea} from './TextArea.tsx'
import {useCallback,useEffect,useId,useRef,useState} from 'react'
import {memoryFactLimit,memoryFactNames,memoryFactTitleLimit,type MemoryFactChoice,type MemoryFactSearch,type MemoryFactView} from '@tavern/contracts'
import {api} from './api.ts'
import {notedIn} from './noted.ts'
import type {Translator} from './workspace.tsx'

type Draft={id:string;title:string;text:string;knows:string}
const names=(value:string)=>[...new Set(value.split(',').map(name=>name.trim()).filter(Boolean))]
const many=(value:number,one:string,more:string)=>value===1?one:more.replace('#',String(value))
const oneLine=(value:string)=>value.replace(/\s+/g,' ')

/** What matters much later, one sentence each. `version` changes when the background may have written new ones. */
export default function MemoryFacts({branch,enabled,blocked,version,t,setChanged,openMessage}:{
  branch:string;enabled:boolean;blocked:boolean;version:string;t:Translator
  /** Whether leaving would lose an edit. */
  setChanged:(changed:boolean)=>void;openMessage:(id:string)=>void
}){
  const field=useId()
  const [rows,setRows]=useState<MemoryFactView[]>()
  const [draft,setDraft]=useState<Draft>()
  const [saving,setSaving]=useState<string>()
  const [note,setNote]=useState<{id?:string;text:string;failed:boolean}>()
  const [search,setSearch]=useState<MemoryFactSearch>()
  const [searching,setSearching]=useState(false)
  const load=useCallback(async()=>{
    try{setRows(await api<MemoryFactView[]>('sessions/automatic-memory/'+encodeURIComponent(branch)+'/facts'))}
    catch{setNote({text:t('The facts could not be loaded.','Não foi possível carregar os fatos.'),failed:true})}
  },[branch])
  const route='sessions/automatic-memory/'
  const look=useCallback(async()=>{
    try{setSearch(await api<MemoryFactSearch>(route+encodeURIComponent(branch)+'/search'))}catch{setSearch(undefined)}
  },[branch])
  const reading=search?.state==='reading'
  const was=useRef(false)
  useEffect(()=>{
    if(was.current&&search?.state==='idle'&&search.available&&!search.requests)setNote({text:t('The search is finished. Check what it found.','A busca terminou. Confira o que ela encontrou.'),failed:false})
    was.current=reading
  },[search])
  // What the search saves shows up as it goes.
  useEffect(()=>{void load()},[load,version,search?.messages,reading])
  useEffect(()=>{if(enabled)void look();else setSearch(undefined)},[look,version,enabled])
  useEffect(()=>{
    if(!reading)return
    const timer=setTimeout(()=>void look(),2000)
    return()=>clearTimeout(timer)
  },[search,look])
  async function change(path:string,body:object){
    setSearching(true);setNote(undefined)
    try{setSearch(await api<MemoryFactSearch>(route+path,body))}
    catch(error){
      setNote({failed:true,text:error instanceof Error&&error.message==='stale'?t('The number of requests changed. Check it and try again.','O número de pedidos mudou. Confira e tente de novo.'):
        t('That did not work. Try again.','Não deu certo. Tente de novo.')})
      void look()
    }finally{setSearching(false)}
  }

  const known=(knows:'*'|string[])=>knows==='*'?t('Everybody knows','Todos sabem'):knows.every(name=>name==='?')?t('Who knows it: not stated','Quem sabe: não informado'):t('Known by: ','Quem sabe: ')+knows.join(', ')
  const draftOf=(row:MemoryFactView):Draft=>({id:row.id,title:row.title,text:row.text,knows:row.knows==='*'?'':row.knows.join(', ')})
  const original=rows?.find(row=>row.id===draft?.id),base=original&&draftOf(original)
  const changed=!!draft&&!!base&&(draft.title!==base.title||draft.text!==base.text||draft.knows!==base.knows)
  useEffect(()=>{setChanged(changed);return()=>setChanged(false)},[changed])

  async function choose(row:MemoryFactView,choice:MemoryFactChoice,done:string){
    if(saving)return
    setSaving(row.id);setNote(undefined)
    try{
      setRows(await api<MemoryFactView[]>('sessions/automatic-memory/fact',{branch,fact:row.id,seen:row.seen,choice}))
      if(draft?.id===row.id)setDraft(undefined)
      // An ended fact leaves its place, so the list says what happened.
      setNote({...(choice==='end'||choice==='restore'?{}:{id:row.id}),text:done,failed:false})
    }catch(error){
      const code=error instanceof Error?error.message:''
      setNote({id:row.id,failed:true,text:code==='stale'?t('The memory changed. Check the fact and try again.','A memória mudou. Confira o fato e tente de novo.'):
        t('That did not work. The saved fact is unchanged.','Não deu certo. O fato salvo não mudou.')})
      if(code==='stale')void load()
    }finally{setSaving(undefined)}
  }
  const own=(value:Draft|MemoryFactView):MemoryFactChoice=>{
    const knows=typeof value.knows==='string'?names(value.knows==='*'?'':value.knows):value.knows
    return {title:oneLine(value.title).trim(),text:oneLine(value.text).trim(),knows:knows.length?knows:'*'}
  }
  const locked=blocked||!enabled||!!saving
  const saved=t('Saved','Salvo')
  const kinds:[MemoryFactView['kind'],string][]=[['secret',t('Secrets','Segredos')],['promise',t('Promises and debts','Promessas e dívidas')],
    ['threat',t('Dangers and deadlines','Perigos e prazos')],['object',t('Objects','Objetos')],['person',t('People','Pessoas')],['bond',t('Relationships','Relações')]]
  const live=rows?.filter(row=>!row.ended)??[],ended=rows?.filter(row=>row.ended)??[]
  const doubtful=live.filter(row=>row.unsure||row.proposal).length

  function item(row:MemoryFactView){
    const id=field+row.id,editing=draft?.id===row.id,people=editing?names(draft.knows):[]
    const invalid=editing&&(!draft.title.trim()||draft.title.length>memoryFactTitleLimit||!draft.text.trim()||draft.text.length>memoryFactLimit||
      people.length>memoryFactNames||people.some(name=>name.length>80))
    const {proposal}=row
    return <li key={row.id} className="memoryFact" aria-labelledby={id}>
      <h4 id={id}>{row.title}</h4>
      <p className="memoryTags">{[row.owner&&t('Reviewed by you','Revisado por você'),row.pinned&&t('Pinned','Fixado')].filter(Boolean).join(' · ')}</p>
      {editing?<div className="memoryFactForm">
        <label>{t('Title','Título')}<input value={draft.title} maxLength={memoryFactTitleLimit} readOnly={!!saving} autoFocus onChange={event=>setDraft({...draft,title:event.target.value})}/></label>
        <label>{t('Fact','Fato')}<TextArea t={t} label={t('Fact','Fato')} rows={3} value={draft.text} maxLength={memoryFactLimit} readOnly={!!saving} onChange={event=>setDraft({...draft,text:event.target.value})}/></label>
        <label>{t('Who knows it','Quem sabe')}<input value={draft.knows} readOnly={!!saving} aria-describedby={id+'-names'} onChange={event=>setDraft({...draft,knows:event.target.value})}/></label>
        <p id={id+'-names'}>{t('Names separated by commas. Empty means everybody, and ? means not stated.','Nomes separados por vírgula. Vazio significa todos, e ? significa não informado.')}</p>
        <p>{t('The AI does not change your text. If the story moves on, you see what it suggests.','A IA não altera o seu texto. Se a história mudar, você vê o que ela sugere.')}</p>
        <div className="memoryActions">
          <button type="button" className="primary" disabled={locked||invalid||!changed} onClick={()=>void choose(row,own(draft),saved)}>{t('Save fact','Salvar fato')}</button>
          <button type="button" className="outline" disabled={!!saving} onClick={()=>{if(!changed||window.confirm(t('Discard this edit?','Descartar esta edição?')))setDraft(undefined)}}>{t('Cancel','Cancelar')}</button>
        </div>
      </div>:<>
        <p className="memoryText">{row.text}</p>
        <p className="memoryFactSource">{known(row.knows)} · {row.from===undefined?<button type="button" className="link" onClick={()=>openMessage(row.source)}>{t('Message','Mensagem')} {row.message}</button>:
          notedIn({place:row.message,from:row.from},t)}</p>
        {row.unsure&&<div className="notice"><p>{t('This has a name or number that is not in the messages it came from. Is it right? The AI does not get it until you confirm or edit it.','Aqui há um nome ou número que não está nas mensagens de origem. Está certo? A IA só o recebe depois que você confirmar ou editar.')}</p>
          <button type="button" className="outline" disabled={locked||!!draft} onClick={()=>void choose(row,own(row),saved)}>{t('It is right','Está certo')}</button></div>}
        {proposal&&<div className="notice"><p>{proposal==='ended'?t('The AI thinks this is over.','A IA acha que isto já acabou.'):t('The AI suggests: ','A IA sugere: ')+proposal.text+' ('+known(proposal.knows)+')'}</p>
          <div className="memoryActions">
            <button type="button" className="outline" disabled={locked||!!draft} onClick={()=>void choose(row,proposal==='ended'?'end':'release',saved)}>{proposal==='ended'?t('End it','Encerrar'):t('Use it','Usar')}</button>
            <button type="button" className="outline" disabled={locked||!!draft} onClick={()=>void choose(row,own(row),saved)}>{t('Keep mine','Manter o meu')}</button></div></div>}
        <details><summary aria-label={t('Change','Alterar')+': '+row.title}>{t('Change','Alterar')}</summary><div className="memoryActions">
          <button type="button" className="outline" disabled={locked||!!draft} onClick={()=>{setNote(undefined);setDraft(draftOf(row))}}>{t('Edit','Editar')}</button>
          <button type="button" className="outline" disabled={locked} aria-pressed={row.pinned} onClick={()=>void choose(row,row.pinned?'unpin':'pin',saved)}>{row.pinned?t('Unpin','Desafixar'):t('Pin','Fixar')}</button>
          <button type="button" className="outline" disabled={locked||!!draft} onClick={()=>void choose(row,'end',t('Ended: ','Encerrado: ')+row.title)}>{t('End','Encerrar')}</button>
        </div></details>
      </>}
      <p role={note?.failed?'alert':'status'}>{saving===row.id?t('Saving…','Salvando…'):note?.id===row.id?note.text:''}</p>
    </li>
  }
  return <>
    <p>{t('Things that can matter much later, kept apart from the summaries. The AI fills this list with each new summary; check it, because it can be wrong or out of date.',
      'Coisas que podem importar bem mais tarde, guardadas à parte dos resumos. A IA preenche esta lista a cada resumo novo; confira, porque ela pode errar ou ficar desatualizada.')}
      {' '+t('Once there are summaries, the facts that fit go to the AI with each message: pinned ones first, then those closest to the scene.','Quando há resumos, os fatos que couberem vão para a IA a cada mensagem: primeiro os fixados, depois os mais ligados à cena.')}
      {!enabled&&' '+t('Turn memory on to make changes.','Ligue a memória para fazer mudanças.')}</p>
    {enabled&&search&&(reading||search.requests>0)&&<section className="notice memorySearch" aria-label={t('Facts of older messages','Fatos de mensagens antigas')}>
      <p role="status">{reading?(search.messages?many(search.messages,t('Looking for facts. 1 old message left.','Buscando fatos. Falta 1 mensagem antiga.'),t('Looking for facts. # old messages left.','Buscando fatos. Faltam # mensagens antigas.')):t('Comparing the list with the summaries.','Comparando a lista com os resumos.'))+' '+t('You can keep writing.','Você pode continuar escrevendo.'):
        (search.state==='failed'?t('The search stopped before the end. What it found is saved.','A busca parou antes do fim. O que ela encontrou está salvo.')+' ':'')+
        (search.onlyReasoned?t('The model only reasoned: lower the Reasoning effort in API Connections.','O modelo só raciocinou: diminua o Esforço de raciocínio em Conexões de API.')+' ':'')+
        (search.messages?many(search.messages,t('1 old message was summarized without facts.','1 mensagem antiga foi resumida sem fatos.'),t('# old messages were summarized without facts.','# mensagens antigas foram resumidas sem fatos.')):
          t('The list still has to be compared with later summaries.','Ainda falta comparar a lista com resumos mais novos.'))}</p>
      {!reading&&<p>{many(search.requests,t('Looking for them takes up to 1 extra request','Buscar os que faltam leva até 1 pedido extra'),t('Looking for them takes up to # extra requests','Buscar os que faltam leva até # pedidos extras'))}
        {t(' to your AI, which your provider may charge for. Your summaries and corrections stay.',' à sua IA, que seu provedor pode cobrar. Seus resumos e correções ficam como estão.')}</p>}
      {reading?<button type="button" className="outline" disabled={searching} onClick={()=>void change('search/stop',{branch})}>{t('Stop','Parar')}</button>:
        <button type="button" className="outline" disabled={blocked||searching} onClick={()=>void change('search',{branch,requests:search.requests})}>{search.state==='failed'?t('Continue','Continuar'):t('Look for facts','Buscar fatos')}</button>}
    </section>}
    {!!doubtful&&<p className="memoryTags">{doubtful===1?t('1 fact needs a look','1 fato precisa de atenção'):t('# facts need a look','# fatos precisam de atenção').replace('#',String(doubtful))}</p>}
    {!rows&&!note&&<p role="status">{t('Loading…','Carregando…')}</p>}
    {rows&&!rows.length&&<p>{t('No facts yet. They come with the next summary, if your connection allows answers of at least 2,048 tokens.','Ainda não há fatos. Eles vêm com o próximo resumo, se a sua conexão permitir respostas de pelo menos 2.048 tokens.')}</p>}
    <p role={note?.failed?'alert':'status'}>{note&&!note.id?note.text:''}</p>
    {kinds.map(([kind,label])=>{
      const some=live.filter(row=>row.kind===kind).sort((a,b)=>Number(b.pinned)-Number(a.pinned)||b.message-a.message)
      return !!some.length&&<section key={kind} className="memoryFacts" aria-labelledby={field+kind}><h3 id={field+kind}>{label} ({some.length})</h3><ul>{some.map(item)}</ul></section>
    })}
    {!!ended.length&&<details className="memoryEnded"><summary>{t('Ended by you','Encerrados por você')} ({ended.length})</summary><ul>{ended.map(row=><li key={row.id}>
      <p><strong>{row.title}</strong>: {row.text}</p>
      <button type="button" className="outline" disabled={locked} aria-label={t('Restore','Restaurar')+': '+row.title} onClick={()=>void choose(row,'restore',t('Restored: ','Restaurado: ')+row.title)}>{t('Restore','Restaurar')}</button></li>)}</ul></details>}
  </>
}
