import {useEffect,useRef,useState} from 'react'
import type {CharacterCard,CharacterLibrary} from '@tavern/contracts'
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
  },[])
  async function play(pick:()=>string|Promise<string>){
    if(busy)return
    setBusy(true);setError('')
    try{
      const id=await pick(),name=title.trim()
      const {branch}=await api<{branch:string}>('characters/play',{id,key:key.current,...(name?{title:name}:{}),...(presetFree?{presetFree:true}:{})})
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
  const row=(id:string,name:string,note:string,face:string|null,pick:()=>string|Promise<string>)=>
    <li key={id}><button type="button" disabled={busy} aria-label={t('Chat with','Conversar com')+' '+name} onClick={()=>void play(pick)}>
      <span className="newChatFace">{face?<img src={face} alt="" loading="lazy"/>:<span aria-hidden="true">{[...name][0]?.toLocaleUpperCase(locale)}</span>}</span>
      <strong>{name}</strong><small>{note}</small>
    </button></li>
  return <Modal title={t('New chat','Nova conversa')} busy={busy} close={close} className="newChat">
    <p ref={intro} tabIndex={-1} className="newChatIntro">{characters?.length===0?t('Your library is empty. Start with one of these characters.','Sua biblioteca está vazia. Comece com um destes personagens.'):
      t('Who do you want to chat with?','Com quem você quer conversar?')}</p>
    {(characters?.length??0)>6&&<label>{t('Search characters','Buscar personagens')}
      <input type="search" autoFocus value={search} onChange={event=>setSearch(event.target.value)}/></label>}
    {error&&<p role="alert" className="notice">{error}</p>}
    {shown?<ul className="newChatList" aria-label={t('Characters','Personagens')}>
      {characters?.length?shown.map(item=>row(item.id,item.name,item.description,item.avatar&&assetUrl(item.avatar),()=>item.id)):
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
    </details>
    <div className="end"><button type="button" className="outline" disabled={busy} onClick={library}>{t('Open character library','Abrir biblioteca de personagens')}</button>
      <button type="button" className="outline" disabled={busy} onClick={close}>{t('Cancel','Cancelar')}</button></div>
  </Modal>
}
