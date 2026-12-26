import {bridgeNative,listenToVoice,voice,onAlertPressed,pickFolder,replyAlerts,saveFile} from './native-bridge.ts'
import {goBack} from './back.ts'
import {connectHost,inAppImages} from './in-app-fetch.ts'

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
const host=connectHost(worker,bridgeNative(worker))
inAppImages(host.fetch)
try{
  await host.ready
  await import('@tavern/web/main')
}catch(error){
  const message=document.createElement('pre')
  message.textContent='Obsidian Tavern could not open its local data.\n'+String(error instanceof Error?error.message:error)
  document.getElementById('root')!.replaceChildren(message)
}
