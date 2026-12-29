import type {Revision,State,StoryFact} from '@tavern/core'
import {factRows,visibleChanges} from './facts.ts'

// Where the facts of a story reach a request. It follows origins, never similar words: a fact names the message it was noted in, and the
// request says which messages it has, which ones its summaries stand for and where its passages were taken. Being in a request is no knowledge.

/** `exact`: the fact itself, or the whole message it was noted in. `probable`: something made from that message, only a part or an older version of it, or one of several messages that may be it. */
export type Certainty='exact'|'probable'
export type SentMemory={
  /** Messages that go word for word. `changed` when a prompt rule altered the text. `at` is the place in the request. */
  messages:readonly {id:string;at:number;changed?:true}[]
  /** `own`: the owner wrote it, so it says what they want. */
  summaries:readonly {id:string;sources:readonly string[];own?:true}[];facts:readonly {id:string}[];passages:readonly {source:string}[]}
export type FactExposure={by:'facts'|'message'|'summary'|'passage';certainty:Certainty
  /** The message of the story where this version was noted, from 1. With `from` nobody said which it was: one from there to `place`. */
  place:number;from?:number
  /** The request also says who knows it. Only the list of facts can. */
  noted?:true
  /** The text of an earlier version, when it is that one which was noted there. */
  earlier?:string
  /** For a message its place in the request, and for a summary which one, from 1. */
  at?:number}
/** A summary that may still tell a fact as it was. `later`: another part of the request has the message with the change. */
export type FactConflict={fact:string;summary:number;reason:'changed'|'owner'|'ended';text:string;place:number;from?:number;later:boolean}
export type Exposure={facts:Record<string,FactExposure[]>;conflicts:FactConflict[]}

export function exposeFacts(state:State,story:string,history:readonly Pick<Revision,'id'>[],sent:SentMemory,hidden:ReadonlySet<string>=new Set()):Exposure{
  const places=new Map(history.map((row,index)=>[row.id,index+1])),place=(source:string)=>places.get(source)??0
  const where=({source,among}:StoryFact)=>({place:place(source),...(among?{from:place(among[0]!)}:{})})
  const versions=new Map<string,StoryFact[]>()
  for(const {change} of visibleChanges(state,story,history,hidden))if('set' in change)versions.set(change.set.id,[...versions.get(change.set.id)??[],change.set])
  const messages=new Map(sent.messages.map(row=>[row.id,row])),listed=new Set(sent.facts.map(row=>row.id)),passages=new Set(sent.passages.map(row=>row.source))
  const summaryOf=new Map(sent.summaries.flatMap((row,index)=>row.sources.map(source=>[source,index+1] as const)))
  const facts:Exposure['facts']={},conflicts:FactConflict[]=[]
  for(const {fact,owner,ended,seen} of factRows(state,story,history,hidden)){
    const all=versions.get(fact.id)??[],exposures:FactExposure[]=[],done=new Set<string>()
    const said=owner?all.filter(row=>place(row.source)<=place(fact.source)):all,now=owner?fact:said.at(-1)??fact
    if(!ended&&listed.has(fact.id))exposures.push({by:'facts',certainty:'exact',...where(fact),...(fact.knows==='*'||fact.knows.includes('?')?{}:{noted:true as const})})
    // The newest version first, and each message once.
    for(const version of [now,...[...said].reverse()]){
      if(done.has(version.source)||!place(version.source))continue
      done.add(version.source)
      const old=version.text===fact.text?{}:{earlier:version.text},base={...where(version),...old},message=messages.get(version.source),summary=summaryOf.get(version.source)
      if(message)exposures.push({by:'message',certainty:message.changed||version.among||version.text!==fact.text?'probable':'exact',...base,at:message.at})
      if(summary)exposures.push({by:'summary',certainty:'probable',...base,at:summary})
      if(passages.has(version.source))exposures.push({by:'passage',certainty:'probable',...base})
    }
    if(!ended&&exposures.length)facts[fact.id]=exposures
    const conflict=(version:StoryFact,reason:FactConflict['reason'],changed:string)=>{
      const summary=summaryOf.get(version.source)
      if(summary&&!sent.summaries[summary-1]!.own&&(reason==='owner'||reason==='ended'||summaryOf.get(changed)!==summary)&&!conflicts.some(row=>row.fact===fact.id&&row.summary===summary))
        conflicts.push({fact:fact.id,summary,reason,text:version.text,...where(version),later:reason==='changed'&&(messages.has(changed)||summaryOf.has(changed)||listed.has(fact.id))})
    }
    const latest=all.at(-1)
    // The owner's word: no summary knows it, wherever it covers what the AI had written.
    if(ended&&latest)conflict(latest,'ended',seen)
    else if(owner)for(const version of said)if(version.text!==fact.text)conflict(version,'owner',fact.source)
    if(!owner&&!ended)for(const version of said)if(version.text!==fact.text)conflict(version,'changed',fact.source)
  }
  return {facts,conflicts}
}
