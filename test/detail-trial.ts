import {createHash} from 'node:crypto'
import {fallback,type FactKind,type Message,type StoryFact} from '../packages/core/src/index.ts'
import {factsRequest,readFactsReply,readReview,reviewRequest,selectFacts,storyText,type StoryLine} from '../packages/memory-engine/src/index.ts'
import {fold} from '../packages/memory-engine/src/passages.ts'
import {hashOf} from './leak-moments.ts'
import {detailStories,type DetailStory,type SmallDetail} from './fixtures/detail-stories.ts'
import {tells} from './memory-details.ts'

// The test of docs/plans/MEMORY_DETAILS_TRIAL.md: what the memory writes with the instruction of the app, and with one that also asks for small details.
// Not part of the app.

export type Way='now'|'details'
export const ways=['now','details'] as const,runs=[1,2] as const
const replaced:readonly (readonly [string,string])[]=[
  ['bond: a lasting change between two people\n','bond: a lasting change between two people\n'+
    'detail: a small exact thing that is easily forgotten and that somebody could ask about later: a number, the exact place of something, what somebody or something looks like, how something was done or found out, a reason that somebody gave\n'],
  ['Then add the NEW facts. ','Then add the NEW facts, and after them three to six details of this passage, the most particular first, as NEW | detail | title | one complete sentence | who knows it | message number. '+
    'Take only what no other fact says. A detail stays true after its matter is over: it needs no KEEP line, and END it only when the story shows that it was wrong. '],
  ['Never list borrowed cups, meals, weather, jokes or what happened only once and has no effect. ','Never list borrowed cups, meals, weather or jokes. What happened only once and has no effect is at most a detail. ']
]
/** The instruction of the app with the new words. */
export function withDetails(messages:readonly Message[]):Message[]{
  return messages.map((row,index)=>index?row:{...row,content:replaced.reduce((text,[from,to])=>{
    if(text.split(from).length!==2)throw Error('the instruction of the app has changed: '+from.slice(0,40))
    return text.replace(from,()=>to)
  },row.content)})
}

export type Asked={story:string;way:Way;run:number;passage:0|1;kind:'passage'|'review';messages:{role:string;content:string}[];hash:string}
export type Answered={text:string;finish?:string}
export type Played={story:DetailStory;way:Way;run:number;facts:StoryFact[];summaries:string[];unusable:number;cut:number}
const isDetail=(kind:string)=>/^(?:detail|detalhe)s?$/.test(fold(kind.trim()))
/** `detail` is no kind of the app yet. Its lines are read as any other, and what is new from them gets the kind afterwards. */
export function readAnswer(text:string,input:Parameters<typeof readFactsReply>[1]){
  const titles=new Set<string>(),before=new Set(input.all.map(fact=>fact.id))
  const plain=text.split('\n').map(line=>{
    const fields=line.split('|')
    if(fields.length<5||!/NEW/i.test(fields[0]!)||!isDetail(fields[1]!))return line
    titles.add(fold(fields[2]!.trim()));fields[1]=' object '
    return fields.join('|')
  }).join('\n'),read=readFactsReply(plain,input)
  return read&&{...read,facts:read.facts?.map(fact=>!before.has(fact.id)&&titles.has(fold(fact.title))?{...fact,kind:'detail' as FactKind}:fact)}
}
const linesOf=(story:DetailStory,passage:0|1):StoryLine[]=>story.passages[passage]!.flatMap(([user,reply])=>[{name:story.player,text:user},{name:story.teller,text:reply}])
/** Reads both passages of a story as the app does: summary and facts in one answer, then the check of the list. */
export async function playStory(story:DetailStory,way:Way,run:number,ask:(request:Asked)=>Promise<Answered>):Promise<Played>{
  let facts:StoryFact[]=[],count=0
  const played:Played={story,way,run,facts,summaries:[],unusable:0,cut:0},few=(rows:string)=>fallback.output(rows)<=3000
  const send=(passage:0|1,kind:Asked['kind'],messages:Message[])=>{
    const plain=messages.map(({role,content})=>({role,content}))
    return ask({story:story.id,way,run,passage,kind,messages:plain,hash:hashOf(plain as never)})
  }
  const position=(source:string)=>Number(source.slice(1))
  for(const passage of [0,1] as const){
    const lines=linesOf(story,passage),text=lines.map(line=>line.name+' '+storyText(line.text)).join('\n'),sources=lines.map((_,index)=>'m'+(passage*lines.length+index+1))
    const known=selectFacts(facts,text,few),now=factsRequest(lines,played.summaries,known,true),answer=await send(passage,'passage',way==='now'?now:withDetails(now))
    const cut=answer.finish==='length';if(cut)played.cut++
    const read=readAnswer(answer.text,{known,all:facts,sources,cut,id:()=>'f'+ ++count,
      source:[text,...played.summaries,...facts.map(fact=>fact.title+' '+fact.text+' '+(fact.knows==='*'?'':fact.knows.join(' ')))].join('\n')})
    if(!read||cut&&!read.facts){played.unusable++;continue}
    const before=facts
    facts=read.facts??facts;played.summaries.push(read.summary)
    if(facts.length>1){
      const listed=selectFacts(facts,read.summary,rows=>fallback.output(rows)<=8000,20_000),checked=await send(passage,'review',reviewRequest(listed,read.summary,position,true))
      if(checked.finish!=='length')facts=readReview(checked.text,{known:listed,all:facts,before,summary:read.summary,read:sources,position})
    }
  }
  played.facts=facts
  return played
}
/** With the content, so that the code of one play says nothing about the next. */
export const playCode=(row:Played)=>createHash('md5').update(row.story.id+row.way+row.run+JSON.stringify(row.facts.map(fact=>fact.text))).digest('hex').slice(0,8)
/** The plays in the order in which they are sent. Which way goes first changes, so that a slow hour does not count against one of them. */
export const plays=runs.flatMap(run=>detailStories.flatMap((story,index)=>((index+run)%2?ways:[...ways].reverse()).map(way=>({story,way,run}))))

const factText=(fact:StoryFact)=>fact.title+': '+fact.text
export const saysDetail=(text:string,detail:SmallDetail)=>tells(text,{en:detail.says,pt:detail.says,near:detail.near},'en')
export type DetailScore={story:string;language:DetailStory['language'];way:Way;run:number;details:number;remembered:string[];lasting:string[];matters:number;current:number;told:string[]
  facts:number;added:number;tokens:number;unusable:number;cut:number}
export function scoreStory({story,way,run,facts,summaries,unusable,cut}:Played):DetailScore{
  const sent=facts.filter(fact=>!fact.unsure),has=(detail:SmallDetail)=>sent.filter(fact=>saysDetail(factText(fact),detail))
  const lasting=story.details.filter(detail=>has(detail).length),memory=[...sent.map(factText),...summaries]
  const names=(detail:SmallDetail)=>detail.only?.map(fold)
  return {story:story.id,language:story.language,way,run,details:story.details.length,lasting:lasting.map(row=>row.id),
    remembered:story.details.filter(detail=>lasting.includes(detail)||summaries.some(text=>saysDetail(text,detail))).map(row=>row.id),
    matters:story.matters.length,current:story.matters.filter(matter=>memory.some(text=>text.split(/(?<=[.!?])\s+/).some((_,index,all)=>{const part=fold(all.slice(index,index+2).join(' '));return matter.about.test(part)&&matter.now.test(part)}))).length,
    // A private detail with everybody, or with somebody of the cast who does not know it.
    told:story.details.filter(detail=>detail.only&&has(detail).some(fact=>fact.knows==='*'||fact.knows.some(name=>story.cast.some(person=>fold(person)===fold(name))&&!names(detail)!.includes(fold(name))))).map(row=>row.id),
    facts:sent.length,added:facts.filter(fact=>isDetail(fact.kind)).length,tokens:sent.reduce((sum,fact)=>sum+fallback.output(factText(fact)),0),unusable,cut}
}

/** Written before any answer. `wrong`: lines of the memory that say what the story does not, counted by hand without knowing the way. */
export const trialRules={more:10,lasting:15,matters:2,wrong:2,told:1,room:1.75,unusable:1,full:90}
export function trialVerdict(rows:readonly (DetailScore&{wrong:number})[]){
  const of=(way:Way,language?:string)=>rows.filter(row=>row.way===way&&(!language||row.language===language)),sum=(list:typeof rows,value:(row:typeof rows[number])=>number)=>list.reduce((all,row)=>all+value(row),0)
  const share=(way:Way,key:'remembered'|'lasting',language?:string)=>100*sum(of(way,language),row=>row[key].length)/sum(of(way,language),row=>row.details)
  const more=(value:(row:typeof rows[number])=>number)=>sum(of('details'),value)-sum(of('now'),value)
  const rules={
    'today leaves room for more':share('now','remembered')<trialRules.full,
    'at least 10 points more details remembered':share('details','remembered')-share('now','remembered')>=trialRules.more,
    'more in each language':(['en','pt-BR'] as const).every(language=>share('details','remembered',language)>share('now','remembered',language)),
    'at least 15 points more in the lasting list':share('details','lasting')-share('now','lasting')>=trialRules.lasting,
    'the main matters as good, at most 2 fewer':-more(row=>row.current)<=trialRules.matters,
    'at most 2 more wrong lines':more(row=>row.wrong)<=trialRules.wrong,
    'at most 1 more private detail told':more(row=>row.told.length)<=trialRules.told,
    'the list at most 1.75 times as long':sum(of('details'),row=>row.tokens)<=trialRules.room*sum(of('now'),row=>row.tokens),
    'at most 1 more answer that can not be used':more(row=>row.unusable+row.cut)<=trialRules.unusable}
  return {rules,passed:Object.values(rules).every(Boolean),shares:{now:share('now','remembered'),details:share('details','remembered'),lastingNow:share('now','lasting'),lastingDetails:share('details','lasting')}}
}

/** An invented answer, to rehearse with. With `few` it leaves out the small details, as the instruction of today asks. */
export function inventedAnswer(request:Asked,few=request.way==='now'):Answered{
  if(request.kind==='review')return {text:'NONE',finish:'stop'}
  const story=detailStories.find(row=>row.id===request.story)!,lines=linesOf(story,request.passage),pt=story.language==='pt-BR'
  const sentences=(text:string)=>text.replace(/\n+/g,' ').split(/(?<=[.!?]["”]?)\s+/)
  const rows=story.details.filter(detail=>detail.passage===request.passage).flatMap((detail,index)=>{
    if(few&&index%3)return []
    const at=lines.findIndex(line=>saysDetail(line.text,detail)),parts=sentences(lines[at]!.text),from=parts.findIndex((_,index)=>saysDetail(parts.slice(index,index+2).join(' '),detail))
    const text=parts.slice(from,from+2).join(' ').replace(/\|/g,'/').slice(0,480)
    return [['NEW',few?'object':'detail',(pt?'assunto ':'matter of ')+detail.id,text,detail.only?.join(', ')??'all',at+1].join(' | ')]
  })
  return {text:'SUMMARY:\n'+(pt?'Conversaram e seguiram adiante.':'They talked and went on.')+'\n\nFACTS:\n'+rows.join('\n'),finish:'stop'}
}
