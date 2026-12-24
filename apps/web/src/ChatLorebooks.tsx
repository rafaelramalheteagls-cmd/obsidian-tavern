import {useEffect,useId,useState} from 'react'
import type {ChatLorebooks} from '@tavern/contracts'
import {api} from './api.ts'
import type {Translator} from './workspace.tsx'
import './manual-memory.css'
import './chat-lorebooks.css'

const problems=(code:string,t:Translator)=>
  code==='stale'?t('The chat settings changed. Check the list and try again.','A configuração da conversa mudou. Confira a lista e tente novamente.'):
  code==='session-busy'?t('Wait for the reply before changing the lorebooks.','Aguarde a resposta antes de mudar os lorebooks.'):
  code==='too-many-lorebooks'?t('This chat already uses as many lorebooks as it can. Turn one off first.','Esta conversa já usa o máximo de lorebooks. Desligue um primeiro.'):
  t('The lorebook could not be changed.','Não foi possível mudar o lorebook.')
/** With more books than this a search field helps. */
const many=8

/** Session details: which lorebooks this chat uses. One press turns a book on or off and saves it. */
export function ChatLorebookPanel({session,configuration,advanced,t,blocked,saving,reload,open}:{
  session:string;configuration:string;advanced:boolean;t:Translator;blocked:boolean
  saving:(value:boolean)=>void;reload:()=>Promise<unknown>
  /** Opens the lorebook screen. */
  open:()=>void
}){
  const title=useId()
  const [data,setData]=useState<ChatLorebooks>()
  const [search,setSearch]=useState('')
  const [pending,setPending]=useState<{book:string;on:boolean}>()
  const [error,setError]=useState('')
  useEffect(()=>{
    let alive=true
    void api<ChatLorebooks>('lorebooks/chat?'+new URLSearchParams({session})).then(value=>{if(alive)setData(value)},
      ()=>{if(alive)setError(t('The lorebooks could not be loaded.','Não foi possível carregar os lorebooks.'))})
    return()=>{alive=false}
  },[session,configuration])
  async function use(book:string,on:boolean){
    if(blocked||pending)return
    setPending({book,on});saving(true);setError('')
    try{
      setData(await api<ChatLorebooks>('lorebooks/chat',{session,expectedConfiguration:configuration,book,on}))
      await reload()
    }catch(failure){
      const code=failure instanceof Error?failure.message:''
      setError(problems(code,t))
      if(code==='stale')await reload().catch(()=>undefined)
    }finally{setPending(undefined);saving(false)}
  }
  if(!data?.books.length&&!error&&!(advanced&&data))return null
  const name=(book:ChatLorebooks['books'][number])=>book.name||t('Untitled lorebook','Livro sem título')
  const plain=(text:string)=>text.normalize('NFD').replace(/\p{M}/gu,'').toLowerCase()
  const books=[...data?.books??[]].sort((a,b)=>name(a).localeCompare(name(b))),shown=books.filter(book=>plain(name(book)).includes(plain(search.trim())))
  const active=books.filter(book=>book.on).length
  return <section className="manualMemory chatLorebooks" aria-labelledby={title}>
    <h3 id={title}>{t('Lorebooks in this chat','Lorebooks desta conversa')}</h3>
    <p>{books.length?t('Facts about your world. The AI gets an entry when its keywords come up in the chat.',
      'Fatos do seu mundo. A IA recebe uma entrada quando as palavras-chave dela aparecem na conversa.'):
      t('You have no lorebooks yet. Create or import one to use it here.','Você ainda não tem lorebooks. Crie ou importe um para usar aqui.')}</p>
    {books.length>many&&<input type="search" aria-label={t('Search lorebooks','Buscar lorebooks')} placeholder={t('Search lorebooks','Buscar lorebooks')}
      value={search} onChange={event=>setSearch(event.target.value)}/>}
    {!!shown.length&&<ul>{shown.map(book=><li key={book.id}><label className="memoryToggle">
      <input type="checkbox" checked={pending?.book===book.id?pending.on:book.on} disabled={blocked||!!pending} aria-label={name(book)}
        onChange={event=>void use(book.id,event.target.checked)}/>
      <span>{name(book)}<small>{book.count===1?t('1 entry','1 entrada'):book.count+' '+t('entries','entradas')}
        {book.archived?' · '+t('Archived','Arquivado'):''}
        {book.older?' · '+t('Edited since. Turn it off and on to use the new version.','Editado depois. Desligue e ligue para usar a versão nova.'):''}</small></span></label></li>)}</ul>}
    {!!books.length&&!shown.length&&<p>{t('No lorebook found.','Nenhum lorebook encontrado.')}</p>}
    <p role="status">{error||(pending?t('Saving…','Salvando…'):!active?'':active===1?t('1 lorebook on','1 lorebook ligado'):active+' '+t('lorebooks on','lorebooks ligados'))}</p>
    <div className="memoryActions"><button type="button" className="outline" onClick={open}>{t('Create, import or edit','Criar, importar ou editar')}</button></div>
  </section>
}
