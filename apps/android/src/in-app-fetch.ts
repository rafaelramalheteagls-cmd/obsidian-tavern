import type {HostAnswer,HostCall} from './protocol.ts'

// Routes the web UI's /api requests to the in-app host worker. The UI code (apps/web/src/api.ts) keeps
// using fetch; nothing here opens a network connection.

type Pending={resolve:(response:Response)=>void;reject:(error:unknown)=>void;stream?:ReadableStreamDefaultController<Uint8Array>}

export function connectHost(worker:Worker,extra?:(answer:HostAnswer)=>boolean){
  let next=1
  const pending=new Map<number,Pending>()
  const encoder=new TextEncoder()
  let markReady:()=>void,markFailed:(reason:string)=>void
  const ready=new Promise<void>((resolve,reject)=>{markReady=resolve;markFailed=reason=>reject(Error(reason))})
  worker.onmessage=({data}:MessageEvent<HostAnswer>)=>{
    if(extra?.(data))return
    if(data.kind==='ready')return markReady()
    if(data.kind==='failed')return markFailed(data.reason)
    if(!('id' in data))return
    const call=pending.get(data.id)
    if(!call)return
    if(data.kind==='response'){
      pending.delete(data.id)
      call.resolve(new Response(data.body,{status:data.status,headers:{'content-type':data.type,...data.headers}}))
    }else if(data.kind==='stream'){
      call.resolve(new Response(new ReadableStream<Uint8Array>({start:controller=>{call.stream=controller}}),
        {status:200,headers:{'content-type':'application/x-ndjson'}}))
    }else if(data.kind==='event')call.stream?.enqueue(encoder.encode(data.line+'\n'))
    else if(data.kind==='end'){pending.delete(data.id);call.stream?.close()}
  }
  worker.onerror=event=>markFailed(event.message||'host-worker')

  async function request(input:Request):Promise<Response>{
    await ready
    const id=next++
    const body=input.method==='POST'?await input.arrayBuffer():null
    const signal=input.signal
    return new Promise<Response>((resolve,reject)=>{
      const abort=()=>{
        worker.postMessage({kind:'abort',id} satisfies HostCall)
        const call=pending.get(id)
        pending.delete(id)
        const reason=new DOMException('Aborted','AbortError')
        call?.stream?.error(reason)
        reject(reason)
      }
      if(signal.aborted)return reject(new DOMException('Aborted','AbortError'))
      signal.addEventListener('abort',abort,{once:true})
      pending.set(id,{resolve,reject})
      const call:HostCall={kind:'request',id,method:input.method==='POST'?'POST':'GET',url:new URL(input.url).pathname+new URL(input.url).search,
        type:input.headers.get('content-type')?.split(';')[0]??null,body}
      worker.postMessage(call,body?[body]:[])
    })
  }

  const original=globalThis.fetch.bind(globalThis)
  globalThis.fetch=async(input:RequestInfo|URL,init?:RequestInit)=>{
    const req=new Request(input,init)
    const url=new URL(req.url)
    if(url.origin===location.origin&&url.pathname.startsWith('/api/'))return request(req)
    return original(req)
  }
  return {ready,fetch:(path:string)=>request(new Request(new URL(path,location.origin)))}
}

/**
 * <img src="/api/..."> cannot reach the worker, so such sources are swapped for object URLs of the same
 * bytes. Character images are content-addressed, so a cache by path is safe.
 */
export function inAppImages(load:(path:string)=>Promise<Response>){
  const cache=new Map<string,Promise<string>>()
  const fix=(img:HTMLImageElement)=>{
    const src=img.getAttribute('src')
    if(!src?.startsWith('/api/'))return
    let url=cache.get(src)
    if(!url){
      url=load(src).then(async response=>response.ok?URL.createObjectURL(await response.blob()):'')
      if(src.startsWith('/api/character-assets/'))cache.set(src,url)
    }
    url.then(objectUrl=>{if(img.getAttribute('src')===src)img.setAttribute('src',objectUrl)},()=>{})
  }
  const scan=(node:Node)=>{
    if(node instanceof HTMLImageElement)fix(node)
    else if(node instanceof Element)node.querySelectorAll('img').forEach(fix)
  }
  new MutationObserver(records=>{
    for(const record of records){
      if(record.type==='attributes')scan(record.target)
      else record.addedNodes.forEach(scan)
    }
  }).observe(document.documentElement,{subtree:true,childList:true,attributes:true,attributeFilter:['src']})
  scan(document.documentElement)
}
