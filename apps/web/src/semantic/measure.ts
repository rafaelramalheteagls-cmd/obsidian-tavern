// Synthetic browser probe only. Keep all timing inside the page.
import {ProjectionWindow,type Snapshot,type View} from './controller.ts'

export async function measure(base:Snapshot,paint:(rows:View[])=>void){
  const now=()=>performance.now()
  const times:Record<string,number[]>={}
  const record=(name:string,start:number)=>(times[name]??=[]).push(now()-start)
  const signal=new AbortController()
  let workers=0,posts=0,losses=0,peakBytes=0,roots=0,sheets=0,entries=0
  const c=new ProjectionWindow(signal.signal,()=>{
    workers++
    const worker=new Worker(new URL('./worker.ts',import.meta.url),{type:'module'})
    const send=worker.postMessage.bind(worker)
    worker.postMessage=(data:unknown)=>{posts++;send(data)}
    return worker
  })
  const row=(i:number)=>{
    const state={...base,revision:String(i),source:base.source.replace('Iria','Iria '+i)}
    return {...state,cssGrant:c.grantCss(state)!}
  }

  function select(state:Snapshot,extra=false){
    let release:()=>void
    const ready=new Promise<View>(resolve=>{
      release=c.select(()=>state,v=>{
        if(v){
          if(typeof v.result==='string')losses++
          resolve(v)
        }
      },extra?'overscan':'visible')
    })
    return {ready,release:release!}
  }
  for(let i=0;i<10;i++){
    const state=row(i)
    for(const name of ['cold','warm']){
      const start=now(),job=select(state)
      await job.ready
      record(name,start)
      job.release()
    }
    c.invalidate()
  }
  // Grants are bound to this controller generation.
  const history=Array.from({length:1000},(_,i)=>row(i))
  const main=document.querySelector('main')!
  main.style.minHeight='1200px'
  const button=document.createElement('button')
  document.body.prepend(button)
  button.focus()
  let hits=0
  const active:ReturnType<typeof select>[]=[]
  for(const first of [...Array.from({length:83},(_,i)=>i*12),988,...Array.from({length:20},(_,i)=>(82-i)*12)]){
    const start=now()
    for(const job of active)job.release()
    active.length=0
    for(let i=0;i<12;i++)active.push(select(history[first+i]!,i>=8))
    const views=await Promise.all(active.map(j=>j.ready))
    const parsed=now()
    paint(views)
    window.scrollTo(0,50+first%300)
    const top=scrollY
    paint([])
    paint(views)
    if(!top||scrollY!==top||document.activeElement!==button)throw Error('unstable viewport')
    record('mountTwice',parsed)
    record('window',start)
    const hosts=Array.from(document.querySelectorAll('.island'))
    roots=Math.max(roots,hosts.length)
    sheets=Math.max(sheets,hosts.reduce((n,h)=>n+h.shadowRoot!.adoptedStyleSheets.length,0))
    peakBytes=Math.max(peakBytes,c['size'])
    entries=Math.max(entries,c['cache'].size)
    const before=posts,t=now()
    const shared=Array.from({length:48},(_,i)=>select(history[first+i%12]!))
    await Promise.all(shared.map(j=>j.ready))
    record('shared48',t)
    hits+=48-(posts-before)
    for(const job of shared)job.release()
    paint([])
  }
  for(const job of active)job.release()
  button.remove()
  main.style.removeProperty('min-height')
  for(let i=0;i<10;i++){
    const start=now()
    const last=c.batch(()=>{
      for(let j=0;j<8;j++)select(row(1000+i*9+j)).release()
      return select(row(1008+i*9))
    })
    await last.ready
    record('burst9',start)
    last.release()
  }
  signal.abort()
  if(c['jobs'].size||c['cache'].size||c['size']||c['worker']||document.querySelector('.island'))throw Error('retained work')
  return {workers,posts,hits,losses,peakBytes,entries,roots,sheets,times:Object.fromEntries(Object.entries(times).map(([k,v])=>{
    v.sort((a,b)=>a-b)
    return [k,[v.length,...[.5,.95].map(p=>+v[Math.ceil(v.length*p)-1]!.toFixed(2))]]
  }))}
}
