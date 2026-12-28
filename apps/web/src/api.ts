import type { Start,StreamItem,Approval,CardFieldProblem,Direct,Inspection } from '@tavern/contracts'

/** Problems of the database itself, the milder first. StorageNotice tells them whatever the owner was doing. */
export const storageCodes=['database-busy','storage-full','database-damaged','save-unconfirmed','database-unsafe'] as const
const tellStorage=(code:unknown)=>{if((storageCodes as readonly unknown[]).includes(code))window.dispatchEvent(new CustomEvent('tavernstorage',{detail:code}))}
let csrf=''
const headers=()=>({'Content-Type':'application/json','X-CSRF':csrf})
export class RequestError extends Error {
  constructor(code:string,readonly inspection?:Inspection,readonly field?:CardFieldProblem){super(code)}
}
async function checked(r:Response) {
  if(!r.ok) {
    const e=await r.json().catch(()=>null)
    tellStorage(e?.code)
    throw new RequestError(e?.code??'failed',e?.inspection,e?.field)
  }
  return r
}
export async function api<T>(path:string,body?:unknown,signal?:AbortSignal):Promise<T> {
  const response = await checked(await fetch('/api/'+path,body===undefined?{}:
    {method:'POST',headers:headers(),body:JSON.stringify(body),...(signal?{signal}:{})}))
  return response.json()
}
/** Goes through even when the page is closing. */
export async function keepDraft(draft:{branch:string;text:string;sent?:string}){
  await checked(await fetch('/api/drafts',{method:'POST',headers:headers(),body:JSON.stringify(draft),keepalive:true}))
}
export async function pair() {
  const code=new URLSearchParams(location.hash.slice(1)).get('pair')
  if(code) {
    history.replaceState(null,'',location.pathname)
    await api('pair',{code})
  }
  csrf=(await api<{csrf:string}>('session')).csrf
}
export async function stream(request:Start|Approval|Direct, receive:(item:StreamItem)=>void,signal:AbortSignal) {
  const response=await checked(await fetch('command' in request?'/api/live/direct':'revision' in request?'/api/live/send':'/api/generate',{signal,method:'POST',headers:headers(),body:JSON.stringify(request)}))
  const reader=response.body!.pipeThrough(new TextDecoderStream()).getReader()
  let buffer='', terminal=false
  while(true) {
    const {done,value}=await reader.read()
    if(done) break
    buffer+=value
    const items=buffer.split('\n')
    buffer=items.pop()!
    for(const line of items) {
      const event=JSON.parse(line) as StreamItem
      if(event.type==='end'){terminal=true;tellStorage(event.status)}
      receive(event)
    }
  }
  if(!terminal) throw Error('interrupted')
}

export async function renew() {
  csrf=(await api<{csrf:string}>('renew',{})).csrf
  const bus=new BroadcastChannel('local-regex-display')
  bus.postMessage('changed')
  bus.close()
}


export async function uploadCharacterAsset(file:File):Promise<{id:string}>{
  const result=await checked(await fetch('/api/character-assets',{method:'POST',body:file,
    headers:{...headers(),'Content-Type':'application/octet-stream'}}))
  return result.json()
}


export async function previewCardFile(file:File,recoverV2=false):Promise<import('@tavern/contracts').CardImportPreview>{
  const response=await checked(await fetch('/api/cards/import/'+(recoverV2?'recover-v2':'preview'),{
    method:'POST',body:file,headers:{...headers(),'Content-Type':'application/octet-stream'}
  }))
  return response.json()
}

/** Raw bytes from a local route, such as a part of a backup. */
export async function download(path:string){
  return new Uint8Array(await (await checked(await fetch('/api/'+path))).arrayBuffer())
}
export async function upload(path:string,body:Uint8Array<ArrayBuffer>){
  await checked(await fetch('/api/'+path,{method:'POST',body,headers:{...headers(),'Content-Type':'application/octet-stream'}}))
}

export async function downloadCard(ticket:string){
  const response=await checked(await fetch('/api/cards/export/download',{
    method:'POST',headers:headers(),body:JSON.stringify({ticket})
  }))
  return response.blob()
}


export async function previewPresetFile(file:File):Promise<import('@tavern/contracts').EngineImport>{
  const response=await checked(await fetch('/api/engine/import',{method:'POST',body:file,
    headers:{...headers(),'Content-Type':'application/octet-stream'}}))
  return response.json()
}
