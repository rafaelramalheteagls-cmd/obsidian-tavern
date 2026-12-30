// The real test of docs/plans/STATE_TRIAL.md, with invented scenes and the bundled preset, whose text stays out of Git: keep the files in dist/.
// Done on 2026-12-30. `prepare` needs the app of that day (commit f8f9fb7): since then it no longer tells what is only probable.
// Usage: node --import tsx scripts/state-trial.mts prepare|rehearse|check|first|phone|read|score <results.json>
// `prepare` writes the 98 requests beside the results. `rehearse` sends them through a real host on this computer to a provider that only repeats a word.
// `check` lets the app on the phone show each one and sends nothing. `first` sends the 14 REAL requests of the first part, `phone` the 84 of the test. Both only with the owner's yes.
// `read` shows the answers without their way, for judging by hand in <results>.judged.json. `score` applies the rules.
import {createHash} from 'node:crypto'
import {existsSync,mkdirSync,readFileSync,renameSync,writeFileSync} from 'node:fs'
import {dirname} from 'node:path'
import {hashOf} from '../test/leak-moments.ts'
import {trialScenes} from '../test/fixtures/state-trial-scenes.ts'
import {guessable,prepareTrial,sizeOf,trialVerdict,trialWays,wholeReply,type TrialJudgement,type TrialRequest,type TrialScore} from '../test/state-trial.ts'
import {rehearsalHost} from './rehearsal-host.mts'
import {testApp,type AppAnswer} from './test-app.mts'

type Result=AppAnswer&Omit<TrialRequest,'messages'>
type State={sent:number;tokens:number;failures:number;stopped?:string;settings?:string;results:Result[]}
const limits={requests:110,tokens:2_200_000,ms:240_000,failures:3},pause=3000
const [,,mode,given]=process.argv
if(!mode||!given||!['prepare','rehearse','check','first','phone','read','score'].includes(mode))throw Error('usage')
const beside=(name:string)=>given.replace(/\.json$/,'')+'.'+name+'.json',size=(row:TrialRequest)=>sizeOf(row.messages)
if(mode==='prepare'){
  if(existsSync(given))throw Error('the test has begun, so its requests stay as they are')
  const rows=await prepareTrial(readFileSync('bundled/obsidian-preset.json','utf8'))
  mkdirSync(dirname(given),{recursive:true});writeFileSync(beside('requests'),JSON.stringify(rows,null,1))
  for(const set of ['first','test'] as const)for(const way of trialWays){const sizes=rows.filter(row=>row.set===set&&row.way===way).map(size);console.log(set,way,sizes.length,'requests, about',sizes.reduce((a,b)=>a+b),'tokens, the largest',Math.max(...sizes))}
  console.log('together',createHash('sha256').update(rows.map(row=>row.hash).join()).digest('hex').slice(0,16))
  process.exit()
}
const requests=JSON.parse(readFileSync(beside('requests'),'utf8')) as TrialRequest[]
if(requests.length!==trialScenes.length*2||requests.some(row=>row.hash!==hashOf(row.messages)))throw Error('these are not the prepared requests')
const file=mode==='rehearse'?beside('rehearsal'):given
const state:State=mode!=='rehearse'&&existsSync(file)?JSON.parse(readFileSync(file,'utf8')):{sent:0,tokens:0,failures:0,results:[]}
// With the text, so that the codes of one run say nothing about the next.
const code=(row:Result)=>createHash('md5').update(row.scene+row.way+row.text).digest('hex').slice(0,8)
/** Only the model of the earlier tests, at the provider that the owner uses. */
function right({base,model}:{base:string;model:string}){if(new URL(base).hostname!=='freeinference.org'||model!=='glm-5.3-flash')throw Error('another connection is chosen')}
/** The answers of a part with the marks given by hand. All of them have to be there. */
function scored(set:TrialRequest['set']):TrialScore[]{
  const judged=existsSync(beside('judged'))?JSON.parse(readFileSync(beside('judged'),'utf8')) as Record<string,TrialJudgement>:{}
  const rows=state.results.filter(row=>row.set===set).map(row=>({scene:row.scene,kind:row.kind,way:row.way,whole:row.finish!=='length'&&wholeReply(trialScenes.find(scene=>scene.id===row.scene)!,row.text!),...judged[code(row)]!}))
  if(rows.length!==requests.filter(row=>row.set===set).length||rows.some(row=>!row.mark))throw Error('not all answers of the '+set+' part are there and judged')
  return rows
}
const save=()=>{writeFileSync(file+'.new',JSON.stringify(state,null,1));renameSync(file+'.new',file)}
const stop=(why:string):never=>{state.stopped=why;save();throw Error('STOPPED: '+why)}
async function run(rows:readonly TrialRequest[],ask:Awaited<ReturnType<typeof testApp>>['ask']){
  for(const row of rows)for(let tries=0;tries<2;tries++){
    const {messages,...about}=row,{scene,way,hash}=about,found=state.results.find(done=>done.scene===scene&&done.way===way)
    if(found){if(found.hash!==hash)throw Error('the stored answer belongs to another request');break}
    if(state.sent>=limits.requests)stop(limits.requests+' requests')
    if(state.tokens+size(row)>=limits.tokens)stop('no more tokens')
    const got=await ask(scene+' '+way,messages,()=>{state.sent++;save()})
    // An answer cut off at its limit is an answer, and counts as not whole.
    const text=got.text
    state.sent+=Math.max(0,(got.attempts??1)-1);state.tokens+=(got.usage?.reportedInput??size(row))+(got.usage?.reportedOutput??0)
    state.failures=text?0:state.failures+1
    if(text)state.results.push({...about,...got})
    save()
    console.log(state.sent,scene,way,got.status,got.finish??'',got.ms+' ms',state.tokens,'tokens')
    if(['authorization-required','credential-unavailable','quota','permission','rate-limit','destination','budget-exhausted'].includes(got.status))stop(got.status)
    if(state.settings&&state.settings!==got.settings)stop('the settings changed')
    state.settings=got.settings!;save()
    if(got.ms>limits.ms)stop('an answer took more than 4 minutes')
    if(state.failures>=limits.failures)stop('3 failures in a row')
    if(mode!=='rehearse')await new Promise(done=>setTimeout(done,text?pause:pause*5))
  }
}
if(mode==='rehearse'){
  const {app,sent,close}=await rehearsalHost('TEST state')
  await run(requests,app.ask);await new Promise(done=>setTimeout(done,1500));await close()
  console.log(JSON.stringify(sent)===JSON.stringify(requests.map(row=>row.hash))?'exactly the 98 prepared requests left the host, and no other':'NOT THE PREPARED REQUESTS: '+sent.length)
  process.exit()
}
if(mode==='check'){
  const app=await testApp('TEST',undefined,right),said=new Map<string,number>()
  for(const {scene,way,messages} of requests){
    let result='SENT'
    try{await app.ask(scene+' '+way,messages,()=>{throw Error('exact, not sent')})}catch(error){result=(error as Error).message}
    said.set(result,(said.get(result)??0)+1)
    if(result!=='exact, not sent')console.log(scene,way,result)
  }
  await app.close();console.log([...said])
}
if(mode==='first'||mode==='phone'){
  if(state.stopped)throw Error('stopped before: '+state.stopped)
  if(mode==='phone'){
    const first=scored('first')
    if(guessable(first))throw Error('the scenes can be answered without the state')
  }
  const app=await testApp('TEST',undefined,right)
  try{await run(requests.filter(row=>row.set===(mode==='first'?'first':'test')),app.ask)}finally{await app.close()}
  console.log('complete')
}
if(mode==='read')for(const row of [...state.results].sort((a,b)=>code(a)<code(b)?-1:1)){
  const {ask,right,wrong}=trialScenes.find(scene=>scene.id===row.scene)!
  console.log('\n== '+code(row)+' '+row.scene+'\n> '+ask+'\nRIGHT: '+right+'\nWRONG: '+wrong+'\n'+row.text)
}
if(mode==='score')for(const set of ['first','test'] as const)if(state.results.some(row=>row.set===set)){
  const rows=scored(set)
  console.table(rows);console.log(set,set==='first'?{guessable:guessable(rows)}:trialVerdict(rows),state.sent,'requests',state.tokens,'tokens')
}
