import {useId,useRef,useState} from 'react'
import type {ChatItem} from '@tavern/contracts'
import {assetUrl} from './CharacterEditor.tsx'
import {Icon} from './icons.tsx'
import {Modal} from './Modal.tsx'
import type {Translator} from './workspace.tsx'
import './chat-list.css'

/** Today the time is enough, this year the day, and before that the date. */
export function shortTime(at:number,language:string){
  const then=new Date(at),now=new Date()
  if(then.toDateString()===now.toDateString())return then.toLocaleTimeString(language,{hour:'2-digit',minute:'2-digit'})
  return then.toLocaleDateString(language,then.getFullYear()===now.getFullYear()?{day:'numeric',month:'short'}:{dateStyle:'short'})
}

/** For a message: the time, and the day when it was not today. */
export function messageTime(at:number,language:string){
  const time=new Date(at).toLocaleTimeString(language,{hour:'2-digit',minute:'2-digit'}),day=shortTime(at,language)
  return new Date(at).toDateString()===new Date().toDateString()?time:day+' '+time
}

/** The chats in the menu: who, where the story stopped and when. What can be done with one opens under it. */
export function ChatList({chats,current,branchName,t,language,disabled,blocked,open,pin,rename,again,remove}:{
  chats:readonly ChatItem[];current:ChatItem|undefined;branchName:(item:ChatItem)=>string|undefined;t:Translator;language:string
  /** `blocked` also holds back changes that need the chat on screen to be settled. */
  disabled:boolean;blocked:boolean;open:(item:ChatItem)=>void;pin:(item:ChatItem)=>void;rename:(item:ChatItem)=>void;again:(item:ChatItem)=>void;remove:(item:ChatItem)=>void
}){
  const [menu,setMenu]=useState<string>()
  const id=useId(),trigger=useRef<HTMLButtonElement>(null)
  return <nav className="chatList">{chats.map(item=>{
    const branch=branchName(item),name=item.title+(branch?' · '+branch:''),expanded=menu===item.branch
    const act=(run:(item:ChatItem)=>void)=>()=>{setMenu(undefined);run(item)}
    return <div className="chatRow" key={item.branch} data-branch={branch?true:undefined} onKeyDown={event=>{
      if(expanded&&event.key==='Escape'){event.stopPropagation();event.preventDefault();setMenu(undefined);trigger.current?.focus()}
    }}>
      <button className="chatOpen" disabled={disabled} aria-current={current===item?'page':undefined} aria-label={name}
        aria-describedby={id+item.branch+'-about'} onClick={()=>open(item)}>
        {branch?<span className="chatFace"><Icon name="branch"/></span>:<span className="chatFace">{item.avatar?<img src={assetUrl(item.avatar)} alt="" loading="lazy"/>:<Icon name="chat"/>}</span>}
        <span className="chatText" id={id+item.branch+'-about'}><span className="chatTitle"><span className="truncate" aria-hidden="true">{branch?branch+' · '+item.title:item.title}</span>
          {item.pinned&&!branch&&<span className="chatPin" role="img" aria-label={t('Pinned','Fixada')}><Icon name="pin"/></span>}
          <time dateTime={new Date(item.at).toISOString()}>{shortTime(item.at,language)}</time></span>
          {item.preview&&<small className="truncate">{item.preview}</small>}</span>
      </button>
      <button type="button" className="chatMore" ref={expanded?trigger:undefined} disabled={disabled} aria-expanded={expanded} aria-controls={id+item.branch}
        title={t('Chat options','Opções da conversa')} aria-label={t('Options of','Opções de')+' '+name} onClick={()=>setMenu(expanded?undefined:item.branch)}><Icon name="more"/></button>
      {expanded&&<div className="chatMenu" id={id+item.branch} role="group" aria-label={t('Options of','Opções de')+' '+name}>
        {!branch&&<button type="button" className="outline" disabled={blocked} onClick={act(pin)}><Icon name="pin"/>{item.pinned?t('Unpin','Desafixar'):t('Pin','Fixar')}</button>}
        <button type="button" className="outline" disabled={blocked} onClick={act(rename)}><Icon name="edit"/>{t('Rename','Renomear')}</button>
        {!branch&&item.again&&<button type="button" className="outline" disabled={blocked} onClick={act(again)}><Icon name="plus"/>{t('New chat like this','Nova conversa igual')}</button>}
        {!branch&&<button type="button" className="outline chatDelete" disabled={blocked} aria-label={t('Delete chat','Excluir conversa')+' '+item.title}
          onClick={act(remove)}><Icon name="trash"/>{t('Delete','Excluir')}</button>}
      </div>}
    </div>
  })}</nav>
}

export function RenameChat({item,branch,t,close,save}:{item:ChatItem;branch:string|undefined;t:Translator;close:()=>void;save:(title:string)=>Promise<void>}){
  const [title,setTitle]=useState(branch??item.title)
  const [busy,setBusy]=useState(false)
  return <Modal title={branch?t('Rename branch','Renomear ramificação'):t('Rename chat','Renomear conversa')} busy={busy} close={close} className="newChat">
    <form onSubmit={event=>{
      event.preventDefault()
      if(!title.trim()||busy)return
      setBusy(true)
      void save(title.trim()).finally(()=>setBusy(false))
    }}>
      <label className="chatName">{t('Name','Nome')}<input autoFocus required maxLength={120} value={title} onFocus={event=>event.target.select()} onChange={event=>setTitle(event.target.value)}/></label>
      <div className="end"><button type="button" className="outline" disabled={busy} onClick={close}>{t('Cancel','Cancelar')}</button>
        <button className="primary" disabled={busy||!title.trim()}>{t('Save','Salvar')}</button></div>
    </form>
  </Modal>
}
