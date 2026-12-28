// The comparison of docs/plans/PHASE_3_DEEDS_COMPARISON.md. Only invented stories.
// Usage: node --import tsx scripts/compare-deeds.mts dry|check|phone|read|score <results.json> [first|all]
// `check` prepares one request of each kind in the app and sends nothing. `phone` sends REAL requests through the test app: the
// first 32, or all. `read` shows the answers without their version, for judging by hand in <results>.judged.json.
import {createHash} from 'node:crypto'
import {existsSync,mkdtempSync,readFileSync,renameSync,writeFileSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import type {StoryFact} from '../packages/core/src/index.ts'
import {chapterRequest,factsRequest,parseSummary,readFactsReply,selectFacts,storyText} from '../packages/memory-engine/src/index.ts'
import {playCampaign,type MemoryRequest} from '../test/campaign-run.ts'
import {deedsOf,known,mistaken,verdict,worded,type Arm,type Side} from '../test/deeds.ts'
import {rowsOf} from '../test/everybody.ts'
import {deedStories,type DeedStory} from '../test/fixtures/deed-stories.ts'
import {longCampaigns} from '../test/fixtures/long-campaigns.ts'
import {testApp,type AppAnswer} from './test-app.mts'

type Kind='passage'|'chapter'
type Result=AppAnswer&{key:string;arm:Arm;kind:Kind;hash:string}
type State={sent:number;tokens:number;failures:number;stopped?:string;settings?:string;results:Result[]}
const limits={requests:110,tokens:400_000,ms:240_000,failures:3},pause=3000,arms=['present','tried'] as const
const [,,mode,file,part='first']=process.argv
if(!mode||!file||!['dry','check','phone','read','score'].includes(mode)||!['first','all'].includes(part))throw Error('usage')
const state:State=existsSync(file)?JSON.parse(readFileSync(file,'utf8')):{sent:0,tokens:0,failures:0,results:[]}
const save=()=>{writeFileSync(file+'.new',JSON.stringify(state,null,1));renameSync(file+'.new',file)},sleep=(ms:number)=>new Promise(done=>setTimeout(done,mode==='phone'?ms:0))
const stop=(why:string):never=>{state.stopped=why;save();throw Error('STOPPED: '+why)}
const hashOf=(messages:readonly {content:string}[])=>createHash('sha256').update(JSON.stringify(messages)).digest('hex').slice(0,16)

type Stored={key:string;campaign:string;run:number;text:string|null;finish?:string|null}
const stored=(JSON.parse(readFileSync('test/fixtures/campaign-answers.json','utf8')) as {answers:Stored[]}).answers
/** The exact requests, made again by playing the campaigns with their stored answers. */
async function knownRequests(){
  const wanted=[...new Set(known.map(row=>row.key.split('/').slice(0,2).join('/')))],requests=new Map<string,MemoryRequest>()
  await Promise.all(wanted.map(async name=>{
    const [id,run]=name.split('/'),rows=stored.filter(row=>row.campaign===id&&row.run===Number(run))
    await playCampaign(mkdtempSync(join(tmpdir(),'deeds-')),longCampaigns.find(row=>row.id===id)!,request=>{
      const start=[id,run,request.line,request.turn,request.kind].join('/'),found=rows.find(row=>row.key===start+'/'+hashOf(request.messages))
      if(!found)throw Error('no stored answer for '+start)
      // Another answer to the same step is older: that of a request the app no longer makes. Where a turn made two chapters, the later one is the one that was read.
      requests.set(start,request)
      return {text:found.text??'',finish:found.finish??'length'}
    },{context:8000})
  }))
  return known.map(row=>({...row,request:requests.get(row.key)!}))
}
const sizes:{known:boolean;kind:Kind;input:number}[]=[]
type Ask=(kind:string,messages:readonly {content:string}[],sending:()=>void,key:string)=>Promise<AppAnswer>
async function one(ask:Ask,key:string,arm:Arm,kind:Kind,messages:readonly {role:string;content:string}[]){
  const hash=hashOf(messages)
  for(let tries=0;tries<2;tries++){
    const found=state.results.find(row=>row.key===key&&row.arm===arm)
    if(found){if(found.hash!==hash)throw Error('the stored answer belongs to another request: '+key);return found}
    if(state.sent>=limits.requests)stop(limits.requests+' requests')
    if(state.tokens>=limits.tokens)stop('no more tokens')
    sizes.push({known:key.startsWith('known'),kind,input:messages.reduce((total,row)=>total+row.content.length,0)/4})
    const got=await ask(arm+' '+kind,messages,()=>{state.sent++;save()},key)
    state.sent+=Math.max(0,(got.attempts??1)-1);state.tokens+=(got.usage?.reportedInput??0)+(got.usage?.reportedOutput??0)
    state.failures=got.text?0:state.failures+1
    if(got.text)state.results.push({key,arm,kind,hash,...got})
    save()
    if(mode==='phone')console.log(state.sent,key,got.status,got.finish??'',got.ms+' ms',state.tokens,'tokens')
    if(['authorization-required','credential-unavailable','quota','permission','rate-limit','destination','budget-exhausted'].includes(got.status))stop(got.status)
    if(state.settings&&state.settings!==got.settings)stop('the settings changed')
    state.settings=got.settings!;save()
    if(got.ms>limits.ms)stop('an answer took more than 4 minutes')
    if(state.failures>=limits.failures)stop('3 failures in a row')
    await sleep(got.text?pause:pause*5)
  }
  return state.results.find(row=>row.key===key&&row.arm===arm)
}
const plain=(story:DeedStory,at:number)=>story.passages[at]!.lines.map(([name,text])=>({name,text}))
const readPassage=(story:DeedStory,at:number,text:string,finish:string|null|undefined,before:StoryFact[],earlier:string[])=>{
  const lines=plain(story,at),source=lines.map(line=>line.name+' '+storyText(line.text)).join('\n');let count=0
  return readFactsReply(text,{known:selectFacts(before,source,()=>true),all:before,sources:lines.map((_,index)=>'p'+(at+1)+'m'+(index+1)),cut:finish==='length',id:()=>'n'+(at+1)+'-'+ ++count,
    source:[source,...earlier,...before.map(fact=>fact.title+' '+fact.text+' '+(fact.knows==='*'?'':fact.knows.join(' ')))].join('\n')})
}
type Whole={story:DeedStory;arm:Arm;passages:{key:string;at:number;summary:string;facts:StoryFact[]}[];chapter?:{key:string;summary:string}}
/** One story with one version: three passages, each after what the same version remembered, and the chapter of them. */
async function tell(ask:Ask,story:DeedStory,arm:Arm):Promise<Whole>{
  const whole:Whole={story,arm,passages:[]};let facts:StoryFact[]=[]
  for(const at of story.passages.keys()){
    const lines=plain(story,at),text=lines.map(line=>line.name+' '+storyText(line.text)).join('\n'),earlier=whole.passages.map(row=>row.summary),key='new/'+story.id+'/p'+(at+1)
    const got=await one(ask,key,arm,'passage',worded(arm,'passage',factsRequest(lines,earlier,selectFacts(facts,text,()=>true),true))),read=got&&readPassage(story,at,got.text!,got.finish,facts,earlier)
    if(!read?.facts)return whole
    facts=read.facts;whole.passages.push({key,at,summary:read.summary,facts})
  }
  const key='new/'+story.id+'/chapter',got=await one(ask,key,arm,'chapter',worded(arm,'chapter',chapterRequest(whole.passages.map(row=>row.summary),true))),summary=got&&parseSummary(got.text!)
  if(summary)whole.chapter={key,summary}
  return whole
}
/** Answers from the key, to try the program and the measure without any provider. */
const sentences:Record<string,string>={weights:'The weights of Edgar are hollow.',mother:"Caio's mother has died.",box:'Dalva buried a box under the pear tree.',informer:'Simon reports to the sheriff.',contract:'Hugo will be dismissed after the last show.',ring:'Lena took a ring of the countess.'}
const dry=(requests:Awaited<ReturnType<typeof knownRequests>>):Ask=>async(kind,_messages,sending,key)=>{
  sending()
  const done=(text:string)=>({status:'accepted',finish:'stop',attempts:1,ms:1,text,usage:{reportedInput:1,reportedOutput:1,reportedReasoning:0},settings:'dry'}),[group,id,step]=key.split('/')
  if(group==='known'){
    // The tried version makes none of the mistakes.
    const text=requests.find(row=>row.id===id)!.request.answer!.text
    if(kind.startsWith('present'))return done(text)
    return done(text.replace(/Rita risca/g,'Celia risca').replace(/Otto lent/g,'Tobias lent').replace(/ e dormiram nela/g,'').replace(/no tambor uma cópia/g,'na mesa uma cópia').replace(/Duarte, Irene(?= \|)/g,'Duarte, Irene, Tobias')
      +(id!.startsWith('bridge')?'\nNEW | object | rope bridge | The rope bridge is rebuilt. | all | 14':''))
  }
  const story=deedStories.find(row=>row.id===id)!,at=Number(step!.slice(1))-1
  const deeds=(step==='chapter'?[0,1,2]:[at]).map(index=>plain(story,index).map(line=>storyText(line.text).replace(/<obs_world>[\s\S]*?<\/obs_world>/,'')).join('\n')).join('\n')
  if(step==='chapter')return done('SUMMARY:\n'+deeds)
  // The present version forgets whose secret it is, as in the campaigns.
  const owner:Record<string,string>={weights:'Edgar',informer:'Simon'}
  return done('SUMMARY:\n'+deeds+'\n\nFACTS:\n'+story.passages[at]!.key.map(row=>`NEW | secret | ${row.id} matter | ${sentences[row.id]} | ${(row.knows as string[]).filter(name=>!kind.startsWith('present')||name!==owner[row.id]).join(', ')} | 2`).join('\n'))
}
const none:Ask=async()=>{throw Error('no answer')}
async function run(ask:Ask,repeats:readonly number[],stories:boolean,requests:Awaited<ReturnType<typeof knownRequests>>){
  // The versions take turns, and so does the one that goes first.
  for(const repeat of repeats)for(const [index,row] of requests.entries())for(const arm of (index+repeat)%2?arms:arms.toReversed())
    await one(ask,'known/'+row.id+'/'+repeat,arm,row.request.kind as Kind,worded(arm,row.request.kind as Kind,[...row.request.messages]))
  const wholes:Whole[]=[]
  if(stories)for(const [index,story] of deedStories.entries())for(const arm of index%2?arms:arms.toReversed())wholes.push(await tell(ask,story,arm))
  return wholes
}
if(mode==='check'){
  const requests=await knownRequests(),app=await testApp('TEST campaign')
  const all=arms.flatMap(arm=>[...requests.map(row=>({name:arm+' '+row.id,kind:arm+' '+row.request.kind,messages:worded(arm,row.request.kind as Kind,[...row.request.messages])})),
    ...deedStories.map(story=>({name:arm+' '+story.id,kind:arm+' passage',messages:worded(arm,'passage',factsRequest(plain(story,0),[],[],true))}))])
  for(const row of all)try{await app.ask(row.kind,row.messages,()=>{throw Error('exact, not sent')})}catch(error){console.log(row.name,(error as Error).message)}
  await app.close()
}
if(mode==='dry'||mode==='phone'){
  if(state.stopped)throw Error('stopped before: '+state.stopped)
  const requests=await knownRequests()
  if(mode==='dry')await run(dry(requests),[1,2,3,4],true,requests)
  else{
    const app=await testApp('TEST campaign')
    try{await run((kind,messages,sending)=>app.ask(kind,messages,sending),part==='all'?[1,2,3,4]:[1,2],part==='all',requests)}finally{await app.close()}
    console.log(part,'is complete')
  }
}
const order=(row:{key:string;arm:Arm})=>createHash('md5').update(row.key+row.arm).digest('hex')
if(mode==='read')for(const row of [...state.results].sort((a,b)=>order(a)<order(b)?-1:1))
  console.log('\n== '+order(row).slice(0,8)+' '+row.key.split('/').slice(0,row.key.startsWith('known')?2:3).join('/')+'\n'+(row.kind==='chapter'?parseSummary(row.text!):row.text!.split(/\nFACTS/)[0]))
if(mode==='score'||mode==='dry'){
  // By hand: for each answer the deeds given to the wrong person or place. An answer not in the file was not read yet.
  const judgedFile=file.replace(/\.json$/,'')+'.judged.json',judged:Record<string,string[]>=existsSync(judgedFile)?JSON.parse(readFileSync(judgedFile,'utf8')):{}
  const results=state.results,asked=(row:Result)=>known.find(k=>row.key.startsWith('known/'+k.id+'/'))
  // Only the simulation takes the first look for the judgement.
  const wrong=(row:Result)=>judged[order(row).slice(0,8)]?.length??(mode==='dry'&&asked(row)?.ask==='deeds'&&mistaken(asked(row)!,row.text!)?1:0),wholes:Whole[]=[]
  if(results.some(row=>row.key.startsWith('new')))for(const story of deedStories)for(const arm of arms)try{wholes.push(await tell(none,story,arm))}catch{console.log(story.id,arm,'is not complete')}
  const side=(arm:Arm):Side=>{
    const mine=results.filter(row=>row.arm===arm),of=(ask:string)=>mine.filter(row=>asked(row)?.ask===ask),missing=(ask:string)=>of(ask).filter(row=>mistaken(asked(row)!,row.text!)).length,deeds=of('deeds')
    const told=wholes.filter(row=>row.arm===arm),matters=told.flatMap(({story,passages})=>passages.flatMap(({at,facts,summary})=>rowsOf(story,at,facts,summary)))
    const texts=told.flatMap(({story,passages,chapter})=>[...passages.map(row=>({row,deeds:story.deeds[row.at]!})),...(chapter?[{row:chapter,deeds:story.deeds.flat()}]:[])].map(({row,deeds})=>deedsOf(row.summary,deeds,story.cast)))
    const sum=(value:(row:typeof matters[number])=>number)=>matters.reduce((total,row)=>total+value(row),0)
    return {answers:mine.length,known:deeds.length,knownWrong:deeds.filter(row=>wrong(row)>0).length,owners:of('owner').length,ownersMissing:missing('owner'),ends:of('end').length,endsMissing:missing('end'),
      newWrong:mine.filter(row=>row.key.startsWith('new')).reduce((total,row)=>total+wrong(row),0),deeds:texts.flat().length,told:texts.flat().filter(row=>row.outcome!=='absent').length,toRead:texts.flat().filter(row=>row.outcome==='read').length,
      facts:told.reduce((total,row)=>total+(row.passages.at(-1)?.facts.length??0),0),
      matters:matters.length,right:sum(row=>row.right),exposed:sum(row=>row.exposed.length),omitted:sum(row=>row.omitted.length)}
  }
  const [present,tried]=[side('present'),side('tried')],unread=results.filter(row=>!(order(row).slice(0,8) in judged)).length
  console.table(Object.fromEntries((Object.keys(present) as (keyof Side)[]).map(key=>[key,{present:present[key],tried:tried[key]}])))
  console.log(unread?unread+' answers are not read by hand yet: the words of the summaries can not be judged':'all answers are read');
  const result=verdict(present,tried)
  console.log(unread&&mode!=='dry'?{...result,passed:{...result.passed,summaries:'not read yet'}}:result)
  if(mode==='dry')for(const kind of ['known','new'])for(const step of ['passage','chapter']){const rows=sizes.filter(row=>row.known===(kind==='known')&&row.kind===step);console.log(kind,step,rows.length,'requests, about',Math.round(rows.reduce((total,row)=>total+row.input,0)),'tokens in')}
  console.log('requests',state.sent,'tokens',state.tokens,state.stopped?'STOPPED: '+state.stopped:'')
}
