import type {Revision,State} from './index.ts'

/**
 * A summary that stands in the prompt for an unbroken run of accepted messages. The messages themselves never change.
 * Version 2 keeps it out of the version 1 evidence reader, in this and in older releases.
 */
export type RangeSummary={
  id:string;version:2;kind:'summary';story:string
  /** Every message it covers, oldest first. */
  sources:string[]
  audience:'*';text:string
  /** `owner`: the text was written or approved by the owner. */
  origin:'model'|'owner';created:number
  /** The owner's choice for the prompt; without one it is sent while it fits. `never` leaves its messages out as well. */
  use?:'always'|'never'
}
export const summaryTextLimit=8000
/** A chapter covers the messages of all the summaries it was made from. */
export const summarySourceLimit=4096

export function validSummary(state:State,summary:RangeSummary):boolean{
  const {text,sources}=summary
  return Object.keys(summary).length===(summary.use===undefined?9:10)&&(summary.use===undefined||summary.use==='always'||summary.use==='never')&&summary.kind==='summary'&&summary.audience==='*'&&
    (summary.origin==='model'||summary.origin==='owner')&&Number.isSafeInteger(summary.created)&&
    typeof text==='string'&&!!text.trim()&&text.length<=summaryTextLimit&&!/\p{Surrogate}/u.test(text)&&
    unbrokenRun(state,summary.story,sources)
}
/** Whether these are consecutive messages of one story, oldest first. */
export function unbrokenRun(state:State,story:string,sources:readonly string[]):boolean{
  return Array.isArray(sources)&&sources.length>0&&sources.length<=summarySourceLimit&&
    sources.every((id,index)=>{
      const row:Revision|undefined=Object.hasOwn(state.revisions,id)?state.revisions[id]:undefined
      return row?.story===story&&row.parent!==null&&(!index||row.parent===sources[index-1])
    })
}
