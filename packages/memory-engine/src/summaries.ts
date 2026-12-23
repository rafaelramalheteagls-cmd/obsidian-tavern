import {ensure,pathTo,validSummary,type RangeSummary,type Revision,type State} from '@tavern/core'

/** The newest turns always reach the model word for word. The message being answered counts as one. */
export const verbatimTurns=4

type Line=Pick<Revision,'id'|'role'>
const summariesOf=(state:State,story:string)=>Object.values(state.memories)
  .filter((row):row is RangeSummary=>row.version===2&&row.story===story)

/** Where a range ends in the history, or -1 unless it starts at `start` and covers whole turns. */
function rangeEnd(history:readonly Line[],sources:readonly string[],start:number){
  const end=start+sources.length
  return sources.every((id,index)=>history[start+index]?.id===id)&&
    (start===0||history[start]!.role==='user')&&history[end-1]?.role==='assistant'&&
    (end===history.length||history[end]!.role==='user')?end:-1
}

/**
 * The summaries that apply to this history, from its beginning and without gaps; the newest one wins where several
 * start at the same message. Any edit, alternative or rollback gives the history other messages, so a summary of
 * something that is no longer part of it is never chosen.
 */
export function coveringSummaries(state:State,story:string,history:readonly Line[]):RangeSummary[]{
  const available=summariesOf(state,story).sort((a,b)=>b.created-a.created||(a.id<b.id?-1:1))
  if(!available.length)return []
  const users=history.flatMap((row,index)=>row.role==='user'?[index]:[])
  const limit=users.at(-verbatimTurns)??0
  const chosen:RangeSummary[]=[]
  for(let start=0;start<limit;){
    const next=available.find(row=>{
      const end=rangeEnd(history,row.sources,start)
      return end>0&&end<=limit
    })
    if(!next)break
    chosen.push(next)
    start+=next.sources.length
  }
  return chosen
}

/**
 * Saves a summary while the branch still contains every message it covers. The chat may have moved on meanwhile,
 * unlike with `publishEvidence`, which belongs to one exact head.
 */
export function publishSummary(state:State,branch:string,summary:Pick<RangeSummary,'id'|'sources'|'text'|'origin'>,at:number):'published'|'stale'{
  const target=Object.hasOwn(state.branches,branch)?state.branches[branch]:undefined
  ensure(target,'unknown-branch')
  const {id,sources,text,origin}=summary
  const existing=Object.hasOwn(state.memories,id)?state.memories[id]:undefined
  if(existing){
    ensure(existing.version===2&&existing.story===target.story&&existing.text===text&&existing.origin===origin&&
      existing.sources.join()===sources.join(),'invalid-summary')
    return 'published'
  }
  const configuration=state.sessionConfigurations[state.sessions[target.story]?.configuration??'']
  if(!configuration?.automaticMemory)return 'stale'
  const history=pathTo(state,target.head).slice(1)
  const start=history.findIndex(row=>row.id===sources[0])
  if(start<0||!sources.every((source,index)=>history[start+index]?.id===source))return 'stale'
  ensure(rangeEnd(history,sources,start)>0,'invalid-summary')
  // Strictly later than the others, so that a rewritten summary wins even within the same millisecond.
  const created=summariesOf(state,target.story).reduce((latest,row)=>Math.max(latest,row.created+1),at)
  const row:RangeSummary={id,version:2,kind:'summary',story:target.story,sources:[...sources],audience:'*',text,origin,created}
  ensure(validSummary(state,row),'invalid-summary')
  state.memories[id]=row
  return 'published'
}
