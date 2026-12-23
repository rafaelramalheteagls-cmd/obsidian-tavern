import type {State} from './index.ts'
import {unbrokenRun} from './summaries.ts'

export const factKinds=['object','promise','threat','secret','person','bond'] as const
export type FactKind=typeof factKinds[number]
/** One thing that can matter much later, as it was at the message `source`. */
export type StoryFact={
  id:string;kind:FactKind
  /** Names the matter and stays the same while the text changes. */
  title:string;text:string
  /** Who knows it, by name; `*` is everybody. */
  knows:'*'|string[]
  source:string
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
export const factTextLimit=500,factTitleLimit=80,factChangeLimit=200
const knowsLimit=20,nameLimit=80

const line=(value:unknown,most:number)=>typeof value==='string'&&!!value.trim()&&value.length<=most&&!/[\p{Surrogate}\p{Cc}]/u.test(value)
export function validFacts(state:State,row:RangeFacts):boolean{
  const own=new Set(row.sources)
  return Object.keys(row).length===7&&row.kind==='facts'&&Number.isSafeInteger(row.created)&&unbrokenRun(state,row.story,row.sources)&&
    Array.isArray(row.changes)&&row.changes.length<=factChangeLimit&&row.changes.every(change=>{
      if(Object.keys(change).length!==1)return false
      if('end' in change)return line(change.end,80)
      const {set}=change
      return !!set&&Object.keys(set).length===(set.unsure===undefined?6:7)&&(set.unsure===undefined||set.unsure===true)&&
        line(set.id,80)&&factKinds.includes(set.kind)&&line(set.title,factTitleLimit)&&line(set.text,factTextLimit)&&own.has(set.source)&&
        (set.knows==='*'||Array.isArray(set.knows)&&set.knows.length>0&&set.knows.length<=knowsLimit&&set.knows.every(name=>line(name,nameLimit)))
    })
}
