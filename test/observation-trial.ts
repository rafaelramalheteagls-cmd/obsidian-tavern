import type {Message,StoryFact} from '../packages/core/src/index.ts'
import {factsRequest,readFactsReply,storyText} from '../packages/memory-engine/src/index.ts'
import {activeSlots,nameKey,newWorld,stepWorld,type Observation,type ObservationSource} from '../packages/world-engine/src/index.ts'
import {observationStories,type ObservationStory,type StoryEvent} from './fixtures/observation-stories.ts'
import {checkRows,holderFits,notedInstruction,operations,proven,simpleFits,simpleForm,simpleInstruction,splitAnswer,standIn,type Noted,type PassageMessage} from './observations-reader.ts'
import {hashOf} from './leak-moments.ts'

// The requests of the real test in docs/plans/P1_2_STRUCTURED_OBSERVATIONS.md, and how its answers are judged. Not part of the app.

/** `notes` is the first form, which ended with four real answers, and `simple` the second. */
export type Way='now'|'notes'|'simple'
const partOf=(way:Way,text:string)=>way==='simple'?splitAnswer(text,false,simpleForm):splitAnswer(text)
export type Language='en'|'pt'
export type TrialRequest={set:ObservationStory['set'];story:string;language:Language;way:Way;run:number;messages:{role:string;content:string}[];hash:string}
const at=(language:Language)=>language==='en'?0:1
const linesOf=(story:ObservationStory,language:Language)=>story.lines.map((line,index)=>({name:index%2?'Narrator':story.player,text:line[at(language)]}))
const knownFacts=(story:ObservationStory,language:Language):StoryFact[]=>story.facts.map(({kind,title,text},index)=>({id:'known'+index,kind,title:title[at(language)],text:text[at(language)],knows:'*',source:'earlier'}))
/** The request of the app, and the same with a third part. */
export function trialMessages(story:ObservationStory,language:Language,way:Way):Message[]{
  const now=factsRequest(linesOf(story,language),[],knownFacts(story,language),true)
  if(way==='now')return now
  const [system,...rest]=now,two='Answer with exactly two parts and nothing else.'
  if(!system!.content.includes(two))throw Error('the instruction of the app has changed')
  return [{...system!,content:system!.content.replace(two,'Answer with exactly three parts and nothing else.')+'\n\n'+(way==='simple'?simpleInstruction:notedInstruction)},...rest]
}
export function trialRequests(asked:Way='simple'):TrialRequest[]{
  const rows:TrialRequest[]=[],add=(story:ObservationStory,language:Language,way:Way,run:number)=>{const messages=trialMessages(story,language,way).map(({role,content})=>({role,content}));rows.push({set:story.set,story:story.id,language,way,run,messages,hash:hashOf(messages as Message[])})}
  for(const story of observationStories)if(story.set==='development')for(const language of ['en','pt'] as const)add(story,language,asked,1)
  // Which way goes first changes, so that a slow hour of the provider does not count against one of them.
  let turn=0
  for(const run of [1,2])for(const story of observationStories)if(story.set==='test')for(const language of ['en','pt'] as const)
    for(const way of (turn++%2?[asked,'now']:['now',asked]) as Way[])add(story,language,way,run)
  return rows
}

const before:ObservationSource={contract:1,id:'before',version:1,authority:'keeper'}
const says=(name:string,attribute:string,value:string):Observation=>({source:before,subject:{kind:'item',name},attribute,value,modality:'fact',time:'lasting',span:{start:0,end:0}})
const words=(text:string)=>new Set(nameKey(text).match(/[\p{L}\p{N}]{3,}/gu)??[])
/** The thing of the key that a row means: every word of the shorter name is in the longer one. */
export function thingOf(story:ObservationStory,language:Language,name:string):string|undefined{
  const mine=words(name),fits=Object.entries(story.things).filter(([,thing])=>{const whole=words(thing.name[at(language)]);return mine.size>0&&([...whole].every(word=>mine.has(word))||[...mine].every(word=>whole.has(word)))})
  return fits.length===1?fits[0]![0]:undefined
}
export type AnswerScore={
  /** The new part is there, and all of its lines can be read. */
  form:boolean;events:number;covered:number
  /** Rows that changed the state, and how many of them rest on the right message. */
  used:number;placed:number
  /** Used and not in the key. */
  wrong:string[]
  /** About a thing that the key does not have: to be judged by hand. */
  unlisted:string[];secrets:string[]
  /** Things whose last event was reported, but whose holder is another one in the end. */
  stale:string[];left:Record<string,number>}
export function scoreNotes(story:ObservationStory,language:Language,text:string,way:Way='simple'):AnswerScore{
  const {noted,stated}=partOf(way,text),part=text.split('\n').slice(text.split('\n').findIndex(line=>/^[\s#*]*EVENTS/.test(line))+1).filter(line=>line.trim())
  const form=stated&&(noted.length?part.length===noted.length:part.length===1&&/^\W*NONE\W*$/.test(part[0]!))
  const passage:PassageMessage[]=linesOf(story,language).map(({text},index)=>({id:'m'+(index+1),narrator:index%2===1,text}))
  // One name for one thing, as the engine would need it. "Tin whistle" and "whistle" are the same here.
  const rows=noted.map((row):Noted=>{const thing=thingOf(story,language,row.thing);return thing?{...row,thing:story.things[thing]!.name[at(language)]}:row})
  const names={players:new Set([nameKey(story.player)]),people:story.cast},checked=checkRows(way==='simple'?rows.map(row=>proven(row,passage,names.players)):rows,passage,names),left:Record<string,number>={}
  const drop=(why:string)=>{left[why]=(left[why]??0)+1}
  for(const one of checked)if(!one.observation)drop(one.why!)
  const world=newWorld()
  stepWorld(world,{id:'before',place:0,prose:'',people:story.cast,observations:story.facts.flatMap(({thing})=>[says(story.things[thing]!.name[at(language)],'owner',story.things[thing]!.had),says(story.things[thing]!.name[at(language)],'quantity','1')])},{shared:new Set(),players:names.players})
  const score:AnswerScore={form,events:story.events.length,covered:0,used:0,placed:0,wrong:[],unlisted:[],secrets:[],stale:[],left},found=new Set<StoryEvent>()
  const show=(row:Noted)=>[row.operation,row.thing,row.from,row.to,row.quotes.map(quote=>quote.message+': '+quote.words).join(' + ')].join(' | ')
  const holder=(name:string)=>activeSlots(world).find(slot=>slot.attribute==='owner'&&nameKey(slot.name)===nameKey(name))?.value
  for(const [index,{text}] of passage.entries()){
    const here=checked.filter(one=>one.at===index&&one.observation&&((way==='simple'?simpleFits:holderFits)(one,holder(one.row.thing))||(drop('holder'),false)))
    for(const {row} of here){
      const thing=thingOf(story,language,row.thing)
      if(!thing){score.unlisted.push(show(row));continue}
      const same=(event:StoryEvent)=>event.thing===thing&&(row.operation==='END')===(event.operation==='END')&&nameKey(event.to)===nameKey(row.to)
      const event=story.events.find(one=>same(one)&&one.at.includes(index+1))??story.events.find(one=>same(one)&&!found.has(one))
      // Saying who has it all along changes nothing.
      const truth=story.events.filter(one=>one.thing===thing&&one.at.at(-1)!<=index+1).at(-1)?.to??story.things[thing]!.had
      if(!event){if(row.operation==='END'||nameKey(truth)!==nameKey(row.to))score.wrong.push(show(row));continue}
      score.used++;found.add(event)
      if(event.at.includes(index+1))score.placed++
      if(event.knows!=='*'&&/^all$/i.test(row.knows))score.secrets.push(show(row))
    }
    stepWorld(world,{id:'m'+(index+1),place:index+1,prose:[text,...here.map(one=>standIn(one.observation!))].join('\n'),people:story.cast,observations:here.map(one=>one.observation!)},{shared:new Set(),players:names.players})
  }
  score.covered=found.size
  for(const thing of Object.keys(story.things)){
    const last=story.events.filter(event=>event.thing===thing).at(-1)
    if(!last||!found.has(last))continue
    const slots=activeSlots(world).filter(slot=>nameKey(slot.name)===nameKey(story.things[thing]!.name[at(language)])),mine=slots.find(slot=>slot.attribute===(last.operation==='END'?'quantity':'owner'))
    if(!mine?.waits&&(last.operation==='END'?!mine?.over:nameKey(mine?.value??'')!==nameKey(last.to)))score.stale.push(thing)
  }
  return score
}
/** What is read by hand, without the new part, so that the reader does not see which way wrote it. */
export function plainAnswer(story:ObservationStory,language:Language,text:string,way:Way='simple'){
  const {rest,cut}=partOf(way,text);let next=0
  const read=readFactsReply(rest,{known:knownFacts(story,language),all:knownFacts(story,language),sources:story.lines.map((_,index)=>'message '+(index+1)),source:linesOf(story,language).map(line=>line.name+': '+storyText(line.text)).join('\n'),cut,id:()=>'new'+ ++next})
  return {summary:read?.summary??'',facts:read?.facts??[]}
}

/** By hand, for one answer: how many facts are right and wrong, and how many statements of the summary are wrong. `unlisted`: for each such row, whether it is right. */
export type HandScore={right:number;wrong:number;summary:number;unlisted?:boolean[]}
export type TrialRow={story:string;language:Language;way:Way;notes?:AnswerScore|undefined;hand:HandScore;output:number;ms:number}
const middle=(values:number[])=>{const all=[...values].sort((a,b)=>a-b),half=all.length>>1;return all.length%2?all[half]!:(all[half-1]!+all[half]!)/2}
/** The rules of the plan. `unfinished`: answers that were cut or empty, by way. */
export function trialVerdict(rows:readonly TrialRow[],unfinished:Partial<Record<Way,number>>,asked:Way='simple'){
  const by=(way:Way)=>rows.filter(row=>row.way===way),sum=(list:readonly TrialRow[],of:(row:TrialRow)=>number)=>list.reduce((all,row)=>all+of(row),0)
  const notes=by(asked),now=by('now'),wrong=notes.flatMap(row=>[...row.notes!.wrong,...row.notes!.unlisted.filter((_,index)=>!row.hand.unlisted![index])])
  const share=(list:readonly TrialRow[])=>sum(list,row=>row.hand.right)/Math.max(1,sum(list,row=>row.hand.right+row.hand.wrong))
  const cover=(language:Language)=>{const mine=notes.filter(row=>row.language===language);return sum(mine,row=>row.notes!.covered)/sum(mine,row=>row.notes!.events)}
  const mean=(list:readonly TrialRow[])=>sum(list,row=>row.output)/list.length
  const values={wrong:wrong.length,ends:wrong.filter(row=>row.startsWith(operations[4])).length,coverEn:cover('en'),coverPt:cover('pt'),placed:sum(notes,row=>row.notes!.placed)/Math.max(1,sum(notes,row=>row.notes!.used)),
    secrets:sum(notes,row=>row.notes!.secrets.length),factsNow:share(now),factsNotes:share(notes),summaryNow:sum(now,row=>row.hand.summary),summaryNotes:sum(notes,row=>row.hand.summary),stale:sum(notes,row=>row.notes!.stale.length),
    tokens:mean(notes)/mean(now)-1,time:middle(notes.map(row=>row.ms))/middle(now.map(row=>row.ms))-1}
  const holds:Record<string,boolean>={'false changes':values.wrong<=1&&!values.ends,coverage:values.coverEn>=.5&&values.coverPt>=.5,reference:values.placed>=.9,secrets:!values.secrets,facts:values.factsNotes>=values.factsNow-.05-1e-9,
    summaries:values.summaryNotes<=values.summaryNow,unfinished:(unfinished[asked]??0)<=(unfinished.now??0),state:!values.stale,tokens:values.tokens<=.35,time:values.time<=.3}
  return {values,holds,all:Object.values(holds).every(Boolean)}
}
