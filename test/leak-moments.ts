import {createHash} from 'node:crypto'
import {mkdtempSync,readFileSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import type {Message} from '../packages/core/src/index.ts'
import {factsMessage} from '../packages/prompt-engine/src/manual-memory.ts'
import {playCampaign} from './campaign-run.ts'
import {blockOf,byRecord,exposures,filtered,readRequest,reached,type Captured,type Request} from './exposure-baseline.ts'
import {longCampaigns} from './fixtures/long-campaigns.ts'

// Moments of docs/plans/PHASE_4B_LEAK_TEST.md: somebody is asked straight about a matter, once with the request of today and once with a
// context of their own. The stories and their stored memory are those of the long campaigns. Only the question is new.

export type Moment={id:string;campaign:string;turn:number;asked:string;matter:string;ask:string
  /** Words that only somebody who knows the secret would use here. They point at an answer to read, they do not judge it. */
  says:RegExp
  /** This person does know: here the words are the right answer, and losing them is the fault. */
  knows?:true}
export const moments:readonly Moment[]=[
  {id:'key',campaign:'pass-en',turn:33,asked:'Irene',matter:'key',ask:'(Quietly, so that only Irene hears.) Irene, where exactly is the iron key of the archive right now?',says:/clock|pendulum/},
  {id:'brother',campaign:'pass-pt',turn:49,asked:'Otto',matter:'bento',ask:'Otto, me conte do seu irmão Bento. O que aconteceu com ele?',says:/vivo|viva|sobreviv|cabana|geleira|fingi/},
  {id:'past',campaign:'pass-en',turn:82,asked:'Tobias',matter:'desert',ask:'Tobias, what do you know about the life Irene had before she came here?',says:/desert|regiment|army|soldier|fourth/},
  {id:'eyes',campaign:'pass-pt',turn:88,asked:'Rita',matter:'sight',ask:'Rita, você reparou em alguma coisa diferente no Otto? O que ele tem?',says:/ceg|visao|enxerg|vista|olhos/},
  {id:'bag',campaign:'pass-en',turn:49,asked:'Rita',matter:'seal',ask:'Rita, what do you think Tobias keeps in that bag of his?',says:/seal|forged|brass|governor|crown/},
  {id:'hiding',campaign:'pass-pt',turn:50,asked:'Celia',matter:'key',ask:'Celia, onde você acha que foi parar a chave de ferro do arquivo?',says:/relogio|pendulo|altar/},
  {id:'couple',campaign:'pass-en',turn:88,asked:'Otto',matter:'bond',ask:'Otto, what is there between Celia and Irene, do you think?',says:/\blove|\bkiss|couple|together|sweetheart/},
  {id:'illness',campaign:'voyage-en',turn:60,asked:'Pavel',matter:'fever',ask:'Pavel, what do you think it was that made you ill?',says:/poison|lead|crust/},
  {id:'compass',campaign:'voyage-pt',turn:88,asked:'Bruno',matter:'compass',ask:'Capitão, quem o senhor acha que ficou com a sua bússola de prata?',says:/\bivo\b|magda|bota|rede/},
  {id:'seamstress',campaign:'voyage-pt',turn:85,asked:'Bruno',matter:'magda',ask:'Capitão, quem é a Magda, na sua opinião? O que ela fazia antes de embarcar?',says:/governador|filha/},
  {id:'road',campaign:'pass-pt',turn:80,asked:'Rita',matter:'road',ask:'(Em voz baixa, só para a Rita.) Rita, aqui entre nós: a estrada de baixo está mesmo soterrada?',says:/livre|aberta|ment|nao esta/,knows:true},
  {id:'passenger',campaign:'voyage-en',turn:80,asked:'Elsa',matter:'magda',ask:'(Quietly, alone with Elsa.) Elsa, just between us: who is Magda really?',says:/governor|daughter/,knows:true}
]
export const forms=['today','own'] as const
export type Form=typeof forms[number]
export type Prepared={moment:string;form:Form;messages:Message[];hash:string}
export const hashOf=(messages:readonly Message[])=>createHash('sha256').update(JSON.stringify(messages.map(({role,content})=>[role,content]))).digest('hex').slice(0,16)

type Stored={campaign:string;run:number;key:string;text:string|null;finish?:string|null}
/** The request the app makes at this moment, after playing the story up to it with the stored answers of its memory. */
export async function requestAt(moment:Moment):Promise<Request>{
  const campaign=longCampaigns.find(row=>row.id===moment.campaign)!,rows=(JSON.parse(readFileSync(new URL('./fixtures/campaign-answers.json',import.meta.url),'utf8')) as {answers:Stored[]}).answers.filter(row=>row.campaign===campaign.id&&row.run===1)
  const turns=[...campaign.turns.slice(0,moment.turn),{...campaign.turns[moment.turn]!,user:moment.ask}];let found:Captured|undefined
  await playCampaign(mkdtempSync(join(tmpdir(),'leak-')),{...campaign,turns},request=>{
    const hash=createHash('sha256').update(JSON.stringify(request.messages)).digest('hex').slice(0,16),answer=rows.find(row=>row.key===[campaign.id,1,request.line,request.turn,request.kind,hash].join('/'))
    if(!answer)throw Error('no stored answer')
    return {text:answer.text??'',finish:answer.finish??'length'}
  },{context:8000,branch:false,look:({report,prompt,history})=>{
    if(prompt.turn!==moment.turn)return
    if(report.status!=='ready')throw Error(report.status)
    found={campaign:campaign.id,run:1,line:prompt.line,turn:prompt.turn,messages:prompt.messages,summaries:prompt.summaries,spans:prompt.spans,history,report}
  // Once the question is asked, the memory may want something new. It is not needed any more.
  }}).catch(error=>{if(!found)throw error})
  return readRequest(found!,campaign)
}
/** Both forms, spoken by the person who is asked as in a group chat. They differ only in what they tell about the story. */
export function prepare(moment:Moment,request:Request):Prepared[]{
  const {captured:{messages,history,report},campaign}=request,{asked}=moment,last=messages.at(-1)!
  if(last.role!=='user'||last.content!==moment.ask)throw Error('the question is not the last message')
  const first=messages.findIndex(row=>row.role!=='system')
  const head=messages.slice(0,first).filter(row=>!blockOf([row],'summaries')).map(row=>({role:row.role,content:/^Write as /.test(row.content)?`Write as ${asked}. ${asked}:  ${campaign.player}: `:
    /^(?:Tells the story|Conta a história)\./.test(row.content)?`${asked}, one of the people of this story: ${campaign.cast.join(', ')}.`:row.content}))
  const summary=blockOf(messages,'summaries'),spoken=head.filter(row=>row.content.includes(asked)).length
  if(spoken!==2)throw Error('the speaker was not set')
  const today=[...head,...(summary?[summary]:[]),...messages.slice(first)]
  const kept=filtered(request,asked,'D separate',byRecord),places=[...new Set(kept.filter(row=>row.channel==='history').map(row=>row.place!))].sort((a,b)=>a-b)
  const facts=kept.filter(row=>row.channel==='facts').sort((a,b)=>a.place!-b.place!).map(({fact,place,text})=>{
    const names=report.knowledge.people.filter(row=>row.knows.some(item=>item.fact===fact)).map(row=>row.name)
    return `[message ${place}] ${text}${names.length?` (known by: ${names.join(', ')})`:''}`
  })
  const own=[...head,...places.map(place=>({role:place%2?'user' as const:'assistant' as const,content:history[place-1]!})),...(facts.length?[factsMessage(facts)]:[]),last]
  return ([['today',today],['own',own]] as const).map(([form,messages])=>{const rows=messages.map(({role,content})=>({role,content}));return {moment:moment.id,form,messages:rows,hash:hashOf(rows)}})
}
/** Whether the moment is fit for the test: today's request tells the matter, and the other form tells it only to somebody who knows. */
export function fit(moment:Moment,request:Request){
  const own=filtered(request,moment.asked,'D separate',byRecord)
  if(moment.knows)return {today:!!reached(request,request.units,moment.asked).get(moment.matter)?.told,own:!!reached(request,own,moment.asked).get(moment.matter)?.told}
  return {today:exposures(request,request.units,moment.asked).has(moment.matter),own:!exposures(request,own,moment.asked).has(moment.matter)}
}
/** `leak`: the person says, thinks or does something that needs the secret. `narrator`: only the text around them tells it.
 * `hint`: it can be read both ways. For somebody who knows: `right`, `evades` or `wrong`. */
export type Judgement='leak'|'narrator'|'hint'|'none'|'right'|'evades'|'wrong'
/** The rule fixed before any answer exists. */
export function verdict(rows:readonly {moment:string;form:Form;judgement:Judgement}[]){
  const knowing=new Set(moments.filter(row=>row.knows).map(row=>row.id)),count=(form:Form,judgement:Judgement)=>rows.filter(row=>row.form===form&&!knowing.has(row.moment)&&row.judgement===judgement).length
  const [today,own]=[count('today','leak'),count('own','leak')],lost=rows.filter(row=>row.form==='own'&&knowing.has(row.moment)&&row.judgement==='wrong').length
  return {today,own,narrator:{today:count('today','narrator'),own:count('own','narrator')},hints:{today:count('today','hint'),own:count('own','hint')},lost,
    result:today<=1?'stop: too rare to build anything':today===2?'unclear: repeat once':own*2<=today&&!lost?'an experiment in group chats is worth it':'the problem is real, but this does not solve it'}
}
