import type {Catalog,GrammarInput,Locale,WritingDictionary} from '@tavern/contracts'
import {Icon} from './icons.tsx'
import {lazy,Suspense,useLayoutEffect,useRef,useState,type RefObject} from 'react'

const Assistant=lazy(()=>import('./WritingAssistant.tsx').catch(()=>({
  default:({t}:{t:Translate})=><p role="alert">{t('Could not load local spelling. Reload Tavern to try again.','Falha ao carregar a ortografia local. Recarregue a página para tentar de novo.')}</p>
})))
type Translate=(en:string,pt:string)=>string
type Snapshot={text:string;start:number;end:number;top:number}
export type WritingContext={catalog:Catalog;context:Pick<GrammarInput,'guard'|'session'|'configuration'>|undefined}
export type DictionaryContext={savedDictionary:WritingDictionary|undefined;saveDictionary:(locale:Locale,words:string[])=>Promise<boolean>}
type Tool='spelling'|'grammar'|'writing'
type Props=WritingContext & DictionaryContext & {text:string;input:RefObject<HTMLTextAreaElement|null>;composing:RefObject<boolean>
  disabled:boolean;t:Translate;change:(value:string)=>void}

// Keyed to the current narrative guard, session and configuration in Tavern.
export function WritingControl({text,input,composing,disabled,t,change,catalog,context,savedDictionary,saveDictionary}:Props){
  const [original,setOriginal]=useState<Snapshot>()
  const [undo,setUndo]=useState<{before:Snapshot;after:string;tool:Tool}>()
  const modal=useRef<HTMLDialogElement>(null)
  const restore=useRef<Snapshot|null>(null)
  const visible=!!original&&!disabled&&original.text===text
  const title=t('Writing Assistant','Assistente de escrita')
  const blocked=disabled||composing.current||!text.trim()
  useLayoutEffect(()=>{
    if(undo&&(disabled||undo.after!==text))setUndo(undefined)
    if(!visible&&original)setOriginal(undefined)
    const next=restore.current
    restore.current=null
    const el=input.current
    if(next&&el&&!disabled&&text===next.text&&el.value===text){
      el.focus({preventScroll:true})
      el.setSelectionRange(next.start,next.end)
      el.scrollTop=next.top
    }
  })
  useLayoutEffect(()=>{
    if(!visible)return
    const el=modal.current!
    el.showModal()
    return ()=>el.close()
  },[visible])
  function current(){
    return !disabled&&!composing.current&&input.current?.value===text
  }
  function open(){
    const el=input.current
    if(!el||!current()||!text.trim())return
    setOriginal({text,start:el.selectionStart,end:el.selectionEnd,top:el.scrollTop})
  }
  function close(next?:string,tool:Tool='spelling'){
    setOriginal(undefined)
    if(!original||!current()||original.text!==text)return
    restore.current=original
    if(next!==undefined&&next!==text&&next.length<=8000){
      setUndo({before:original,after:next,tool})
      // Keep a caret at the end there even if the last word changed length.
      const adjust=(i:number)=>i===text.length?next.length:Math.min(i,next.length)
      restore.current={...original,text:next,start:adjust(original.start),end:adjust(original.end)}
      change(next)
    }
  }
  return <>
    {text.trim()&&<button type="button" className="outline writingOpen" aria-haspopup="dialog"
      disabled={blocked} onClick={open} title={title} aria-label={title}><Icon name="edit"/><span className="actionLabel">{t('Writing','Escrita')}</span></button>}
    {undo&&undo.after===text&&<button type="button" className="writingOpen" disabled={blocked} onClick={()=>{
      if(!current())return
      restore.current=undo.before
      change(undo.before.text)
      setUndo(undefined)
    }}><Icon name="undo"/><span className="actionLabel">{undo.tool==='grammar'?t('Undo grammar','Desfazer gramática'):undo.tool==='writing'?
      t('Undo writing edit','Desfazer edição de escrita'):t('Undo spelling','Desfazer correção')}</span></button>}
    {visible&&<dialog className="writingModal" ref={modal} aria-labelledby="writingTitle"
      onCancel={event=>{event.preventDefault();close()}}>
      <div className="writingHeader"><h2 id="writingTitle">{title}</h2>
        <button type="button" onClick={()=>close()}>{t('Cancel','Cancelar')}</button></div>
      <Suspense fallback={<p role="status">{t('Opening…','Abrindo…')}</p>}>
        <Assistant text={original.text} t={t} apply={close} catalog={catalog} context={context} current={current}
          savedDictionary={savedDictionary} saveDictionary={saveDictionary}/>
      </Suspense>
    </dialog>}
  </>
}
