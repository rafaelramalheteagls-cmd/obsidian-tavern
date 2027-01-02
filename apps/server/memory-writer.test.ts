import {randomUUID} from 'node:crypto'
import {mkdtempSync} from 'node:fs'
import {join} from 'node:path'
import {expect,test,vi} from 'vitest'
import type {ServerResponse} from 'node:http'
import type {Access,AutomaticMemoryStatus,MemorySummaryView} from '@tavern/contracts'
import {chapterRange,findPassages,parseSummary,summaryRanges,summaryRequest} from '@tavern/memory-engine'
import {Narrative} from './src/index.ts'
import {expectedChapters,historyRoom} from './src/memory-writer.ts'
import {longChat} from '../../test/fixtures/long-chat.ts'

const rows=(count:number)=>Array.from({length:count},(_,index)=>({role:index%2?'assistant' as const:'user' as const}))

test('ranges cover whole old turns, only as many as needed, and never the recent ones',()=>{
  const history=rows(20),costs=history.map(()=>10)
  expect(summaryRanges(history,costs,0,200,1000)).toEqual([])
  expect(summaryRanges(history,costs,0,150,1000)).toEqual([{from:0,to:6}])
  expect(summaryRanges(history,costs,0,150,40)).toEqual([{from:0,to:4},{from:4,to:6}])
  expect(summaryRanges(history,costs,6,100,1000)).toEqual([{from:6,to:10}])
  // Two turns stay even when there is no room at all, and a turn longer than one request goes alone.
  expect(summaryRanges(history,costs,0,0,1000)).toEqual([{from:0,to:16}])
  expect(summaryRanges(history,costs,0,0,5).every(range=>range.to-range.from===2)).toBe(true)
  expect(summaryRanges(rows(4),rows(4).map(()=>10),0,0,1000)).toEqual([])
  // Several characters answering one message stay together.
  const group=(['user','assistant','assistant','user','assistant','user','assistant','user','assistant','user','assistant'] as const).map(role=>({role}))
  expect(summaryRanges(group,group.map(()=>10),0,80,1000)).toEqual([{from:0,to:3}])
})

test('a large preset does not make summaries due at every reply',()=>{
  // Measured on a phone with the default preset: 19,669 of 23,680 tokens, of which 4,724 are messages.
  const plan=(input:number,history:number,removed:unknown[]=[])=>({trace:[],budget:{input},ledger:{inputLimit:23680,removed,costs:{history}}}) as unknown as Parameters<typeof historyRoom>[0]
  expect(historyRoom(plan(19669,4724),'A reply.')).toBeUndefined()
  expect(historyRoom(plan(22145,7200),'A reply.')).toBe(8735)
  expect(historyRoom(plan(21345,6400),'A long reply. '.repeat(200))).toBe(8735)
  expect(historyRoom(plan(19669,4724,[{category:'history'}]),'A reply.')).toBe(8735)
})

test('no summary request is longer than a provider message may be',()=>{
  const limit=32000,size=(...input:Parameters<typeof summaryRequest>)=>Math.max(...summaryRequest(...input).map(message=>message.content.length))
  const memory=Array.from({length:8},(_,index)=>'Part '+index+'. '+'m'.repeat(4000)),passage=Array.from({length:80},()=>({name:'Mira',text:'x'.repeat(270)}))
  for(const systemRole of [true,false]){
    expect(size(passage,memory,systemRole)).toBeLessThan(limit)
    expect(size([{name:'Mira',text:'a'.repeat(32000)},{name:'Ari',text:'Short.'},{name:'Mira',text:'b'.repeat(32000)}],memory,systemRole)).toBeLessThan(limit)
    expect(size([{name:'Mira',text:'🙂'.repeat(16000)}],[],systemRole)).toBeLessThan(limit)
  }
  const content=summaryRequest(passage,memory,true)[1]!.content
  expect(content).toContain('Part 7.')
  expect(content).not.toContain('Part 0.')
  expect(content.split('Mira: ')).toHaveLength(81)
  expect(summaryRequest([{name:'Mira',text:'a'.repeat(32000)},{name:'Ari',text:'Short.'}],[],true)[1]!.content).toContain('Ari: Short.')
  // Cheap tokens do not make a passage longer than that.
  const history=rows(40),ranges=summaryRanges(history,history.map(()=>10),0,0,8000,history.map(()=>2000))
  expect(ranges.length).toBeGreaterThan(2)
  expect(ranges.every(range=>(range.to-range.from)*2000<=22000)).toBe(true)
})

test('chapters join the oldest summaries the owner has not touched, and never the newest',()=>{
  const row=(cost:number,extra:object={},chapter=false,messages=10)=>({cost,chapter,
    summary:{origin:'model',text:'',sources:Array.from({length:messages},String),...extra} as unknown as Parameters<typeof chapterRange>[0][number]['summary']})
  const rows=(length:number)=>Array.from({length},()=>row(700))
  expect(chapterRange(rows(8),3000,8000)).toEqual({from:0,to:5})
  expect(chapterRange(rows(4),2700,8000)).toEqual({from:0,to:3})
  expect(chapterRange(rows(8),3000,1500)).toEqual({from:0,to:2})
  expect(chapterRange(rows(2),100,8000)).toBeUndefined()
  for(const touched of [{origin:'owner'},{use:'always'},{use:'never'}])
    expect(chapterRange([row(700),row(700,touched),row(700),row(700),row(700)],1000,8000)).toEqual({from:2,to:4})
  // A chapter is written again only when there is nothing else to join.
  expect(chapterRange([row(700,{},true),row(700,{},true),row(700),row(700),row(700)],1000,8000)).toEqual({from:2,to:4})
  expect(chapterRange([row(700,{},true),row(700,{},true),row(700)],1000,8000)).toEqual({from:0,to:2})
  expect(chapterRange([row(700,{},false,3000),row(700,{},false,3000),row(700)],1000,8000)).toBeUndefined()
  expect(expectedChapters(3,24000)).toBe(0)
  expect(expectedChapters(40,24000)).toBeGreaterThan(2)
  for(let count=0;count<400;count++)expect(expectedChapters(count,2000)).toBeLessThanOrEqual(count)
})

test('word search finds exact passages by uncommon words, in any form and accent',()=>{
  const texts=Array.from({length:40},(_,index)=>'Mira olhou o porto. A maré subiu. Carta '+index+'.')
  texts[3]='A chuva caiu. Tomás enterrou o MAPA sob a pedra em forma de foca. Depois foram embora.'
  texts[9]='<obs_nexus>\nmapa: perdido\n</obs_nexus>\nA cabra Berenice morreu.'
  const find=(query:string)=>findPassages(texts.map(text=>({text})),query,3).map(row=>row.index)
  expect(find('Onde eu enterrei os mapas?')).toEqual([3])
  expect(findPassages(texts.map(text=>({text})),'E o mapa?',3)[0]!.text).toContain('Tomás enterrou o MAPA sob a pedra em forma de foca.')
  expect(find('Como se chamava a cábra?')).toEqual([9])
  // Everybody's words, filler and other subjects find nothing.
  for(const query of ['Mira, olha o porto!','Onde? Quando? E ela?','','O dragão voltou.'])expect(find(query)).toEqual([])
  const long=findPassages([{text:'palavra '.repeat(300)+'farol '+'palavra '.repeat(300)}],'O farol?',3)[0]!.text
  expect(long.length).toBeLessThanOrEqual(402)
  expect(long).toContain('farol')
})

test('a passage has no piece of a tracker, wherever it stands in the message, and keeps the letters of the story',()=>{
  const scene=(tag:string,at:string)=>`<${tag}>\nDate: Unknown\nLocation: ${at}\nPresent: Rui\n</${tag}>`
  const reply=scene('obs_world','Lighthouse')+'\n\nAna hides the copper lantern.\n\n<obs_nexus>\n<obs_memory>\nState: None\n</obs_memory>\n</obs_nexus>\n\n'+scene('obs_world_end','Cellar')
  const find=(text:string,query:string)=>findPassages([{text}],query,3).map(row=>row.text)
  expect(find(reply,'Where is the copper lantern?')).toEqual(['Ana hides the copper lantern.'])
  for(const query of ['Who is at the lighthouse?','And the cellar?'])expect(find(reply,query)).toEqual([])
  // A letter that somebody reads is part of the story. A reply that was cut inside a tracker quotes what came before it.
  expect(find('<obs_letter>\nBody: Meet me at the lighthouse.\n</obs_letter>','The lighthouse?')[0]).toContain('Meet me at the lighthouse.')
  expect(find('Ana hides the lantern.\n\n<obs_nexus>\n<obs_memory>\nFact: The lantern','The lantern?')).toEqual(['Ana hides the lantern.'])
  expect(find(scene('obs_world','Lighthouse'),'The lighthouse?')).toEqual([])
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

async function setup(turns?:number,online=false,instructions?:string[]){
  const chat=await longChat(mkdtempSync(join(process.env.TAVERN_TEST_ROOT!,'writer-')),turns,false,online,instructions)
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

/** An answer that used up its length on reasoning. */
const onlyReasoning=(res:ServerResponse)=>{
  res.setHeader('Content-Type','text/event-stream')
  res.end('data: '+JSON.stringify({choices:[{index:0,delta:{reasoning_content:'Let me think.'},finish_reason:'length'}]})+'\n\ndata: [DONE]\n\n')
}
test('after an answer with only reasoning the memory goes on with smaller passages, but never without end',async()=>{
  const h=await setup(),good=h.answers.summary,letters=(at:number)=>h.summaries[at]!.messages[1]!.content.split('</passage>')[0]!.match(/Letter \d+/g)!.length
  try{
    // A model that has room for an answer only when the passage is short.
    h.answers.summary=(res,at)=>letters(at-1)>4?onlyReasoning(res):good(res,at)
    await h.say()
    const {offer}=await h.status()
    await h.toggle(true)
    await expect.poll(async()=>[(await h.status()).covered,(await h.status()).state],{timeout:15000}).toEqual([offer!.messages,'idle'])
    const sizes=h.summaries.map((_,at)=>letters(at)),failed=sizes.filter(size=>size>4)
    expect(failed.length).toBeGreaterThan(0)
    expect(failed.length).toBeLessThanOrEqual(3)
    // Once it is known what the model can do, no later passage fails first.
    expect(sizes.slice(0,failed.length)).toEqual(failed)
    expect(failed.every((size,at)=>!at||size<failed[at-1]!)).toBe(true)
  }finally{await h.close()}
  const never=await setup()
  try{
    never.answers.summary=onlyReasoning
    await never.say()
    await never.toggle(true)
    await expect.poll(async()=>(await never.status()).state,{timeout:15000}).toBe('failed')
    expect(never.summaries.length).toBeGreaterThan(1)
    expect(never.summaries.length).toBeLessThanOrEqual(4)
    expect(never.saved()).toEqual([])
    // The owner is told what can be done about it.
    expect((await never.status()).onlyReasoned).toBe(true)
    // The next try does not go through every size again.
    const spent=never.summaries.length
    await never.api('sessions/automatic-memory/retry',{branch:never.branch})
    await expect.poll(async()=>[never.summaries.length,(await never.status()).state]).toEqual([spent+1,'failed'])
  }finally{await never.close()}
},40000)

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

test('a summary is written without the messages the owner hid or deleted',async()=>{
  const h=await setup()
  const act=async(op:string,target:string)=>expect((await h.api('action',{op,key:randomUUID(),guard:h.app.view(h.branch).guard,target})).status).toBe(200)
  try{
    await h.say()
    const [asked,answered,kept]=h.app.view(h.branch).history,read=()=>JSON.stringify(h.summaries)
    await act('hide',asked!.id);await act('remove',answered!.id)
    await h.toggle(true)
    await expect.poll(async()=>[(await h.status()).covered>0,(await h.status()).state]).toEqual([true,'idle'])
    // The start of each message is enough: a long one may be shortened.
    const start=(text:string)=>JSON.stringify(text.trim().slice(0,24)).slice(1,-1)
    expect(read()).toContain(start(kept!.text))
    expect(read()).not.toContain(start(asked!.text))
    expect(read()).not.toContain(start(answered!.text))
    expect(read()).toContain('[…]')
  }finally{await h.close()}
},20000)

test('a very long story gets chapters, which the owner can open and redo',async()=>{
  const h=await setup(70),text=(at:number)=>'SUMMARY:\nPart '+at+'. '+'Something happened at the harbor. '.repeat(45)
  const joins=()=>h.summaries.filter(body=>body.messages[1]!.content.startsWith('Summaries to join:'))
  try{
    h.answers.summary=(res,at)=>h.answer(res,h.summaries.at(-1)!.messages[1]!.content.startsWith('Summaries to join:')?'SUMMARY:\nChapter with Part 1.':text(at))
    await h.say()
    const {offer}=await h.status()
    await h.toggle(true)
    await expect.poll(async()=>[(await h.status()).covered,(await h.status()).state],{timeout:15000}).toEqual([offer!.messages,'idle'])
    expect(joins().length).toBeGreaterThan(0)
    expect(joins()[0]!.messages[1]!.content).toContain('Part 1.')
    const list=await (await h.api('sessions/automatic-memory/'+h.branch+'/summaries')).json() as MemorySummaryView[]
    const chapter=list[0]!
    expect(chapter).toMatchObject({from:1,text:'Chapter with Part 1.'})
    expect(chapter.parts.length).toBeGreaterThan(1)
    expect(chapter.parts[0]!.from).toBe(1)
    expect(chapter.parts.at(-1)!.to).toBe(chapter.to)
    expect(list.at(-1)!.parts).toEqual([])
    const redone=await h.api('sessions/automatic-memory/redo',{branch:h.branch,summary:chapter.id})
    expect(await redone.json()).toEqual({text:'Chapter with Part 1.'})
    expect(h.summaries.at(-1)!.messages[1]!.content).not.toContain('Letter 0.')
    // Nothing more is due, so the next reply costs one request.
    const calls=h.summaries.length
    await h.say()
    expect(h.summaries).toHaveLength(calls)
  }finally{await h.close()}
},30000)

test('a summary that is off splits the chapters around it, and no request is sent over and over',async()=>{
  const h=await setup(70),join=(body:typeof h.summaries[number])=>body.messages[1]!.content.startsWith('Summaries to join:')
  const joins=()=>h.summaries.filter(join).map(body=>body.messages[1]!.content)
  const list=async()=>await (await h.api('sessions/automatic-memory/'+h.branch+'/summaries')).json() as MemorySummaryView[]
  const held:ServerResponse[]=[]
  let hold=true
  try{
    h.answers.summary=(res,at)=>{
      if(!join(h.summaries.at(-1)!))h.answer(res,'SUMMARY:\nPart '+at+'. '+'Something happened at the harbor. '.repeat(45))
      else if(hold)held.push(res)
      else h.answer(res,'SUMMARY:\nChapter.')
    }
    await h.say()
    await h.toggle(true)
    await expect.poll(()=>held.length,{timeout:15000}).toBe(1)
    // Turned off while a chapter with it is being written: that chapter must not bring its text back.
    const second=(await list())[1]!
    expect(joins()[0]).toContain('Part 2.')
    expect((await h.api('sessions/automatic-memory/summary',{branch:h.branch,summary:second.id,text:second.text,use:'never'})).status).toBe(200)
    hold=false
    h.answer(held[0]!,'SUMMARY:\nChapter with the old text.')
    await expect.poll(async()=>(await h.status()).state).toBe('idle')
    const rows=await list()
    expect(rows.map(row=>row.text)).not.toContain('Chapter with the old text.')
    expect(rows[1]).toMatchObject({use:'never',from:second.from,to:second.to})
    expect(rows.some(row=>row.parts.length)).toBe(true)
    expect(joins().slice(1).every(text=>!text.includes('Part 1.')&&!text.includes('Part 2.'))).toBe(true)
    expect(new Set(joins()).size).toBe(joins().length)
  }finally{await h.close()}
},30000)

test('an answer that the story cannot use is asked for once, until the owner tries again',async()=>{
  const h=await setup(),refusal=vi.spyOn(Narrative.prototype,'summarize').mockReturnValue('stale')
  try{
    await h.say()
    await h.toggle(true)
    await expect.poll(async()=>(await h.status()).state).toBe('failed')
    expect(h.summaries).toHaveLength(1)
    refusal.mockRestore()
    await h.api('sessions/automatic-memory/retry',{branch:h.branch})
    await expect.poll(async()=>[(await h.status()).covered>0,(await h.status()).state]).toEqual([true,'idle'])
  }finally{refusal.mockRestore();await h.close()}
},20000)

test('a chapter that is no shorter is dropped, not asked for again and no failure for the owner',async()=>{
  const h=await setup(70),long='Something happened at the harbor. '.repeat(30)
  const join=(body:typeof h.summaries[number])=>body.messages[1]!.content.startsWith('Summaries to join:')
  try{
    h.answers.summary=(res,at)=>h.answer(res,'SUMMARY:\nPart '+at+'. '+long)
    // It answers a request to join with as much text as it got.
    const echo=h.answers.summary
    h.answers.summary=(res,at)=>{
      const body=h.summaries.at(-1)!
      if(join(body))h.answer(res,'SUMMARY:\n'+body.messages[1]!.content.slice(0,7990))
      else echo(res,at)
    }
    await h.say()
    await h.toggle(true)
    await expect.poll(async()=>[(await h.status()).covered>0,(await h.status()).state],{timeout:15000}).toEqual([true,'idle'])
    const calls=h.summaries.filter(join).length
    expect(calls).toBe(1)
    await h.say('More. '+'Long question. '.repeat(60))
    await expect.poll(async()=>(await h.status()).state).toBe('idle')
    const ids=h.summaries.filter(join).map(body=>body.messages[1]!.content)
    expect(new Set(ids).size).toBe(ids.length)
    const list=await (await h.api('sessions/automatic-memory/'+h.branch+'/summaries')).json() as MemorySummaryView[]
    expect(list.every(row=>!row.parts.length)).toBe(true)
  }finally{await h.close()}
},30000)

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

test('with a large preset every message reaches the AI, word for word or summarized, and memory works in batches',async()=>{
  // As measured on a phone: the preset takes some 13,800 of 23,680 tokens, and replies with their trackers about 1,600.
  const words=(count:number)=>'The keeper counts lanterns along the harbor wall. '.repeat(Math.ceil(count/50))
  const h=await setup(1,true,Array.from({length:4},()=>words(11000)))
  try{
    await h.api('connections',{...h.profile,contextLimit:32000,maxOutput:8192})
    let number=0
    h.answers.reply=res=>h.answer(res,'Answer '+number+'. '+words(3300)+'\n<obs_nexus>\n'+words(1200)+'\n</obs_nexus>')
    h.answers.summary=(res,at)=>h.answer(res,'SUMMARY:\nPart '+at+'. '+words(1800)+
      (h.summaries.at(-1)!.messages[1]!.content.startsWith('Summaries to join:')?'':'\n\nFACTS:\nNEW | object | lantern'+at+' | Mira left lantern'+at+' at the harbor wall. | all | 1'))
    await h.toggle(true)
    const seen:{covered:number;missing:number[];facts:boolean}[]=[]
    let batches=0
    for(number=1;number<=30;number++){
      const {covered}=await h.status(),calls=h.summaries.length
      await h.say('Question '+number+'.')
      // Whole messages only: an old passage quotes parts of them.
      const sent=h.replies.at(-1)!.messages.map(message=>message.content.trim()),after=Math.max(0,covered/2-1)
      seen.push({covered,facts:sent.some(content=>content.startsWith('Facts noted')),
        missing:Array.from({length:number-after},(_,index)=>after+index+1).filter(turn=>!sent.includes('Question '+turn+'.'))})
      await expect.poll(async()=>(await h.status()).state,{timeout:9000}).toBe('idle')
      if(h.summaries.length>calls)batches++
    }
    expect(seen.filter(({missing})=>missing.length)).toEqual([])
    const late=seen.filter(({covered})=>covered>0)
    expect(late.length).toBeGreaterThan(10)
    expect(late.filter(({facts})=>!facts)).toEqual([])
    expect(batches).toBeLessThanOrEqual(late.length*.6)
  }finally{await h.close()}
},60000)

/** As measured in play: the instructions leave so little that the last two turns no longer fit beside a new message. */
const crowded=[...Array.from({length:5},(_,index)=>index?10800:13000)]
test.each([[1700,2600,500],[3600,2600,500],[150,3200,2000],[150,4400,1000],[150,5000,2000],[150,7000,500]])('with almost no room every message still reaches the AI, word for word or summarized (questions of %i characters, replies of twice %i, summaries of %i)',async(asked,answer,told)=>{
  const words=(count:number)=>'The keeper counts lanterns along the harbor wall. '.repeat(Math.ceil(count/50))
  const h=await setup(1,true,crowded.map(words))
  try{
    await h.api('connections',{...h.profile,contextLimit:32000,maxOutput:8192})
    let number=0
    h.answers.reply=res=>h.answer(res,'Answer '+number+'. '+words(answer)+'\n<obs_nexus>\n'+words(answer)+'\n</obs_nexus>')
    h.answers.summary=(res,at)=>h.answer(res,'SUMMARY:\n'+[...new Set(h.summaries.at(-1)!.messages[1]!.content.split('<passage>').at(-1)!.match(/Answer \d+\./g)??[])].map(row=>'['+row+']').join(' ')+' Part '+at+'. '+words(told))
    await h.toggle(true)
    const lost:string[]=[]
    for(number=1;number<=16;number++){
      await h.say('Question '+number+'. '+words(asked))
      const sent=h.replies.at(-1)!.messages.map(message=>message.content).join('\n')
      // The newest ones: an old summary can still be joined with others, and this provider then forgets the numbers.
      for(const turn of [number-1,number-2,number-3])if(turn>0&&!sent.includes('Answer '+turn+'.'))lost.push(turn+' in '+number)
      await expect.poll(async()=>(await h.status()).state,{timeout:9000}).toBe('idle')
    }
    expect(lost).toEqual([])
    expect((await h.status()).tight).toMatchObject({contextLimit:32000})
    expect(h.summaries.length).toBeLessThanOrEqual(16*2)
    // A new version of the last reply has the same question before it, and no message is lost there either.
    const view=h.app.view(h.branch),access=await (await h.api('access')).json() as Access
    number=99
    const again=await (await h.api('live/direct',{version:access.version,profileId:access.profileId,command:{key:randomUUID(),guard:view.guard,mode:'regenerate',text:'',configuration:view.configuration!.id}})).text()
    expect(again).toContain('"accepted"')
    const sent=h.replies.at(-1)!.messages.map(message=>message.content).join('\n')
    expect([15,14].filter(turn=>!sent.includes('Answer '+turn+'.'))).toEqual([])
    expect(sent).toContain('Question 16.')
  }finally{await h.close()}
},60000)

test.each([[300,'whole'],[7000,'end']])('a sudden message of %i characters never leaves the oldest summary out (%s)',async(long,oldest)=>{
  const words=(count:number)=>'The keeper counts lanterns along the harbor wall. '.repeat(Math.ceil(count/50))
  const h=await setup(1,true,crowded.map(words))
  try{
    await h.api('connections',{...h.profile,contextLimit:32000,maxOutput:8192})
    let number=0
    h.answers.reply=res=>h.answer(res,'Answer '+number+'. '+words(2600))
    h.answers.summary=(res,at)=>h.answer(res,'SUMMARY:\nPart '+at+'. '+words(1500)+'End of part '+at+'.')
    await h.toggle(true)
    for(number=1;number<=9;number++){
      await h.say('Question '+number+'. '+words(number===9?long:300))
      if(number<9)await expect.poll(async()=>(await h.status()).state,{timeout:9000}).toBe('idle')
    }
    const view=h.app.view(h.branch),stored=h.app.summaries(h.app.story(h.branch),view.configuration,view.sent).automaticMemory!
    const sent=h.replies.at(-1)!.messages.map(message=>message.content).join('\n')
    const carried=stored.map(row=>sent.includes(row.text)?'whole':sent.includes(row.text.slice(-40))?'end':'out')
    expect(carried).toEqual([oldest,...stored.slice(1).map(()=>'whole')])
    expect(stored.length).toBeGreaterThan(1)
    expect(sent).toContain('Question 9.')
  }finally{await h.close()}
},60000)

test('messages sent while memory waits for the provider do not push others out of the prompt',async()=>{
  const words=(count:number)=>'The keeper counts lanterns along the harbor wall. '.repeat(Math.ceil(count/50))
  const h=await setup(1,true,Array.from({length:4},()=>words(11000)))
  try{
    await h.api('connections',{...h.profile,contextLimit:32000,maxOutput:8192})
    let number=0,refusals=0,refuse=true
    h.answers.reply=res=>h.answer(res,'Answer '+number+'. '+words(3300)+'\n<obs_nexus>\n'+words(1200)+'\n</obs_nexus>')
    // The first request of every batch is refused for much longer than this test takes.
    h.answers.summary=(res,at)=>{
      if(refuse){refuse=false;refusals++;res.statusCode=429;res.setHeader('Retry-After','240');res.end('{}')}
      else h.answer(res,'SUMMARY:\nPart '+at+'. '+words(1800))
    }
    await h.toggle(true)
    const lost:string[]=[]
    for(number=1;number<=24;number++){
      const {covered,state}=await h.status()
      if(state==='idle')refuse=true
      await h.say('Question '+number+'.')
      const sent=h.replies.at(-1)!.messages.map(message=>message.content.trim()),after=Math.max(0,covered/2-1)
      for(let turn=after+1;turn<=number;turn++)if(!sent.includes('Question '+turn+'.'))lost.push(turn+' in '+number)
      // Time to read the reply: a memory that no longer rests is done by then.
      for(let wait=0;wait<8&&(await h.status()).state==='writing';wait++)await new Promise(done=>setTimeout(done,50))
    }
    expect(lost).toEqual([])
    expect(refusals).toBeGreaterThan(2)
    expect((await h.status()).covered).toBeGreaterThan(20)
  }finally{await h.close()}
},60000)

test('after the provider refuses a request, memory waits and then goes on by itself',async()=>{
  const h=await setup(undefined,true),refuse=(res:ServerResponse,seconds?:number)=>{
    res.statusCode=429
    if(seconds)res.setHeader('Retry-After',String(seconds))
    res.end('{}')
  }
  try{
    await h.say()
    const {offer}=await h.status(),times:number[]=[]
    // Memory is refused first: it is not a failure, and the same request goes again later.
    h.answers.summary=(res,at)=>{times.push(Date.now());if(at===1)refuse(res,2);else h.answer(res,'SUMMARY:\nMira hid the copper key.')}
    await h.toggle(true)
    await expect.poll(()=>times.length).toBe(1)
    expect((await h.status()).state).toBe('writing')
    await expect.poll(async()=>(await h.status()).covered,{timeout:8000}).toBe(offer!.messages)
    expect(times[1]!-times[0]!).toBeGreaterThan(1000)
    expect((await h.status()).state).toBe('idle')
  }finally{await h.close()}
},30000)

test('a refused message keeps memory from sending more, and a retry goes ahead of it',async()=>{
  const h=await setup(undefined,true)
  try{
    await h.say()
    const {offer}=await h.status(),reply=h.answers.reply
    h.answers.reply=res=>{res.statusCode=429;res.setHeader('Retry-After','8');res.end('{}')}
    expect(await (await h.send('And now?')).text()).toContain('rate-limit')
    const refused=Date.now(),summary=h.answers.summary,times:number[]=[]
    h.answers.summary=(res,at)=>{times.push(Date.now());summary(res,at)}
    await h.toggle(true)
    h.answers.reply=reply
    await h.say('Again?')
    // Long enough for a slow machine to get here before the wait ends.
    expect(h.summaries).toHaveLength(0)
    await expect.poll(async()=>(await h.status()).covered,{timeout:20000}).toBeGreaterThanOrEqual(offer!.messages)
    expect(times[0]!-refused).toBeGreaterThan(6900)
  }finally{await h.close()}
},45000)
