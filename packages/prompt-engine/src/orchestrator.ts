import {knowersStated,type Message,type RangeSummary,type Revision,type StoryFact,type TokenEstimator} from '@tavern/core'
import {automaticMemoryMessage,factsMessage,passagesMessage,worldStateMessage,type AutomaticMemoryInput} from './manual-memory.ts'
import {requestMessageUnits} from './budget.ts'

// Chooses what of a long story goes into a prompt: which summaries, facts and old passages, and which messages they stand for.
// It knows no planner. The caller builds a plan for each choice and says how much space it left.

type Line=Pick<Revision,'id'|'role'|'text'>&{omitted?:true}
/** What the story has to offer. `facts` come as the memory keeps them, with the owner's decisions. */
export type ContextSources<Fact>={history:readonly Line[];automaticMemory?:readonly RangeSummary[]|undefined;facts?:readonly Fact[]|undefined}
/** How the memory ranks facts and finds passages. It belongs to memory-engine, which this package does not know. */
export type MemorySearch<Fact>={
  rank:(facts:readonly Fact[],scene:string,asked:string,place:(source:string)=>number)=>StoryFact[]
  find:(rows:readonly Pick<Revision,'text'>[],query:string,most:number)=>{index:number;text:string}[]}
/** Where the memory in a prompt comes from. Empty when none was sent. */
/** `part` marks a summary of which only the end was sent. */
export type MemoryOrigin={summaries:readonly {id:string;sources:readonly string[];part?:true}[]
  facts:readonly {id:string;source:string}[]
  /** Parts of these messages. */
  passages:readonly {source:string}[]
  /** What is told of the world, with the messages that said it. Absent when nothing is. */
  world?:readonly ToldOfWorld[]}
export type ToldOfWorld={readonly text:string;readonly sources:readonly string[]}
/** What a source of the world is asked: what no message sent says any more, in at most this much room, the most useful first. */
export type WorldNeed={sent:ReadonlySet<string>;room:number;cost:(texts:readonly string[])=>number}
/** Each line with the messages it comes from. This package does not know who keeps the world. */
export type WorldTelling=(need:WorldNeed)=>readonly ToldOfWorld[]
const noOrigin:MemoryOrigin={summaries:[],facts:[],passages:[]}
/** What goes to the planner, and beside it the origin, which never does. */
type Choice={memory:AutomaticMemoryInput;origin:MemoryOrigin}
/** The messages cost `history`, and `cut` of them were left out. */
export type PromptSpace={input:number;history:number;cut:number}
export type ContextOptions<Fact,Plan>={
  /** The tokens a prompt may have. */
  limit:number;estimator:TokenEstimator
  /** Models that take instructions only before the conversation. */
  leading:boolean
  search:MemorySearch<Fact>
  build:(memory?:AutomaticMemoryInput)=>Plan
  space:(plan:Plan)=>PromptSpace
  eligible:(plan:Plan)=>boolean
  world?:WorldTelling
  /** Messages the plan left out for lack of space. Needed with `world`. */
  removed?:(plan:Plan)=>readonly string[]
  /** Messages that go out, but no longer with what they say of the world. */
  changed?:(plan:Plan)=>readonly string[]}

/** Summaries take at most this share of the prompt, so that recent messages keep most of it. */
export const summaryShare=.25
/** With a large preset the messages and the memory share what is left, and summaries take at most this part of it. */
const summaryRoomShare=.4,leastSummarySpace=2000

/** The tokens summaries may take, where `room` is what the preset, character and other instructions leave of the prompt. */
export const summarySpace=(limit:number,room:number)=>Math.min(limit*summaryShare,Math.max(room*summaryRoomShare,leastSummarySpace))

/** Exact passages of old messages take little: they add a detail to the summaries, never a second history. */
const passageShare=.05,passageCount=3

/** Facts are single sentences. This is room for dozens of them, and a longer list gives way in the order of `rank`. */
const factShare=.08,factRoomShare=.1,sceneMessages=4
/** Joining messages can cost a few tokens more than each of them alone. */
const detailMargin=16

/** How many of the oldest messages the summaries stand for. They always start at the beginning. */
const coveredMessages=({automaticMemory}:{automaticMemory?:readonly RangeSummary[]|undefined})=>
  automaticMemory?.reduce((sum,row)=>sum+row.sources.length,0)??0

/** The history to send: without the messages the owner left out and those that summaries stand for, unless there was no room for any summary. */
export const uncovered=<T extends {omitted?:true}>(sources:{automaticMemory?:readonly RangeSummary[]|undefined},history:T[],summary?:AutomaticMemoryInput)=>
  (!summary||summary.reason==='budget'?history:history.slice(coveredMessages(sources))).filter(row=>!row.omitted)

const newestAsked=({history}:{history:readonly Line[]})=>history.findLast(row=>row.role==='user'&&!row.omitted)

const sentenceStart=/(?<=[.!?…]['"”’»)*]*\s+|\n)\S/gu,leastEnding=200
/** The summaries that fit their space: first those the owner always sends, then the newest. The messages of those left out stay out too: they are the oldest. With `part`, the end of the next one fills what is left. */
function summaryBlock({automaticMemory}:ContextSources<unknown>,space:number,estimator:TokenEstimator,leading:boolean,part=false):Choice{
  const sent=(automaticMemory??[]).filter(row=>row.use!=='never')
  if(!sent.length)return {memory:{reason:'off'},origin:noOrigin}
  const dropped=new Set<typeof sent[number]>(),fits=(message:Message)=>message.content.length<=requestMessageUnits&&estimator.message(message)<=space
  const included=(rows:typeof sent,cut?:{row:typeof sent[number];text:string}):Choice=>({memory:{reason:'included',leading,
    message:automaticMemoryMessage(rows.map(row=>row===cut?.row?cut.text:row.text))},
  origin:{...noOrigin,summaries:rows.map(row=>({id:row.id,sources:row.sources,...(row===cut?.row?{part:true as const}:{})}))}})
  // The newest one left out, from the first of its sentences that leaves it enough room.
  const ending=(row:typeof sent[number]):Choice|undefined=>{
    dropped.delete(row)
    const rows=sent.filter(other=>!dropped.has(other)),starts=[...row.text.matchAll(sentenceStart)].map(match=>match.index)
    const cut=(at:number)=>({row,text:'…'+row.text.slice(starts[at])})
    let least=0
    for(let most=starts.length;least<most;){
      const at=Math.floor((least+most)/2)
      if(fits(automaticMemoryMessage(rows.map(other=>other===row?cut(at).text:other.text))))most=at
      else least=at+1
    }
    dropped.add(row)
    return least<starts.length&&row.text.length-starts[least]!>=leastEnding?included(rows,cut(least)):undefined
  }
  let last:typeof sent[number]|undefined
  for(const next of [...sent.filter(row=>!row.use),...sent.filter(row=>row.use)]){
    const rows=sent.filter(row=>!dropped.has(row)),message=automaticMemoryMessage(rows.map(row=>row.text))
    if(fits(message))return part&&last&&ending(last)||included(rows)
    dropped.add(last=next)
  }
  return part&&last&&ending(last)||{memory:{reason:'budget'},origin:noOrigin}
}

/** What still matters from the whole story, also from summaries that no longer fit. */
function withFacts<Fact>(sources:ContextSources<Fact>,choice:Choice,space:number,estimator:TokenEstimator,{rank}:MemorySearch<Fact>):Choice{
  const {memory,origin}=choice
  if(memory.reason!=='included'||!sources.facts?.length)return choice
  const places=new Map(sources.history.map((row,index)=>[row.id,index+1])),place=(source:string)=>places.get(source)??0
  const ranked=rank(sources.facts,sources.history.slice(-sceneMessages).map(row=>row.text).join('\n'),newestAsked(sources)?.text??'',place)
  const message=(count:number)=>factsMessage(ranked.slice(0,count).sort((a,b)=>place(a.source)-place(b.source))
    .map(({text,knows,source})=>'[message '+place(source)+'] '+text+(knows==='*'||!knowersStated(knows)?'':' (known by: '+knows.join(', ')+')')))
  let least=0
  for(let most=ranked.length;least<most;){
    const count=Math.ceil((least+most)/2),facts=message(count)
    if(facts.content.length<=requestMessageUnits&&estimator.message(facts)<=space)least=count
    else most=count-1
  }
  return least?{memory:{...memory,facts:message(least)},origin:{...origin,facts:ranked.slice(0,least).map(({id,source})=>({id,source}))}}:choice
}

/** Passages of the messages that summaries stand for, found by the words of the newest message. The owner's `never` holds for them too. */
function withPassages<Fact>(sources:ContextSources<Fact>,choice:Choice,space:number,estimator:TokenEstimator,{find}:MemorySearch<Fact>):Choice{
  const {memory,origin}=choice
  if(memory.reason!=='included')return choice
  const newest=newestAsked(sources)
  let at=0
  const old=sources.automaticMemory!.flatMap(row=>{
    const start=at
    at+=row.sources.length
    return row.use==='never'?[]:sources.history.slice(start,at).map((message,index)=>({message,number:start+index+1}))
  })
  const found=newest?find(old.map(row=>row.message),newest.text,passageCount):[]
  for(;found.length;found.pop()){
    const passages=passagesMessage([...found].sort((a,b)=>a.index-b.index).map(({index,text})=>{
      const {message,number}=old[index]!
      return '[message '+number+', '+(message.role==='user'?'from the user':'from the story')+'] '+text
    }))
    if(passages.content.length<=requestMessageUnits&&estimator.message(passages)<=space)
      return {memory:{...memory,passages},origin:{...origin,passages:found.map(({index})=>({source:old[index]!.message.id}))}}
  }
  return choice
}

/** The world takes little, and no more than the facts leave of their own share. */
const worldShare=.03,worldTokens=600

/** The plan with as much of the memory as fits, without costing the recent messages or the reply anything, and then what of the world it no longer says. */
export function orchestrate<Fact,Plan>(sources:ContextSources<Fact>,options:ContextOptions<Fact,Plan>):{plan:Plan;origin:MemoryOrigin}{
  const {memory,...chosen}=withMemory(sources,options)
  return options.world&&options.removed?tellWorld(sources,options,{memory,...chosen}):chosen
}
function tellWorld<Fact,Plan>(sources:ContextSources<Fact>,{limit,estimator,leading,build,space,eligible,world,removed,changed}:ContextOptions<Fact,Plan>,
  chosen:{plan:Plan;origin:MemoryOrigin;memory:AutomaticMemoryInput|undefined}){
  const own={plan:chosen.plan,origin:chosen.origin},{input,cut}=space(chosen.plan)
  // A request that cannot go out is not helped by more text.
  if(!eligible(chosen.plan))return own
  const facts=chosen.memory?.reason==='included'&&chosen.memory.facts?estimator.message(chosen.memory.facts):0
  // Where messages are left out anyway, one more old one may give way. Otherwise only free space is used.
  const room=Math.min(limit*worldShare,worldTokens,limit*factShare-facts,cut?Infinity:limit-input-detailMargin)
  if(room<=0)return own
  const cost=(texts:readonly string[])=>estimator.message(worldStateMessage(texts)),history=uncovered(sources,[...sources.history],chosen.memory)
  const altered=changed?.(chosen.plan)??[]
  let left=removed!(chosen.plan)
  for(let tries=0;tries<3;tries++){
    const gone=new Set([...left,...altered]),lines=[...world!({sent:new Set(history.flatMap(row=>gone.has(row.id)?[]:[row.id])),room,cost})]
    while(lines.length&&(cost(lines.map(row=>row.text))>room||worldStateMessage(lines.map(row=>row.text)).content.length>requestMessageUnits))lines.pop()
    if(!lines.length)return own
    const plan=build({...chosen.memory??{reason:'off' as const},leading,world:worldStateMessage(lines.map(row=>row.text))}),now=removed!(plan)
    if(!eligible(plan)||!cut&&now.length)return own
    if(now.length===left.length)return {plan,origin:{...chosen.origin,world:lines}}
    // What the message that gave way said has to be asked for too.
    left=now
  }
  return own
}
function withMemory<Fact,Plan>(sources:ContextSources<Fact>,{limit,estimator,leading,search,build,space,eligible}:ContextOptions<Fact,Plan>):{plan:Plan;origin:MemoryOrigin;memory:AutomaticMemoryInput|undefined}{
  if(!sources.automaticMemory?.length)return {plan:build(),origin:noOrigin,memory:undefined}
  // The same prompt without any memory shows what the instructions take.
  const bare=space(build({reason:'off'}))
  const room=limit-(bare.input-bare.history)
  const summary=summaryBlock(sources,summarySpace(limit,room),estimator,leading)
  const result=build(summary.memory)
  // Details take only what the messages leave free, facts before passages: no summary has the recent messages.
  // Where messages are left out anyway, because summaries are far behind, facts keep a small part.
  const {input,cut}=space(result),free=limit-input-detailMargin
  const facts=withFacts(sources,summary,Math.min(limit*factShare,cut?Math.max(free,room*factRoomShare):free),estimator,search)
  const left=free-(facts.memory.reason==='included'&&facts.memory.facts?estimator.message(facts.memory.facts):0)
  const passages=withPassages(sources,facts,Math.min(limit*passageShare,left),estimator,search)
  for(const detailed of new Set([passages,facts]))if(detailed!==summary){
    const richer=build(detailed.memory)
    if(eligible(richer)&&(cut||!space(richer).cut))return {plan:richer,...detailed}
  }
  const own={plan:result,...summary}
  if(summary.memory.reason==='budget'||eligible(result))return own
  // Beside messages that have to stay, the newest summaries that still fit, and the end of the one before them, are worth more than none.
  const spare=limit-(input-estimator.message(summary.memory.reason==='included'?summary.memory.message:{role:'system',content:''}))-detailMargin
  const fewer=summary.memory.reason==='included'?summaryBlock(sources,spare,estimator,leading,true):summary
  if(fewer.memory.reason==='included'){
    const smaller=build(fewer.memory)
    if(eligible(smaller))return {plan:smaller,...fewer}
  }
  // Memory never costs the owner a reply that would go out without it.
  const memory:AutomaticMemoryInput={reason:'budget'},original=build(memory)
  return eligible(original)?{plan:original,origin:noOrigin,memory}:own
}
