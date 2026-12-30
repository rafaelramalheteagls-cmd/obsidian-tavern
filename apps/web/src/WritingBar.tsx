import {TextArea} from './TextArea.tsx'
import {useEffect,useState,type RefObject} from 'react'
import {quickReplyLimit,type QuickReply} from '@tavern/contracts'
import {Icon} from './icons.tsx'
import {Modal} from './Modal.tsx'
import type {Translator} from './workspace.tsx'

const labelOf=(label:string,text:string)=>label||(text.length>28?text.slice(0,27).trimEnd()+'…':text)
/** Keeps the message field focused, and the keyboard of a phone open, while a button above it is pressed. */
const keepFocus=(event:{preventDefault:()=>void})=>event.preventDefault()

/** Marks for actions and speech, and the saved texts, above the message field. */
export function WritingBar({input,composing,replies,disabled,t,change,send,edit,project}:{
  input:RefObject<HTMLTextAreaElement|null>;composing:RefObject<boolean>;replies:readonly QuickReply[];disabled:boolean;t:Translator
  change:(text:string)=>void;send:(text:string)=>void;edit:()=>void
  /** Puts the names where a saved text has {{user}} and {{char}}. */
  project:(text:string)=>string
}){
  /** Whether the message field is in use. It ends a moment later, so nothing moves under a finger that left it for a button. */
  const [writing,setWriting]=useState(false)
  useEffect(()=>{
    const box=input.current
    if(!box)return
    let timer:ReturnType<typeof setTimeout>|undefined
    const start=()=>{clearTimeout(timer);setWriting(true)},stop=()=>{clearTimeout(timer);timer=setTimeout(()=>setWriting(false),600)}
    if(document.activeElement===box)start()
    box.addEventListener('focus',start);box.addEventListener('blur',stop)
    return()=>{clearTimeout(timer);box.removeEventListener('focus',start);box.removeEventListener('blur',stop)}
  },[input])
  /** Replaces a part of the message as typing does, so the browser can undo it. */
  function write(box:HTMLTextAreaElement,start:number,end:number,text:string,from:number,to=from){
    const next=box.value.slice(0,start)+text+box.value.slice(end)
    if(next.length>box.maxLength)return
    box.focus()
    box.setSelectionRange(start,end)
    if(!document.execCommand('insertText',false,text)||box.value!==next)change(next)
    requestAnimationFrame(()=>box.setSelectionRange(from,to))
  }
  function wrap(before:string,after:string){
    const box=input.current
    if(!box||composing.current)return
    let {selectionStart:start,selectionEnd:end}=box
    // A double click also selects the space after a word.
    while(end>start&&/\s/.test(box.value[end-1]!))end--
    while(start<end&&/\s/.test(box.value[start]!))start++
    const chosen=box.value.slice(start,end),inside=start+before.length
    write(box,start,end,before+chosen+after,chosen?inside+chosen.length+after.length:inside)
  }
  function use(item:QuickReply){
    const box=input.current,text=project(item.text)
    if(!box||composing.current)return
    if(item.send&&!box.value.trim()){send(text);return}
    const end=box.value.length,added=(end&&!/\s$/.test(box.value)?' ':'')+text
    write(box,end,end,added,end+added.length)
  }
  const mark=(label:string,shown:string,before:string,after:string)=><button type="button" disabled={disabled} aria-label={label} title={label}
    onPointerDown={keepFocus} onMouseDown={keepFocus} onClick={()=>wrap(before,after)}>{shown}</button>
  return <div className="writingBar" role="toolbar" aria-label={t('Writing shortcuts','Atalhos de escrita')} data-idle={replies.length||writing?undefined:true}>
    {mark(t('Action or thought','Ação ou pensamento'),t('*action*','*ação*'),'*','*')}
    {mark(t('Speech','Fala'),t('“speech”','“fala”'),'"','"')}
    {mark(t('Out of character','Fora do personagem'),'(OOC)','(OOC: ',')')}
    {replies.map(item=><button key={item.id} type="button" className="quickReply" disabled={disabled} title={item.text}
      onPointerDown={keepFocus} onMouseDown={keepFocus} onClick={()=>use(item)}>{labelOf(item.label,project(item.text))}{item.send&&<Icon name="send"/>}</button>)}
    <button type="button" disabled={disabled} className="quickReplyEdit" onPointerDown={keepFocus} onMouseDown={keepFocus} onClick={edit} aria-haspopup="dialog" aria-label={t('Edit quick replies','Editar respostas rápidas')} title={t('Edit quick replies','Editar respostas rápidas')}>
      <Icon name={replies.length?'edit':'plus'}/>{!replies.length&&t('Quick replies','Respostas rápidas')}</button>
  </div>
}

export function QuickReplies({replies,t,close,save}:{replies:readonly QuickReply[];t:Translator;close:()=>void;save:(replies:QuickReply[])=>void}){
  const fresh=(text='',label=''):QuickReply=>({id:crypto.randomUUID(),label,text,send:false})
  const [rows,setRows]=useState<QuickReply[]>(()=>replies.length?[...replies]:[fresh()])
  const edit=(id:string,part:Partial<QuickReply>)=>setRows(list=>list.map(item=>item.id===id?{...item,...part}:item))
  const kept=rows.filter(item=>item.text.trim()).map(item=>({...item,label:item.label.trim(),text:item.text.trim()}))
  const examples=[fresh(t('*I look around, taking in every detail of the place.*','*Olho em volta, reparando em cada detalhe do lugar.*'),t('Look around','Olhar em volta')),
    fresh(t('(OOC: skip to the next morning.)','(OOC: pule para a manhã seguinte.)'),t('Next morning','Manhã seguinte')),
    fresh(t('*I wait in silence for {{char}} to go on.*','*Espero em silêncio {{char}} continuar.*'),t('Wait','Esperar'))]
  return <Modal title={t('Quick replies','Respostas rápidas')} close={close} className="newChat">
    <p>{t('Texts you use often become buttons above the message field.','Textos que você usa sempre viram botões acima do campo de mensagem.')}</p>
    <ul className="quickReplyList">{rows.map((item,index)=><li key={item.id}>
      <label>{t('Button name (optional)','Nome do botão (opcional)')}<input maxLength={40} value={item.label} onChange={event=>edit(item.id,{label:event.target.value})}/></label>
      <label>{t('Text','Texto')}<TextArea t={t} label={t('Text','Texto')} rows={2} maxLength={2000} dir="auto" value={item.text} onChange={event=>edit(item.id,{text:event.target.value})}/></label>
      <label className="fieldToggle"><input type="checkbox" checked={item.send} onChange={event=>edit(item.id,{send:event.target.checked})}/>{t('Send right away','Enviar na hora')}</label>
      <div className="quickReplyActions">
        <button type="button" disabled={!index} aria-label={t('Move up','Mover para cima')+' '+(index+1)} onClick={()=>setRows(list=>{const next=[...list];next.splice(index-1,0,next.splice(index,1)[0]!);return next})}>{t('Move up','Mover para cima')}</button>
        <button type="button" aria-label={t('Delete','Apagar')+' '+(index+1)} onClick={()=>setRows(list=>list.filter(row=>row.id!==item.id))}>{t('Delete','Apagar')}</button></div>
    </li>)}</ul>
    <div className="quickReplyActions"><button type="button" className="outline" disabled={rows.length>=quickReplyLimit} onClick={()=>setRows(list=>[...list,fresh()])}>{t('Add another','Adicionar outra')}</button>
      {!kept.length&&<button type="button" className="outline" onClick={()=>setRows(examples)}>{t('Start with examples','Começar com exemplos')}</button>}</div>
    <div className="end"><button type="button" onClick={close}>{t('Cancel','Cancelar')}</button>
      <button type="button" className="primary" onClick={()=>save(kept)}>{t('Save','Salvar')}</button></div>
  </Modal>
}
