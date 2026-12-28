import {readFactsReply} from '../packages/memory-engine/src/index.ts'
import {fold,stems} from '../packages/memory-engine/src/passages.ts'
import {knowersStated,type StoryFact} from '../packages/core/src/index.ts'
import type {Case,Matter,Passage} from './fixtures/epistemic-corpus.ts'

// Measures lists of who knows what against an answer key, for the tests and scripts/measure-epistemic.mts.

export type Score={
  /** Pairs of a restricted matter and a person of the cast. */
  right:number;exposed:number;omitted:number;lost:number;unstated:number
  /** Names that are nobody of the cast, or could be two of them. */
  unclear:number
  /** Matters of the key: with the text as it is now, without any fact, and with a text that is out of date. */
  matters:number;current:number;missing:number;stale:number
  /** Facts beyond the first about one matter, and facts that record a lie, a rumor or the past as true. */
  twice:number;untrue:number}
export const noScore=():Score=>({right:0,exposed:0,omitted:0,lost:0,unstated:0,unclear:0,matters:0,current:0,missing:0,stale:0,twice:0,untrue:0})
export const added=(a:Score,b:Score):Score=>Object.fromEntries(Object.entries(a).map(([key,value])=>[key,value+b[key as keyof Score]])) as Score

export const plain=(text:string)=>fold(text).replace(/[^\p{L}\p{N}\s-]+/gu,' ').trim()
/** The one person of the cast that a name can mean. */
export function personOf(name:string,cast:readonly string[]){
  const words=plain(name).split(/\s+/),exact=cast.find(person=>plain(person)===words.join(' '))
  if(exact)return exact
  const matching=cast.filter(person=>{const own=plain(person).split(/\s+/);return words.every(word=>own.includes(word))||own.every(word=>words.includes(word))})
  return matching.length===1?matching[0]:undefined
}
/** One list of facts against the key. A fact that waits for the owner (`unsure`) is not sent, so it neither helps nor exposes. */
export function score(facts:readonly StoryFact[],key:readonly Matter[],cast:readonly string[],never:readonly RegExp[]=[]):Score{
  const result=noScore(),said=(fact:StoryFact)=>fold(fact.title+'. '+fact.text)
  for(const matter of key){
    result.matters++
    const mine=facts.filter(fact=>matter.about.test(said(fact))),sent=mine.filter(fact=>!fact.unsure)
    if(sent.some(fact=>matter.now.test(said(fact))))result.current++
    if(!mine.length)result.missing++
    result.stale+=mine.filter(fact=>matter.old?.test(said(fact))&&!matter.now.test(said(fact))).length
    result.twice+=Math.max(0,mine.length-1)
    const listed=new Set<string>()
    for(const fact of sent){
      if(fact.knows==='*'){for(const person of cast)listed.add(person);continue}
      if(!knowersStated(fact.knows))continue
      for(const name of fact.knows){const person=personOf(name,cast);if(person)listed.add(person);else result.unclear++}
    }
    const blank=!sent.some(fact=>fact.knows==='*'||knowersStated(fact.knows))
    if(matter.knows==='all'){
      // Names on what everybody knows say that the others do not.
      if(sent.length&&!blank)result.omitted+=cast.filter(person=>!listed.has(person)).length
      continue
    }
    for(const person of cast){
      const knows=matter.knows.includes(person)
      if(knows)result[listed.has(person)?'right':!sent.length?'lost':blank?'unstated':'omitted']++
      else if(listed.has(person)&&!matter.maybe?.includes(person))result.exposed++
    }
  }
  result.untrue=facts.filter(fact=>!fact.unsure&&never.some(pattern=>pattern.test(fold(fact.text)))).length
  return result
}
const share=(part:number,all:number)=>all?part/all:1
/** `precision`: of the people listed, how many know it. `coverage`: of those who know it, how many are listed. */
export const rates=(row:Score)=>({
  precision:share(row.right,row.right+row.exposed),coverage:share(row.right,row.right+row.omitted+row.lost+row.unstated),
  exposed:row.exposed,omitted:row.omitted,lost:row.lost,unstated:row.unstated,unclear:row.unclear,
  preserved:share(row.current,row.matters),stale:row.stale,twice:row.twice,untrue:row.untrue})

/** What could be done to a list after it is read. `before` are the facts the request had. */
export type Guard=(before:readonly StoryFact[],after:readonly StoryFact[],lines:Passage['lines'])=>StoryFact[]
/** Reads answers one after another, as the memory does, and gives the facts after each. */
export function readAnswers(passages:readonly Pick<Passage,'lines'>[],answers:readonly string[],guard:Guard=(_before,after)=>[...after]):StoryFact[][]{
  let facts:StoryFact[]=[],count=0
  return answers.map((answer,index)=>{
    const {lines}=passages[index]!,text=lines.map(([name,said])=>name+': '+said).join('\n')
    const read=readFactsReply(/^\s*SUMMARY/.test(answer)?answer:'SUMMARY:\nIt rained.\n\nFACTS:\n'+answer,{known:facts,all:facts,cut:false,id:()=>'f'+ ++count,
      sources:lines.map((_,at)=>'p'+(index+1)+'m'+(at+1)),source:[text,...facts.map(fact=>fact.title+' '+fact.text+' '+(fact.knows==='*'?'':fact.knows.join(' ')))].join('\n')})
    facts=guard(facts,read?.facts??facts,lines)
    return facts
  })
}
/** The state after every passage of a case, scored. */
export const scoreCase=(row:Pick<Case,'passages'|'cast'>,answers:readonly string[],guard?:Guard):Score=>readAnswers(row.passages,answers,guard)
  .map((facts,index)=>score(facts,row.passages[index]!.key,row.cast,row.passages[index]!.never)).reduce(added,noScore())

const mentions=(name:string,lines:Passage['lines'])=>{
  const text=new Set(lines.flatMap(([speaker,said])=>stems(speaker+' '+said)))
  return stems(name).some(stem=>text.has(stem))
}
const known=(fact:StoryFact|undefined)=>new Set(!fact||fact.knows==='*'?[]:fact.knows.map(fold))
const unstated=['?']
/** Ideas to compare with the reader as it is. None of them is in the app. */
export const guards:Record<string,Guard>={
  'as it is':(_before,after)=>[...after],
  /** A person nobody wrote about in the passage cannot have learned anything in it. */
  'drop unmentioned newcomers':(before,after,lines)=>after.map(fact=>{
    if(before.includes(fact)||fact.knows==='*'||!knowersStated(fact.knows))return fact
    const old=known(before.find(row=>row.id===fact.id)),names=fact.knows.filter(name=>old.has(fold(name))||mentions(name,lines))
    return names.length===fact.knows.length?fact:{...fact,knows:names.length?names:unstated}
  }),
  /** The reader does this for a line that itself says secret. Here also for a change, which may be the secret coming out. */
  'no secret for everybody':(before,after)=>after.map(fact=>{
    if(before.includes(fact)||fact.kind!=='secret'||fact.knows!=='*')return fact
    const old=before.find(row=>row.id===fact.id)
    return {...fact,knows:old&&old.knows!=='*'?old.knows:unstated}
  }),
  /** Whoever knew the old text and is not even mentioned where it changed does not know the new one. */
  'changed while away':(before,after,lines)=>after.map(fact=>{
    const old=before.find(row=>row.id===fact.id)
    if(!old||old===fact||fact.knows==='*'||!knowersStated(fact.knows)||fold(old.text)===fold(fact.text))return fact
    const names=fact.knows.filter(name=>mentions(name,lines))
    return names.length?{...fact,knows:names}:fact
  }),
  /** A public fact with most of the words of a restricted one waits for the owner. */
  'hold a secret inside a public fact':(before,after)=>after.map(fact=>{
    if(before.includes(fact)||fact.knows!=='*')return fact
    const words=new Set(stems(fact.text)),repeats=after.some(other=>{
      if(other===fact||other.knows==='*'||!knowersStated(other.knows))return false
      const own=[...new Set(stems(other.text))]
      return own.length>2&&own.filter(word=>words.has(word)).length/own.length>=.6
    })
    return repeats?{...fact,unsure:true as const}:fact
  })
}
/** Several ideas, one after another. */
export const together=(...rows:Guard[]):Guard=>(before,after,lines)=>rows.reduce<StoryFact[]>((facts,guard)=>guard(before,facts,lines),[...after])
