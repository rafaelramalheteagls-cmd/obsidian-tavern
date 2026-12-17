// Test bundle entry only. No application imports this module.
import {createRoot} from 'react-dom/client'
import {flushSync} from 'react-dom'
import {Panels} from './Panels.tsx'
import {ProjectionWindow,type Snapshot,type View} from './controller.ts'

import {measure} from './measure.ts'

const benchmark=(base:Snapshot)=>measure(base,rows=>{views=rows;render('shadow');void document.body.offsetHeight})
const signal=new AbortController()
const controller=new ProjectionWindow(signal.signal)
const root=createRoot(document.querySelector('main')!)
let views:View[]=[]
let replacing=false
let grants:object[]=[]
let exits:Array<()=>void>=[]
function render(backend:'shadow'|'frame'){
  flushSync(()=>root.render(views.map((view,index)=><Panels key={index} backend={backend} view={view}/>)))
}
async function show(states:Snapshot[],backend:'shadow'|'frame',consent=false){
  replacing=true
  for(const exit of exits)exit()
  exits=[]
  grants=[]
  replacing=false
  views=[]
  render(backend)
  const start=performance.now()
  let loading=true,retry=0
  await Promise.all(states.map((state,i)=>new Promise<void>(resolve=>{
    if(consent){
      const token=controller.grantCss(state)
      if(token){
        grants.push(token)
        state={...state,cssGrant:token}
      }
    }
    const exit=controller.select(()=>state,view=>{
      if(view){views[i]=view;if(!loading)render(backend)}
      else {delete views[i];if(!replacing)render(backend)}
      resolve()
    })
    // The next viewport replaces this batch. Never retain rejected handles.
    if(exit.status==='retry')retry++
    if(exit.status==='admitted')exits.push(exit)
  })))
  loading=false
  const parsed=performance.now()
  render(backend)
  const height=document.body.offsetHeight
  return {retry,results:views.map(v=>v.result),parse:parsed-start,mount:performance.now()-parsed,height}
}
function revokeCss(){
  for(const token of grants)controller.revokeCss(token)
  grants=[]
}
function revoke(){
  signal.abort()
  // Withdrawal is driven by the controller's synchronous publication.
}
Object.assign(window,{experiment:{benchmark,show,render,revoke,revokeCss}})
declare global {
  interface Window {experiment:{benchmark:typeof benchmark;show:typeof show;render:typeof render;revoke:typeof revoke;revokeCss:typeof revokeCss}}
}
