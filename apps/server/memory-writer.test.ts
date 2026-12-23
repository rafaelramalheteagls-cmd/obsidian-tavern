import {randomUUID} from 'node:crypto'
import {mkdtempSync} from 'node:fs'
import {join} from 'node:path'
import {expect,test} from 'vitest'
import type {ServerResponse} from 'node:http'
import type {Access,AutomaticMemoryStatus,MemorySummaryView} from '@tavern/contracts'
import {parseSummary,summaryRanges,summaryRequest} from '@tavern/memory-engine'
import {historyRoom} from './src/memory-writer.ts'
import {longChat} from '../../test/fixtures/long-chat.ts'

const rows=(count:number)=>Array.from({length:count},(_,index)=>({role:index%2?'assistant' as const:'user' as const}))

test('ranges cover whole old turns, only as many as needed, and never the recent ones',()=>{
  const history=rows(20),costs=history.map(()=>10)
  expect(summaryRanges(history,costs,0,200,1000)).toEqual([])
  expect(summaryRanges(history,costs,0,150,1000)).toEqual([{from:0,to:6}])
  expect(summaryRanges(history,costs,0,150,40)).toEqual([{from:0,to:4},{from:4,to:6}])
  expect(summaryRanges(history,costs,6,100,1000)).toEqual([{from:6,to:10}])
  // Four turns stay even when there is no room at all, and a turn longer than one request goes alone.
  expect(summaryRanges(history,costs,0,0,1000)).toEqual([{from:0,to:12}])
  expect(summaryRanges(history,costs,0,0,5).every(range=>range.to-range.from===2)).toBe(true)
  expect(summaryRanges(rows(6),rows(6).map(()=>10),0,0,1000)).toEqual([])
  // Several characters answering one message stay together.
  const group=(['user','assistant','assistant','user','assistant','user','assistant','user','assistant','user','assistant'] as const).map(role=>({role}))
  expect(summaryRanges(group,group.map(()=>10),0,75,1000)).toEqual([{from:0,to:3}])
})

test('a large preset does not make summaries due at every reply',()=>{
  // Measured on a phone with the default preset: 19,669 of 23,680 tokens, of which 4,724 are messages.
  const plan=(input:number,history:number,removed:unknown[]=[])=>({trace:[],budget:{input},ledger:{inputLimit:23680,removed,costs:{history}}}) as unknown as Parameters<typeof historyRoom>[0]
  expect(historyRoom(plan(19669,4724),'A reply.')).toBeUndefined()
  expect(historyRoom(plan(22145,7200),'A reply.')).toBe(8735)
  expect(historyRoom(plan(21345,6400),'A long reply. '.repeat(200))).toBe(8735)
  expect(historyRoom(plan(19669,4724,[{category:'history'}]),'A reply.')).toBe(8735)
})

test('only a reply in the agreed form becomes a summary',()=>{
  for(const reply of ['SUMMARY:\nMira left.','**SUMMARY:**\n\nMira left.','<think>Hm.</think>\n## Summary\nMira left.','SUMMARY: Mira left.'])
    expect(parseSummary(reply)).toBe('Mira left.')
  for(const reply of ['I cannot help with that.','Summary of the story so far','SUMMARY:\n',''])expect(parseSummary(reply)).toBeUndefined()
})

test('the request carries names, earlier memory and the story without its trackers',()=>{
  const [system,user]=summaryRequest([{name:'Mira',text:'I leave.\n<obs_nexus>\nGold: 3\n</obs_nexus>'}],['The ferry sank.'],true)
  expect(system!.role).toBe('system')
  expect(user!.content).toContain('Mira: I leave.')
  expect(user!.content).toContain('The ferry sank.')
  expect(user!.content).not.toContain('Gold')
  expect(summaryRequest([],[],false).map(message=>message.role)).toEqual(['user'])
})

async function setup(turns?:number,online=false){
  const chat=await longChat(mkdtempSync(join(process.env.TAVERN_TEST_ROOT!,'writer-')),turns,false,online)
  const {host,app,branch,profile}=chat
  const headers:Record<string,string>={origin:host.origin,'content-type':'application/json'}
  const api=(route:string,body?:unknown)=>fetch(host.origin+'/api/'+route,{headers,...(body?{method:'POST',body:JSON.stringify(body)}:{})})
  headers.cookie=(await api('pair',{code:host.link.split('=')[1]})).headers.get('set-cookie')!.split(';')[0]!
  headers['x-csrf']=(await (await api('session')).json() as {csrf:string}).csrf
  expect((await api('connections',profile)).status).toBe(200)
  expect((await api('connections/select',profile.id)).status).toBe(200)
  const status=async()=>await (await api('sessions/automatic-memory/'+branch)).json() as AutomaticMemoryStatus
  const configuration=()=>app.view(branch).configuration!.id
  const send=async(text='What now?')=>{
    const access=await (await api('access')).json() as Access
    return api('live/direct',{version:access.version,profileId:access.profileId,command:{key:randomUUID(),guard:app.view(branch).guard,
      mode:'normal',text,configuration:configuration()}})
  }
  const say=async(text?:string)=>{const stream=await (await send(text)).text();expect(stream).toContain('"accepted"')}
  const toggle=(enabled:boolean)=>api('sessions/automatic-memory',{session:app.view(branch).story,branch,expectedConfiguration:configuration(),enabled})
  return {...chat,answer:chat.say,api,status,send,say,toggle,saved:()=>Object.values(chat.repo.read().memories)}
}

test('the offer comes once the context fills up, and nothing is sent before the owner accepts',async()=>{
  const h=await setup()
  try{
    expect(await h.status()).toMatchObject({enabled:null,available:true,offer:null,state:'idle'})
    await h.say()
    const {offer}=await h.status()
    expect(offer!.messages).toBeGreaterThan(4)
    expect(offer!.requests).toBeGreaterThan(0)
    expect(h.summaries).toHaveLength(0)

    expect((await h.toggle(true)).status).toBe(200)
    await expect.poll(async()=>(await h.status()).state).toBe('idle')
    expect(h.summaries).toHaveLength(offer!.requests)
    expect(await h.status()).toMatchObject({enabled:true,offer:null,covered:offer!.messages})
    expect(h.summaries[0]!.messages[1]!.content).toContain('Letter 0.')
    // Later requests know what the memory already says.
    for(const [index,body] of h.summaries.entries())if(index)expect(body.messages[1]!.content).toContain('Chapter '+index+':')

    await h.say('Where is the key?')
    const prompt=h.replies.at(-1)!.messages.map(message=>message.content).join('\n')
    expect(prompt).toContain('Mira hid the copper key.')
    expect(prompt).not.toContain('Letter 0.')
    expect(prompt).toContain('Letter 27.')
    // There is room again, so the next batch waits.
    expect(h.summaries).toHaveLength(offer!.requests)
    expect(h.app.view(h.branch).history).toHaveLength(32)
  }finally{await h.close()}
},20000)

test('a short chat gets no offer, and a declined one is not asked again',async()=>{
  const short=await setup(5)
  try{
    await short.say()
    expect((await short.status()).offer).toBeNull()
  }finally{await short.close()}
  const h=await setup()
  try{
    await h.say()
    expect((await h.toggle(false)).status).toBe(200)
    await h.say()
    expect(await h.status()).toMatchObject({enabled:false,offer:null,state:'idle'})
    expect(h.summaries).toHaveLength(0)
  }finally{await h.close()}
},20000)

test('a refusal or a cut answer is never saved, does not repeat by itself and can be retried',async()=>{
  const h=await setup(),good=h.answers.summary
  try{
    h.answers.summary=res=>h.answer(res,'I would rather not.')
    await h.say()
    await h.toggle(true)
    await expect.poll(async()=>(await h.status()).state).toBe('failed')
    expect(h.summaries).toHaveLength(1)
    h.answers.summary=res=>h.answer(res,'SUMMARY:\nCut in the mid','length')
    await h.api('sessions/automatic-memory/retry',{branch:h.branch})
    await expect.poll(async()=>[h.summaries.length,(await h.status()).state]).toEqual([2,'failed'])
    expect(h.saved()).toEqual([])
    h.answers.summary=res=>{res.statusCode=500;res.end()}
    // The chat goes on, and the next reply tries once more.
    await h.say()
    await expect.poll(async()=>(await h.status()).state).toBe('failed')
    h.answers.summary=good
    await h.api('sessions/automatic-memory/retry',{branch:h.branch})
    await expect.poll(async()=>(await h.status()).covered).toBeGreaterThan(0)
  }finally{await h.close()}
},30000)

test('a message on a local server goes ahead of the summary, which starts over afterwards',async()=>{
  const h=await setup(),good=h.answers.summary,held:ServerResponse[]=[]
  try{
    await h.say()
    h.answers.summary=res=>{held.push(res)}
    await h.toggle(true)
    await expect.poll(()=>held.length).toBe(1)
    expect((await h.status()).state).toBe('writing')
    const left=new Promise(resolve=>held[0]!.once('close',()=>resolve('left')))
    h.answers.summary=good
    await h.say()
    expect(await left).toBe('left')
    await expect.poll(async()=>(await h.status()).covered).toBeGreaterThan(0)
    expect((await h.status()).state).toBe('idle')
  }finally{await h.close()}
},20000)

test('turning memory off or disconnecting the AI stops the summary and saves nothing',async()=>{
  const h=await setup(),held:ServerResponse[]=[]
  try{
    h.answers.summary=res=>{held.push(res)}
    await h.say()
    await h.toggle(true)
    await expect.poll(()=>held.length).toBe(1)
    await h.toggle(false)
    expect((await h.status()).state).toBe('idle')
    await h.toggle(true)
    await expect.poll(()=>held.length).toBe(2)
    expect((await h.api('access/revoke',{})).status).toBe(200)
    expect(await h.status()).toMatchObject({state:'idle',available:false})
    expect(h.saved()).toEqual([])
  }finally{await h.close()}
},20000)

test('a request or token limit the owner set is left for replies',async()=>{
  const h=await setup()
  try{
    const catalog=await (await h.api('connections')).json() as {profiles:({id:string;credentialRef?:unknown;provisioned:boolean})[];selected:string}
    const {credentialRef:_,provisioned,...profile}=catalog.profiles.find(item=>item.id===catalog.selected)!
    const activated=await h.api('access',{profile,provisioned,consent:'confirmed-free',settings:{operations:['normal'],requests:5,tokens:null,minutes:null,remember:false,billing:'free'}})
    expect(await activated.json()).toMatchObject({remaining:5})
    await h.say()
    expect(await h.status()).toMatchObject({available:false,offer:null})
    await h.toggle(true)
    expect(h.summaries).toHaveLength(0)
    expect(await (await h.api('access')).json()).toMatchObject({remaining:4})
  }finally{await h.close()}
},20000)

test('the owner reads, corrects, turns off and redoes a summary',async()=>{
  const h=await setup(),good=h.answers.summary
  const list=async()=>await (await h.api('sessions/automatic-memory/'+h.branch+'/summaries')).json() as MemorySummaryView[]
  const change=(summary:string,text:string,use:string)=>h.api('sessions/automatic-memory/summary',{branch:h.branch,summary,text,use})
  const redo=(summary:string)=>h.api('sessions/automatic-memory/redo',{branch:h.branch,summary})
  try{
    await h.say()
    expect(await list()).toEqual([])
    await h.toggle(true)
    await expect.poll(async()=>[(await h.status()).covered>0,(await h.status()).state]).toEqual([true,'idle'])
    const [first]=await list()
    expect(first).toMatchObject({from:1,first:h.app.view(h.branch).history[0]!.id,reviewed:false,use:'auto'})
    expect(first!.to).toBeGreaterThan(1)

    expect((await change(first!.id,'Mira kept the key.','always')).status).toBe(200)
    const [edited]=await list()
    expect(edited).toMatchObject({text:'Mira kept the key.',reviewed:true,use:'always',first:first!.first,to:first!.to})
    expect(await (await change(first!.id,'Late.','auto')).json()).toMatchObject({code:'stale'})
    expect((await change(edited!.id,'  ','auto')).ok).toBe(false)

    // Redoing reads the original messages and saves nothing by itself.
    const calls=h.summaries.length
    h.answers.summary=res=>h.answer(res,'SUMMARY:\nA new version.')
    expect(await (await redo(edited!.id)).json()).toEqual({text:'A new version.'})
    expect(h.summaries).toHaveLength(calls+1)
    expect(h.summaries.at(-1)!.messages[1]!.content).toContain('Letter 0.')
    expect(await list()).toMatchObject([{text:'Mira kept the key.'}])
    h.answers.summary=res=>h.answer(res,'I would rather not.')
    expect(await (await redo(edited!.id)).json()).toMatchObject({code:'unusable-summary'})
    expect(await (await redo(first!.id)).json()).toMatchObject({code:'stale'})

    await change(edited!.id,'Mira kept the key.','never')
    await h.say('Where is the key?')
    const prompt=h.replies.at(-1)!.messages.map(message=>message.content).join('\n')
    expect(prompt).not.toContain('Mira kept the key.')
    expect(prompt).not.toContain('Letter 0.')

    // While memory is off the list can be read, not changed.
    await h.toggle(false)
    const [off]=await list()
    expect(off).toMatchObject({use:'never'})
    expect((await change(off!.id,'Changed.','auto')).ok).toBe(false)
    const before=h.summaries.length
    expect((await redo(off!.id)).ok).toBe(false)
    expect(h.summaries).toHaveLength(before)
    h.answers.summary=good
  }finally{await h.close()}
},20000)

test('a message on a local server, or leaving, stops a redo',async()=>{
  const h=await setup(),held:ServerResponse[]=[]
  try{
    await h.say()
    await h.toggle(true)
    await expect.poll(async()=>[(await h.status()).covered>0,(await h.status()).state]).toEqual([true,'idle'])
    const [first]=await (await h.api('sessions/automatic-memory/'+h.branch+'/summaries')).json() as MemorySummaryView[]
    h.answers.summary=res=>{held.push(res)}
    const pending=h.api('sessions/automatic-memory/redo',{branch:h.branch,summary:first!.id})
    await expect.poll(()=>held.length).toBe(1)
    const left=new Promise(resolve=>held[0]!.once('close',()=>resolve('left')))
    await h.say()
    expect(await left).toBe('left')
    expect((await pending).ok).toBe(false)
    expect((await h.status()).state).toBe('idle')
  }finally{await h.close()}
},20000)

test('messages sent while an online service writes the summary cause no extra request',async()=>{
  const h=await setup(undefined,true),held:ServerResponse[]=[]
  try{
    await h.say()
    const {offer}=await h.status()
    expect(offer!.requests).toBe(1)
    h.answers.summary=res=>{held.push(res)}
    await h.toggle(true)
    await expect.poll(()=>held.length).toBe(1)
    // The reply does not wait for the summary or stop it.
    await h.say('And now? '+'Long question. '.repeat(40))
    expect((await h.status()).state).toBe('writing')
    h.answer(held[0]!,'SUMMARY:\nMira hid the copper key.')
    await expect.poll(async()=>(await h.status()).state).toBe('idle')
    expect(h.summaries).toHaveLength(1)
    expect((await h.status()).covered).toBe(offer!.messages)
    // The next batch is due once the context fills again.
    h.answers.summary=res=>h.answer(res,'SUMMARY:\nLater events.')
    for(let index=0;index<16&&h.summaries.length===1;index++)await h.say('More. '+'Long question. '.repeat(60))
    await expect.poll(async()=>(await h.status()).covered).toBeGreaterThan(offer!.messages)
  }finally{await h.close()}
},30000)
