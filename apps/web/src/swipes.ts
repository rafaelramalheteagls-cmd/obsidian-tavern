import {useEffect,useRef,type RefObject} from 'react'

const editable='input,textarea,select,[contenteditable="true"],[role="separator"],[role="slider"],[role="tab"],dialog'
/** Whether something between the touch and the chat scrolls sideways by itself, such as a wide table. */
function scrolls(from:Element,root:Element){
  for(let item:Element|null=from;item&&item!==root;item=item.parentElement)
    if(item.scrollWidth>item.clientWidth+1&&/auto|scroll/.test(getComputedStyle(item).overflowX))return true
  return false
}

/**
 * Moves between the versions of the last reply: a finger to the side over it, or the arrow keys while nothing is being
 * written. `move` gets -1 for the previous version and 1 for the next one.
 */
export function useSwipes(feed:RefObject<HTMLElement|null>,message:string|undefined,enabled:boolean,move:(step:-1|1)=>void){
  const run=useRef(move)
  useEffect(()=>{run.current=move})
  useEffect(()=>{
    const root=feed.current
    if(!root||!message||!enabled)return
    let start:{x:number;y:number;at:number}|undefined
    const begin=(event:TouchEvent)=>{
      const touch=event.touches[0]!,target=event.target as Element
      const row=target.closest<HTMLElement>('[data-message]')
      // The edges of the screen belong to the gestures of the phone.
      start=event.touches.length===1&&row?.dataset.message===message&&touch.clientX>24&&touch.clientX<innerWidth-24&&
        !target.closest(editable)&&!scrolls(target,root)?{x:touch.clientX,y:touch.clientY,at:event.timeStamp}:undefined
    }
    const end=(event:TouchEvent)=>{
      const from=start,touch=event.changedTouches[0]
      start=undefined
      if(!from||!touch||event.timeStamp-from.at>800||getSelection()?.toString())return
      const x=touch.clientX-from.x,y=touch.clientY-from.y
      if(Math.abs(x)<60||Math.abs(x)<Math.abs(y)*2)return
      run.current(x<0?1:-1)
    }
    const drop=()=>{start=undefined}
    const key=(event:KeyboardEvent)=>{
      if(event.key!=='ArrowLeft'&&event.key!=='ArrowRight'||event.defaultPrevented||event.repeat||event.altKey||event.ctrlKey||event.metaKey||event.shiftKey)return
      if(document.querySelector('dialog[open]'))return
      const target=event.target as Element
      // The message field usually has the focus. Its arrows only move the cursor once there is text.
      if(target.closest(editable)&&!(target instanceof HTMLTextAreaElement&&target.closest('footer')&&!target.value))return
      event.preventDefault()
      run.current(event.key==='ArrowRight'?1:-1)
    }
    root.addEventListener('touchstart',begin,{passive:true})
    root.addEventListener('touchend',end,{passive:true})
    root.addEventListener('touchcancel',drop,{passive:true})
    document.addEventListener('keydown',key)
    return ()=>{
      root.removeEventListener('touchstart',begin);root.removeEventListener('touchend',end);root.removeEventListener('touchcancel',drop)
      document.removeEventListener('keydown',key)
    }
  },[feed,message,enabled])
}
