import {ProjectionWindow,type Snapshot,type View} from './controller.ts'

type Row={snapshot:Snapshot;publish:(view:View|null)=>void;release?:()=>void}

// The chat owns history. Only the nearest 12 rows may hold renderer handles.
export function chatWindow(feed:HTMLElement,css:boolean){
  const lifetime=new AbortController()
  const {signal}=lifetime
  const engine=new ProjectionWindow(signal)
  const rows=new Map<Element,Row>()
  const near=new Set<Element>()
  const active=new Set<Element>()
  const margin=600
  function distance(el:Element,bounds:DOMRect){
    const rect=el.getBoundingClientRect()
    return Math.max(0,bounds.top-rect.bottom,rect.top-bounds.bottom)
  }
  function release(el:Element){
    active.delete(el)
    const row=rows.get(el)
    row?.release?.()
    if(row)delete row.release
  }
  function update(){
    if(signal.aborted)return
    const bounds=feed.getBoundingClientRect()
    const next=new Map([...near].map(el=>[el,distance(el,bounds)] as const)
      .filter(([,d])=>d<=margin).sort((a,b)=>a[1]-b[1]).slice(0,12))
    engine.batch(()=>{
      for(const el of active)if(!next.has(el))release(el)
      for(const [el,d] of next){
        const row=rows.get(el)
        if(!row||active.has(el)||document.hidden)continue
        active.add(el)
        const grant=css?engine.grantCss(row.snapshot):undefined
        const snapshot=grant?{...row.snapshot,cssGrant:grant}:row.snapshot
        const read=()=>rows.get(el)===row&&active.has(el)&&el.isConnected&&!document.hidden&&
          distance(el,feed.getBoundingClientRect())<=margin?snapshot:null
        const cancel=engine.select(read,row.publish,d?'overscan':'visible')
        row.release=()=>{
          cancel()
          if(grant)engine.revokeCss(grant)
        }
      }
    })
  }
  const observer=new IntersectionObserver(entries=>{
    for(const entry of entries){
      if(entry.isIntersecting&&rows.has(entry.target))near.add(entry.target)
      else near.delete(entry.target)
    }
    update()
  },{root:feed,rootMargin:margin+'px 0px'})
  feed.addEventListener('scroll',update,{signal})
  document.addEventListener('visibilitychange',update,{signal})
  return {
    watch(el:Element,snapshot:Snapshot,publish:Row['publish']){
      rows.set(el,{snapshot,publish})
      observer.observe(el)
      return ()=>{
        observer.unobserve(el)
        near.delete(el)
        release(el)
        rows.delete(el)
        queueMicrotask(update)
      }
    },
    close(){
      observer.disconnect()
      lifetime.abort()
      rows.clear()
      near.clear()
      active.clear()
    }
  }
}
