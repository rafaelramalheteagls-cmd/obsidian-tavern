import {connectHost,inAppImages} from './in-app-fetch.ts'

// Android entry: start the in-app host, route /api to it, then load the same UI as Windows.
const host=connectHost(new Worker(new URL('./worker/host-worker.ts',import.meta.url),{type:'module'}))
inAppImages(host.fetch)
try{
  await host.ready
  await import('@tavern/web/main')
}catch(error){
  const message=document.createElement('pre')
  message.textContent='Obsidian Tavern could not open its local data.\n'+String(error instanceof Error?error.message:error)
  document.getElementById('root')!.replaceChildren(message)
}
