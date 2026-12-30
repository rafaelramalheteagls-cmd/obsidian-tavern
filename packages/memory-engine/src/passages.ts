import {ompTrackers,type Revision} from '@tavern/core'

/** Frequent words that say nothing about the subject, without accents. Rarity in the story takes care of the others. */
const fillers=new Set(('the and was were are you your she her him his they them their this that these those with from have has had not but for what where when who whom whose why how '+
  'which did does done will would could should can may might must there here then than into about again still just some any all out off now get got let yes '+
  'que nao com uma uns umas por para pra dos das nos nas aos ele ela eles elas seu sua seus suas meu minha meus minhas esse essa isso este esta isto aquele aquela aquilo '+
  'onde quando quem qual quais como porque quanto quantos quantas era foi sao ser estar esta estou tem tinha ter vai vou mas mais muito muita ainda agora aqui ali entao '+
  'voce voces nossa nosso pelo pela depois antes sem sob sobre ate tudo nada algo alguem ja so sim me te lhe').split(' '))
export const fold=(text:string)=>text.normalize('NFD').replace(/\p{M}/gu,'').toLowerCase()
const word=/[\p{L}\p{N}]+/gu
/** The start of a word stands for its forms: "enterrei" and "enterrado", "maps" and "map". */
const stem=(value:string)=>value.length>6?value.slice(0,6):value.length>3?value.replace(/s$/,''):value
export const stems=(text:string)=>(fold(text).match(word)??[]).filter(value=>(value.length>2||/\p{N}/u.test(value))&&!fillers.has(value)).map(stem)

const trackers=new RegExp('<(obs_nexus|'+ompTrackers.flatMap(({id,tag})=>id==='obs-T01'?[tag,tag+'_end']:[tag]).join('|')+')>[\\s\\S]*?(?:</\\1>|$)','gi')
/**
 * What of a message can be quoted: the story, with its letters and signs, but no tracker. What a tracker said of an old scene,
 * such as who was there, would read as if it still held. A tracker that never ends takes the rest with it.
 */
const quotable=(text:string)=>text.replace(trackers,'\n').trim()

export type Passage={index:number;text:string}
const passageLength=400

/** The part of a message with the most weight, in whole sentences where they fit. */
function excerpt(text:string,weights:ReadonlyMap<string,number>):string{
  const sentences=(text.match(/[^.!?…\n]+(?:[.!?…]+["”’»)*]*)?/gu)??[text]).map(part=>part.trim()).filter(Boolean)
  const scores=sentences.map(part=>[...new Set(stems(part))].reduce((sum,value)=>sum+(weights.get(value)??0),0))
  let from=scores.indexOf(Math.max(...scores)),to=from+1
  if(sentences[from]!.length>passageLength){
    const long=sentences[from]!,at=[...long.matchAll(word)].find(match=>stems(match[0]).some(value=>weights.has(value)))?.index??0
    const start=Math.max(0,at-passageLength/2)
    return (start?'…':'')+long.slice(start,start+passageLength).replace(/^\S*\s|\s\S*$/g,'').trim()+'…'
  }
  let size=sentences[from]!.length
  for(;;){
    // The neighbour with more to say joins first; the one after wins a tie.
    const after=to<sentences.length?scores[to]!:-1,before=from?scores[from-1]!:-1
    const next=after>=before?to:from-1
    if(next<0||next>=sentences.length||size+sentences[next]!.length+1>passageLength)break
    size+=sentences[next]!.length+1
    if(next===to)to++;else from--
  }
  return (from?'…':'')+sentences.slice(from,to).join(' ')+(to<sentences.length?'…':'')
}

/**
 * Exact passages of old messages that share uncommon words with `query`, best first. No AI and no index: the messages are
 * read as they are, so nothing can be out of date or come from another branch.
 */
export function findPassages(rows:readonly Pick<Revision,'text'>[],query:string,most:number):Passage[]{
  const wanted=new Set(stems(quotable(query)))
  if(!wanted.size||!rows.length)return []
  const texts=rows.map(row=>quotable(row.text))
  // Reads thousands of messages at every reply, so only words that begin like a wanted one are looked at.
  const candidate=new RegExp('(?<![\\p{L}\\p{N}])(?:'+[...wanted].join('|')+')[\\p{L}\\p{N}]*','gu')
  const found=texts.map(text=>new Set((fold(text).match(candidate)??[]).map(stem).filter(value=>wanted.has(value))))
  // A word in many messages, such as the name of a main character, finds nothing in particular.
  const weights=new Map<string,number>()
  for(const value of wanted){
    const count=found.reduce((sum,seen)=>sum+Number(seen.has(value)),0)
    if(count&&count<=Math.max(3,rows.length*.05))weights.set(value,Math.log(1+rows.length/count))
  }
  if(!weights.size)return []
  const scored=found.map((seen,index)=>({index,score:[...seen].reduce((sum,value)=>sum+(weights.get(value)??0),0)}))
    .filter(row=>row.score>0).sort((a,b)=>b.score-a.score||b.index-a.index)
  return scored.filter(row=>row.score>=scored[0]!.score/2).slice(0,most).map(({index})=>({index,text:excerpt(texts[index]!,weights)}))
}
