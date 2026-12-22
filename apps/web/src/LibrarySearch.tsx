import {useEffect,useLayoutEffect,useMemo,useRef,useState} from 'react'
import type {CharacterEditor,CharacterLibrary,Chronicles,EngineEditor,EngineLibraryItem,MessageScope,PersonaEditor,PersonaLibrary} from '@tavern/contracts'
import {api} from './api.ts'
import {assetUrl,kindLabel} from './CharacterEditor.tsx'
import {Icon} from './icons.tsx'
import {MessageResults} from './MessageResults.tsx'
import {characters,personas,presets,chronicles,sources,kinds,prepareRows,searchRows,queryLimit,
  type SearchRow,type Kind,type Source} from './library-search.ts'
import type {Translator} from './workspace.tsx'
import './library-search.css'

export type SearchDestination=
  | {route:'characters';editor:CharacterEditor}
  | {route:'personas';editor:PersonaEditor}
  | {route:'engine';editor:EngineEditor}
  | {route:'chronicles';campaign:string}
  | {route:'chat';session:string;branch:string;
    /** The message to show; null is the opening greeting. */
    message?:string|null}

type Catalog=Partial<Record<Source,SearchRow[]|'failed'>>
async function read(source:Source,t:Translator){
  switch(source){
    case 'characters':{
      const data=await api<CharacterLibrary>('characters')
      return characters(data,kind=>kindLabel(kind,t))
    }
    case 'personas':return personas(await api<PersonaLibrary>('personas'))
    case 'engine':return presets(await api<EngineLibraryItem[]>('engine'))
    case 'chronicles':return chronicles(await api<Chronicles>('chronicles'),t)
  }
}

// Editor data is fetched only after the user explicitly selects a saved head.
async function resolve(row:SearchRow):Promise<SearchDestination>{
  const {id,archived}=row
  if(row.kind==='character'){
    const editor=await api<CharacterEditor>('characters/'+id+'?revision='+row.revision)
    if(editor.character.id===id&&editor.revision.id===row.revision&&editor.character.revision===row.revision&&
      editor.character.archived===archived)return {route:'characters',editor}
  }else if(row.kind==='persona'){
    const editor=await api<PersonaEditor>('personas/'+id+'?revision='+row.revision)
    if(editor.persona.id===id&&editor.revision.id===row.revision&&editor.persona.revision===row.revision&&
      editor.persona.archived===archived)return {route:'personas',editor}
  }else if(row.kind==='preset'){
    const editor=await api<EngineEditor>('engine/editor?'+new URLSearchParams({preset:id,revision:row.revision}))
    if(editor.base.preset===id&&editor.base.revision===row.revision&&editor.head===row.revision&&
      editor.archived===archived)return {route:'engine',editor}
  }else{
    const data=await api<Chronicles>('chronicles')
    if(row.kind==='campaign'){
      if(data.campaigns.some(c=>c.id===id&&c.archived===archived))return {route:'chronicles',campaign:id}
    }else if('session' in row){
      const session=data.sessions.find(s=>s.id===row.session)
      if(session?.campaign===row.campaign&&session.configuration.id===row.configuration&&
        session.branches.some(b=>b.id===id)&&data.campaigns.some(c=>c.id===row.campaign&&c.archived===archived)){
        return {route:'chat',session:session.id,branch:id}
      }
    }
  }
  throw Error('stale')
}

export default function LibrarySearch({t,language,branch,session,close,choose}:{
  t:Translator;language:string;branch:string;session:string|undefined;close:()=>void;choose:(target:SearchDestination)=>Promise<void>
}){
  const dialog=useRef<HTMLDialogElement>(null)
  const field=useRef<HTMLInputElement>(null)
  const list=useRef<HTMLDivElement>(null)
  const versions=useRef<Record<Source,number>>({characters:0,personas:0,engine:0,chronicles:0})
  const [catalog,setCatalog]=useState<Catalog>({})
  const [category,setCategory]=useState<Kind|'all'|'message'>('all')
  const [scope,setScope]=useState<MessageScope>('active')
  const [version,setVersion]=useState(0)
  const [archived,setArchived]=useState(false)
  const [query,setQuery]=useState('')
  const [page,setPage]=useState(0)
  const [opening,setOpening]=useState(false)
  const [error,setError]=useState(false)
  const title=t('Search library','Buscar na biblioteca')
  const labels={
    character:t('Characters','Personagens'),persona:t('Personas','Personas'),preset:t('Presets','Presets'),
    campaign:t('Campaigns','Campanhas'),session:t('Sessions','Sessões'),branch:t('Branches','Ramificações')
  }
  const icons={character:'people',persona:'persona',preset:'spark',campaign:'book',session:'chat',branch:'branch'} as const
  const sourceNames={characters:labels.character,personas:labels.persona,engine:labels.preset,chronicles:t('Campaigns','Campanhas')}
  function load(source:Source){
    const version=++versions.current[source]
    setCatalog(previous=>({...previous,[source]:undefined}))
    void read(source,t).catch(()=>'failed' as const).then(value=>{
      if(versions.current[source]===version)setCatalog(previous=>({...previous,[source]:value}))
    })
  }
  function refresh(){
    setError(false)
    setPage(0)
    setVersion(value=>value+1)
    sources.forEach(load)
  }
  useLayoutEffect(()=>{
    const element=dialog.current!
    element.showModal()
    field.current?.focus()
    return ()=>element.close()
  },[])
  useEffect(()=>{
    refresh()
    return ()=>{for(const source of sources)versions.current[source]++}
  },[])
  const rows=useMemo(()=>prepareRows(sources.flatMap(source=>{
    const items=catalog[source]
    return Array.isArray(items)?items:[]
  })),[catalog])
  const {total,current,last,start,results}=searchRows(rows,query,category==='message'?'all':category,archived,page)
  const loading=sources.filter(source=>!catalog[source])
  const failed=sources.filter(source=>catalog[source]==='failed')
  useLayoutEffect(()=>{if(list.current)list.current.scrollTop=0},[query,category,archived,current])
  const open=(row:SearchRow)=>go(()=>resolve(row))
  const messages=category==='message'
  async function go(find:()=>Promise<SearchDestination>){
    if(opening)return
    setOpening(true)
    setError(false)
    try{
      const target=await find()
      if(dialog.current?.open)await choose(target)
    }catch{setError(true)}
    finally{setOpening(false)}
  }
  return <dialog className="libraryFinder" ref={dialog} aria-label={title}
    onCancel={event=>{event.preventDefault();close()}}
    onClick={event=>{if(event.target===dialog.current)close()}}>
    <div className="finderBody">
      <div className="finderTitle"><h2>{title}</h2>
        <button className="icon" aria-label={t('Refresh library','Atualizar biblioteca')} disabled={opening} onClick={refresh}><Icon name="refresh"/></button>
        <button className="icon" aria-label={t('Close','Fechar')} onClick={close}><Icon name="close"/></button>
      </div>
      <div className="finderField"><Icon name="search"/>
        <input ref={field} aria-label={title} placeholder={messages?t('Words from a message','Palavras de uma mensagem'):t('Name, tag, collection or ID','Nome, etiqueta, coleção ou ID')}
          value={query} autoComplete="off" spellCheck={false} maxLength={queryLimit} dir="auto"
          onChange={event=>{setQuery(event.target.value);setPage(0)}}/>
        {query&&<button className="icon" aria-label={t('Clear search','Limpar busca')} onClick={()=>{
          setQuery('');setPage(0);field.current?.focus()
        }}><Icon name="close"/></button>}
      </div>
      <div className="finderFilters">
        <select aria-label={t('Category','Categoria')} value={category} onChange={event=>{
          setCategory(event.target.value as Kind|'all'|'message');setPage(0)
        }}>
          <option value="all">{t('All categories','Todas as categorias')}</option>
          <option value="message">{t('Message text','Texto das mensagens')}</option>
          {kinds.map(kind=><option key={kind} value={kind}>{labels[kind]}</option>)}
        </select>
        {messages?<select aria-label={t('Where to search','Onde buscar')} value={scope} onChange={event=>setScope(event.target.value as MessageScope)}>
          <option value="active">{t('All chats','Todas as conversas')}</option>
          <option value="chat">{t('This chat','Esta conversa')}</option>
          <option value="archived">{t('Archived campaigns','Campanhas arquivadas')}</option>
        </select>:<select aria-label={t('Availability','Disponibilidade')} value={archived?'archived':'active'}
          onChange={event=>{setArchived(event.target.value==='archived');setPage(0)}}>
          <option value="active">{t('Active','Ativos')}</option>
          <option value="archived">{t('Archived','Arquivados')}</option>
        </select>}
      </div>
      {category==='all'&&!!query.trim()&&<button type="button" className="outline finderMessages" onClick={()=>setCategory('message')}>
        <Icon name="chat"/>{t('Search the text of messages','Buscar no texto das mensagens')}</button>}
      {messages?<>
        {error&&<p className="finderFailure" role="alert">{t('Could not open this message. The chat may have changed.','Não foi possível abrir esta mensagem. A conversa pode ter mudado.')}</p>}
        <MessageResults t={t} language={language} query={query} scope={scope} branch={branch} opening={opening} version={version}
          open={hit=>void go(async()=>({route:'chat',session:hit.session,branch:hit.branch,message:hit.revision}))}/></>:<>
      <div className="finderStatus" role="status">
        {opening?t('Opening…','Abrindo…'):loading.length||failed.length?t('Partial results','Resultados parciais'):t('Results','Resultados')} · {total}
        {!!loading.length&&<span>{t('Loading','Carregando')} · {loading.map(source=>sourceNames[source]).join(', ')}</span>}
      </div>
      {!!failed.length&&<div className="finderFailure" role="alert">
        {t('Unavailable','Indisponível')} · {failed.map(source=>sourceNames[source]).join(', ')}
        <button className="outline" disabled={opening} onClick={()=>failed.forEach(load)}>{t('Retry','Tentar novamente')}</button>
      </div>}
      {error&&<p className="finderFailure" role="alert">{t('Could not open this saved item. Refresh the library and check its revision.',
        'Não foi possível abrir este item salvo. Atualize a biblioteca e confira a revisão.')}</p>}
      <div ref={list} className="finderResults" role="group" aria-label={t('Library results','Resultados da biblioteca')}>
        {!total&&!loading.length&&!failed.length&&<p>{t('No matches. Try another name or filter.','Sem resultados. Tente outro nome ou filtro.')}</p>}
        {results.map(({item,short})=>{
          const active=item.kind==='branch'&&item.id===branch||item.kind==='session'&&item.id===session
          return <button key={item.kind+':'+item.id} disabled={opening} className="finderRow"
            onClick={()=>void open(item)} title={item.id}>
            <span className="finderIcon">{item.avatar?<img alt="" loading="lazy" src={assetUrl(item.avatar)}/>:<Icon name={icons[item.kind]}/>}</span>
            <span className="finderText">
              <span className="finderMeta">{labels[item.kind]}{/* The ID only helps to tell items with the same name apart. */}
                {results.some(other=>other.item!==item&&other.item.kind===item.kind&&other.item.name===item.name)&&<> · <bdi>{short}</bdi></>}
                {'revision' in item&&' · '+t('Revision','Revisão')+' '+item.number}
                {active&&' · '+t('Current','Atual')}</span>
              <bdi>{item.name}</bdi>
              {!!item.labels.length&&<small dir="auto">{item.labels.join(' · ')}</small>}
              {item.kind==='session'&&<small>{t('Resume main branch','Retomar ramificação principal')}</small>}
              {item.kind==='preset'&&<small>{t('Open saved revision without applying','Abrir revisão salva sem aplicar')}</small>}
            </span><Icon name="right"/>
          </button>
        })}
      </div>
      {last>0&&<div className="finderPages">
        <button className="icon" disabled={!current} onClick={()=>setPage(current-1)} aria-label={t('Previous page','Página anterior')}><Icon name="left"/></button>
        {start+1}–{start+results.length} / {total}
        <button className="icon" disabled={current===last} onClick={()=>setPage(current+1)} aria-label={t('Next page','Próxima página')}><Icon name="right"/></button>
      </div>}</>}
    </div>
  </dialog>
}
