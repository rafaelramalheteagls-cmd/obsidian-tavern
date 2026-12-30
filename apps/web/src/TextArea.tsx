import {useLayoutEffect,useRef,useState,type ComponentProps} from 'react'
import {createPortal} from 'react-dom'
import {Icon} from './icons.tsx'
import type {Translator} from './workspace.tsx'
import './text-area.css'

type Props=Omit<ComponentProps<'textarea'>,'ref'|'value'>&{value:string;label:string;t:Translator}

/** A text field that can also be edited in a window as large as the screen. Both show the same text; the screen it is on saves it as always. */
export function TextArea({label,t,...field}:Props){
  const small=useRef<HTMLTextAreaElement>(null),[place,setPlace]=useState<Element>()
  const named=field.id!==undefined||field['aria-labelledby']!==undefined
  return <span className="expandable">
    {/* First, because a label around both names the first field in it. */}
    <textarea {...field} ref={small} {...(named?{}:{'aria-label':label})}/>
    <button type="button" className="expandEditor" disabled={field.disabled} aria-haspopup="dialog" title={t('Expand the editor','Ampliar o editor')}
      aria-label={t('Expand the editor','Ampliar o editor')} onClick={()=>setPlace(small.current!.closest('.shell')??document.body)}><Icon name="expand"/></button>
    {/* Outside the label, which would take every click, and last in the page, where Back on Android looks for the window on top. */}
    {place&&createPortal(<Expanded field={field} label={label} t={t} small={small.current!} close={()=>setPlace(undefined)}/>,place)}
  </span>
}

function Expanded({field,label,t,small,close}:{field:Omit<Props,'label'|'t'>;label:string;t:Translator;small:HTMLTextAreaElement;close:()=>void}){
  const dialog=useRef<HTMLDialogElement>(null),large=useRef<HTMLTextAreaElement>(null)
  const {id:_id,rows:_rows,autoFocus:_focus,'aria-labelledby':_name,'aria-describedby':_help,...rest}=field
  // The cursor goes along both ways.
  useLayoutEffect(()=>{
    const window=dialog.current!,text=large.current!
    const follow=(from:HTMLTextAreaElement,to:HTMLTextAreaElement)=>{
      to.setSelectionRange(from.selectionStart,from.selectionEnd)
      to.scrollTop=from.scrollTop/Math.max(1,from.scrollHeight-from.clientHeight)*(to.scrollHeight-to.clientHeight)
    }
    window.showModal();text.focus({preventScroll:true});follow(small,text)
    return()=>{follow(text,small);window.close()}
  },[small])
  return <dialog ref={dialog} className="expandedEditor" aria-label={label}
    onCancel={event=>{event.stopPropagation();event.preventDefault();close()}}
    onClick={event=>{event.stopPropagation();if(event.target===dialog.current)close()}}>
    <div>
      <h2>{label}</h2>
      <textarea {...rest} ref={large} aria-label={label}/>
      <button type="button" className="primary" onClick={close}>{t('Done','Pronto')}</button>
    </div>
  </dialog>
}
