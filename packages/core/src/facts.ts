import type {State} from './index.ts'
import {unbrokenRun} from './summaries.ts'

export const factKinds=['object','promise','threat','secret','person','bond'] as const
export type FactKind=typeof factKinds[number]
/** One thing that can matter much later, as it was at the message `source`. */
export type StoryFact={
  id:string;kind:FactKind
  /** Names the matter and stays the same while the text changes. */
  title:string;text:string
  /**
   * Who knows it, by name; `*` is everybody and `['?']` is that nobody said. Installed apps read the mark as a name, so
   * they still open the data. Records made before it have `*` for both.
   */
  knows:'*'|string[]
  source:string
  /**
   * Nobody said which message it comes from: it is one of these, oldest first, and `source` is the last of them. Never
   * stored like this, because installed apps refuse a field they do not know: memory-engine writes and reads it as copies of the line.
   */
  among?:readonly string[]
  /** It has a name or number that its source does not have. */
  unsure?:true
}
export type FactChange={set:StoryFact}|{end:string}
/**
 * What an unbroken run of accepted messages changed in the facts of the story. The facts at a message are the changes of
 * the runs before it, in order, so edits, alternatives, rollbacks and forks need no cleanup.
 * Version 3 keeps it out of the readers of the other memory records, in this and in older releases.
 */
export type RangeFacts={id:string;version:3;kind:'facts';story:string;sources:string[];changes:FactChange[];created:number}
/**
 * What the owner decided about one fact. It lies over what the AI wrote, which goes on underneath: the owner's text stays
 * until the owner changes it. It applies where the history contains its one source message.
 */
export type OwnerFact={id:string;version:3;kind:'fact-choice';story:string;sources:string[];fact:string;choice:FactChoice;created:number}
/** An object is the owner's text; `release` gives the text back to the AI. */
export type FactChoice='release'|'end'|'restore'|'pin'|'unpin'|Pick<StoryFact,'title'|'text'|'knows'>
export const factTextLimit=500,factTitleLimit=80,factChangeLimit=200
/** The mark for a fact whose record does not say who knows it. */
export const unstatedKnowers='?'
export const knowersStated=(knows:StoryFact['knows'])=>knows==='*'||knows.some(name=>name!==unstatedKnowers)
const knowsLimit=20,nameLimit=80

const line=(value:unknown,most:number)=>typeof value==='string'&&!!value.trim()&&value.length<=most&&!/[\p{Surrogate}\p{Cc}]/u.test(value)
const knownBy=(knows:unknown)=>knows==='*'||Array.isArray(knows)&&knows.length>0&&knows.length<=knowsLimit&&knows.every(name=>line(name,nameLimit))
export function validOwnerFact(state:State,row:OwnerFact):boolean{
  const {choice}=row
  return Object.keys(row).length===8&&row.kind==='fact-choice'&&Number.isSafeInteger(row.created)&&row.sources.length===1&&unbrokenRun(state,row.story,row.sources)&&
    line(row.fact,80)&&(typeof choice==='string'?['release','end','restore','pin','unpin'].includes(choice):
      !!choice&&Object.keys(choice).length===3&&line(choice.title,factTitleLimit)&&line(choice.text,factTextLimit)&&knownBy(choice.knows))
}
export function validFacts(state:State,row:RangeFacts):boolean{
  const own=new Set(row.sources)
  return Object.keys(row).length===7&&row.kind==='facts'&&Number.isSafeInteger(row.created)&&unbrokenRun(state,row.story,row.sources)&&
    Array.isArray(row.changes)&&row.changes.length<=factChangeLimit&&row.changes.every(change=>{
      if(Object.keys(change).length!==1)return false
      if('end' in change)return line(change.end,80)
      const {set}=change
      return !!set&&Object.keys(set).length===(set.unsure===undefined?6:7)&&(set.unsure===undefined||set.unsure===true)&&
        line(set.id,80)&&factKinds.includes(set.kind)&&line(set.title,factTitleLimit)&&line(set.text,factTextLimit)&&own.has(set.source)&&
        knownBy(set.knows)
    })
}
