import type {ExperimentalDecision,ExperimentalResult,View} from '@tavern/contracts'
import {api} from './api.ts'

export const endpoint='engine/regex/display'
export type Authority=ExperimentalDecision&{expires:number}
type Entry={text?:string;original?:boolean;top?:number}
export type Results=Map<string,Entry>

// One instance per inspected version and immutable path. Within that path
// the revision ID uniquely determines the depth and accepted source.
export function displayWindow(feed:HTMLElement,guard:View['guard'],decision:Authority,
  inspect:(signal:AbortSignal)=>Promise<Authority>,publish:(rows:Results)=>void,invalidate:()=>void){
  const cache:Results=new Map()
  const shown:Results=new Map()
  const intersecting=new Map<string,HTMLElement>()
  const selected=new Map<string,HTMLElement>()
  let active:{id:string;controller:AbortController}|undefined
  let closed=false
  function current(row:HTMLElement|undefined){
    if(closed||!row?.isConnected||document.hidden||Date.now()>=decision.expires)return false
    const rect=row.getBoundingClientRect(),bounds=feed.getBoundingClientRect()
    return rect.bottom>Math.max(0,bounds.top)&&rect.top<Math.min(innerHeight,bounds.bottom)
  }
  function pump(){
    if(closed||active)return
    for(const [id,row] of selected){
      if(shown.has(id)||!current(row))continue
      const controller=new AbortController()
      active={id,controller}
      void processRow(id,controller.signal).finally(()=>{active=undefined;pump()})
      return
    }
  }
  async function processRow(id:string,signal:AbortSignal){
    const valid=()=>!signal.aborted&&current(selected.get(id))
    async function fresh(){
      const check=await inspect(signal)
      if(!valid())return false
      if(check.granted&&check.version===decision.version)return true
      invalidate()
      return false
    }
    let entry=cache.get(id)
    try{
      if(!entry){
        if(!await fresh())return
        const result=await api<ExperimentalResult>(endpoint,{action:'display',scope:decision.scope,
          expected:decision.version,message:id,guard},signal)
        if(!valid())return
        entry=result.status==='ok'?{text:result.text}:{}
      }
      // A shrinking result can move its own row out of the viewport.
      // Restoring a taller original must not start a render/inspect loop.
      if(entry.top===feed.scrollTop)entry.original=true
      if(entry.text!==undefined&&!entry.original){
        if(!await fresh())return
        entry.top=feed.scrollTop
      }
    }catch{
      if(!valid())return
      // A failed authority check must also withdraw earlier results.
      invalidate()
      return
    }
    if(!valid())return
    cache.delete(id)
    cache.set(id,entry)
    if(cache.size>32)cache.delete(cache.keys().next().value!)
    shown.set(id,entry)
    publish(new Map(shown))
  }
  const observer=new IntersectionObserver(entries=>{
    if(closed)return
    let withdrawn=false
    for(const change of entries){
      const row=change.target as HTMLElement
      const id=row.dataset.displayId!
      if(change.isIntersecting&&change.intersectionRatio>0){
        intersecting.set(id,row)
      }else{
        intersecting.delete(id)
        selected.delete(id)
        if(active?.id===id)active.controller.abort()
        if(shown.delete(id))withdrawn=true
      }
    }
    // Fill slots after all exits, including rows that stayed intersecting.
    for(const [id,row] of intersecting){
      if(selected.size>=12)break
      if(!selected.has(id)&&current(row))selected.set(id,row)
    }
    if(withdrawn)publish(new Map(shown))
    pump()
  },{root:feed,threshold:[0,0.000001]})
  feed.querySelectorAll('[data-display-id]').forEach(row=>observer.observe(row))
  return {
    toggle(id:string){
      const entry=shown.get(id)
      if(!entry||!current(selected.get(id)))return
      entry.original=!entry.original
      if(!entry.original){
        delete entry.top
        shown.delete(id)
      }
      publish(new Map(shown))
      pump()
    },
    close(){
      closed=true
      observer.disconnect()
      active?.controller.abort()
      intersecting.clear()
      selected.clear()
      shown.clear()
      cache.clear()
    }
  }
}
