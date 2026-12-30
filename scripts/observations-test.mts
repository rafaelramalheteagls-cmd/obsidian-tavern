// The real test of docs/plans/P1_2_STRUCTURED_OBSERVATIONS.md, with invented passages and the second form. Keep the files in dist/.
// Usage: node --import tsx scripts/observations-test.mts prepare|rehearse|check|develop|phone|form|read|score <results.json>
// `prepare` writes the 52 requests beside the results. `rehearse` sends them through a real host on this computer to a provider that only repeats a word.
// `check` lets the app on the phone show each one and sends nothing. `develop` sends the 4 REAL requests for the form, `phone` the 48 of the test. Both only with the owner's yes.
// `form` shows the development answers. `read` shows the others without their way and without the new part, for judging by hand in <results>.judged.json. `score` applies the rules.
import {createHash} from 'node:crypto'
import {existsSync,mkdirSync,readFileSync,renameSync,writeFileSync} from 'node:fs'
import {dirname} from 'node:path'
import {fallback} from '../packages/core/src/index.ts'
import {observationStories} from '../test/fixtures/observation-stories.ts'
import {hashOf} from '../test/leak-moments.ts'
import {plainAnswer,scoreNotes,trialRequests,trialVerdict,type HandScore,type TrialRequest,type Way} from '../test/observation-trial.ts'
import {rehearsalHost} from './rehearsal-host.mts'
import {testApp,type AppAnswer} from './test-app.mts'

type Result=AppAnswer&Omit<TrialRequest,'messages'>
type State={sent:number;tokens:number;failures:number;unfinished:Partial<Record<Way,number>>;stopped?:string;settings?:string;results:Result[]}
const limits={requests:60,tokens:260_000,ms:240_000,failures:3},pause=3000
const [,,mode,given]=process.argv
if(!mode||!given||!['prepare','rehearse','check','develop','phone','form','read','score'].includes(mode))throw Error('usage')
const beside=(name:string)=>given.replace(/\.json$/,'')+'.'+name+'.json',size=(row:TrialRequest)=>row.messages.reduce((sum,message)=>sum+fallback.message(message as never),0)
const nameOf=({story,language,way,run}:Omit<TrialRequest,'messages'>)=>[story,language,way,run].join(' '),storyOf=(id:string)=>observationStories.find(story=>story.id===id)!
const file=mode==='rehearse'?beside('rehearsal'):given
const state:State=mode!=='rehearse'&&existsSync(file)?JSON.parse(readFileSync(file,'utf8')):{sent:0,tokens:0,failures:0,unfinished:{now:0,simple:0},results:[]}
if(mode==='prepare'){
  if(state.results.some(row=>row.set==='test'))throw Error('the test has begun, so its requests stay as they are')
  const rows=trialRequests()
  mkdirSync(dirname(given),{recursive:true});writeFileSync(beside('requests'),JSON.stringify(rows,null,1))
  for(const set of ['development','test'] as const)for(const way of ['now','simple'] as const){const sizes=rows.filter(row=>row.set===set&&row.way===way).map(size);if(sizes.length)console.log(set,way,sizes.length,'requests, about',sizes.reduce((a,b)=>a+b),'tokens in, the largest',Math.max(...sizes))}
  console.log('together',createHash('sha256').update(rows.map(row=>row.hash).join()).digest('hex').slice(0,16))
  process.exit()
}
const requests=JSON.parse(readFileSync(beside('requests'),'utf8')) as TrialRequest[]
if(requests.length!==52||requests.some(row=>row.hash!==hashOf(row.messages as never)))throw Error('these are not the prepared requests')
const save=()=>{writeFileSync(file+'.new',JSON.stringify(state,null,1));renameSync(file+'.new',file)}
const stop=(why:string):never=>{state.stopped=why;save();throw Error('STOPPED: '+why)}
async function run(rows:readonly TrialRequest[],ask:Awaited<ReturnType<typeof testApp>>['ask']){
  for(const row of rows)for(let tries=0;tries<2;tries++){
    const {messages,...about}=row,name=nameOf(row),found=state.results.filter(done=>nameOf(done)===name)
    if(found.some(done=>done.hash===row.hash))break
    // The instruction may change after the development answers, and never after that.
    if(found.length&&row.set==='test')throw Error('the stored answer belongs to another request')
    if(state.sent>=limits.requests)stop(limits.requests+' requests')
    if(state.tokens+size(row)+2000>=limits.tokens)stop('no more tokens')
    const got=await ask(row.way,messages as never,()=>{state.sent++;save()}),text=got.finish==='length'?null:got.text
    state.sent+=Math.max(0,(got.attempts??1)-1);state.tokens+=(got.usage?.reportedInput??size(row))+(got.usage?.reportedOutput??0)
    state.failures=text?0:state.failures+1
    // Only what the model did not finish. A refused key or a lost connection says nothing about the form.
    if(!text&&(got.finish==='length'||got.status==='accepted'||got.status==='completed'))state.unfinished[row.way]=(state.unfinished[row.way]??0)+1
    if(text)state.results.push({...about,...got})
    save()
    console.log(state.sent,name,got.status,got.finish??'',got.ms+' ms',state.tokens,'tokens')
    if(['authorization-required','credential-unavailable','quota','permission','rate-limit','destination','budget-exhausted'].includes(got.status))stop(got.status)
    if(state.settings&&state.settings!==got.settings)stop('the settings changed')
    state.settings=got.settings!;save()
    if(got.ms>limits.ms)stop('an answer took more than 4 minutes')
    if(state.failures>=limits.failures)stop('3 failures in a row')
    if(mode!=='rehearse')await new Promise(done=>setTimeout(done,text?pause:pause*5))
  }
}
const formOf=(row:Result)=>scoreNotes(storyOf(row.story),row.language,row.text!),developed=()=>state.results.filter(row=>row.set==='development'&&requests.some(one=>one.hash===row.hash))
if(mode==='rehearse'){
  const {app,sent,close}=await rehearsalHost('TEST events')
  await run(requests,app.ask);await new Promise(done=>setTimeout(done,1500));await close()
  console.log(JSON.stringify(sent)===JSON.stringify(requests.map(row=>row.hash))?'exactly the 52 prepared requests left the host, and no other':'NOT THE PREPARED REQUESTS: '+sent.length)
  process.exit()
}
if(mode==='check'){
  const app=await testApp('TEST')
  for(const row of requests)try{await app.ask(row.way,row.messages as never,()=>{throw Error('exact, not sent')})}catch(error){console.log(nameOf(row),(error as Error).message)}
  await app.close()
}
if(mode==='develop'||mode==='phone'){
  if(state.stopped)throw Error('stopped before: '+state.stopped)
  if(mode==='phone'&&(developed().length!==4||developed().some(row=>!formOf(row).form)))throw Error('the development answers do not follow the form, so the test does not start')
  const app=await testApp('TEST')
  try{await run(requests.filter(row=>(row.set==='development')===(mode==='develop')),app.ask)}finally{await app.close()}
  console.log('complete')
}
if(mode==='form')for(const row of developed())console.log('\n== '+nameOf(row)+'\n'+row.text+'\n',formOf(row))
// With the text, so that the codes of one run say nothing about the next.
const code=(row:Result)=>createHash('md5').update(row.hash+row.run+row.text).digest('hex').slice(0,8),tested=state.results.filter(row=>row.set==='test')
if(mode==='read')for(const row of [...tested].sort((a,b)=>code(a)<code(b)?-1:1)){
  const {summary,facts}=plainAnswer(storyOf(row.story),row.language,row.text!)
  console.log('\n== '+code(row)+' '+row.story+' '+row.language+'\nSUMMARY: '+summary+'\n'+facts.map(fact=>['-',fact.kind,fact.title,fact.text,fact.knows==='*'?'all':fact.knows.join(', '),fact.source].join(' | ')).join('\n'))
}
if(mode==='score'){
  const judged=JSON.parse(readFileSync(beside('judged'),'utf8')) as Record<string,HandScore>
  if(tested.length!==48||tested.some(row=>!judged[code(row)]))throw Error('not all answers are there and judged')
  const rows=tested.map(row=>({story:row.story,language:row.language,way:row.way,hand:judged[code(row)]!,output:row.usage?.reportedOutput??fallback.output(row.text!),ms:row.ms,notes:row.way!=='now'?formOf(row):undefined}))
  const open=rows.filter(row=>(row.notes?.unlisted.length??0)!==(row.hand.unlisted?.length??0))
  if(open.length)throw Error('rows about other things are not judged yet: '+JSON.stringify(open.map(row=>[row.story,row.language,row.notes!.unlisted])))
  console.table(rows.map(({notes,hand,...row})=>({...row,...hand,covered:notes&&notes.covered+'/'+notes.events,wrong:notes?.wrong.join(' // '),left:notes&&JSON.stringify(notes.left)})))
  console.log(trialVerdict(rows,state.unfinished),state.sent,'requests',state.tokens,'tokens')
}
