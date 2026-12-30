import {randomUUID} from 'node:crypto'

// Sends one prepared request through the separate test app on the phone, by devtools on port 9333. Its key stays there, typed by the owner.
// Each request goes from a chat of its own with a preset that carries the instruction, and only after the app shows the very same text.

type Usage={reportedInput:number|null;reportedOutput:number|null;reportedReasoning:number|null}|undefined
export type AppAnswer={status:string;finish?:string|null;attempts?:number|undefined;ms:number;text:string|null;usage?:Usage;settings?:string;model?:string|undefined}
/** `kind` names the instructions: the messages of the system, which are the same for one kind. The others are the chat, and the last is of the user. `sending` runs right before the request leaves. */
export type AskApp=(kind:string,messages:readonly {role?:string;content:string}[],sending:()=>void)=>Promise<AppAnswer>
export type CallApp=(path:string,body?:unknown,raw?:boolean)=>Promise<any>
/** The app of the phone. */
async function phone():Promise<{call:CallApp;close:()=>void}>{
  const pages=await (await fetch('http://127.0.0.1:9333/json')).json() as {type:string;url:string;webSocketDebuggerUrl:string}[]
  const page=pages.find(row=>row.type==='page'&&row.url.startsWith('https://localhost'))
  if(!page)throw Error('the test app is not open')
  const socket=new WebSocket(page.webSocketDebuggerUrl);await new Promise((done,fail)=>{socket.onopen=done;socket.onerror=fail})
  let id=0;const waiting=new Map<number,(value:any)=>void>()
  socket.onmessage=event=>{const message=JSON.parse(String(event.data));waiting.get(message.id)?.(message);waiting.delete(message.id)}
  const call=async(path:string,body?:unknown,raw=false):Promise<any>=>{
    const init=body===undefined?'{}':JSON.stringify({method:'POST',headers:{'content-type':raw?'application/octet-stream':'application/json'},body:raw?body:JSON.stringify(body)})
    const reply:any=await new Promise(done=>{waiting.set(++id,done);socket.send(JSON.stringify({id,method:'Runtime.evaluate',params:{awaitPromise:true,returnByValue:true,
      expression:'(async()=>{const r=await fetch('+JSON.stringify('/api/'+path)+','+init+');return {ok:r.ok,status:r.status,text:await r.text()}})()'}}))})
    const value=reply.result?.result?.value
    if(!value?.ok)throw Error(path+' '+(value?value.status+' '+value.text.slice(0,200):'no answer'))
    return path==='live/direct'||!value.text?value.text:JSON.parse(value.text)
  }
  return {call,close:()=>socket.close()}
}
/** `app` is only for a rehearsal without the phone. `check` sees the connection before each request, without its name and key, and throws when it is the wrong one. */
export async function testApp(label:string,app?:{call:CallApp;close:()=>void},check?:(connection:{base:string;model:string})=>void):Promise<{ask:AskApp;close:()=>Promise<void>}>{
  const {call,close}=app??await phone()
  // Only a library without any chat of an owner is used.
  const strangers=(await call('chats') as {title:string}[]).filter(row=>!row.title.startsWith(label))
  if(strangers.length)throw Error('this app has other chats')
  const presets:Partial<Record<string,{preset:string;revision:string}>>={}
  const preset=async(kind:string,before:readonly string[],after:readonly {content:string;depth:number}[])=>presets[kind]??=await (async()=>{
    const rows=[...before.map((content,index)=>({identifier:index?'before'+index:'main',name:'Before '+index,role:'system',content})),{identifier:'chatHistory',name:'History',marker:true},
      ...after.map(({content,depth},index)=>({identifier:'after'+index,name:'After '+index,role:'system',content,injection_position:1,injection_depth:depth,injection_order:100+index}))]
    const text=JSON.stringify({prompts:rows,prompt_order:[100000,100001].map(character_id=>({character_id,order:rows.map(({identifier})=>({identifier,enabled:true}))}))})
    const {ticket}=await call('engine/import',text,true),head=await call('engine/confirm',{name:label+' '+kind,ticket})
    return {preset:head.base?.preset??head.preset,revision:head.base?.revision??head.revision}
  })()
  const settings=async()=>{
    const {profiles,selected}=await call('connections'),profile=profiles.find((row:any)=>row.id===selected)
    if(!profile)throw Error('no connection')
    check?.({base:profile.base,model:profile.model})
    // Without its key, name and address.
    const {id:_id,name:_name,base:_base,credentialRef:_ref,provisioned:_provisioned,...rest}=profile
    return JSON.stringify(rest)
  }
  const ask:AskApp=async(kind,messages,sending)=>{
    // One system message and one of the user need no roles.
    const roles=messages.map((row,index)=>row.role??(index?'user':'system')),start=roles.findIndex(role=>role!=='system')
    if(roles.findLast(role=>role!=='system')!=='user'||roles.slice(start).join(' ').replace(/ system/g,'').includes('user user'))throw Error('the chat does not end with the user, or has two in a row')
    const spoken=messages.flatMap((row,index)=>roles[index]==='system'?[]:[{content:row.content,user:roles[index]==='user'}])
    const base=await preset(kind,messages.slice(0,start).map(row=>row.content),messages.flatMap((row,index)=>index>=start&&roles[index]==='system'?[{content:row.content,depth:roles.slice(index).filter(role=>role!=='system').length}]:[])),chat=[{user_name:'User',character_name:'Character',create_date:'2026-12-28',chat_metadata:{}},
      ...spoken.map(row=>({name:row.user?'User':'Character',is_user:row.user,send_date:'2026-12-28',mes:row.content}))]
    // Imported, because a passage is longer than a message that can be typed.
    const made=await call('sessions/import/sillytavern',{key:randomUUID(),title:label,characterRevision:null,personaRevision:null,text:chat.map(row=>JSON.stringify(row)).join('\n')}),branch=made.branch??made.guard?.branch
    let view=await call('chats/'+branch)
    await call('engine/bind',{kind:'session',target:branch,expected:view.session.configuration.id,binding:{...base,order:'100001',strategy:'native'}})
    view=await call('chats/'+branch)
    const access=await call('access'),command={key:randomUUID(),guard:view.guard,mode:'normal',text:'',retryTurn:view.history.at(-1).id,configuration:view.session.configuration.id}
    const seen=await call('inspect/preview',command),texts=(seen.messages??seen.plan?.messages??seen.inspection?.messages??[]).map((row:any)=>[row.role,row.content])
    // The memory of the app would send requests of its own.
    if(view.session.configuration.automaticMemory||view.automaticMemory)throw Error('automatic memory is on')
    if(JSON.stringify(texts)!==JSON.stringify(messages.map((row,index)=>[roles[index],row.content])))throw Error('the request would not be exact')
    const now=await settings()
    if(!/"reasoning_effort":"low"/.test(now))throw Error('low reasoning is not set')
    sending()
    const began=Date.now(),stream=await call('live/direct',{version:access.version??access.scope?.version,profileId:access.profileId??access.scope?.profileId,command}) as string
    const events=stream.trim().split('\n').map(row=>JSON.parse(row)),end=events.at(-1),partial=events.filter(row=>row.type==='text').map(row=>row.text).join(''),after=await call('chats/'+branch),last=after.history.at(-1),ms=Date.now()-began
    const detail=await call('inspect/history/'+branch+'/op-'+command.key).catch(()=>undefined)
    const find=(value:any):any=>value&&typeof value==='object'?'reportedInput' in value?value:Object.values(value).map(find).find(Boolean):undefined
    return {status:end.status,finish:end.transport?.finishReason,attempts:end.transport?.attempts,ms,text:last?.role==='assistant'?last.text:end.transport?.finishReason==='length'&&partial?partial:null,usage:find(detail),settings:now,model:end.transport?.returnedModel}
  }
  return {ask,close:async()=>close()}
}
