// Part 1 of docs/plans/OLD_TRACKERS_TEST.md. Invented stories, the bundled preset, requests of the real app. Sends nothing to a provider.
// Usage: node --import tsx scripts/measure-old-trackers.mts [--lines]    Prints sizes and counts, never the text of the preset.
import {readFileSync} from 'node:fs'
import {fallback} from '../packages/core/src/index.ts'
import {nameKey} from '../packages/world-engine/src/index.ts'
import {trackerStories,truths,writtenReplies} from '../test/fixtures/tracker-stories.ts'
import {closed,fullReplies,holding,keyOf,listed,requestsOf,sameValue,toldLines} from '../test/tracker-requests.ts'

const preset=readFileSync('bundled/obsidian-preset.json','utf8'),first=14
const cost=(rows:readonly {content:string}[])=>rows.reduce((sum,row)=>sum+fallback.message(row as never),0),median=(rows:number[])=>rows.sort((a,b)=>a-b)[rows.length>>1]
// The rules of a preset run through one queue for each process, so their form is assembled one after the other.
let turn:Promise<unknown>=Promise.resolve()
const alone=<T>(work:()=>Promise<T>):Promise<T>=>{const next=turn.then(work);turn=next.catch(()=>{});return next}
const runs=await Promise.all(trackerStories.flatMap(story=>[32_000,64_000].map(async limit=>{
  // The next message of the player, as the story goes on. After the last reply there is none.
  const asks=story.rows.slice(first,-1).map((_,index)=>({at:first+index,ask:story.rows[first+index+1]!.user}))
  const [today,lean,newest]=await Promise.all([requestsOf(story,'today',limit,asks,preset),alone(()=>requestsOf(story,'lean',limit,asks,preset)),requestsOf(story,'newest',limit,asks,preset)])
  return {story,limit,today,lean,newest}
})))
const words=(text:string)=>new Set(nameKey(text).match(/[\p{L}\p{N}]{3,}/gu)??[])
for(const {story,limit,today,lean,newest:other} of runs){
  const all=truths(story),replies=writtenReplies(story),hard=new Set(story.rows.flatMap(row=>Object.keys(row.slips??{})))
  const count={lines:0,wrong:0,wrongOnSlips:0,over:0,values:0,back:0,needed:0,neededBack:0,beyond:0,beyondBack:0,newestKeeps:0,newestStale:0},shown:string[]=[]
  for(const [index,seen] of lean.entries()){
    const before=today[index]!,truth=all[seen.at]!,right=new Map(holding(truth).map(row=>[keyOf(row),row])),lines=toldLines(seen.state,story)
    const kindOf=(name:string)=>truth.things.has(name)?'item' as const:truth.goals.has(name)?'quest' as const:'pair' as const,told=new Map<string,string>()
    for(const {line,name,values} of lines){
      const kind=kindOf(name),row=truth.things.get(name),goal=truth.goals.get(name)
      const over=!!(row&&closed.test(row.condition)||goal&&closed.test(goal.state)),bad=!over&&(!values.length||values.some(({field,value})=>{
        const now=(row??goal??truth.bonds.get(name))?.[field as never] as unknown
        return field!=='reward'&&(now===undefined||!sameValue(String(now),value))
      }))
      count.lines++;if(over)count.over++;if(bad){count.wrong++;if(hard.has(name))count.wrongOnSlips++}
      if(over||bad)shown.push(`after reply ${seen.at}: ${over?'OVER ':'WRONG '}${line}`)
      for(const {field,value} of values)told.set(keyOf({kind,name,field}),value)
    }
    const newest=new Set(replies.slice(seen.at+1-fullReplies,seen.at+1).flatMap(listed).filter(row=>right.has(keyOf(row))&&sameValue(row.value,right.get(keyOf(row))!.value)).map(keyOf))
    const inTrackers=(from:readonly number[])=>new Set(from.flatMap(at=>listed(replies[at]!)).filter(row=>right.has(keyOf(row))&&sameValue(row.value,right.get(keyOf(row))!.value)).map(keyOf))
    const older=inTrackers(before.sent.filter(at=>at<=seen.at-fullReplies)),ever=inTrackers(replies.keys().take(seen.at+1).toArray())
    const asked=words(seen.ask),named=(name:string)=>[...words(name)].some(word=>asked.has(word)),here=new Set(story.rows[seen.at]!.present)
    for(const [key,row] of right){
      // Numbers, goals and bonds are only in trackers. The text tells who has what, and in what state, where it changed.
      const inText=row.kind==='item'&&lean[index]!.sent.includes(truth.since.get(key)!)
      if(newest.has(key)||inText||!ever.has(key))continue
      const owner=row.kind==='item'?truth.things.get(row.name)!.owner:row.name,needed=row.kind==='quest'||here.has(owner)||named(owner)||named(row.name),back=told.has(key)&&sameValue(told.get(key)!,row.value)
      const kept=other[index]!.messages.flatMap(message=>listed(message.content)).filter(value=>keyOf(value)===key).at(-1)
      if(older.has(key)){count.values++;if(kept&&sameValue(kept.value,row.value))count.newestKeeps++;else if(kept)count.newestStale++;if(back)count.back++;if(needed){count.needed++;if(back)count.neededBack++;else shown.push(`after reply ${seen.at}: MISSING ${row.name} ${row.field} ${row.value}`)}}
      else if(needed){count.beyond++;if(back)count.beyondBack++}
    }
  }
  console.log(JSON.stringify({story:story.id,limit,requests:lean.length,turnsToday:median(today.map(row=>row.sent.length)),turnsLean:median(lean.map(row=>row.sent.length)),turnsNewest:median(other.map(row=>row.sent.length)),
    gain:[...new Set(lean.map((row,index)=>row.sent.length-today[index]!.sent.length))].sort((a,b)=>a-b),tokensToday:median(today.map(row=>cost(row.messages))),tokensLean:median(lean.map(row=>cost(row.messages))),tokensNewest:median(other.map(row=>cost(row.messages))),
    stateTokens:[median(lean.map(row=>fallback.output(row.state))),Math.max(...lean.map(row=>fallback.output(row.state)))]}))
  console.log('  ',JSON.stringify(count))
  if(process.argv.includes('--lines'))console.log([...new Set(shown)].join('\n'))
}
process.exit()
