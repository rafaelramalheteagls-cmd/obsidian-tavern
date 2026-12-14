import {useId,useRef} from 'react'
import {Icon} from './icons.tsx'

type MessageControls={
  copy?:()=>void;raw?:(returnTo:HTMLButtonElement|null)=>void;edit:()=>void;fork:()=>void;rollback?:()=>void
}
export function MessageActions({speaker,labels,actions,disabled,rawDisabled,reason,expanded,toggle}:{
  speaker:string;labels:Record<'group'|'more'|'copy'|'raw'|'edit'|'fork'|'rollback',string>;actions:MessageControls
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
      <div className="tools">
        {actions.copy&&<button type="button" title={labels.copy} aria-label={labels.copy} onClick={actions.copy}><Icon name="copy"/></button>}
        <button type="button" disabled={disabled} title={reason??labels.edit} aria-label={labels.edit}
          onClick={actions.edit}><Icon name="edit"/></button>
        <button type="button" ref={trigger} className="messageMore" aria-expanded={expanded} aria-controls={id}
          title={labels.more} aria-label={labels.more} onClick={()=>toggle(!expanded)}><Icon name="more"/></button>
      </div>
    </div>
    <div id={id} className="messageActionPanel" hidden={!expanded}>
      {actions.raw&&<button type="button" className="outline" disabled={rawDisabled} onClick={()=>{
        close();actions.raw?.(trigger.current)
      }}><Icon name="prompt"/>{labels.raw}</button>}
      <button type="button" className="outline" disabled={disabled}
        onClick={()=>{close(true);actions.fork()}}><Icon name="branch"/>{labels.fork}</button>
      {actions.rollback&&<button type="button" className="outline" disabled={disabled}
        onClick={()=>{close(true);actions.rollback?.()}}><Icon name="undo"/>{labels.rollback}</button>}
      {reason&&<small>{reason}</small>}
    </div>
  </div>
}
