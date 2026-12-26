import {useEffect,useRef,useState} from 'react'
import {personaOf,personaTitle,projectNames,type CharacterCard,type CharacterEditor,type CharacterLibrary,type PersonaLibrary} from '@tavern/contracts'
import {api} from './api.ts'
import {assetUrl,characterError} from './CharacterEditor.tsx'
import {Modal} from './Modal.tsx'
import {addStarter,starters} from './starters.ts'
import type {Translator} from './workspace.tsx'
import './new-chat.css'

/** Starts a chat: one press on a character opens it. The name and the preset are optional. */
export function NewChat({t,language,preset,close,start,library}:{
  t:Translator;language:string
  /** The preset new chats use, when the owner set one. */
  preset:string|undefined
  close:()=>void;start:(branch:string)=>Promise<void>;library:()=>void
}){
  const [characters,setCharacters]=useState<CharacterCard[]>()
  const [search,setSearch]=useState('')
  const [title,setTitle]=useState('')
  const [presetFree,setPresetFree]=useState(false)
  const [people,setPeople]=useState<PersonaLibrary>()
  /** Empty for the default, `none`, or a persona. */
  const [persona,setPersona]=useState('')
  const [lorebooks,setLorebooks]=useState(true)
  const [busy,setBusy]=useState(false)
  const [error,setError]=useState('')
  const key=useRef(crypto.randomUUID())
  const added=useRef(new Map<string,string>())
  const intro=useRef<HTMLParagraphElement>(null)
  // The list is still loading when the dialog opens; without this the focus lands on Options.
  useEffect(()=>{intro.current?.focus()},[])
  useEffect(()=>{
    void api<CharacterLibrary>('characters').then(data=>setCharacters(data.characters.filter(item=>!item.archived)
      .sort((a,b)=>(b.lastPlayed??-1)-(a.lastPlayed??-1)||b.updated-a.updated))).catch(e=>setError(characterError(e,t)))
    // Without the list a chat still starts with the default persona.
    void api<PersonaLibrary>('personas').then(setPeople).catch(()=>{})
  },[])
  /** The character whose first message is being chosen. */
  const [opening,setOpening]=useState<CharacterEditor>()
  async function greetings(id:string){
    if(busy)return
    setBusy(true);setError('')
    try{setOpening(await api<CharacterEditor>('characters/'+encodeURIComponent(id)));requestAnimationFrame(()=>intro.current?.focus())}
    catch(e){setError(characterError(e,t))}finally{setBusy(false)}
  }
  async function play(pick:()=>string|Promise<string>,greeting?:{revision:string;index:number}){
    if(busy)return
    setBusy(true);setError('')
    try{
      const id=await pick(),name=title.trim()
      const {branch}=await api<{branch:string}>('characters/play',{id,key:key.current,...(name?{title:name}:{}),...(presetFree?{presetFree:true}:{}),
        ...(persona?{persona:persona==='none'?null:persona}:{}),...(lorebooks?{}:{lorebooks:false}),...(greeting?{greeting}:{})})
      await start(branch)
    }catch(e){
      // A new key: the choice can differ on the next try.
      key.current=crypto.randomUUID()
      setError(characterError(e,t));setBusy(false)
    }
  }
  const locale=language==='pt-BR'?'pt-BR':'en'
  const term=search.trim().toLocaleLowerCase(locale)
  const shown=characters?.filter(item=>!term||[item.name,...item.tags].some(value=>value.toLocaleLowerCase(locale).includes(term)))
  const personas=people?.personas.filter(item=>!item.archived).sort((a,b)=>personaTitle(a).localeCompare(personaTitle(b),locale))??[]
  const usual=personas.find(item=>item.id===people?.defaultId)
  const row=(id:string,name:string,note:string,face:string|null,pick:()=>string|Promise<string>,books:string[]=[],more=0)=>{
    const own=persona?undefined:personaOf(personas,id)
    return <li key={id}><button type="button" disabled={busy} aria-label={t('Chat with','Conversar com')+' '+name} onClick={()=>void play(pick)}>
      <span className="newChatFace">{face?<img src={face} alt="" loading="lazy"/>:<span aria-hidden="true">{[...name][0]?.toLocaleUpperCase(locale)}</span>}</span>
      <strong>{name}</strong><small>{note}</small>
      {own&&<small className="newChatBooks">{t('You are','Você é')} {personaTitle(own)}</small>}
      {!!books.length&&lorebooks&&<small className="newChatBooks">{t('Lorebooks','Lorebooks')} · {books.map(book=>book||t('Untitled lorebook','Livro sem título')).join(', ')}</small>}
    </button>{more>0&&<button type="button" className="newChatGreetings" disabled={busy} aria-label={t('Choose the first message of','Escolher a primeira mensagem de')+' '+name}
      onClick={()=>void greetings(id)}>{t('Choose the first message','Escolher a primeira mensagem')} · {more+1}</button>}</li>
  }
  if(opening){
    const {character,revision}=opening,{name,firstMessage,alternateGreetings}=revision.fields
    const mine=persona==='none'?undefined:personas.find(item=>item.id===persona)??personaOf(personas,character.id)??usual
    const shownText=(text:string)=>projectNames(text,{char:name,user:mine?.name??'User'})??text
    const choices=[...(firstMessage.trim()?[{text:firstMessage,index:-1}]:[]),...alternateGreetings.flatMap((text,index)=>text.trim()?[{text,index}]:[])]
    return <Modal title={t('How does the story start?','Como a história começa?')} busy={busy} close={close} className="newChat">
      <p ref={intro} tabIndex={-1} className="newChatIntro">{name}</p>
      {error&&<p role="alert" className="notice">{error}</p>}
      <ol className="newChatList greetingList">{choices.map(({text,index},at)=><li key={index}>
        <p dir="auto" tabIndex={0} role="group" aria-label={t('First message','Primeira mensagem')+' '+(at+1)}>{shownText(text)}</p>
        <button type="button" disabled={busy} onClick={()=>void play(()=>character.id,index<0?undefined:{revision:revision.id,index})}>{t('Start with message','Começar com a mensagem')} {at+1}</button>
      </li>)}</ol>
      <div className="end"><button type="button" className="outline" disabled={busy} onClick={()=>{setError('');setOpening(undefined)}}>{t('Back','Voltar')}</button></div>
    </Modal>
  }
  return <Modal title={t('New chat','Nova conversa')} busy={busy} close={close} className="newChat">
    <p ref={intro} tabIndex={-1} className="newChatIntro">{characters?.length===0?t('Your library is empty. Start with one of these characters.','Sua biblioteca está vazia. Comece com um destes personagens.'):
      t('Who do you want to chat with?','Com quem você quer conversar?')}</p>
    {(characters?.length??0)>6&&<label>{t('Search characters','Buscar personagens')}
      <input type="search" autoFocus value={search} onChange={event=>setSearch(event.target.value)}/></label>}
    {personas.length>0&&<label className="newChatPersona">{t('Your persona','Sua persona')}
      <select value={persona} disabled={busy} onChange={event=>setPersona(event.target.value)}>
        <option value="">{t('Default','Padrão')}{usual?' · '+usual.name:''}</option>
        <option value="none">{t('No persona','Sem persona')}</option>
        {personas.map(item=><option key={item.id} value={item.id}>{personaTitle(item)}</option>)}
      </select></label>}
    {error&&<p role="alert" className="notice">{error}</p>}
    {shown?<ul className="newChatList" aria-label={t('Characters','Personagens')}>
      {characters?.length?shown.map(item=>row(item.id,item.name,item.description,item.avatar&&assetUrl(item.avatar),()=>item.id,item.lorebooks,item.greetings)):
        starters.map(starter=>{
          const text=language==='pt-BR'?starter.pt:starter.en
          return row(starter.id,text.name,text.pitch,starter.art.avatar,async()=>{
            const id=added.current.get(starter.id)??await addStarter(starter,language,[])
            added.current.set(starter.id,id)
            return id
          })
        })}
    </ul>:!error&&<p role="status">{t('Loading characters…','Carregando personagens…')}</p>}
    {!!characters?.length&&!shown?.length&&<p>{t('No character found.','Nenhum personagem encontrado.')}</p>}
    <details className="newChatOptions"><summary>{t('Options','Opções')}</summary>
      <label>{t('Chat name (optional)','Nome da conversa (opcional)')}
        <input maxLength={120} value={title} disabled={busy} onChange={event=>setTitle(event.target.value)}/></label>
      {preset&&<><p>{t('New-chat preset','Preset da nova conversa')} · {preset}</p>
        <label className="fieldToggle"><input type="checkbox" checked={presetFree} disabled={busy} onChange={event=>setPresetFree(event.target.checked)}/>
          {t('Start without a preset','Iniciar sem preset')}</label></>}
      {characters?.some(item=>item.lorebooks)&&<label className="fieldToggle"><input type="checkbox" checked={lorebooks} disabled={busy} onChange={event=>setLorebooks(event.target.checked)}/>
        {t("Start with the character's lorebooks",'Começar com os lorebooks do personagem')}</label>}
    </details>
    <div className="end"><button type="button" className="outline" disabled={busy} onClick={library}>{t('Open character library','Abrir biblioteca de personagens')}</button>
      <button type="button" className="outline" disabled={busy} onClick={close}>{t('Cancel','Cancelar')}</button></div>
  </Modal>
}
