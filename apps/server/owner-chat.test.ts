import { test,expect,vi } from 'vitest'
import { Readable } from 'node:stream'
import { mkdtempSync,readFileSync } from 'node:fs'
import { join } from 'node:path'
import { randomUUID } from 'node:crypto'
import { MemoryRepository } from '@tavern/database'
import { defaults,operations,type View,type Start } from '@tavern/contracts'
import { openLocal } from './src/http.ts'

const io=vi.hoisted(()=>({request:vi.fn()}))
vi.mock('node:dns/promises',()=>({lookup:async()=>[{address:'8.8.8.8'}]}))
vi.mock('node:https',()=>({request:io.request}))

async function setup(){
  const dir=mkdtempSync(join(process.env.TAVERN_TEST_ROOT!,'live-')),repo=new MemoryRepository()
  const host=await openLocal(repo,undefined,false,dir)
  const headers:Record<string,string>={origin:host.origin,'content-type':'application/json'}
  const api=(route:string,body?:unknown)=>fetch(host.origin+'/api/'+route,{headers,...(body?{method:'POST',body:JSON.stringify(body)}:{})})
  const json=async(route:string,body?:unknown)=>{const r=await api(route,body);expect(r.status).toBe(200);return r.json() as Promise<any>}
  headers.cookie=(await api('pair',{code:host.link.split('=')[1]})).headers.get('set-cookie')!.split(';')[0]!
  headers['x-csrf']=(await json('session')).csrf
  const branch=(await json('chats',{key:'new',title:'Fixture'})).branch
  const profile={...defaults(randomUUID()),name:'Fixture',auth:'keyless',base:'https://api.example.invalid/v1',model:'synthetic'}
  await json('connections',profile);await json('connections/select',profile.id)
  let version=''
  const activate=async(transient=false)=>{version=(await json('access',{profile,provisioned:false,settings:{operations,minutes:10,remember:false,
    requests:25,tokens:90000,billing:'free',transient},consent:'confirmed-free'})).version}
  const view=(b=branch):Promise<View>=>json('chats/'+b)
  const command=async(mode:Start['mode'],text='',b=branch,resume?:string)=>({version,profileId:profile.id,
    command:{key:randomUUID(),mode,text,guard:(await view(b)).guard},resume})
  const calls:{messages:{content:string}[]}[]=[]
  let respond=(stream:Readable)=>{stream.push(null)}
  const reply=(content:string,finish:string|null='stop',hold=false)=>{
    respond=stream=>{
      stream.push('data: '+JSON.stringify({choices:[{index:0,delta:{reasoning_content:'private-signal',content},finish_reason:finish}]})+'\n\n')
      if(!hold){if(finish)stream.push('data: [DONE]\n\n');stream.push(null)}
    }
  }
  io.request.mockImplementation((opts,done)=>({once(){},on(){},end(body:string){
    calls.push(JSON.parse(body))
    const stream=new Readable({read(){}})
    opts.signal.addEventListener('abort',()=>stream.destroy())
    done(Object.assign(stream,{headers:{},statusCode:200}));respond(stream)
  }}))
  const send=async(mode:Start['mode'],text='',b=branch,resume?:string)=>{
    const r=await api('live/direct',await command(mode,text,b,resume))
    expect(r.status).toBe(200)
    return r.text()
  }
  const decide=async(decision:string)=>json('candidate',{attempt:(await view()).candidate!.attempt,key:randomUUID(),decision})
  const action=async(op:string,target:string,text='')=>json('action',{key:randomUUID(),guard:(await view()).guard,op,target,text})
  return {dir,host,repo,api,json,branch,activate,view,command,calls,reply,send,decide,action,profile}
}
test('reusable approval protects alternatives, swipes, regeneration, continuation, impersonation, edit and fork',async()=>{
  const {host,repo,activate,view,send,calls,reply,decide,action}=await setup()
  try{
    await activate()
    reply('First [spend 2]')
    expect(await send('normal','Cross?')).not.toContain('private-signal')
    const first=await view()
    expect(first.coins).toBe(8)
    reply('Second [spend 4]')
    expect(await send('alternative')).toContain('ready')
    expect((await view()).guard).toEqual(first.guard)
    expect((await view()).coins).toBe(8)
    expect(JSON.stringify(calls.at(-1))).not.toContain('First')
    await decide('accept')
    expect((await view()).coins).toBe(6)
    await action('select',first.guard.head)
    expect((await view()).coins).toBe(8)
    expect(calls).toHaveLength(2)
    reply(' More.')
    await send('continue')
    expect((await view()).coins).toBe(8)
    expect((await view()).history.at(-1)?.text).toBe('First [spend 2] More.')
    reply('New [spend 1]')
    await send('regenerate')
    expect(JSON.stringify(calls.at(-1))).not.toContain('First')
    expect((await view()).coins).toBe(9)
    const before=await view()
    reply('My draft [spend 4]')
    expect(await send('impersonate')).toContain('draft')
    expect(await view()).toEqual(before)
    const edit=await action('edit',before.history[0]!.id,'Edited question')
    reply('Edited reply')
    await send('normal','After edit',edit.branch)
    expect(JSON.stringify(calls.at(-1))).not.toContain('New [spend')
    const fork=await action('fork',before.guard.head)
    await send('normal','Branch only',fork.branch)
    expect(await view()).toEqual(before)
    expect(JSON.stringify(repo.read())).not.toContain('private-signal')
  }finally{await host.close()}
})

test('explicit retry reuses the failed or cancelled user turn and intentional identical sends remain distinct',async()=>{
  const {host,repo,api,json,activate,view,command,calls,reply,send}=await setup()
  const line='When is the ferry?'
  try{
    const rejected=await command('normal',line)
    expect((await api('live/direct',rejected)).ok).toBe(false)
    expect((await view()).history).toEqual([])
    expect(calls).toHaveLength(0)
    await activate()
    reply('')
    expect(await send('normal',line)).toContain('reasoning-only')
    const failed=await view()
    expect(failed.retryTurn).toBe(failed.history[0]?.id)
    const retry=await command('normal')
    const request={...retry,command:{...retry.command,retryTurn:failed.retryTurn}}
    // Only reasoning so far: a stop after the first words keeps them as the reply.
    reply('',null,true)
    const stream=await api('live/direct',request)
    await expect.poll(()=>calls.length).toBe(2)
    const duplicate=await api('live/direct',request)
    expect(duplicate.ok).toBe(false)
    await json('cancel',{attempt:'op-'+retry.command.key})
    expect(await stream.text()).toContain('cancelled')
    expect((await view()).history).toEqual(failed.history)
    expect((await view()).retryTurn).toBe(failed.retryTurn)
    reply('On the third bell.')
    const next={...request,command:{...request.command,key:randomUUID()}}
    expect(await (await api('live/direct',next)).text()).toContain('accepted')
    expect(calls.at(-1)!.messages.filter(item=>item.content===line)).toHaveLength(1)
    expect((await view()).history.map(item=>item.text)).toEqual([line,'On the third bell.'])
    expect((await view()).retryTurn).toBeUndefined()
    expect((await api('live/direct',{...next,command:{...next.command,key:randomUUID()}})).ok).toBe(false)
    reply('Listen for that bell.')
    expect(await send('normal',line)).toContain('accepted')
    const repeated=(await view()).history.filter(item=>item.text===line)
    expect(repeated).toHaveLength(2)
    expect(repeated[0]?.id).not.toBe(repeated[1]?.id)
    expect(Object.values(repo.read().revisions).filter(item=>item.text===line)).toHaveLength(2)
    expect(calls).toHaveLength(4)
  }finally{await host.close()}
})
test('a chat that ends with an edited, branched or rolled back message gets its reply',async()=>{
  const {host,activate,view,command,api,calls,reply,send,action}=await setup()
  const answer=async(branch?:string)=>{
    const shown=await view(branch),request=await command('normal','',branch)
    expect(shown.retryTurn).toBe(shown.history.at(-1)?.id)
    expect(await (await api('live/direct',{...request,command:{...request.command,retryTurn:shown.retryTurn}})).text()).toContain('accepted')
    return (await view(branch)).history.map(item=>item.text)
  }
  try{
    await activate()
    reply('')
    await send('normal','I opne the door.')
    // The reply failed, and the message was corrected before trying again.
    await action('edit',(await view()).history[0]!.id,'I open the door.')
    reply('It creaks.')
    expect(await answer()).toEqual(['I open the door.','It creaks.'])
    expect(JSON.stringify(calls.at(-1))).not.toContain('opne')
    expect(calls.at(-1)!.messages.filter(item=>item.content==='I open the door.')).toHaveLength(1)

    await send('normal','I step in.')
    const before=await view()
    expect(before.retryTurn).toBeUndefined()
    // Already answered: the correction goes on in a branch, without the replies to the old text.
    const edited=await action('edit',before.history[2]!.id,'I stay outside.')
    reply('Rain falls.')
    expect(await answer(edited.branch)).toEqual(['I open the door.','It creaks.','I stay outside.','Rain falls.'])
    expect(JSON.stringify(calls.at(-1))).not.toContain('I step in.')
    expect(await view()).toEqual(before)

    const fork=await action('fork',before.history[2]!.id)
    expect((await answer(fork.branch)).slice(-2)).toEqual(['I step in.','Rain falls.'])
    await action('rollback',before.history[2]!.id)
    expect((await answer()).slice(-2)).toEqual(['I step in.','Rain falls.'])
  }finally{await host.close()}
})
test('partial resume remains private until accepted and discard never publishes',async()=>{
  const {host,activate,view,send,calls,reply,decide}=await setup()
  try{
    await activate()
    reply('A [spend 2]','length')
    await send('normal','One')
    const v=await view()
    expect(v.coins).toBe(10)
    expect(v.candidate?.partial).toBe(true)
    reply(' and B')
    await send('continue','',undefined,v.candidate!.attempt)
    expect(JSON.stringify(calls.at(-1))).toContain('A [spend 2]')
    expect((await view()).candidate?.text).toBe('A [spend 2] and B')
    expect((await view()).coins).toBe(10)
    await decide('accept')
    expect((await view()).coins).toBe(8)
    reply('Cut off',null)
    await send('normal','Two')
    await decide('discard')
    expect((await view()).history.at(-1)?.text).toBe('Two')
    reply('Explicit partial','length')
    await send('normal','Three')
    await decide('accept')
    expect((await view()).history.at(-1)?.text).toBe('Explicit partial')
  }finally{await host.close()}
})
test('concurrent operations, duplicate receipt, cancellation, stale result and revocation',async()=>{
  const {host,api,json,activate,view,command,reply,calls,action}=await setup()
  try{
    await activate()
    reply('',null,true)
    const input=await command('normal','One')
    const r=await api('live/direct',input)
    await expect.poll(()=>calls.length).toBe(1)
    expect((await api('live/direct',input)).ok).toBe(false)
    await json('cancel',{attempt:'op-'+input.command.key})
    expect(await r.text()).toContain('cancelled')
    expect((await api('live/direct',input)).ok).toBe(false)
    expect(calls).toHaveLength(1)
    const current=await view()
    expect(current.history).toHaveLength(1)
    reply('Late','stop',true)
    let release!:()=>void
    io.request.mockImplementationOnce((_opts,done)=>({once(){},on(){},end(){
      const stream=new Readable({read(){}})
      done(Object.assign(stream,{headers:{},statusCode:200}))
      release=()=>{stream.push('data: {"choices":[{"index":0,"delta":{"content":"Late"},"finish_reason":"stop"}]}\n\ndata: [DONE]\n\n');stream.push(null)}
    }}))
    const late=await api('live/direct',await command('normal','Another'))
    await action('edit',(await view()).guard.head,'Replacement')
    release()
    expect(await late.text()).toContain('stale')
    expect((await view()).history.at(-1)?.text).toBe('Replacement')
    await json('access/revoke',{})
    expect((await api('live/direct',await command('normal','Denied'))).ok).toBe(false)
  }finally{await host.close()}
})
test('transient field display requires explicit consent and never enters persisted narrative or the next prompt',async()=>{
  const {host,repo,activate,reply,send,calls}=await setup()
  try {
    await activate(true)
    reply('Story')
    expect(await send('normal','One')).toContain('"type":"exposed","text":"private-signal"')
    await send('normal','Two')
    expect(JSON.stringify([repo.read(),calls])).not.toContain('private-signal')
  }finally{await host.close()}
})


test('a stale tab cannot inherit replacement consent',async()=>{
  const {host,api,json,activate,command,calls}=await setup()
  try {
    await activate()
    const old=await command('normal','Test')
    await activate()
    expect((await api('live/direct',old)).ok).toBe(false)
    expect((await json('access')).remaining).toBe(25)
    expect(calls).toHaveLength(0)
  } finally {await host.close()}
})


test('local diagnostics distinguish refusal, reservation, dispatch and terminal result without content',async()=>{
  const {dir,host,activate,command,api,json,reply,send,calls}=await setup()
  try {
    const text='private guide request'
    expect((await api('live/direct',{...await command('normal',text),version:randomUUID()})).ok).toBe(false)
    expect(calls).toHaveLength(0)
    await activate()
    reply('private guide response')
    expect(await send('normal',text)).toContain('accepted')
    await json('access/revoke',{})
    expect(await json('access/status')).toEqual({reason:'revoked',scope:null})
    const raw=readFileSync(join(dir,'live-diagnostics.json'),'utf8')
    const records=JSON.parse(raw)
    expect(records.map((r:{event:string})=>r.event)).toEqual(['requested','refused','requested','reserved','provider-dispatch-observed','terminal'])
    expect(records[1]).toMatchObject({classification:'authorization-required'})
    expect(records[4]).toMatchObject({attempts:1,httpStatus:200})
    expect(records[5]).toMatchObject({operation:'normal',elapsedMs:expect.any(Number),status:'accepted',reasoning:true})
    expect(raw).not.toMatch(/private|cookie|csrf|authorization-header/i)
  } finally {await host.close()}
})

test('each reply of a group is its own authorized request, for the character that was asked',async()=>{
  const {host,activate,view,command,calls,reply,api,json}=await setup()
  try{
    const fields={kind:'character',description:'',personality:'',scenario:'',firstMessage:'',alternateGreetings:[],exampleDialogue:'',systemPrompt:'',
      postHistoryInstructions:'',creatorNotes:'',privateNotes:'',creator:'',characterVersion:'',lorebook:null,extensions:{},avatar:null,cover:null}
    const characters:string[]=[]
    for(const name of ['Mira','Rowan'])characters.push((await json('characters',{fields:{...fields,name},tags:[],collections:[]})).character.id)
    const {branch}=await json('characters/play-group',{key:'party',characters})
    await activate()
    reply('Mira: One.')
    expect(await (await api('live/direct',await command('normal','Hello Mira, hello Rowan',branch))).text()).toContain('accepted')
    const [rowan]=(await view(branch)).group!.waiting
    // An empty message is still refused unless it names who replies.
    expect((await api('live/direct',await command('normal','',branch))).ok).toBe(false)
    const turn=await command('normal','',branch)
    reply('Two.')
    expect(await (await api('live/direct',{...turn,command:{...turn.command,speaker:rowan}})).text()).toContain('accepted')
    expect(calls).toHaveLength(2)
    expect(calls[1]!.messages.at(-1)!.content).toContain('only as Rowan')
    expect((await view(branch)).history.map(row=>row.speaker?.name+' '+row.text).slice(1)).toEqual(['Mira One.','Rowan Two.'])
  }finally{await host.close()}
})
