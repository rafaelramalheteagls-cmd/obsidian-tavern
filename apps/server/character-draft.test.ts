import {expect,test} from 'vitest'
import {mkdtempSync} from 'node:fs'
import {join} from 'node:path'
import {createServer,type ServerResponse} from 'node:http'
import {once} from 'node:events'
import {randomUUID} from 'node:crypto'
import {SqliteRepository} from '@tavern/database'
import {defaults} from '@tavern/contracts'
import {openLocal} from './src/http.ts'
import {parseDraft} from './src/character-draft.ts'

const reply='Sure!\n## NAME\n**Marta Vale**\n## TAGS\nSea, Cozy, sea\n## DESCRIPTION\nA retired keeper.\n\nShe said "no" twice.\n'+
  '## PERSONALITY\nGrumpy but kind.\n## SCENARIO\n{{user}} knocks at night.\n## FIRST_MESSAGE\n*She opens.* "Well?"\n'+
  '## EXAMPLE_DIALOGUE\n<START>\n{{user}}: Hi\n{{char}}: "Hm."'

test('a draft reads headed sections, tolerates heading styles and keeps a cut reply',()=>{
  const {fields,tags,complete}=parseDraft(reply)
  expect(fields).toMatchObject({name:'Marta Vale',description:'A retired keeper.\n\nShe said "no" twice.',firstMessage:'*She opens.* "Well?"',
    exampleDialogue:'<START>\n{{user}}: Hi\n{{char}}: "Hm."',systemPrompt:'',extensions:{},lorebook:null})
  expect(tags).toEqual(['sea','cozy'])
  expect(complete).toBe(true)
  expect(parseDraft('**NAME:** Ana\r\nDESCRIPTION: A baker.\r\nFIRST MESSAGE:\r\nHi.').fields)
    .toMatchObject({name:'Ana',description:'A baker.',firstMessage:'Hi.'})
  expect(parseDraft('## NAME\nAna\n## DESCRIPTION\nA bak',false)).toMatchObject({complete:false,fields:{description:'A bak',firstMessage:''}})
  for(const bad of ['I cannot help with that.','## NAME\nAna','## DESCRIPTION\nNobody'])expect(()=>parseDraft(bad)).toThrow('unusable-draft')
})

async function setup(){
  const dir=mkdtempSync(join(process.env.TAVERN_TEST_ROOT!,'draft-'))
  const bodies:any[]=[]
  let answer=(res:ServerResponse)=>{res.end()}
  const provider=createServer(async(req,res)=>{
    let raw=''
    for await(const part of req)raw+=part
    bodies.push(JSON.parse(raw))
    answer(res)
  })
  provider.listen(0,'127.0.0.1');await once(provider,'listening')
  const address=provider.address()
  if(!address||typeof address==='string')throw Error('address')
  const host=await openLocal(new SqliteRepository(join(dir,'stories.sqlite'),undefined,true),undefined,false,dir)
  const headers:Record<string,string>={origin:host.origin,'content-type':'application/json'}
  const api=(route:string,body?:unknown,signal?:AbortSignal)=>fetch(host.origin+'/api/'+route,
    {headers,...(signal?{signal}:{}),...(body?{method:'POST',body:JSON.stringify(body)}:{})})
  headers.cookie=(await api('pair',{code:host.link.split('=')[1]})).headers.get('set-cookie')!.split(';')[0]!
  headers['x-csrf']=(await (await api('session')).json() as {csrf:string}).csrf
  const profile={...defaults(randomUUID()),name:'Lab',auth:'keyless' as const,base:'http://127.0.0.1:'+address.port+'/v1',model:'synthetic'}
  const send=(content:string,finish='stop')=>{answer=res=>{
    res.setHeader('Content-Type','text/event-stream')
    res.end('data: '+JSON.stringify({choices:[{index:0,delta:{content},finish_reason:finish}]})+'\n\ndata: [DONE]\n\n')
  }}
  const draft=(signal?:AbortSignal)=>api('characters/draft',{description:'A lighthouse keeper',language:'pt-BR'},signal)
  return {bodies,api,profile,send,draft,hold:()=>{answer=()=>{}},
    connect:async()=>{expect((await api('connections',profile)).status).toBe(200);expect((await api('connections/select',profile.id)).status).toBe(200)},
    close:async()=>{await host.close();provider.closeAllConnections();provider.close()}}
}
const code=async(res:Response)=>[res.status,(await res.json() as {code:string}).code]

test('a description makes one request to the selected connection and saves nothing',async()=>{
  const {bodies,api,profile,send,draft,connect,close}=await setup()
  try{
    // The offline demo is never asked to write a character.
    expect(await code(await draft())).toEqual([400,'authorization-required'])
    await connect()
    send(reply)
    const result=await draft()
    expect(result.status).toBe(200)
    expect(await result.json()).toMatchObject({complete:true,tags:['sea','cozy'],fields:{name:'Marta Vale'}})
    expect(bodies).toHaveLength(1)
    expect(bodies[0]).toMatchObject({model:'synthetic',max_tokens:profile.maxOutput})
    expect(bodies[0].messages).toHaveLength(2)
    expect(bodies[0].messages[0].content).toContain('Brazilian Portuguese')
    expect(bodies[0].messages[1]).toEqual({role:'user',content:'A lighthouse keeper'})
    expect((await (await api('characters')).json() as {characters:unknown[]}).characters).toEqual([])

    send('## NAME\nMarta\n## DESCRIPTION\nA ret','length')
    expect(await (await draft()).json()).toMatchObject({complete:false,fields:{name:'Marta'}})
    send('I would rather not.')
    expect(await code(await draft())).toEqual([400,'unusable-draft'])
    expect((await api('characters/draft',{description:'  ',language:'en'})).status).toBe(400)
    expect(bodies).toHaveLength(3)

    // Disconnecting the AI also stops this call before anything is sent.
    expect((await api('access/revoke',{})).status).toBe(200)
    expect(await code(await draft())).toEqual([400,'authorization-required'])
    expect(bodies).toHaveLength(3)
  }finally{await close()}
})

test('one draft runs at a time and leaving cancels it',async()=>{
  const {bodies,send,draft,hold,connect,close}=await setup()
  try{
    await connect()
    hold()
    const controller=new AbortController()
    const first=draft(controller.signal).catch(()=>'left')
    await expect.poll(()=>bodies.length).toBe(1)
    expect(await code(await draft())).toEqual([400,'session-busy'])
    controller.abort()
    expect(await first).toBe('left')
    send(reply)
    await expect.poll(async()=>(await draft()).status).toBe(200)
  }finally{await close()}
})
