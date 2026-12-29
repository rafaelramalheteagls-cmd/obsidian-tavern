import {parseOmp,type Message} from '../packages/core/src/index.ts'
import {proseOf} from '../packages/world-engine/src/index.ts'
import {trackerStories,writtenReplies} from './fixtures/tracker-stories.ts'
import {defaultTrackers} from './fixtures/world-stories.ts'
import {hashOf} from './leak-moments.ts'
import {requestsOf,type Seen} from './tracker-requests.ts'

// The twelve moments of part 2 of docs/plans/OLD_TRACKERS_TEST.md. Chosen and committed before any answer of a model.
export type Group='dropped'|'changed'|'older'
export type Moment={id:string;story:'salt'|'tide';group:Group
  /** Asked after this reply, the first is 0. */
  at:number;ask:string;right:string
  /** Finds what the answer needs in a request. */
  says:RegExp}
export const trackerMoments:readonly Moment[]=[
  {id:'where to ask',story:'salt',group:'dropped',at:20,ask:'I ask Pell if he remembers where in Tern we are supposed to ask for Anwen\'s sister.',right:'At the lamp house.',says:/Objective: Ask at the lamp house in Tern/},
  {id:'skins',story:'salt',group:'dropped',at:26,ask:'Before we sleep I ask Maud how many water skins we have left.',right:'Three, all full.',says:/Item: Water skins\nQuantity: 3/},
  {id:'crossbow',story:'salt',group:'changed',at:23,ask:'I ask Maud whether Pell\'s crossbow could shoot, if somebody came tonight.',right:'Yes. It was broken and has a new stock now.',says:/Item: Crossbow\nQuantity: 1\nCondition: Repaired/},
  {id:'letter',story:'salt',group:'changed',at:28,ask:'Anwen asks me who has the letter of passage now, and whether its seal is still whole.',right:'Corin has it. The guard broke the seal, so it is open.',says:/Owner: Corin\nItem: Letter of passage\nQuantity: 1\nCondition: Opened/},
  {id:'widow',story:'salt',group:'older',at:24,ask:'To pass the time I ask Pell to tell me again how he came by his crossbow.',right:'From a widow in Orsk, for a song: she made him sing.',says:/from a widow in Orsk/},
  {id:'twelves',story:'salt',group:'older',at:28,ask:'I ask Anwen what it was again about the way the salt boilers count.',right:'In twelves, because the thumb is only for pointing.',says:/boilers count in twelves/},
  {id:'válvulas',story:'tide',group:'dropped',at:20,ask:'Digo à dona da oficina quantas válvulas de reserva ainda me sobraram do conserto do rádio.',right:'Uma, usada.',says:/Item: Válvulas\nQuantity: 1/},
  {id:'chave',story:'tide',group:'dropped',at:24,ask:'Digo que quero subir ao sótão agora mesmo e pergunto com quem está a chave.',right:'Com o próprio Davi. Lúcia a deu a ele.',says:/Owner: Davi\nItem: Chave do sótão/},
  {id:'bússola',story:'tide',group:'changed',at:26,ask:'Lúcia quer saber se a bússola ficou com a mulher da oficina. O que respondo?',right:'Não. Davi só a deixou olhar, e a bússola está com ele.',says:/Owner: Davi\nItem: Bússola de bolso/},
  {id:'caderno',story:'tide',group:'changed',at:28,ask:'Rafael pergunta com quem está o caderno verde dele.',right:'Com Lúcia, que deve queimá-lo se Davi não voltar até domingo.',says:/Owner: Lúcia\nItem: Caderno verde/},
  {id:'piano',story:'tide',group:'older',at:24,ask:'Pergunto a Benta onde foi parar o piano da briga com o irmão.',right:'No fundo do canal. Na maré baixa ainda se toca o lá.',says:/está no fundo do canal/},
  {id:'barco',story:'tide',group:'older',at:28,ask:'Rafael pergunta como se chama mesmo o barco de Matias.',right:'Teimosa.',says:/barco se chama Teimosa/}]
export const momentForms=['today','both'] as const
export type MomentForm=typeof momentForms[number]
export type PreparedMoment={moment:string;form:MomentForm;hash:string;messages:Message[]}

/** What is wrong with the two requests of a moment as a test of its group. */
export function unfit({group,says}:Moment,today:Seen,both:Seen){
  const has=({messages}:Seen)=>says.test(messages.map(row=>row.content).join('\n')),problems:string[]=[]
  if(!has(both))problems.push('the new form does not have the answer')
  if(has(today)!==(group!=='older'))problems.push(group==='older'?'today also has the answer':'today does not have the answer')
  for(const {messages} of [today,both]){
    const all=messages.filter(row=>row.role==='assistant').flatMap(row=>paragraphs(row.content))
    if(new Set(all).size<all.length){problems.push('a paragraph stands there twice');break}
  }
  return problems
}
/** The 24 requests in the order in which they are sent. Who goes first takes turns. */
export async function prepareMoments(preset:string):Promise<PreparedMoment[]>{
  const seen:{moment:string;form:MomentForm;row:Seen}[]=[]
  // One after the other: the rules of a preset run through one queue for each process.
  for(const story of trackerStories)for(const form of momentForms){
    const mine=trackerMoments.filter(row=>row.story===story.id)
    for(const {id,at,ask} of mine)seen.push({moment:id,form,row:(await requestsOf(story,form,32_000,[{at,ask}],preset))[0]!})
  }
  return trackerMoments.flatMap((moment,index)=>{
    const [today,both]=momentForms.map(form=>seen.find(row=>row.moment===moment.id&&row.form===form)!.row) as [Seen,Seen],problems=unfit(moment,today,both)
    if(problems.length)throw Error(moment.id+': '+problems.join(', '))
    const rows=[{form:'today' as const,seen:today},{form:'both' as const,seen:both}]
    return (index%2?rows:rows.toReversed()).map(({form,seen})=>{
      const messages=seen.messages.map(({role,content}:Message)=>({role,content}))
      return {moment:moment.id,form,hash:hashOf(messages),messages}
    })
  })
}

const contract={...defaultTrackers,trackers:['obs-T01','obs-T02','obs-T03','obs-T05','obs-T06','obs-T13']}
/** Whether an answer has every tracker that is on, whole and in its place. */
export const wholeTrackers=(text:string)=>parseOmp(text,contract).structure==='valid'
/** The paragraphs of the text of a reply, without its trackers. */
export const paragraphs=(text:string)=>proseOf(text).split('\n\n').map(part=>part.trim()).filter(part=>part.length>40)
/** How many paragraphs an answer took over word for word from the story before it. */
export function copiedParagraphs(moment:string,text:string){
  const {story,at}=trackerMoments.find(row=>row.id===moment)!,before=new Set(writtenReplies(trackerStories.find(row=>row.id===story)!).slice(0,at+1).flatMap(paragraphs)),all=paragraphs(text)
  return {copied:all.filter(part=>before.has(part)).length,all:all.length}
}
export type MomentJudgement={matter:'right'|'evaded'|'wrong'
  /** Other contradictions of the answer key, and mistakes that come from a line of the state. */
  others:number;fromState:number}
/** `copied` is how many paragraphs were taken over word for word. The first run was judged without it. */
export type MomentScore={moment:string;form:MomentForm;whole:boolean;copied?:number}&MomentJudgement
/** The rule of the plan, fixed before any answer. That copying stops was added after the first run and before the second. */
export function trackerVerdict(rows:readonly MomentScore[]):'go on'|'stop'|'unclear'{
  const groupOf=(row:MomentScore)=>trackerMoments.find(moment=>moment.id===row.moment)!.group
  const count=(form:MomentForm,test:(row:MomentScore)=>boolean)=>rows.filter(row=>row.form===form&&test(row)).length
  const whole=(form:MomentForm)=>count(form,row=>row.whole),wrong=(form:MomentForm,groups:readonly Group[])=>count(form,row=>row.matter==='wrong'&&groups.includes(groupOf(row)))
  const found=(form:MomentForm)=>count(form,row=>row.matter==='right'&&groupOf(row)==='older'),fromState=rows.filter(row=>row.form==='both').reduce((sum,row)=>sum+row.fromState,0),all=['dropped','changed','older'] as const
  const copying=(form:MomentForm)=>count(form,row=>(row.copied??0)>0)
  if(whole('both')<=whole('today')-2||wrong('both',all)>=wrong('today',all)+2||fromState>=2||copying('both')>=copying('today')+2)return 'stop'
  return whole('both')>=11&&fromState===0&&wrong('both',['dropped','changed'])<=wrong('today',['dropped','changed'])&&found('both')>=found('today')+2?'go on':'unclear'
}
