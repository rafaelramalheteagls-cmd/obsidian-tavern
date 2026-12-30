// The experiment of docs/plans/BLIND_VERIFICATION.md, with invented scenes. Keep the files in dist/.
// Usage: node --import tsx scripts/blind-verification.mts prepare|simulate|rehearse|check|develop|test|score <results.json>
// `prepare` writes the 240 requests beside the results. `simulate` shows what the rules would say about invented readers. `rehearse` sends the requests through a real host on this computer to a provider that only repeats a word.
// `check` lets the app on the phone show each one and sends nothing. `develop` sends the 24 REAL requests for the form, `test` the 216 of the test. Both only with the owner's yes.
import {createHash} from 'node:crypto'
import {existsSync,mkdirSync,readFileSync,renameSync,writeFileSync} from 'node:fs'
import {dirname} from 'node:path'
import {fallback} from '../packages/core/src/index.ts'
import {blindRequests,blindVerdict,developmentScenes,fields,placed,pointless,readAnswer,readings,reservedScenes,scorePair,scoreStrategy,standing,type BlindRequest,type Reading,type Readings} from '../test/blind-verification.ts'
import {approvals,simulatedReaders} from '../test/blind-readers.ts'
import {hashOf} from '../test/leak-moments.ts'
import {rehearsalHost} from './rehearsal-host.mts'
import {testApp,type AppAnswer} from './test-app.mts'

type Result=AppAnswer&Omit<BlindRequest,'messages'>&{tries:number}
type State={sent:number;tokens:number;row:number;failures:number;stopped?:string;settings?:string;results:Result[]}
/** Fixed before any request. */
const limits={requests:270,tokens:280_000,ms:120_000,inARow:3,failures:24,readable:22},pause=3000
const route={host:'freeinference.org',model:'glm-5.3-flash'}
const [,,mode,given]=process.argv
if(!mode||!given||!['prepare','simulate','rehearse','check','develop','test','score'].includes(mode))throw Error('usage')
if(mode==='simulate'){
  for(const [name,make] of Object.entries(simulatedReaders)){const verdict=blindVerdict(make(1),{B:{tokens:700,ms:4000},C:{tokens:800,ms:4000}});console.log(name.padEnd(34),'A',verdict.A.wrong,'wrong of',verdict.A.shown,'| B',verdict.B.score.wrong,verdict.B.result,'| C',verdict.C.score.wrong,verdict.C.result)}
  console.table(approvals(1000));process.exit()
}
const beside=(name:string)=>given.replace(/\.json$/,'')+'.'+name+'.json',size=(row:BlindRequest)=>row.messages.reduce((sum,message)=>sum+fallback.message(message as never),0)
const nameOf=(row:Omit<BlindRequest,'messages'>)=>row.scene+' '+row.reading,scenes=new Map([...developmentScenes(),...reservedScenes()].map(scene=>[scene.id,scene]))
const file=mode==='rehearse'?beside('rehearsal'):given
const state:State=mode!=='rehearse'&&existsSync(file)?JSON.parse(readFileSync(file,'utf8')):{sent:0,tokens:0,row:0,failures:0,results:[]}
if(mode==='prepare'){
  if(state.results.length)throw Error('the experiment has begun, so its requests stay as they are')
  const rows=blindRequests()
  mkdirSync(dirname(given),{recursive:true});writeFileSync(beside('requests'),JSON.stringify(rows,null,1))
  for(const set of ['development','test'] as const)for(const reading of readings){const sizes=rows.filter(row=>row.set===set&&row.reading===reading).map(size);console.log(set,reading,sizes.length,'requests, about',sizes.reduce((a,b)=>a+b),'tokens in, the largest',Math.max(...sizes))}
  console.log('together',createHash('sha256').update(rows.map(row=>row.hash).join()).digest('hex').slice(0,16))
  process.exit()
}
const requests=JSON.parse(readFileSync(beside('requests'),'utf8')) as BlindRequest[],frozen=blindRequests()
if(requests.length!==240||requests.some((row,index)=>row.hash!==hashOf(row.messages as never)||row.hash!==frozen[index]!.hash))throw Error('these are not the prepared requests')
const save=()=>{writeFileSync(file+'.new',JSON.stringify(state,null,1));renameSync(file+'.new',file)}
const stop=(why:string):never=>{state.stopped=why;save();throw Error('STOPPED: '+why)}
const rowsOf=(set:BlindRequest['set']):Readings[]=>[...new Set(requests.filter(row=>row.set===set).map(row=>row.scene))].flatMap(id=>{
  const scene=scenes.get(id)!,mine=state.results.filter(row=>row.scene===id)
  return mine.length?[{scene,answers:Object.fromEntries(mine.map(row=>[row.reading,readAnswer(scene,row.text)]))}]:[]
})
async function run(rows:readonly BlindRequest[],ask:Awaited<ReturnType<typeof testApp>>['ask']){
  for(const row of rows){
    const {messages,...about}=row
    if(state.results.some(done=>nameOf(done)===nameOf(row)))continue
    // Once more when the provider failed. An answer that came, however bad, is never asked for again.
    for(let tries=1;tries<=2;tries++){
      if(state.sent>=limits.requests)stop(limits.requests+' requests')
      if(state.tokens+size(row)+2000>=limits.tokens)stop('no more tokens')
      const got=await ask(row.reading==='careful'?'careful':'plain',messages as never,()=>{state.sent++;save()}),text=got.finish==='length'?null:got.text,failed=!got.text&&got.finish!=='length'
      state.sent+=Math.max(0,(got.attempts??1)-1);state.tokens+=(got.usage?.reportedInput??size(row))+(got.usage?.reportedOutput??0)
      state.row=failed?state.row+1:0;if(failed)state.failures++
      if(!failed||tries===2)state.results.push({...about,...got,text,tries})
      save();console.log(state.sent,nameOf(row),got.status,got.finish??'',got.ms+' ms',state.tokens,'tokens')
      if(['authorization-required','credential-unavailable','quota','permission','rate-limit','destination','budget-exhausted'].includes(got.status))stop(got.status)
      if(mode!=='rehearse'&&got.model&&!got.model.toLowerCase().endsWith(route.model))stop('another model answered')
      if(state.settings&&state.settings!==got.settings)stop('the settings changed')
      state.settings=got.settings!;save()
      if(got.ms>limits.ms)stop('an answer took more than 2 minutes')
      if(state.row>=limits.inARow)stop(limits.inARow+' failures in a row')
      if(state.failures>=limits.failures)stop(limits.failures+' failures')
      if(mode!=='rehearse')await new Promise(done=>setTimeout(done,failed?pause*5:pause))
      if(!failed)break
    }
    if(mode==='test'&&pointless(rowsOf('test')))stop('neither strategy can be approved any more')
  }
}
const readable=()=>state.results.filter(row=>row.set==='development'&&readAnswer(scenes.get(row.scene)!,row.text)).length
if(mode==='rehearse'){
  const {app,sent,close}=await rehearsalHost('TEST blind')
  await run(requests,app.ask);await new Promise(done=>setTimeout(done,1500));await close()
  console.log(JSON.stringify(sent)===JSON.stringify(requests.map(row=>row.hash))?'exactly the 240 prepared requests left the host, and no other':'NOT THE PREPARED REQUESTS: '+sent.length)
  process.exit()
}
const onRoute=({base,model}:{base:string;model:string})=>{if(new URL(base).hostname!==route.host||model!==route.model)throw Error('this is not the connection of the experiment')}
if(mode==='check'){
  const app=await testApp('TEST',undefined,onRoute);let exact=0
  for(const row of requests)try{await app.ask(row.reading==='careful'?'careful':'plain',row.messages as never,()=>{throw Error('exact, not sent')})}catch(error){if((error as Error).message==='exact, not sent')exact++;else console.log(nameOf(row),(error as Error).message)}
  await app.close();console.log(exact,'of 240 are exact, none was sent')
}
if(mode==='develop'||mode==='test'){
  if(state.stopped)throw Error('stopped before: '+state.stopped)
  if(mode==='test'&&readable()<limits.readable)throw Error('only '+readable()+' of 24 development answers can be read, so the test does not start')
  const app=await testApp('TEST',undefined,onRoute)
  try{await run(requests.filter(row=>(row.set==='development')===(mode==='develop')),app.ask)}finally{await app.close()}
  console.log('complete',mode==='develop'?readable()+' of 24 can be read':'')
}
if(mode==='score'){
  const rows=rowsOf('test'),middle=(all:number[])=>[...all].sort((a,b)=>a-b)[all.length>>1]??0
  const cost=(reading:Reading)=>{const mine=state.results.filter(row=>row.set==='test'&&row.reading===reading);return {tokens:middle(mine.map(row=>(row.usage?.reportedInput??0)+(row.usage?.reportedOutput??0))),ms:middle(mine.map(row=>row.ms))}}
  console.table(rows.map(row=>({scene:row.scene.id,kind:row.scene.kind,key:row.scene.key.has!.join('/'),...Object.fromEntries(readings.map(reading=>[reading,row.answers[reading]?.has??'-'])),...Object.fromEntries((['A','B','C'] as const).map(way=>{const now=standing(row,way);return [way,now.status==='doubt'?now.why:now.value]}))})))
  for(const field of fields)console.log(field,Object.fromEntries((['A','B','C'] as const).map(way=>[way,scoreStrategy(rows,way,field)])),{B:scorePair(rows,'B',field),C:scorePair(rows,'C',field)})
  const complete=rows.length===72&&rows.every(row=>readings.every(reading=>reading in row.answers))
  console.dir({placed:Object.fromEntries(readings.map(reading=>[reading,placed(rows,reading)])),costs:{first:cost('first'),B:cost('blind'),C:cost('careful')},sent:state.sent,tokens:state.tokens,failures:state.failures,stopped:state.stopped,verdict:complete?blindVerdict(rows,{B:cost('blind'),C:cost('careful')}):'the test is not complete'},{depth:6})
}
