import {useEffect,useId,useState} from 'react'
import type {LorebookChoices} from '@tavern/contracts'
import {api} from './api.ts'
import type {Translator} from './workspace.tsx'
// It also uses manual-memory.css, which the chat loads. Importing it here would put it before style.css and change which rules win.
import './lorebook-choices.css'

const problems=(code:string,t:Translator)=>
  code==='stale'?t('The settings changed meanwhile. Check the list and try again.','A configuração mudou nesse meio tempo. Confira a lista e tente novamente.'):
  code==='session-busy'?t('Wait for the reply before changing the lorebooks.','Aguarde a resposta antes de mudar os lorebooks.'):
  code==='too-many-lorebooks'?t('No more lorebooks fit here. Turn one off first.','Não cabem mais lorebooks aqui. Desligue um primeiro.'):
  t('The lorebook could not be changed.','Não foi possível mudar o lorebook.')
/** With more books than this a search field helps. */
const many=8

/** Which lorebooks a chat uses, or the new chats of a character. One press turns a book on or off and saves it. */
export function LorebookChoicePanel({kind,id,revision,always,t,blocked,saving,reload,open}:{
  kind:'session'|'character';id:string;revision:string
  /** Also shows without any lorebook in the library. */
  always:boolean;t:Translator;blocked:boolean
  saving:(value:boolean)=>void;reload:()=>Promise<unknown>
  /** Opens the lorebook screen. */
  open?:()=>void
}){
  const title=useId()
  const [data,setData]=useState<LorebookChoices>()
  const [search,setSearch]=useState('')
  const [pending,setPending]=useState<{book:string;on:boolean}>()
  const [error,setError]=useState('')
  useEffect(()=>{
    let alive=true
    void api<LorebookChoices>('lorebooks/choices?'+new URLSearchParams({kind,id})).then(value=>{if(alive)setData(value)},
      ()=>{if(alive)setError(t('The lorebooks could not be loaded.','Não foi possível carregar os lorebooks.'))})
    return()=>{alive=false}
  },[kind,id,revision])
  async function use(book:string,on:boolean){
    if(blocked||pending)return
    setPending({book,on});saving(true);setError('')
    try{
      setData(await api<LorebookChoices>('lorebooks/choices',{kind,id,expectedRevision:revision,book,on}))
      await reload()
    }catch(failure){
      const code=failure instanceof Error?failure.message:''
      setError(problems(code,t))
      if(code==='stale')await reload().catch(()=>undefined)
    }finally{setPending(undefined);saving(false)}
  }
  if(!data?.books.length&&!error&&!(always&&data))return null
  const chat=kind==='session',name=(book:LorebookChoices['books'][number])=>book.name||t('Untitled lorebook','Livro sem título')
  const plain=(text:string)=>text.normalize('NFD').replace(/\p{M}/gu,'').toLowerCase()
  const books=[...data?.books??[]].sort((a,b)=>name(a).localeCompare(name(b))),shown=books.filter(book=>plain(name(book)).includes(plain(search.trim())))
  const active=books.filter(book=>book.on).length
  return <section className="manualMemory lorebookChoices" aria-labelledby={title}>
    <h3 id={title}>{chat?t('Lorebooks in this chat','Lorebooks desta conversa'):t('Lorebooks for new chats','Lorebooks das conversas novas')}</h3>
    <p>{books.length&&!chat?t('New chats with this character start with these on. Chats you already have do not change.',
      'Conversas novas com este personagem começam com estes ligados. As que você já tem não mudam.'):
      books.length?t('Facts about your world. The AI gets an entry when its keywords come up in the chat.',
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
    {open&&<div className="memoryActions"><button type="button" className="outline" onClick={open}>{t('Create, import or edit','Criar, importar ou editar')}</button></div>}
  </section>
}
