import {bridgeNative,listenToVoice,voice,onAlertPressed,pickFolder,replyAlerts,saveFile} from './native-bridge.ts'
import {goBack} from './back.ts'
import {connectHost,inAppImages} from './in-app-fetch.ts'
import {showRecovery} from './recovery.ts'
import type {HostCall} from './protocol.ts'
import './recovery.css'

// Android entry: start the in-app host, route /api to it, then load the same UI as Windows.
document.documentElement.dataset.platform='android'
globalThis.tavernSaveFile=saveFile
globalThis.tavernPickFolder=pickFolder
globalThis.tavernBack=goBack
globalThis.tavernAlerts=replyAlerts
globalThis.tavernVoice=voice
listenToVoice()
onAlertPressed(()=>window.dispatchEvent(new Event('tavernreply')))
const worker=new Worker(new URL('./worker/host-worker.ts',import.meta.url),{type:'module'})
const root=document.getElementById('root')!,relay=bridgeNative(worker)
const host=connectHost(worker,answer=>{
  if(answer.kind!=='trouble')return relay(answer)
  showRecovery(root,answer.trouble,choice=>{
    if(choice==='fresh')globalThis.tavernStart='backup'
    worker.postMessage({kind:'choice',choice} satisfies HostCall)
  })
  return true
})
inAppImages(host.fetch)
try{
  await host.ready
  if(globalThis.tavernStart)history.replaceState(null,'','#settings')
  await import('@tavern/web/main')
}catch(error){
  showRecovery(root,{kind:'failed',detail:String(error instanceof Error?error.message:error),chats:0,opened:0,copies:0,newest:null},()=>undefined)
}
