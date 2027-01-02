import {ensure,pathTo,validSummary,type RangeSummary,type Revision,type State} from '@tavern/core'

/**
 * The newest turns always reach the model word for word. The message being answered counts as one. Where there is room
 * more of them stay: see `summaryRanges`. With a larger number here long replies would never leave room for a batch.
 */
export const verbatimTurns=2

type Line=Pick<Revision,'id'|'role'>
type Use=NonNullable<RangeSummary['use']>|'auto'
const byOwner=(row:RangeSummary)=>row.origin==='owner'||row.use!==undefined
const summariesOf=(state:State,story:string)=>Object.values(state.memories)
  .filter((row):row is RangeSummary=>row.version===2&&row.story===story)

/** Apply the owner's choice to the summaries covering this branch, including whole chapters. */
export function hiddenSources(summaries:readonly RangeSummary[]):ReadonlySet<string>{
  return new Set(summaries.flatMap(row=>row.use==='never'?row.sources:[]))
}

/** Where a range ends in the history, or -1 unless it starts at `start` and covers whole turns. */
function rangeEnd(history:readonly Line[],sources:readonly string[],start:number){
  const end=start+sources.length
  return sources.every((id,index)=>history[start+index]?.id===id)&&
    (start===0||history[start]!.role==='user')&&history[end-1]?.role==='assistant'&&
    (end===history.length||history[end]!.role==='user')?end:-1
}

/**
 * The records to use where several overlap: those that together reach the highest `value`, and between equals the newest at
 * the first place where they differ. A branch can divide the messages it shares in another way, and what it wrote about the
 * first few of them must not hide what is known about more. `rows` come newest first; without `gaps` they follow each other from the first message.
 */
export function widest<T extends {from:number;to:number}>(rows:readonly T[],value:(row:T)=>readonly [number,number],gaps:boolean):T[]{
  type Path={first?:T;next?:Path;sum:readonly [number,number]}
  const starts=new Map<number,T[]>(),none:Path={sum:[0,0]},best=new Map<number,Path>()
  for(const row of rows)starts.set(row.from,[...starts.get(row.from)??[],row])
  const places=[...starts.keys()].sort((a,b)=>a-b)
  /** The best path from this message on. With gaps it can begin at any later record. */
  const from=(at:number)=>{
    const place=gaps?places.find(start=>start>=at):at
    return place===undefined?none:best.get(place)??none
  }
  for(const place of [...places].reverse()){
    let path:Path|undefined
    for(const row of starts.get(place)!){
      const next=from(row.to),own=value(row),sum=[own[0]+next.sum[0],own[1]+next.sum[1]] as const
      if(!path||sum[0]>path.sum[0]||sum[0]===path.sum[0]&&sum[1]>path.sum[1])path={first:row,next,sum}
    }
    const later=gaps?from(place+1):none
    best.set(place,later.sum[0]>path!.sum[0]||later.sum[0]===path!.sum[0]&&later.sum[1]>path!.sum[1]?later:path!)
  }
  const chosen:T[]=[]
  for(let path:Path|undefined=from(0);path?.first;path=path.next)chosen.push(path.first)
  return chosen
}

/**
 * The summaries that apply to this history, from its beginning and without gaps. The newest version of a range counts.
 * Where different ranges overlap, those the owner changed go first, then those that cover the most messages. Any edit,
 * alternative or rollback gives the history other messages, so a summary of something that is no longer part of it is never chosen.
 * The newest `turns` stay word for word. Ask for fewer where there is no room for them, and for none to know all that is written.
 */
export function coveringSummaries(state:State,story:string,history:readonly Line[],turns=verbatimTurns):RangeSummary[]{
  const newest=new Map<string,RangeSummary>()
  for(const row of summariesOf(state,story).sort((a,b)=>b.created-a.created||(a.id<b.id?-1:1))){
    const range=row.sources.join()
    if(!newest.has(range))newest.set(range,row)
  }
  if(!newest.size)return []
  const users=history.flatMap((row,index)=>row.role==='user'?[index]:[])
  const limit=turns?users.at(-turns)??0:history.length
  const places=new Map(history.map((row,index)=>[row.id,index])),fitting=[...newest.values()].flatMap(row=>{
    const from=places.get(row.sources[0]!)??-1,to=from<0?-1:rangeEnd(history,row.sources,from)
    return to>0&&to<=limit?[{row,from,to}]:[]
  })
  return widest(fitting,({row,from,to})=>[byOwner(row)?to-from:0,to-from],false).map(({row})=>row)
}

/** The summaries a chapter was made from, oldest first; empty for a summary of messages. */
export function chapterParts(state:State,chapter:RangeSummary):RangeSummary[]{
  const smaller=summariesOf(state,chapter.story).filter(row=>row.created<chapter.created&&row.sources.length<chapter.sources.length)
    .sort((a,b)=>b.created-a.created||(a.id<b.id?-1:1))
  const parts:RangeSummary[]=[]
  for(let start=0;start<chapter.sources.length;){
    const next=smaller.find(row=>row.sources.every((id,index)=>chapter.sources[start+index]===id))
    if(!next)return []
    parts.push(next);start+=next.sources.length
  }
  return parts
}

/**
 * The summaries of messages under a chapter, also when it was made from other chapters. Joining these again loses less
 * than joining a text that was already shortened.
 */
export function originalParts(state:State,row:RangeSummary):RangeSummary[]{
  const parts=chapterParts(state,row)
  return parts.length?parts.flatMap(part=>originalParts(state,part)):[row]
}

/**
 * Saves a summary while the branch still contains every message it covers. The chat may have moved on meanwhile,
 * unlike with `publishEvidence`, which belongs to one exact head.
 */
export function publishSummary(state:State,branch:string,summary:Pick<RangeSummary,'id'|'sources'|'text'|'origin'|'use'>,at:number,revised=false):'published'|'stale'{
  const target=Object.hasOwn(state.branches,branch)?state.branches[branch]:undefined
  ensure(target,'unknown-branch')
  const {id,sources,text,origin,use}=summary
  const existing=Object.hasOwn(state.memories,id)?state.memories[id]:undefined
  if(existing){
    ensure(existing.version===2&&existing.story===target.story&&existing.text===text&&existing.origin===origin&&existing.use===use&&
      existing.sources.join()===sources.join(),'invalid-summary')
    return 'published'
  }
  const configuration=state.sessionConfigurations[state.sessions[target.story]?.configuration??'']
  if(!configuration?.automaticMemory)return 'stale'
  const history=pathTo(state,target.head).slice(1)
  const start=history.findIndex(row=>row.id===sources[0])
  if(start<0||!sources.every((source,index)=>history[start+index]?.id===source))return 'stale'
  ensure(rangeEnd(history,sources,start)>0,'invalid-summary')
  const versions=summariesOf(state,target.story)
  // Only the owner replaces what the owner changed.
  if(!revised&&origin==='model'&&versions.some(row=>byOwner(row)&&row.sources.join()===sources.join()))return 'stale'
  // Strictly later than the others, so that a rewritten summary wins even within the same millisecond.
  const created=versions.reduce((latest,row)=>Math.max(latest,row.created+1),at)
  const row:RangeSummary={id,version:2,kind:'summary',story:target.story,sources:[...sources],audience:'*',text,origin,created,...(use?{use}:{})}
  ensure(validSummary(state,row),'invalid-summary')
  state.memories[id]=row
  return 'published'
}

/** Saves the owner's version of a summary that the branch uses now. The version it replaces stays in the records. */
export function reviseSummary(state:State,branch:string,change:{id:string;replaces:string;text:string;use:Use},at:number):'published'|'stale'{
  const target=Object.hasOwn(state.branches,branch)?state.branches[branch]:undefined
  ensure(target,'unknown-branch')
  const old=coveringSummaries(state,target.story,pathTo(state,target.head).slice(1),0).find(row=>row.id===change.replaces)
  if(!old)return 'stale'
  const {id,text,use}=change
  if(text===old.text&&use===(old.use??'auto'))return 'published'
  return publishSummary(state,branch,{id,sources:old.sources,text,origin:text===old.text?old.origin:'owner',...(use==='auto'?{}:{use})},at,true)
}
