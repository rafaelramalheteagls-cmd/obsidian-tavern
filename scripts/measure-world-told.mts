// What requests would be told of the world: right, wrong, needless, recovered, and what it costs.
// Usage: node --expose-gc --import tsx scripts/measure-world-told.mts    Invented replies and scripted answers. Sends nothing to a provider.
import {mkdtempSync,rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {nextConfiguration,ompTrackers,withHistoryTrim} from '../packages/core/src/index.ts'
import {SqliteRepository} from '../packages/database/src/index.ts'
import {activeSlots,nameKey,newWorld,readWorld,stepWorld,tellState} from '../packages/world-engine/src/index.ts'
import {WorldEngine} from '../apps/server/src/world-engine.ts'
import type {DocumentStore} from '../apps/server/src/platform.ts'
import {worldHost} from '../test/fixtures/world-host.ts'
import {defaultTrackers,reply,withRecords} from '../test/fixtures/world-stories.ts'
import {laterTransitions,lastTransitions,transitions,unseenTransitions,type Transition} from '../test/fixtures/world-transitions.ts'

const contract={...defaultTrackers,trackers:ompTrackers.map(row=>row.id)},none={shared:new Set<string>(),players:new Set<string>()}
const field={owner:'owner',dead:'condition',gone:'quantity',done:'state'} as const
const values=(row:Transition)=>row.kind==='owner'?[row.from!,row.to!]:row.kind==='dead'?['Well','Dead']:row.kind==='gone'?['1','0']:['Active','Completed']
const record=(row:Transition,value:string)=>row.kind==='owner'||row.kind==='gone'?
    ['obs_inventory',[['Owner',row.kind==='gone'?'Lena':value],['Item',row.name],['Quantity',row.kind==='gone'?value:'1'],['Condition','Good'],['Notes','Unknown']]] as const:
  row.kind==='dead'?['obs_npc',[['Name',row.name],['Location','Unknown'],['Activity','Unknown'],['Condition',value],['Availability','Unknown']]] as const:
  ['obs_quest',[['Title',row.name],['State',value],['Objective','Unknown'],['Progress','Unknown'],['Reward','Unknown']]] as const
const rows=(set:readonly Transition[],later:'copies'|'corrects',oldRule:boolean)=>{
  const cast=[...new Set(set.flatMap(row=>[row.from,row.to].filter(name=>name!==undefined)))].join('; ')
  const count={right:0,wrong:0,silent:0,waiting:0}
  for(const row of set){
    const world=newWorld(),[before,after]=values(row) as [string,string],truth=row.happened?after:before
    const step=(prose:string,value:string,place:number)=>stepWorld(world,{id:'r'+place,place,prose,claims:readWorld(withRecords(reply({at:'Hall',present:cast||'Lena'},prose),record(row,value)),contract)},none)
    step('It begins.',before,2);step(row.text,after,4)
    // The model goes on listing what its last tracker said, or sees its mistake in the next reply.
    for(let place=6;place<=26;place+=2)step('It rains.',row.happened||later==='copies'?after:before,place)
    // The rule before this change: the names in the text were enough.
    const words=(name:string)=>nameKey(name).split(/\P{L}+/u).filter(word=>word.length>2),named=(name:string)=>words(name).some(word=>nameKey(row.text).split(/\P{L}+/u).includes(word))
    if(oldRule){const value=named(row.name)&&(row.kind!=='owner'||named(row.to!))?after:undefined;count[value===undefined?'silent':value===truth?'right':'wrong']++;continue}
    const slot=activeSlots(world).find(slot=>slot.name===row.name&&slot.attribute===field[row.kind])
    if(slot?.waits)count.waiting++
    const line=tellState(world,{sent:()=>false,asked:row.name,players:new Set(),room:600,cost:texts=>texts.join('\n').length/4}).find(line=>line.text.includes(row.name))?.text
    const says=(value:string)=>!!line&&new RegExp('(?:: |; )'+field[row.kind]+' '+value+'(?:;|$)').test(line)
    // Something over is not told, and that is right for a thing or quest that is over.
    if(says(truth))count.right++
    else if(says(truth===after?before:after))count.wrong++
    else count.silent++
  }
  return count
}
const all={'the first three sets':[...transitions,...laterTransitions,...lastTransitions],'the unseen set':unseenTransitions}
for(const [title,set] of Object.entries(all)){
  console.log(`Told to a request long after, ${title} (${set.length} changes that a tracker claims, ${set.filter(row=>!row.happened).length} of them false)`)
  console.table({'names were enough, tracker copies itself':rows(set,'copies',true),'now, tracker copies itself':rows(set,'copies',false),'now, tracker sees its mistake':rows(set,'corrects',false)})
}

// Whole requests through the app. The preset asks for full lists in every reply; a model may also list only what changed.
const root=mkdtempSync(join(tmpdir(),'world-told-')),files=new Map<string,string>()
const documents:DocumentStore={read:name=>files.get(name)??null,write:(name,text)=>{files.set(name,text)},create:(name,text)=>{files.set(name,text)},exists:name=>files.has(name),remove:name=>{files.delete(name)}}
const item=(owner:string,name:string,condition:string)=>['obs_inventory',[['Owner',owner],['Item',name],['Quantity','1'],['Condition',condition],['Notes','Unknown']]] as const
const quest=(name:string)=>['obs_quest',[['Title',name],['State','Active'],['Objective','Unknown'],['Progress','Unknown'],['Reward','Unknown']]] as const
const things=['Lantern','Compass','Ledger','Harpoon','Violin','Dagger','Cookbook','Telescope','Whistle','Brooch'],length=60
try{
  for(const full of [true,false])for(const ask of [false,true]){
    files.clear()
    const repo=new SqliteRepository(join(root,`${full}-${ask}.sqlite`)),chat=await worldHost(repo,documents)
    repo.write(state=>{
      const session=state.sessions[state.branches[chat.branch]!.story]!
      state.sessionConfigurations.trim={...nextConfiguration(state.sessionConfigurations[session.configuration]!,'trim',Date.now()),model:withHistoryTrim(undefined)!,...(ask?{worldState:true}:{})}
      session.configuration='trim'
    })
    const owners=new Map(things.map((name,index)=>[name,index%2?'Ana':'Helena'])),listed=()=>[...owners].map(([name,who])=>item(who,name,'Good')),times:number[]=[]
    let recovered=0,needless=0,wrong=0,told=0,tokens=0,lost=0
    for(let i=0;i<length;i++){
      const changes=i>0&&i%5===0&&i<=40,name=things[(i/5)%things.length]!,to=owners.get(name)==='Ana'?'Helena':'Ana'
      if(changes)owners.set(name,to)
      const records=full||!i?[...listed(),quest('Find the ferry')]:changes?[item(to,name,'Good')]:[]
      const started=performance.now()
      const end=await chat.say(withRecords(reply({at:'Quay',present:'Ana, Helena'},(changes?`${to==='Ana'?'Helena':'Ana'} gives ${to} the ${name.toLowerCase()}. `:'')+'The rain falls over the quay and the ferry waits. '.repeat(160)),...records))
      if(end.status!=='accepted')throw Error('not accepted: '+JSON.stringify(end))
      if(i>=length-10)times.push(performance.now()-started)
      // This request was made before the reply it brought.
      const truth=new Map(owners);if(changes)truth.set(name,to==='Ana'?'Helena':'Ana')
      const sent=chat.requests.at(-1)!.map(row=>row.content),state=sent.find(text=>text.includes('How things last stood'))??'',rest=sent.filter(text=>text!==state).join('\n')
      if(i<length-10)continue
      for(const [name,who] of truth){
        const visible=rest.includes('Item: '+name),line=new RegExp('\\] '+name+': .*owner (\\w+)').exec(state)
        if(line){told++;if(line[1]!==who)wrong++;else if(visible)needless++;else recovered++}else if(!visible)lost++
      }
      tokens+=Math.ceil(Buffer.byteLength(state)/4)
    }
    console.log(JSON.stringify({lists:full?'full in every reply':'only what changed',state:ask?'on':'off',requests:10,owners:things.length*10,told,recovered,needless,wrong,lost,tokensPerRequest:Math.round(tokens/10),msPerReply:Math.round(times.reduce((a,b)=>a+b)/times.length)}))
    if(ask&&!full){
      // The cost of asking alone, with the world already read, and what it keeps.
      const state=chat.app.story(chat.branch),view=chat.app.view(chat.branch,state),heap=()=>{(globalThis as {gc?:()=>void}).gc?.();return process.memoryUsage().heapUsed}
      const engine=new WorldEngine(repo,()=>false),before=heap()
      engine.follow(state,view);await engine.settled()
      const kept=heap()-before,runs=Array.from({length:50},()=>{const from=performance.now();engine.telling(state,view,view.history)!({sent:new Set(),room:600,cost:texts=>texts.join('\n').length/4});return performance.now()-from}).sort((a,b)=>a-b)
      console.log(JSON.stringify({askMs:Math.round(runs[25]!*10)/10,worstAskMs:Math.round(runs.at(-1)!*10)/10,keptKB:Math.round(kept/1000)}))
    }
    await chat.host.close();
  }
}finally{try{rmSync(root,{recursive:true,force:true})}catch{/* Windows may still hold a file for a moment. */}}
