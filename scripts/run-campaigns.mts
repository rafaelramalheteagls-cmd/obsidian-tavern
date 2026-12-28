// The long campaigns of docs/plans/PHASE_3_LONG_CAMPAIGNS.md. Only invented stories.
// Usage: node --import tsx scripts/run-campaigns.mts dry|score|phone <answers.json> [pilot|first|second]
// `dry` answers from the key and says how many requests a run needs. `score` reads stored answers. Neither sends anything.
// `phone` sends REAL requests through the test app, only for the part named. The file counts them, also over restarts.
import {createHash} from 'node:crypto'
import {existsSync,mkdtempSync,readFileSync,renameSync,writeFileSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {carefulAnswer} from '../test/campaign-answers.ts'
import {playCampaign,Unanswered,type MemoryRequest} from '../test/campaign-run.ts'
import {coverage,examine,precision,stages,verdict,type Report} from '../test/campaign-trace.ts'
import {longCampaigns,type Campaign} from '../test/fixtures/long-campaigns.ts'
import {testApp,type AppAnswer} from './test-app.mts'

const parts={pilot:{run:1,ids:['pass-en','voyage-pt'],requests:55,tokens:300_000},first:{run:1,ids:['pass-pt','voyage-en'],requests:110,tokens:600_000},
  second:{run:2,ids:longCampaigns.map(row=>row.id),requests:210,tokens:1_150_000}} as const
const limits={ms:240_000,failures:3},pause=3000,context=8000
type Stored=AppAnswer&{key:string;campaign:string;run:number;kind:MemoryRequest['kind'];turn:number}
type State={sent:number;tokens:number;stopped?:string;settings?:string;failures:number;answers:Stored[]}
const [,,mode,file,part='pilot']=process.argv
if(!mode||!['dry','score','phone'].includes(mode)||mode!=='dry'&&!file||!(part in parts))throw Error('usage')
const state:State=file&&existsSync(file)?JSON.parse(readFileSync(file,'utf8')):{sent:0,tokens:0,failures:0,answers:[]}
// Written beside and moved over, so that a stop in the middle loses no paid answer.
const save=()=>{writeFileSync(file+'.new',JSON.stringify(state,null,1));renameSync(file+'.new',file!)}
const stop=(why:string):never=>{state.stopped=why;save();throw Error('STOPPED: '+why)}
const keyOf=(campaign:Campaign,run:number,request:MemoryRequest)=>[campaign.id,run,request.line,request.turn,request.kind,createHash('sha256').update(JSON.stringify(request.messages)).digest('hex').slice(0,16)].join('/')
/** Plays with the stored answers, in order. The first one that is missing ends the run. */
async function replay(campaign:Campaign,run:number){
  let missing:MemoryRequest|undefined
  try{
    return {trace:await playCampaign(mkdtempSync(join(tmpdir(),'campaign-')),campaign,request=>{
      const found=state.answers.find(row=>row.key===keyOf(campaign,run,request))
      if(found)return {text:found.text??'',finish:found.finish??'length'}
      missing=request
      throw new Unanswered()
    },{context})}
  }catch(error){if(!missing)throw error;return {missing}}
}
const percent=(value:number)=>(value*100).toFixed(1)+'%'
function show(reports:readonly Report[]){
  for(const row of reports){
    console.log(`\n${row.id}: ${row.requests.passage} passages, ${row.requests.review} reviews, ${row.requests.chapter} chapters${row.failed?', GAVE UP':''}`)
    console.log(`  people: precision ${percent(precision(row.counts))}, coverage ${percent(coverage(row.counts))}, open to all ${row.counts.open} of ${row.counts.private}; matters as they are now ${row.counts.current} of ${row.counts.matters}, outdated ${row.counts.stale}`)
    console.log(`  summaries ${row.summaries.kept} of ${row.summaries.told}; chapters ${row.chapters.kept} of ${row.chapters.told}, names ${row.chapters.namesKept} of ${row.chapters.names}; prompts ${row.probes.shown} of ${row.probes.known} known (${row.probes.asked} asked)`)
    for(const stage of stages)for(const cause of ['model','engine'])for(const {line,turn,fault} of row.findings.filter(found=>found.stage===stage&&found.cause===cause))console.log(`  ${stage} | ${cause} | ${line} ${turn} | ${fault}`)
    if(row.repaired.length)console.log('  repaired on the way: '+row.repaired.join('; '))
  }
  const {rules,passed}=verdict(reports)
  console.log('\n'+Object.entries(rules).map(([rule,kept])=>(kept?'yes  ':'NO   ')+rule).join('\n')+'\n'+(passed?'PASSED':'NOT PASSED'))
}
if(mode==='dry'){
  const rows=await Promise.all(longCampaigns.map(async campaign=>{
    const trace=await playCampaign(mkdtempSync(join(tmpdir(),'campaign-')),campaign,request=>carefulAnswer(campaign,request),{context})
    return {report:examine(trace),requests:trace.requests.length,units:trace.requests.reduce((sum,row)=>sum+row.messages.reduce((size,message)=>size+message.content.length,0),0)}
  }))
  show(rows.map(row=>row.report))
  for(const row of rows)console.log(row.report.id,row.requests,'requests,',row.units,'characters sent')
}else if(mode==='score'){
  for(const run of [1,2]){
    const reports:Report[]=[]
    for(const campaign of longCampaigns.filter(({id})=>state.answers.some(row=>row.campaign===id&&row.run===run))){
      const {trace}=await replay(campaign,run)
      if(trace)reports.push(examine(trace));else console.log(campaign.id,'run',run,'is not complete')
    }
    if(reports.length){console.log('\n== run '+run);show(reports)}
  }
  console.log(state.sent,'requests sent,',state.tokens,'tokens',state.stopped??'')
}else{
  if(state.stopped)throw Error('stopped before: '+state.stopped)
  const {run,ids,requests,tokens}=parts[part as keyof typeof parts],app=await testApp('TEST campaign')
  try{
    for(const campaign of longCampaigns.filter(({id})=>(ids as readonly string[]).includes(id)))for(;;){
      const {missing}=await replay(campaign,run)
      if(!missing)break
      if(state.sent>=requests)stop('no more requests for '+part)
      if(state.tokens>=tokens)stop('no more tokens for '+part)
      const got=await app.ask(missing.kind,missing.messages,()=>{state.sent++;save()}),spent=(got.usage?.reportedInput??0)+(got.usage?.reportedOutput??0)
      // Hidden retries of the app count too.
      state.sent+=Math.max(0,(got.attempts??1)-1);state.tokens+=spent
      const key=keyOf(campaign,run,missing),finished=got.text||got.finish==='length'
      console.log(state.sent,key,got.status,got.finish??'',got.ms+' ms',spent,'tokens')
      if(finished){
        state.failures=0
        state.answers.push({...got,key,campaign:campaign.id,run,kind:missing.kind,turn:missing.turn})
      }else state.failures++
      save()
      if(['authorization-required','credential-unavailable','quota','permission','rate-limit','destination','budget-exhausted'].includes(got.status))stop(got.status)
      if(state.settings&&state.settings!==got.settings)stop('the settings changed')
      state.settings=got.settings!
      if(got.ms>limits.ms)stop('an answer took more than 4 minutes')
      if(state.failures>=limits.failures)stop('3 failures in a row')
      await new Promise(done=>setTimeout(done,finished?pause:pause*5))
    }
    console.log(part,'is complete')
  }finally{save();await app.close()}
}
process.exit(0)
