// How well the world engine tells a change that happened from one that a tracker only claims.
// Usage: node --import tsx scripts/measure-world-evidence.mts [--all]    Invented and stored texts. Sends nothing to a provider.
import {readFileSync} from 'node:fs'
import {ompTrackers} from '../packages/core/src/index.ts'
import {activeSlots,newWorld,proseOf,readWorld,stepWorld,evidenceIn,nameKey,type ActiveReply} from '../packages/world-engine/src/index.ts'
import {defaultTrackers,reply,withRecords} from '../test/fixtures/world-stories.ts'
import {unseenTransitions,lastTransitions,laterTransitions,transitions,type Transition} from '../test/fixtures/world-transitions.ts'
import {everybodyStories} from '../test/fixtures/everybody-stories.ts'

const contract={...defaultTrackers,trackers:ompTrackers.map(row=>row.id)},none={shared:new Set<string>(),players:new Set<string>()}
const record=({kind,name,from,to}:Transition,after:boolean)=>kind==='owner'||kind==='gone'?
    ['obs_inventory',[['Owner',kind==='gone'?'Lena':after?to!:from!],['Item',name],['Quantity',kind==='gone'&&after?'0':'1'],['Condition','Good'],['Notes','Unknown']]] as const:
  kind==='dead'?['obs_npc',[['Name',name],['Location','Unknown'],['Activity','Unknown'],['Condition',after?'Dead':'Well'],['Availability','Unknown']]] as const:
  ['obs_quest',[['Title',name],['State',after?'Completed':'Active'],['Objective','Unknown'],['Progress','Unknown'],['Reward','Unknown']]] as const
const step=(row:Transition,prose:string,after:boolean,place:number,cast:string):ActiveReply=>({id:'r'+place,place,prose,
  claims:readWorld(withRecords(reply({at:'Hall',present:cast},prose),record(row,after)),contract)})
const attribute={owner:'owner',dead:'condition',gone:'quantity',done:'state'} as const
for(const [title,set] of [['First set',transitions],['Second set',laterTransitions],['Third set',lastTransitions],['Unseen set',unseenTransitions]] as const){
const count={right:0,wrong:0,missed:0,held:0},wrong:string[]=[],missed:string[]=[]
const cast=[...new Set(set.flatMap(row=>[row.from,row.to,row.kind==='dead'?row.name:undefined].filter(name=>name!==undefined)))].join('; ')
for(const row of set){
  const world=newWorld()
  stepWorld(world,step(row,'It begins.',false,2,cast),none);stepWorld(world,step(row,row.text,true,4,cast),none)
  const slot=activeSlots(world).find(slot=>slot.name===row.name&&slot.attribute===attribute[row.kind])!,applied=!slot.waits
  if(applied&&row.happened)count.right++
  else if(applied){count.wrong++;wrong.push(`[${row.about}] ${row.text}`)}
  else if(row.happened){count.missed++;missed.push(row.text)}
  else count.held++
}
console.log(title+', changes claimed by a tracker:',set.length)
console.log(JSON.stringify({...count,precision:count.right/(count.right+count.wrong),coverage:count.right/(count.right+count.missed)}))
console.log('Applied by mistake:\n '+wrong.join('\n '));console.log('Left waiting although it happened:\n '+missed.join('\n '))
}

// Stored texts, with claims nobody made: everything named as the property of everybody, and everybody dead.
const leak=JSON.parse(readFileSync('test/fixtures/leak-answers.json','utf8')) as {runs:{text:string}[][]}
const texts=[...leak.runs.flat().map(row=>row.text),...everybodyStories.flatMap(story=>story.passages.flatMap(row=>row.lines.map(line=>line[1])))]
const things=['lantern','key','letter','knife','boat','rope','book','ring','map','bottle','coin','paper','compass','slate','chalk','cake','shoes','carta','chave','faca','livro','lanterna','barco','anel']
let claims=0;const taken:string[]=[]
for(const text of texts){
  const prose=proseOf(text),people=[...new Set(prose.match(/(?<=[\p{Ll},"] )\p{Lu}\p{Ll}{2,}/gu)??[])],tells=evidenceIn(prose,{players:new Set(),names:()=>people.map(nameKey)})
  for(const who of people)for(const claim of [{kind:'end',how:'dead',name:who} as const,...things.filter(thing=>prose.toLowerCase().includes(thing)).map(item=>({kind:'owner',item,to:who}) as const)]){
    claims++
    if(tells(claim)==='told')taken.push(claim.kind==='owner'?`${claim.item} → ${claim.to}: ${prose.split(/(?<=[.!?])\s+/).filter(row=>row.toLowerCase().includes(claim.item)&&row.includes(claim.to)).join(' | ').slice(0,260)}`:`dead ${claim.name}`)
  }
}
console.log(`Stored texts: ${texts.length}, claims tried: ${claims}, taken: ${taken.length} (to be read by hand)\n `+taken.join('\n '))
