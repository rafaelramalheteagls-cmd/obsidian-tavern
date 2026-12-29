// Part 1 of docs/plans/OLD_TRACKERS_TEST.md. Invented stories, the bundled preset, requests of the real app. Sends nothing to a provider.
// Usage: node --import tsx scripts/measure-old-trackers.mts [32000|64000] [--lines]    Prints sizes and counts, never the text of the preset.
//        node --import tsx scripts/measure-old-trackers.mts sender    Whether the test app would send some of them exactly, on this computer.
import {readFileSync} from 'node:fs'
import {fallback} from '../packages/core/src/index.ts'
import {nameKey} from '../packages/world-engine/src/index.ts'
import {trackerStories,truths,writtenReplies} from '../test/fixtures/tracker-stories.ts'
import {hashOf} from '../test/leak-moments.ts'
import {closed,fullReplies,holding,keyOf,listed,requestsOf,sameValue,toldLines,type Form,type Seen} from '../test/tracker-requests.ts'
import {rehearsalHost} from './rehearsal-host.mts'

const preset=readFileSync('bundled/obsidian-preset.json','utf8'),first=14,sender=process.argv.includes('sender'),limit=Number(process.argv.find(arg=>/^\d+$/.test(arg))??32_000)
const cost=(rows:readonly {content:string}[])=>rows.reduce((sum,row)=>sum+fallback.message(row as never),0),median=(rows:number[])=>rows.sort((a,b)=>a-b)[rows.length>>1]
const words=(text:string)=>new Set(nameKey(text).match(/[\p{L}\p{N}]{3,}/gu)??[])
// The rules of a preset run through one queue for each process, so forms with rules are assembled one after the other.
let turn:Promise<unknown>=Promise.resolve()
const alone=<T>(work:()=>Promise<T>):Promise<T>=>{const next=turn.then(work);turn=next.catch(()=>{});return next}
// The next message of the player, as the story goes on. After the last reply there is none.
const forms=['today','lean','newest','both'] as const
const runs=await Promise.all(trackerStories.map(async story=>{
  const asks=(sender?[20,28]:story.rows.slice(first,-1).map((_,index)=>first+index)).map(at=>({at,ask:story.rows[at+1]!.user}))
  const seen=await Promise.all(forms.map(form=>form==='lean'||form==='both'?alone(()=>requestsOf(story,form,limit,asks,preset)):requestsOf(story,form,limit,asks,preset)))
  return {story,seen:Object.fromEntries(forms.map((form,index)=>[form,seen[index]!])) as Record<Form,Seen[]>}
}))
if(sender){
  const {app,sent,close}=await rehearsalHost('TEST trackers')
  const rows=runs.flatMap(({seen})=>[...seen.today,...seen.both])
  for(const row of rows){
    const messages=row.messages.map(({role,content})=>({role,content}))
    try{const got=await app.ask(row.story+row.at+row.form,messages,()=>{});console.log(row.story,row.at,row.form,got.status,sent.at(-1)===hashOf(messages)?'exact':'NOT EXACT')}
    catch(error){console.log(row.story,row.at,row.form,'NOT SENT:',(error as Error).message.slice(0,160),row.messages.map(message=>message.role![0]).join(''))}
  }
  await close();process.exit()
}
for(const {story,seen:{today,...others}} of runs){
  const all=truths(story),replies=writtenReplies(story)
  console.log(`\n${story.id}, ${limit} tokens, ${today.length} requests. Today: ${median(today.map(row=>row.sent.length))} turns, ${median(today.map(row=>cost(row.messages)))} tokens`)
  console.table(Object.fromEntries(Object.entries(others).map(([form,requests])=>{
    // `held`: values of old trackers that today's request has and the last replies do not. `gone`: those about somebody present or named that today's request does not have either.
    const count={lines:0,wrong:0,over:0,needless:0,held:0,kept:0,about:0,aboutKept:0,gone:0,goneBack:0,outdated:0},shown=new Set<string>()
    for(const [index,seen] of requests.entries()){
      const truth=all[seen.at]!,right=new Map(holding(truth).map(row=>[keyOf(row),row])),told=new Map<string,string>()
      const visible=new Map(seen.messages.filter(row=>row.content!==seen.state).flatMap(row=>listed(row.content)).map(row=>[keyOf(row),row.value]))
      for(const {line,name,values} of toldLines(seen.state,story)){
        const thing=truth.things.get(name),goal=truth.goals.get(name),kind=thing?'item' as const:goal?'quest' as const:'pair' as const
        const over=!!(thing&&closed.test(thing.condition)||goal&&closed.test(goal.state)),wrong=!over&&(!values.length||values.some(({field,value})=>{
          const now=(thing??goal??truth.bonds.get(name))?.[field as never] as unknown
          return field!=='reward'&&(now===undefined||!sameValue(String(now),value))
        }))
        count.lines++;if(over)count.over++;if(wrong)count.wrong++
        if(over||wrong)shown.add(`after reply ${seen.at}: ${over?'OVER':'WRONG'} ${line}`)
        for(const {field,value} of values){told.set(keyOf({kind,name,field}),value);if(sameValue(visible.get(keyOf({kind,name,field}))??'',value))count.needless++}
      }
      const says=(from:readonly number[])=>new Set(from.flatMap(at=>listed(replies[at]!)).filter(row=>right.has(keyOf(row))&&sameValue(row.value,right.get(keyOf(row))!.value)).map(keyOf))
      const newest=says(Array.from({length:fullReplies},(_,back)=>seen.at-back)),older=says(today[index]!.sent.filter(at=>at<=seen.at-fullReplies)),ever=says(Array.from({length:seen.at+1},(_,at)=>at))
      const asked=words(seen.ask),named=(name:string)=>[...words(name)].some(word=>asked.has(word)),here=new Set(story.rows[seen.at]!.present)
      for(const [key,row] of right){
        // Numbers, goals and bonds are only in trackers. The text tells who has what, and in what state, where it changed.
        if(newest.has(key)||!ever.has(key)||row.kind==='item'&&requests[index]!.sent.includes(truth.since.get(key)!))continue
        const owner=row.kind==='item'?truth.things.get(row.name)!.owner:row.name,about=row.kind==='quest'||here.has(owner)||named(owner)||named(row.name)
        const has=[visible.get(key),told.get(key)].some(value=>value!==undefined&&sameValue(value,row.value))
        if(older.has(key)){
          count.held++;if(has)count.kept++;else if(visible.has(key))count.outdated++
          if(about){count.about++;if(has)count.aboutKept++}
          if(!has)shown.add(`after reply ${seen.at}: MISSING ${row.name} ${row.field} ${row.value}`)
        }else if(about){count.gone++;if(has)count.goneBack++;else shown.add(`after reply ${seen.at}: GONE ${row.name} ${row.field} ${row.value}`)}
      }
    }
    if(process.argv.includes('--lines'))console.log(form+'\n'+[...shown].join('\n'))
    const gain=requests.map((row,index)=>row.sent.length-today[index]!.sent.length)
    return [form,{turns:median(requests.map(row=>row.sent.length)),gain:Math.min(...gain)+' to '+Math.max(...gain),tokens:median(requests.map(row=>cost(row.messages))),state:Math.max(...requests.map(row=>fallback.output(row.state))),...count}]
  })))
}
process.exit()
