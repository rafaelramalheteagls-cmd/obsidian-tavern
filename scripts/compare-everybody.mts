// The comparison of docs/plans/PHASE_3_EVERYBODY_COMPARISON.md. Only invented stories.
// Usage: node --import tsx scripts/compare-everybody.mts dry|check|phone|score|read <results.json>
// `check` prepares and compares every first request in the app and sends nothing.
// `phone` sends REAL requests through the test app, by devtools on port 9333. At most 40 in all: the file counts them, also over restarts.
import {createHash,randomUUID} from 'node:crypto'
import {existsSync,readFileSync,writeFileSync} from 'node:fs'
import type {StoryFact} from '../packages/core/src/index.ts'
import {factsRequest,readFactsReply,selectFacts,storyText} from '../packages/memory-engine/src/index.ts'
import {rowsOf,totals,verdict,withTriedWords,type Totals} from '../test/everybody.ts'
import {everybodyStories,type EverybodyStory} from '../test/fixtures/everybody-stories.ts'

type Arm='present'|'tried'
type Usage={reportedInput:number|null;reportedOutput:number|null;reportedReasoning:number|null}|undefined
type Answer={status:string;finish?:string|null;attempts?:number|undefined;ms:number;text:string|null;usage?:Usage;settings?:string;model?:string|undefined}
type Result=Answer&{key:string;story:string;arm:Arm;run:number;at:number;sent:number;requestHash:string;read?:{summary:string;facts:StoryFact[]}|null}
type State={sent:number;tokens:number;stopped?:string;settings?:string;results:Result[]}
const limits={requests:40,planned:32,tokens:300_000,ms:240_000,failures:3},pause=3000
const [,,mode,file]=process.argv
if(!mode||!file)throw Error('usage')
const state:State=existsSync(file)?JSON.parse(readFileSync(file,'utf8')):{sent:0,tokens:0,results:[]}
const save=()=>writeFileSync(file,JSON.stringify(state,null,1)),sleep=(ms:number)=>new Promise(done=>setTimeout(done,ms))
const stop=(why:string):never=>{state.stopped=why;save();throw Error('STOPPED: '+why)}
type Ask=(arm:Arm,messages:readonly {content:string}[],sending:()=>void)=>Promise<Answer>

/** Answers made from the key, to try the program and the measure without any provider. */
const dry:Ask=async(arm,messages,sending)=>{
  sending()
  const content=messages[1]!.content,story=everybodyStories.find(row=>row.passages.some(part=>content.includes(part.lines[0]![1])))!,at=story.passages.findIndex(part=>content.includes(part.lines[0]![1]))
  const sentences:Record<string,string>={tax:'The salt tax is doubled.',letters:'Ramiro can not read.',lantern:at?'The lantern is in the bell tower.':'The lantern is in the well.',boat:'The Andorinha was sold.',compass:at?'Nina found the compass.':'The compass is in the organ.',
    pier:'The pier is gone.',premiere:'The premiere is on Saturday.',arm:'Cosme broke his arm.',valmor:'Bruna goes to Valmor.',rope:'Simao cut the rope.',watch:'Valter pawned his watch.',roof:'The duchess pays the roof.',marriage:'Cosme will marry Iara.'}
  const lines=story.passages[at]!.key.map(row=>`NEW | ${row.knows==='all'?'object':'secret'} | ${row.id} matter | ${sentences[row.id]} | ${row.knows==='all'||arm==='present'&&row.id==='boat'?'all':row.knows.join(', ')} | 2`)
  return {status:'accepted',finish:'stop',attempts:1,ms:1,text:'SUMMARY:\n'+story.passages[at]!.key.map(row=>sentences[row.id]).join(' ')+'\n\nFACTS:\n'+lines.join('\n'),usage:{reportedInput:1,reportedOutput:1,reportedReasoning:0},settings:'dry'}
}
async function phone():Promise<{ask:Ask;close:()=>Promise<void>}>{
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
  // Only a library without any chat of an owner is used.
  const strangers=(await call('chats') as {title:string}[]).filter(row=>!row.title.startsWith('TEST everybody'))
  if(strangers.length)throw Error('this app has other chats')
  const presets:Partial<Record<Arm,{preset:string;revision:string}>>={}
  const preset=async(arm:Arm,instruction:string)=>presets[arm]??=await (async()=>{
    const rows=[{identifier:'main',name:'Main',role:'system',content:instruction},{identifier:'chatHistory',name:'History',marker:true}]
    const text=JSON.stringify({prompts:rows,prompt_order:[100000,100001].map(character_id=>({character_id,order:rows.map(({identifier})=>({identifier,enabled:true}))}))})
    const {ticket}=await call('engine/import',text,true),head=await call('engine/confirm',{name:'TEST everybody '+arm,ticket})
    return {preset:head.base?.preset??head.preset,revision:head.base?.revision??head.revision}
  })()
  const settings=async()=>{
    const {profiles,selected}=await call('connections'),profile=profiles.find((row:any)=>row.id===selected)
    if(!profile)throw Error('no connection')
    // Without its key, name and address.
    const {id:_id,name:_name,base:_base,credentialRef:_ref,provisioned:_provisioned,...rest}=profile
    return JSON.stringify(rest)
  }
  const ask:Ask=async(arm,messages,sending)=>{
    const base=await preset(arm,messages[0]!.content),chat=[{user_name:'User',character_name:'Character',create_date:'2026-12-28',chat_metadata:{}},{name:'User',is_user:true,send_date:'2026-12-28',mes:messages[1]!.content}]
    // Imported, because a passage is longer than a message that can be typed.
    const made=await call('sessions/import/sillytavern',{key:randomUUID(),title:'TEST everybody',characterRevision:null,personaRevision:null,text:chat.map(row=>JSON.stringify(row)).join('\n')}),branch=made.branch??made.guard?.branch
    let view=await call('chats/'+branch)
    await call('engine/bind',{kind:'session',target:branch,expected:view.session.configuration.id,binding:{...base,order:'100001',strategy:'native'}})
    view=await call('chats/'+branch)
    const access=await call('access'),command={key:randomUUID(),guard:view.guard,mode:'normal',text:'',retryTurn:view.history[0].id,configuration:view.session.configuration.id}
    const seen=await call('inspect/preview',command),texts=(seen.messages??seen.plan?.messages??seen.inspection?.messages??[]).map((row:any)=>row.content)
    if(JSON.stringify(texts)!==JSON.stringify(messages.map(row=>row.content)))throw Error('the request would not be exact')
    const now=await settings()
    if(!/"reasoning_effort":"low"/.test(now))throw Error('low reasoning is not set')
    sending()
    const began=Date.now(),stream=await call('live/direct',{version:access.version??access.scope?.version,profileId:access.profileId??access.scope?.profileId,command}) as string
    const events=stream.trim().split('\n').map(row=>JSON.parse(row)),end=events.at(-1),partial=events.filter(row=>row.type==='text').map(row=>row.text).join(''),after=await call('chats/'+branch),last=after.history.at(-1),ms=Date.now()-began
    const detail=await call('inspect/history/'+branch+'/op-'+command.key).catch(()=>undefined)
    const find=(value:any):any=>value&&typeof value==='object'?'reportedInput' in value?value:Object.values(value).map(find).find(Boolean):undefined
    return {status:end.status,finish:end.transport?.finishReason,attempts:end.transport?.attempts,ms,text:last?.role==='assistant'?last.text:end.transport?.finishReason==='length'&&partial?partial:null,usage:find(detail),settings:now,model:end.transport?.returnedModel}
  }
  return {ask,close:async()=>{socket.close()}}
}
async function one(ask:Ask,story:EverybodyStory,arm:Arm,run:number,at:number,before:StoryFact[],earlier:string[]){
  const key=[story.id,arm,run,'p'+(at+1)].join('/'),lines=story.passages[at]!.lines.map(([name,text])=>({name,text})),text=lines.map(line=>line.name+' '+storyText(line.text)).join('\n')
  const known=selectFacts(before,text,()=>true),messages=factsRequest(lines,earlier,known,true).map((row,index)=>index===0&&arm==='tried'?{...row,content:withTriedWords(row.content)}:row)
  let result=state.results.find(row=>row.key===key&&row.text)
  for(let tries=state.results.filter(row=>row.key===key).length;!result&&tries<2;tries++){
    if(state.sent>=limits.requests)stop('40 requests')
    if(state.sent-state.results.filter(row=>row.text).length>=limits.requests-limits.planned)stop('8 repeats')
    const got=await ask(arm,messages,()=>{state.sent++;save()})
    if((got.attempts??1)>1)state.sent+=got.attempts!-1
    const row:Result={key,story:story.id,arm,run,at,sent:state.sent,requestHash:createHash('sha256').update(JSON.stringify(messages.map(message=>message.content))).digest('hex').slice(0,16),...got}
    state.results.push(row);state.tokens+=(got.usage?.reportedInput??0)+(got.usage?.reportedOutput??0);save()
    console.log(state.sent,key,got.status,got.finish??'',got.ms+' ms','in',got.usage?.reportedInput,'out',got.usage?.reportedOutput,'reasoning',got.usage?.reportedReasoning)
    if(['authorization-required','credential-unavailable','quota','permission','rate-limit','destination','budget-exhausted'].includes(got.status))stop(got.status)
    if(state.settings&&state.settings!==got.settings)stop('the settings changed')
    state.settings=got.settings!
    if(state.tokens>limits.tokens)stop('more than 300,000 tokens')
    if(got.ms>limits.ms)stop('an answer took more than 4 minutes')
    const last=state.results.slice(-limits.failures)
    if(last.length===limits.failures&&last.every(row=>!row.text))stop('3 failures in a row')
    if(got.text)result=row;else await sleep(mode==='dry'?0:pause*5)
  }
  if(!result?.text)return
  let count=0
  const source=[text,...earlier,...before.map(fact=>fact.title+' '+fact.text+' '+(fact.knows==='*'?'':fact.knows.join(' ')))].join('\n')
  const read=readFactsReply(result.text,{known,all:before,sources:lines.map((_,index)=>'p'+(at+1)+'m'+(index+1)),source,cut:result.finish==='length',id:()=>key+'#'+ ++count})
  result.read=read?{summary:read.summary,facts:read.facts??before}:null;save()
  await sleep(mode==='dry'?0:pause)
  return read?.facts?{summary:read.summary,facts:read.facts}:undefined
}
if(mode==='dry'||mode==='phone'){
  if(state.stopped)throw Error('stopped before: '+state.stopped)
  const to=mode==='dry'?{ask:dry,close:async()=>{}}:await phone()
  try{
    for(const run of [1,2])for(const [index,story] of everybodyStories.entries())for(const arm of (index+run)%2?['present','tried'] as const:['tried','present'] as const){
      const first=await one(to.ask,story,arm,run,0,[],[])
      if(first)await one(to.ask,story,arm,run,1,first.facts,[first.summary])
    }
  }finally{await to.close()}
  console.log('sent',state.sent,'tokens',state.tokens)
}
if(mode==='check'){
  const to=await phone()
  for(const story of everybodyStories)for(const arm of ['present','tried'] as const)
for(const at of [0,1])try{
      // The second with as much memory as it may get.
      const known=at?story.passages[0]!.key.map(row=>({id:row.id,kind:'secret' as const,title:row.id,text:'x'.repeat(300),knows:'*' as const,source:'m'})):[]
      await to.ask(arm,factsRequest(story.passages[at]!.lines.map(([name,text])=>({name,text})),at?['x '.repeat(1200)]:[],known,true).map((row,index)=>index===0&&arm==='tried'?{...row,content:withTriedWords(row.content)}:row),()=>{throw Error('ready')})}
    catch(error){console.log(story.id,arm,at+1,(error as Error).message)}
  await to.close()
}
const read=state.results.filter(row=>row.read).map(row=>({...row,summary:row.read!.summary,facts:row.read!.facts,source:everybodyStories.find(story=>story.id===row.story)!}))
if(mode==='read')for(const [index,row] of read.map(row=>({row,order:createHash('md5').update(row.key).digest('hex')})).sort((a,b)=>a.order<b.order?-1:1).entries()){
  // Without the version, for reading by hand.
  console.log('\n== '+index+' '+row.row.story+' passage '+(row.row.at+1)+'\n'+row.row.summary)
  for(const fact of row.row.facts)console.log('  '+fact.kind+' | '+fact.title+' | '+fact.text+' | '+(fact.knows==='*'?'ALL':fact.knows.join(', '))+(fact.unsure?' | unsure':''))
  console.log('  -> '+rowsOf(row.row.source,row.row.at,row.row.facts,row.row.summary).map(x=>x.id+':'+x.outcome+(x.exposed.length?' +'+x.exposed:'')+(x.omitted.length?' -'+x.omitted:'')+(x.inSummary?'':' (not in summary)')).join('; '))
}
if(mode==='score'||mode==='dry'){
  const of=(arm:Arm,only:(row:typeof read[number])=>boolean=()=>true)=>totals(read.filter(row=>row.arm===arm&&only(row)).map(row=>({story:row.source,at:row.at,facts:row.facts,summary:row.summary})))
  const percent=(value:number)=>(value*100).toFixed(1)+'%',shown=(row:Totals)=>({...row,precision:percent(row.precision),coverage:percent(row.coverage),preserved:percent(row.preserved),summaries:percent(row.summaries)})
  const table=(name:string,only?:(row:typeof read[number])=>boolean)=>{console.log('\n'+name);const a=shown(of('present',only)),b=shown(of('tried',only));console.table(Object.fromEntries(Object.keys(a).map(key=>[key,{present:a[key as keyof Totals],tried:b[key as keyof Totals]}])))}
  table('All');table('English',row=>row.source.language==='en');table('Portuguese',row=>row.source.language==='pt-BR');for(const run of [1,2])table('Run '+run,row=>row.run===run)
  const pair=(only:(row:typeof read[number])=>boolean)=>[of('present',only),of('tried',only)] as const
  console.log(verdict(of('present'),of('tried'),[pair(row=>row.source.language==='en'),pair(row=>row.source.language==='pt-BR')],[pair(row=>row.run===1),pair(row=>row.run===2)]))
  // Where did each private matter that the present words opened to everybody go with the new words?
  const cells=(arm:Arm)=>new Map(read.filter(row=>row.arm===arm).flatMap(row=>rowsOf(row.source,row.at,row.facts,row.summary).filter(x=>x.kind!=='public'&&x.kind!=='revealed').map(x=>[[row.story,row.run,row.at,x.id].join('/'),x] as const)))
  const before=cells('present'),after=cells('tried'),moves:Record<string,number>={}
  for(const [key,row] of before)if(after.has(key)){const move=row.outcome+' -> '+after.get(key)!.outcome;moves[move]=(moves[move]??0)+1}
  console.log('private matters, present -> tried',moves)
  const kinds:Record<string,Record<string,number>>={}
  for(const row of read)for(const x of rowsOf(row.source,row.at,row.facts,row.summary)){const name=x.kind+' / '+row.arm;(kinds[name]??={})[x.outcome]=(kinds[name]![x.outcome]??0)+1}
  console.table(Object.fromEntries(Object.entries(kinds).sort()))
  const cost=(arm:Arm)=>{const rows=state.results.filter(row=>row.arm===arm),ok=rows.map(row=>row.ms).sort((a,b)=>a-b),sum=(key:'reportedInput'|'reportedOutput'|'reportedReasoning')=>rows.reduce((total,row)=>total+(row.usage?.[key]??0),0)
    return {answers:rows.length,failed:rows.filter(row=>!row.text).length,unreadable:rows.filter(row=>row.text&&!row.read).length,medianMs:ok[ok.length>>1],slowestMs:ok.at(-1),input:sum('reportedInput'),output:sum('reportedOutput'),reasoning:sum('reportedReasoning')}}
  console.table({present:cost('present'),tried:cost('tried')});console.log('requests',state.sent,'tokens',state.tokens,state.stopped?'STOPPED: '+state.stopped:'')
}
