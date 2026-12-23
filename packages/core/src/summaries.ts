import type {Revision,State} from './index.ts'

/**
 * A summary that stands in the prompt for an unbroken run of accepted messages. The messages themselves never change.
 * Version 2 keeps it out of the version 1 evidence reader, in this and in older releases.
 */
export type RangeSummary={
  id:string;version:2;kind:'summary';story:string
  /** Every message it covers, oldest first. */
  sources:string[]
  audience:'*';text:string;origin:'model'|'owner';created:number
}
export const summaryTextLimit=8000
export const summarySourceLimit=512

export function validSummary(state:State,summary:RangeSummary):boolean{
  const {text,sources}=summary
  return Object.keys(summary).length===9&&summary.kind==='summary'&&summary.audience==='*'&&
    (summary.origin==='model'||summary.origin==='owner')&&Number.isSafeInteger(summary.created)&&
    typeof text==='string'&&!!text.trim()&&text.length<=summaryTextLimit&&!/\p{Surrogate}/u.test(text)&&
    Array.isArray(sources)&&sources.length>0&&sources.length<=summarySourceLimit&&
    sources.every((id,index)=>{
      const row:Revision|undefined=Object.hasOwn(state.revisions,id)?state.revisions[id]:undefined
      return row?.story===summary.story&&row.parent!==null&&(!index||row.parent===sources[index-1])
    })
}
