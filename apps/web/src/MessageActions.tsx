import {useId,useRef} from 'react'
import {Icon} from './icons.tsx'
import type {TranslateState} from './translation.tsx'

type MessageControls={
  copy?:()=>void;listen:{reading:boolean;run:()=>void};translate?:{state:TranslateState;disabled:boolean;run:()=>void};raw?:(returnTo:HTMLButtonElement|null)=>void;original?:{shown:boolean;run:()=>void};edit:()=>void;fork:()=>void;rollback?:()=>void
  hide:{hidden:boolean;run:()=>void};remove:()=>void
}
export function TranslateButton({state,disabled,run,label}:{state:TranslateState;disabled:boolean;run:()=>void;label:string}){
  return <button type="button" className="messageTranslate" data-state={state} disabled={disabled} title={label} aria-label={label} onClick={run}>
    <Icon name={state==='working'?'stop':'translate'}/></button>
}
export function ListenButton({reading,run,label}:{reading:boolean;run:()=>void;label:string}){
  return <button type="button" className="messageListen" data-reading={reading||undefined} title={label} aria-label={label} onClick={run}>
    <Icon name={reading?'stop':'listen'}/></button>
}
export function MessageActions({speaker,time,labels,actions,disabled,rawDisabled,reason,expanded,toggle}:{
  speaker:string;time:{at:number;text:string}|undefined;labels:Record<'group'|'more'|'copy'|'listen'|'translate'|'raw'|'original'|'transformed'|'edit'|'fork'|'rollback'|'hide'|'remove',string>;actions:MessageControls
  disabled:boolean;rawDisabled:boolean;reason:string|undefined;expanded:boolean;toggle:(value:boolean)=>void
}){
  const id=useId()
  const trigger=useRef<HTMLButtonElement>(null)
  const close=(restore=false)=>{
    toggle(false)
    if(restore)trigger.current?.focus({preventScroll:true})
  }
  return <div className="messageActions" role="group" aria-label={labels.group}
    onBlur={event=>{if(expanded&&!event.currentTarget.contains(event.relatedTarget))close()}}
    onKeyDown={event=>{
      if(expanded&&event.key==='Escape'){event.stopPropagation();event.preventDefault();close(true)}
    }}>
    <div className="messageHeader">
      <h3 dir="auto">{speaker}</h3>
      {time&&<time className="messageTime" dateTime={new Date(time.at).toISOString()}>{time.text}</time>}
      <div className="tools">
        {actions.copy&&<button type="button" title={labels.copy} aria-label={labels.copy} onClick={actions.copy}><Icon name="copy"/></button>}
        <ListenButton {...actions.listen} label={labels.listen}/>
        {actions.translate&&<TranslateButton {...actions.translate} label={labels.translate}/>}
        <button type="button" disabled={disabled} title={reason??labels.edit} aria-label={labels.edit}
          onClick={actions.edit}><Icon name="edit"/></button>
        <button type="button" ref={trigger} className="messageMore" aria-expanded={expanded} aria-controls={id}
          title={labels.more} aria-label={labels.more} onClick={()=>toggle(!expanded)}><Icon name="more"/></button>
      </div>
    </div>
    <div id={id} className="messageActionPanel" hidden={!expanded}>
      {/* On a phone the button waits here, and shows above only to stop. */}
      <button type="button" className="outline listenChoice" onClick={()=>{close(true);actions.listen.run()}}>
        <Icon name={actions.listen.reading?'stop':'listen'}/>{labels.listen}</button>
      {actions.raw&&<button type="button" className="outline" disabled={rawDisabled} onClick={()=>{
        close();actions.raw?.(trigger.current)
      }}><Icon name="prompt"/>{labels.raw}</button>}
      {actions.original&&<button type="button" className="outline" onClick={()=>{close(true);actions.original?.run()}}>
        <Icon name="swap"/>{actions.original.shown?labels.transformed:labels.original}</button>}
      <button type="button" className="outline" disabled={disabled}
        onClick={()=>{close(true);actions.fork()}}><Icon name="branch"/>{labels.fork}</button>
      {actions.rollback&&<button type="button" className="outline" disabled={disabled}
        onClick={()=>{close(true);actions.rollback?.()}}><Icon name="undo"/>{labels.rollback}</button>}
      <button type="button" className="outline" disabled={disabled}
        onClick={()=>{close(true);actions.hide.run()}}><Icon name={actions.hide.hidden?'eye':'eyeOff'}/>{labels.hide}</button>
      <button type="button" className="outline" disabled={disabled}
        onClick={()=>{close(true);actions.remove()}}><Icon name="trash"/>{labels.remove}</button>
      {reason&&<small>{reason}</small>}
    </div>
  </div>
}
