import {findPassages} from '../packages/memory-engine/src/index.ts'
import {fold,stems} from '../packages/memory-engine/src/passages.ts'
import {passagesMessage} from '../packages/prompt-engine/src/index.ts'
import {proseOf} from '../packages/world-engine/src/index.ts'
import type {Message} from '../packages/core/src/index.ts'

// Recall of original passages, tried out beside the app. No part of the app uses this file. See docs/plans/EVIDENCE_RECALL.md.

/** An old message that a request may quote: on the accepted path, not hidden or left out, and not in the request already. */
export type OldMessage={id:string;place:number;role:'user'|'assistant';text:string}
export type RecallRules={
  most:number
  /** The least share of what the question asks about that the best message has to have, and each further one of the best. */
  enough:number;near:number
  /** The least number of different words in common, unless one word is all that the question asks about. */
  words:number}
export type Recalled=OldMessage&{passage:string}

/** Quotes that open and close. A passage must not begin or end inside one: then nobody could tell that it is only said. */
const quotes=[['“','”'],['«','»'],['‘','’']] as const
const openIn=(text:string)=>quotes.some(([open,close])=>text.split(open).length>text.split(close).length)||(text.split('"').length-1)%2===1
const closedFirst=(text:string)=>quotes.some(([open,close])=>text.includes(close)&&(!text.includes(open)||text.indexOf(close)<text.indexOf(open))&&close!=='’')
/** The sentences around a passage until no speech is cut, with who says it, from the exact text. */
export function wholeSpeech(text:string,passage:string,most=800):string{
  const core=passage.replace(/^…|…$/g,''),parts=text.match(/[^.!?…\n]+(?:[.!?…]+["”’»)*]*)?\s*/gu)??[text]
  // The excerpt joins sentences with single spaces, so it is found again by its letters alone.
  const letters=(value:string)=>value.replace(/\s+/g,'')
  const all=parts.map(letters),wanted=letters(core)
  let from=-1,to=-1
  for(let start=0;start<parts.length&&from<0;start++)for(let end=start,joined='';end<parts.length;end++){
    joined+=all[end]
    if(joined===wanted){from=start;to=end+1;break}
    if(!wanted.startsWith(joined))break
  }
  if(from<0)return passage
  const now=()=>parts.slice(from,to).join('')
  while(closedFirst(now())&&from>0)from--
  while(openIn(now())&&to<parts.length)to++
  // “It stays mine.” says Ivo: the words after a quote that ends a passage tell whose they are.
  if(/["”’»]\s*$/.test(now())&&to<parts.length&&/^\p{Ll}/u.test(parts[to]!))to++
  const whole=now().trim()
  return whole.length>most?passage:(from?'…':'')+whole.replace(/\s*\n\s*/g,' ')+(to<parts.length?'…':'')
}

/**
 * The messages that share enough of what the question asks about, the best first, or none. Built on the words and the excerpt
 * of `findPassages`; what is new is that it can say that nothing was found.
 */
export function recall(rows:readonly OldMessage[],question:string,{most,enough,near,words}:RecallRules):Recalled[]{
  const asked=[...new Set(stems(question))],texts=rows.map(row=>proseOf(row.text))
  if(!asked.length||!rows.length)return []
  const candidate=new RegExp('(?<![\\p{L}\\p{N}])(?:'+asked.join('|')+')[\\p{L}\\p{N}]*','gu'),wanted=new Set(asked)
  const found=texts.map(text=>new Set((fold(text).match(candidate)??[]).flatMap(stems).filter(value=>wanted.has(value))))
  const count=new Map(asked.map(value=>[value,found.reduce((sum,seen)=>sum+Number(seen.has(value)),0)]))
  // A word of many messages finds nothing in particular. One that no message has counts against all of them.
  const common=Math.max(3,rows.length*.05),weights=new Map(asked.filter(value=>count.get(value)!<=common).map(value=>[value,Math.log(1+rows.length/Math.max(1,count.get(value)!))]))
  const total=[...weights.values()].reduce((sum,value)=>sum+value,0)
  const scored=found.map((seen,index)=>{
    const own=[...seen].filter(value=>weights.has(value))
    return {index,words:own.length,score:own.reduce((sum,value)=>sum+weights.get(value)!,0)/(total||1)}
  }).filter(row=>row.score>=enough&&(row.words>=words||weights.size<words)).sort((a,b)=>b.score-a.score||b.index-a.index)
  return scored.filter(row=>row.score>=scored[0]!.score*near).slice(0,most).flatMap(({index})=>{
    const [passage]=findPassages([{text:texts[index]!}],question,1)
    return passage?[{...rows[index]!,passage:wholeSpeech(texts[index]!,passage.text)}]:[]
  })
}

/** What the records say about who a message is for. `present` comes from the trackers, `known` from the facts of the memory. */
export type Audience={present?:ReadonlySet<string>;known?:readonly (string|'*')[]}
/**
 * `open`: as the app does today, everything on the path. `noted`: not what a fact keeps from somebody who is here now.
 * `sure`: only where records show that everybody who is here now was there, and no fact says otherwise. Without records, nothing.
 */
export type AudienceRule='open'|'noted'|'sure'
export function mayTell({present,known}:Audience,here:readonly string[],rule:AudienceRule){
  const all=(who:{has(name:string):boolean})=>here.every(name=>who.has(name))
  if(rule==='open')return true
  if(known&&!known.includes('*')&&!all(new Set(known)))return false
  return rule==='noted'||!!known||!!present&&all(present)
}

const introduction='Exact passages from older messages of this story, oldest first. They are the original text, not confirmed facts: what somebody says in them is only what that person says, later events may have changed it, and they do not tell who knows it. '+
  'Where later messages say otherwise, follow those.'
/** The same frame as the old passages of the app, so that nothing in a passage can close it. */
export function evidenceMessage(texts:readonly string[]):Message{
  const {role,content}=passagesMessage(texts)
  return {role,content:introduction+content.slice(content.indexOf(' Treat the delimited text'))}
}
export const quoted=({place,role,passage}:Recalled)=>'[message '+place+', '+(role==='user'?'from the user':'from the story')+'] '+passage
/** As many as fit, the best first, in the order of the story. */
export function fitting(found:readonly Recalled[],room:number,cost:(message:Message)=>number):Recalled[]{
  const chosen:Recalled[]=[],inOrder=(rows:readonly Recalled[])=>[...rows].sort((a,b)=>a.place-b.place)
  for(const row of found)if(cost(evidenceMessage(inOrder([...chosen,row]).map(quoted)))<=room)chosen.push(row)
  return inOrder(chosen)
}
