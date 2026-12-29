import {randomUUID} from 'node:crypto'
import {mkdtempSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {defaults} from '../packages/contracts/src/index.ts'
import {SqliteRepository} from '../packages/database/src/index.ts'
import {openLocal} from '../apps/server/src/http.ts'
import {hashOf} from '../test/leak-moments.ts'
import {testApp,type CallApp} from './test-app.mts'

/** A host like that of the app, with an empty library and a provider that says one word. Counts what really leaves. */
export async function rehearsalHost(label:string,contextLimit=32_000){
  const root=mkdtempSync(join(tmpdir(),'rehearsal-')),sent:string[]=[]
  const host=await openLocal(new SqliteRepository(join(root,'stories.sqlite'),undefined,true),undefined,false,root,undefined,[],{transport:{async request({body}){
    sent.push(hashOf(JSON.parse(body!).messages))
    return new Response('data: '+JSON.stringify({choices:[{index:0,delta:{content:'Rehearsal.'},finish_reason:'stop'}]})+'\n\ndata: [DONE]\n\n',{headers:{'Content-Type':'text/event-stream'}})
  }}})
  const headers:Record<string,string>={origin:host.origin}
  const send=async(path:string,body?:unknown,raw=false)=>{
    const reply=await fetch(host.origin+'/api/'+path,{headers:{...headers,...(body===undefined?{}:{'content-type':raw?'application/octet-stream':'application/json'})},...(body===undefined?{}:{method:'POST',body:raw?body as string:JSON.stringify(body)})}),text=await reply.text()
    if(!reply.ok)throw Error(path+' '+reply.status+' '+text.slice(0,200))
    return {text,cookie:reply.headers.get('set-cookie')}
  }
  const call:CallApp=async(path,body,raw)=>{const {text}=await send(path,body,raw);return path==='live/direct'||!text?text:JSON.parse(text)}
  headers.cookie=(await send('pair',{code:host.link.split('=')[1]})).cookie!.split(';')[0]!
  headers['x-csrf']=(await call('session')).csrf
  const profile={...defaults(randomUUID()),name:'Rehearsal',auth:'keyless' as const,base:'https://synthetic.example/v1',model:'synthetic',contextLimit,maxOutput:2000,supported:['reasoning_effort'],reasoning_effort:'low' as const}
  await call('connections',profile);await call('connections/select',profile.id)
  return {app:await testApp(label,{call,close:()=>{}}),sent,close:()=>host.close()}
}
