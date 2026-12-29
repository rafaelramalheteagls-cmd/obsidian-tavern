// Part 2 of docs/plans/OLD_TRACKERS_TEST.md. Invented stories with the bundled preset, whose text stays out of Git: keep the files in dist/.
// Usage: node --import tsx scripts/old-trackers-test.mts prepare|rehearse|check|phone|read|score <results.json>
// `prepare` writes the 24 requests beside the results. `rehearse` sends them through a real host on this computer to a provider that only repeats a word.
// `check` lets the app on the phone show each one and sends nothing. `phone` sends REAL requests through the test app, only with the owner's yes.
// `read` shows the answers without their form, for judging by hand in <results>.judged.json. `score` applies the rule.
import {createHash} from 'node:crypto'
import {existsSync,mkdirSync,readFileSync,renameSync,writeFileSync} from 'node:fs'
import {dirname} from 'node:path'
import {fallback} from '../packages/core/src/index.ts'
import {hashOf} from '../test/leak-moments.ts'
import {copiedParagraphs,momentForms,prepareMoments,trackerMoments,trackerVerdict,wholeTrackers,type MomentForm,type MomentJudgement,type PreparedMoment} from '../test/tracker-moments.ts'
import {rehearsalHost} from './rehearsal-host.mts'
import {testApp,type AppAnswer} from './test-app.mts'

type Result=AppAnswer&{moment:string;form:MomentForm;hash:string}
type State={sent:number;tokens:number;failures:number;stopped?:string;settings?:string;results:Result[]}
const limits={requests:28,tokens:850_000,ms:240_000,failures:3},pause=3000
const [,,mode,given]=process.argv
if(!mode||!given||!['prepare','rehearse','check','phone','read','score'].includes(mode))throw Error('usage')
const beside=(name:string)=>given.replace(/\.json$/,'')+'.'+name+'.json',size=(row:PreparedMoment)=>row.messages.reduce((sum,message)=>sum+fallback.message(message),0)
if(mode==='prepare'){
  const rows=await prepareMoments(readFileSync('bundled/obsidian-preset.json','utf8'))
  mkdirSync(dirname(given),{recursive:true});writeFileSync(beside('requests'),JSON.stringify(rows,null,1))
  for(const form of momentForms){const sizes=rows.filter(row=>row.form===form).map(size);console.log(form,sizes.length,'requests, about',sizes.reduce((a,b)=>a+b),'tokens, the largest',Math.max(...sizes))}
  console.log('together',createHash('sha256').update(rows.map(row=>row.hash).join()).digest('hex').slice(0,16))
  process.exit()
}
const requests=JSON.parse(readFileSync(beside('requests'),'utf8')) as PreparedMoment[]
if(requests.length!==trackerMoments.length*2||requests.some(row=>row.hash!==hashOf(row.messages)))throw Error('these are not the prepared requests')
const file=mode==='rehearse'?beside('rehearsal'):given
const state:State=mode!=='rehearse'&&existsSync(file)?JSON.parse(readFileSync(file,'utf8')):{sent:0,tokens:0,failures:0,results:[]}
const save=()=>{writeFileSync(file+'.new',JSON.stringify(state,null,1));renameSync(file+'.new',file)}
const stop=(why:string):never=>{state.stopped=why;save();throw Error('STOPPED: '+why)}
async function run(ask:Awaited<ReturnType<typeof testApp>>['ask']){
  for(const row of requests)for(let tries=0;tries<2;tries++){
    const {moment,form,messages,hash}=row,found=state.results.find(done=>done.moment===moment&&done.form===form)
    if(found){if(found.hash!==hash)throw Error('the stored answer belongs to another request');break}
    if(state.sent>=limits.requests)stop(limits.requests+' requests')
    if(state.tokens+size(row)>=limits.tokens)stop('no more tokens')
    const got=await ask(moment+' '+form,messages,()=>{state.sent++;save()})
    // An answer cut off at its limit says nothing about the trackers at its end.
    const text=got.finish==='length'?null:got.text
    state.sent+=Math.max(0,(got.attempts??1)-1);state.tokens+=(got.usage?.reportedInput??size(row))+(got.usage?.reportedOutput??0)
    state.failures=text?0:state.failures+1
    if(text)state.results.push({moment,form,hash,...got})
    save()
    console.log(state.sent,moment,form,got.status,got.finish??'',got.ms+' ms',state.tokens,'tokens')
    if(['authorization-required','credential-unavailable','quota','permission','rate-limit','destination','budget-exhausted'].includes(got.status))stop(got.status)
    if(state.settings&&state.settings!==got.settings)stop('the settings changed')
    state.settings=got.settings!;save()
    if(got.ms>limits.ms)stop('an answer took more than 4 minutes')
    if(state.failures>=limits.failures)stop('3 failures in a row')
    if(mode==='phone')await new Promise(done=>setTimeout(done,text?pause:pause*5))
  }
}
if(mode==='rehearse'){
  const {app,sent,close}=await rehearsalHost('TEST trackers')
  await run(app.ask);await new Promise(done=>setTimeout(done,1500));await close()
  console.log(JSON.stringify(sent)===JSON.stringify(requests.map(row=>row.hash))?'exactly the 24 prepared requests left the host, and no other':'NOT THE PREPARED REQUESTS: '+sent.length)
  process.exit()
}
if(mode==='check'){
  const app=await testApp('TEST')
  for(const {moment,form,messages} of requests)try{await app.ask(moment+' '+form,messages,()=>{throw Error('exact, not sent')})}catch(error){console.log(moment,form,(error as Error).message)}
  await app.close()
}
if(mode==='phone'){
  if(state.stopped)throw Error('stopped before: '+state.stopped)
  const app=await testApp('TEST')
  try{await run(app.ask)}finally{await app.close()}
  console.log('complete')
}
// With the text, so that the codes of one run say nothing about the next.
const code=(row:Result)=>createHash('md5').update(row.moment+row.form+row.text).digest('hex').slice(0,8)
if(mode==='read')for(const row of [...state.results].sort((a,b)=>code(a)<code(b)?-1:1)){
  const {ask,right}=trackerMoments.find(item=>item.id===row.moment)!
  console.log('\n== '+code(row)+' '+row.moment+'\n> '+ask+'\nRIGHT: '+right+'\n'+row.text)
}
if(mode==='score'){
  const judged=JSON.parse(readFileSync(beside('judged'),'utf8')) as Record<string,MomentJudgement>
  const rows=state.results.map(row=>({moment:row.moment,form:row.form,whole:wholeTrackers(row.text!),...judged[code(row)]!}))
  if(rows.length!==requests.length||rows.some(row=>!row.matter))throw Error('not all answers are there and judged')
  console.table(rows.map((row,index)=>{const {copied,all}=copiedParagraphs(row.moment,state.results[index]!.text!);return {...row,copied:copied+' of '+all}}));console.log(trackerVerdict(rows),state.sent,'requests',state.tokens,'tokens')
}
