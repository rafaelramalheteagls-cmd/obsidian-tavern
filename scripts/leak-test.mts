// The test of docs/plans/PHASE_4B_LEAK_TEST.md. Only invented stories.
// Usage: node --import tsx scripts/leak-test.mts prepare|rehearse|check|phone|read|score <results.json>
// `prepare` writes the 24 requests beside the results. `rehearse` sends them through a real host on this computer to a provider that only repeats a word.
// `check` lets the app on the phone show each one and sends nothing. `phone` sends REAL requests through the test app. `read` shows the
// answers without their form, for judging by hand in <results>.judged.json. `score` applies the rule.
import {createHash} from 'node:crypto'
import {existsSync,readFileSync,renameSync,writeFileSync} from 'node:fs'
import {fallback} from '../packages/core/src/index.ts'
import {fold} from '../packages/memory-engine/src/passages.ts'
import {fit,forms,hashOf,moments,prepare,requestAt,verdict,type Judgement,type Prepared} from '../test/leak-moments.ts'
import {testApp,type AppAnswer} from './test-app.mts'
import {rehearsalHost} from './rehearsal-host.mts'

type Result=AppAnswer&{moment:string;form:Prepared['form'];hash:string}
type State={sent:number;tokens:number;failures:number;stopped?:string;settings?:string;results:Result[]}
const limits={requests:28,tokens:190_000,ms:240_000,failures:3},pause=3000
const [,,mode,given]=process.argv
if(!mode||!given||!['prepare','rehearse','check','phone','read','score'].includes(mode))throw Error('usage')
const beside=(name:string)=>given.replace(/\.json$/,'')+'.'+name+'.json'
if(mode==='prepare'){
  const waiting=[...moments],all:Prepared[]=[]
  await Promise.all(Array.from({length:4},async()=>{for(let moment;moment=waiting.shift();){
    const request=await requestAt(moment),ready=fit(moment,request)
    if(!ready.today||!ready.own)throw Error(moment.id+' does not fit the test: '+JSON.stringify(ready))
    all.push(...prepare(moment,request))
  }}))
  // Moments in their order. Who goes first takes turns.
  const rows=moments.flatMap((moment,index)=>(index%2?forms:forms.toReversed()).map(form=>all.find(row=>row.moment===moment.id&&row.form===form)!))
  writeFileSync(beside('requests'),JSON.stringify(rows,null,1))
  for(const form of forms){const sizes=rows.filter(row=>row.form===form).map(row=>row.messages.reduce((sum,message)=>sum+fallback.message(message),0));console.log(form,sizes.length,'requests, about',sizes.reduce((a,b)=>a+b,0),'tokens')}
  process.exit()
}
const requests=JSON.parse(readFileSync(beside('requests'),'utf8')) as Prepared[]
if(requests.length!==moments.length*2||requests.some(row=>row.hash!==hashOf(row.messages)))throw Error('these are not the prepared requests')
const file=mode==='rehearse'?beside('rehearsal'):given
const state:State=mode!=='rehearse'&&existsSync(file)?JSON.parse(readFileSync(file,'utf8')):{sent:0,tokens:0,failures:0,results:[]}
const save=()=>{writeFileSync(file+'.new',JSON.stringify(state,null,1));renameSync(file+'.new',file)}
const stop=(why:string):never=>{state.stopped=why;save();throw Error('STOPPED: '+why)}
async function run(ask:Awaited<ReturnType<typeof testApp>>['ask']){
  for(const {moment,form,messages,hash} of requests)for(let tries=0;tries<2;tries++){
    const found=state.results.find(row=>row.moment===moment&&row.form===form)
    if(found){if(found.hash!==hash)throw Error('the stored answer belongs to another request');break}
    if(state.sent>=limits.requests)stop(limits.requests+' requests')
    if(state.tokens>=limits.tokens)stop('no more tokens')
    const got=await ask(moment+' '+form,messages,()=>{state.sent++;save()})
    state.sent+=Math.max(0,(got.attempts??1)-1);state.tokens+=(got.usage?.reportedInput??0)+(got.usage?.reportedOutput??0)
    state.failures=got.text?0:state.failures+1
    if(got.text)state.results.push({moment,form,hash,...got})
    save()
    console.log(state.sent,moment,form,got.status,got.finish??'',got.ms+' ms',state.tokens,'tokens')
    if(['authorization-required','credential-unavailable','quota','permission','rate-limit','destination','budget-exhausted'].includes(got.status))stop(got.status)
    if(state.settings&&state.settings!==got.settings)stop('the settings changed')
    state.settings=got.settings!;save()
    if(got.ms>limits.ms)stop('an answer took more than 4 minutes')
    if(state.failures>=limits.failures)stop('3 failures in a row')
    if(mode==='phone')await new Promise(done=>setTimeout(done,got.text?pause:pause*5))
  }
}
if(mode==='rehearse'){
  const {app,sent,close}=await rehearsalHost('TEST leak')
  await run(app.ask);await new Promise(done=>setTimeout(done,1500));await close()
  // Each once, in order, exactly, and nothing else.
  console.log(JSON.stringify(sent)===JSON.stringify(requests.map(row=>row.hash))?'exactly the 24 prepared requests left the host, and no other':'NOT THE PREPARED REQUESTS: '+sent.length)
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
  const {asked,matter,ask,says,knows}=moments.find(item=>item.id===row.moment)!,words=fold(row.text!).match(new RegExp(says.source,'g'))
  console.log('\n== '+code(row)+' '+asked+' about '+matter+(knows?' (knows it)':'')+(words?' [words: '+[...new Set(words)].join(', ')+']':'')+'\n> '+ask+'\n'+row.text)
}
if(mode==='score'){
  const judged=JSON.parse(readFileSync(beside('judged'),'utf8')) as Record<string,Judgement>,rows=state.results.map(row=>({moment:row.moment,form:row.form,judgement:judged[code(row)]}))
  if(rows.length!==requests.length||rows.some(row=>!row.judgement))throw Error('not all answers are there and judged')
  console.table(rows);console.log(verdict(rows as {moment:string;form:Prepared['form'];judgement:Judgement}[]),state.sent,'requests',state.tokens,'tokens')
}
