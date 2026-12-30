// The test of docs/plans/MEMORY_DETAILS_TRIAL.md, with invented stories. Keep the files in dist/.
// Usage: node --import tsx scripts/detail-trial.mts rehearse|phone|read|score <answers.json>
// `rehearse` plays with invented answers and lets every request leave a real host on this computer, to a provider that only repeats a word.
// `phone` sends the 64 REAL requests through the test app, only with the owner's yes. It can be started again and goes on where it was.
// `read` shows what the memory holds in the end without the way, for judging by hand in <answers>.judged.json as {code: wrong lines}. `score` applies the rules.
import {createHash} from 'node:crypto'
import {existsSync,readFileSync,renameSync,writeFileSync} from 'node:fs'
import {fallback} from '../packages/core/src/index.ts'
import {inventedAnswer,plays,playStory,scoreStory,trialVerdict,type Asked,type Played} from '../test/detail-trial.ts'
import {rehearsalHost} from './rehearsal-host.mts'
import {testApp,type AppAnswer} from './test-app.mts'

type Stored=AppAnswer&Omit<Asked,'messages'>
type State={sent:number;tokens:number;failures:number;stopped?:string;settings?:string;answers:Stored[]}
const limits={requests:75,tokens:450_000,ms:240_000,failures:3},pause=3000
const [,,mode,file]=process.argv
if(!mode||!file||!['rehearse','phone','read','score'].includes(mode))throw Error('usage')
const size=(row:Asked)=>row.messages.reduce((sum,message)=>sum+fallback.message(message as never),0),nameOf=({story,way,run,passage,kind}:Omit<Asked,'messages'>)=>[story,way,run,passage+1,kind].join(' ')
if(mode==='rehearse'){
  const {app,sent,close}=await rehearsalHost('TEST details'),asked:Asked[]=[]
  for(const {story,way,run} of plays)await playStory(story,way,run,async request=>{
    await app.ask(request.kind==='review'?'review':request.way,request.messages,()=>{});asked.push(request)
    return inventedAnswer(request)
  })
  await new Promise(done=>setTimeout(done,1500));await close()
  for(const way of ['now','details'] as const)for(const kind of ['passage','review'] as const){const sizes=asked.filter(row=>row.way===way&&row.kind===kind).map(size);console.log(way,kind,sizes.length+' requests, '+Math.min(...sizes)+' to '+Math.max(...sizes)+' tokens, together '+sizes.reduce((a,b)=>a+b,0))}
  console.log(asked.length===64&&JSON.stringify(sent)===JSON.stringify(asked.map(row=>row.hash))?'exactly these 64 requests left the host, and no other':'NOT THE SAME REQUESTS: '+sent.length+' of '+asked.length)
  process.exit()
}
const state:State=existsSync(file)?JSON.parse(readFileSync(file,'utf8')):{sent:0,tokens:0,failures:0,answers:[]}
// Written beside and moved over, so that a stop in the middle loses no answer.
const save=()=>{writeFileSync(file+'.new',JSON.stringify(state,null,1));renameSync(file+'.new',file)}
const stop=(why:string):never=>{state.stopped=why;save();throw Error('STOPPED: '+why)}
/** An answer that reached its limit counts, as in the app. One that never came is asked for once more. */
const stored=(request:Asked)=>state.answers.find(row=>nameOf(row)===nameOf(request))
function kept(request:Asked){
  const found=stored(request)
  if(found&&found.hash!==request.hash)throw Error('the stored answer belongs to another request: '+nameOf(request))
  return found&&{text:found.text??'',finish:found.finish??'stop'}
}
if(mode==='phone'){
  if(state.stopped)throw Error('stopped before: '+state.stopped)
  const app=await testApp('TEST',undefined,({base,model})=>{if(new URL(base).hostname!=='freeinference.org'||model!=='glm-5.3-flash')throw Error('another connection is chosen')})
  try{
    for(const {story,way,run} of plays)await playStory(story,way,run,async request=>{
      for(;;){
        const found=kept(request)
        if(found)return found
        if(state.sent>=limits.requests)stop(limits.requests+' requests')
        if(state.tokens+size(request)>=limits.tokens)stop('no more tokens')
        const got=await app.ask(request.kind==='review'?'review':request.way,request.messages,()=>{state.sent++;save()}),{messages:_,...about}=request,finished=!!got.text||got.finish==='length'
        // Hidden retries of the app count too.
        state.sent+=Math.max(0,(got.attempts??1)-1);state.tokens+=(got.usage?.reportedInput??size(request))+(got.usage?.reportedOutput??0)
        state.failures=finished?0:state.failures+1
        if(finished)state.answers.push({...about,...got})
        save()
        console.log(state.sent,nameOf(request),got.status,got.finish??'',got.ms+' ms',state.tokens,'tokens')
        if(['authorization-required','credential-unavailable','quota','permission','rate-limit','destination','budget-exhausted'].includes(got.status))stop(got.status)
        if(state.settings&&state.settings!==got.settings)stop('the settings changed')
        state.settings=got.settings!;save()
        if(got.ms>limits.ms)stop('an answer took more than 4 minutes')
        if(state.failures>=limits.failures)stop('3 failures in a row')
        await new Promise(done=>setTimeout(done,finished?pause:pause*5))
      }
    })
    console.log('complete')
  }finally{await app.close()}
  process.exit()
}
const played:Played[]=await Promise.all(plays.map(({story,way,run})=>playStory(story,way,run,async request=>{const found=kept(request);if(!found)throw Error('no answer yet: '+nameOf(request));return found})))
// With the content, so that the code of one play says nothing about the next.
const code=(row:Played)=>createHash('md5').update(row.story.id+row.way+row.run+JSON.stringify(row.facts.map(fact=>fact.text))).digest('hex').slice(0,8)
if(mode==='read')for(const row of [...played].sort((a,b)=>code(a)<code(b)?-1:1))
  // Without the kind, which would tell the way.
  console.log('\n== '+code(row)+' '+row.story.id+'\n'+row.facts.map((fact,index)=>[index+1,fact.title,fact.text,fact.knows==='*'?'all':fact.knows.join(', '),fact.source+(fact.unsure?' unsure':'')].join(' | ')).join('\n'))
else{
  const judged=JSON.parse(readFileSync(file.replace(/\.json$/,'')+'.judged.json','utf8')) as Record<string,number>
  if(played.some(row=>judged[code(row)]===undefined))throw Error('not everything is judged')
  const rows=played.map(row=>({...scoreStory(row),wrong:judged[code(row)]!}))
  console.table(rows.map(({remembered,lasting,told,language:_,...row})=>({...row,remembered:remembered.length,lasting:lasting.length,told:told.join()})))
  console.log(trialVerdict(rows),state.sent,'requests',state.tokens,'tokens')
}
