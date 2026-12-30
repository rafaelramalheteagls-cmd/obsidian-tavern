// What the world engine leaves in doubt, for docs/plans/PRAGMATIC_STATE.md: in invented changes and in the 48 stored answers of a real model.
// Usage: node --import tsx scripts/measure-world-doubts.mts [--read]    Sends nothing to a provider.
import {readFileSync} from 'node:fs'
import {fallback,ompTrackers} from '../packages/core/src/index.ts'
import {activeSlots,nameKey,newWorld,readOmp,stepWorld,type ActiveNames,type ActiveWorld} from '../packages/world-engine/src/index.ts'
import {trackerStories,truths,writtenReplies} from '../test/fixtures/tracker-stories.ts'
import {defaultTrackers,reply,withRecords} from '../test/fixtures/world-stories.ts'
import {lastTransitions,laterTransitions,transitions,unseenTransitions,type Transition} from '../test/fixtures/world-transitions.ts'
import {trackerMoments} from '../test/tracker-moments.ts'
import {listed} from '../test/tracker-requests.ts'

const contract={...defaultTrackers,trackers:ompTrackers.map(row=>row.id)},none:ActiveNames={shared:new Set(),players:new Set()}
const add=(into:Record<string,number>,key:string)=>{into[key]=(into[key]??0)+1}

const field={owner:'owner',dead:'condition',gone:'quantity',done:'state'} as const
const record=(row:Transition,after:boolean)=>row.kind==='owner'||row.kind==='gone'?
    ['obs_inventory',[['Owner',row.kind==='gone'?'Lena':after?row.to!:row.from!],['Item',row.name],['Quantity',row.kind==='gone'&&after?'0':'1'],['Condition','Good'],['Notes','Unknown']]] as const:
  row.kind==='dead'?['obs_npc',[['Name',row.name],['Location','Unknown'],['Activity','Unknown'],['Condition',after?'Dead':'Well'],['Availability','Unknown']]] as const:
  ['obs_quest',[['Title',row.name],['State',after?'Completed':'Active'],['Objective','Unknown'],['Progress','Unknown'],['Reward','Unknown']]] as const
for(const [title,set] of [['known',[...transitions,...laterTransitions,...lastTransitions]],['unseen',unseenTransitions]] as const){
  const happened:Record<string,number>={},not:Record<string,number>={}
  for(const row of set){
    const world=newWorld(),cast=[...new Set([row.from,row.to].filter(name=>name!==undefined))].join('; ')||'Lena'
    const step=(prose:string,after:boolean,place:number)=>stepWorld(world,{id:'r'+place,place,...readOmp(withRecords(reply({at:'Hall',present:cast},prose),record(row,after)),contract),prose},none)
    step('It begins.',false,2);step(row.text,true,4)
    const slot=activeSlots(world).find(slot=>slot.name===row.name&&slot.attribute===field[row.kind])!
    add(row.happened?happened:not,slot.waits?.why??'applied')
  }
  console.log(title,'invented changes. Happened:',happened,'Did not:',not)
}

type Key={get:(kind:string,name:string,attribute:string)=>string|undefined}
/** What is so by the answer key, written before any state was computed. */
const keyOf=(story:typeof trackerStories[number],at:number):Key=>{
  const {things,goals,bonds}=truths(story)[at]!
  return {get:(kind,name,attribute)=>{
    const row=kind==='item'?things.get(name):kind==='quest'?goals.get(name):kind==='pair'?bonds.get(name.split(' → ')[0]!):undefined,value=(row as Record<string,unknown>|undefined)?.[attribute]
    return value===undefined?undefined:String(value)
  }}
}
const same=(a:string|undefined,b:string)=>a!==undefined&&nameKey(a)===nameKey(b)
/** Of the values the key knows: what the engine is sure of, and for what waits whether the older or the newer value is right. */
function count(world:ActiveWorld,key:Key,into:Record<string,number>,note:(line:string)=>void){
  for(const {kind,name,attribute,value,waits,over} of activeSlots(world)){
    const right=key.get(kind,name,attribute)
    if(right===undefined)continue
    const said=waits?'doubt: '+(same(waits.value,right)?'new value right':same(value,right)?'old value right':'neither')+' ('+waits.why+')':(over?'over':'sure')+': '+(same(value,right)?'right':'wrong')
    add(into,said)
    if(!said.endsWith(': right')&&!said.includes('new value right'))note([name,attribute,(value??'-')+(waits?' => '+waits.value:''),'key: '+right,said].join(' | '))
  }
}
const follow=(story:typeof trackerStories[number],last:number)=>{
  const world=newWorld(),names={shared:new Set<string>(),players:new Set([nameKey(story.player)])}
  for(const [at,text] of writtenReplies(story).slice(0,last+1).entries())stepWorld(world,{id:'r'+at,place:2*at+2,...readOmp(text,contract)},names)
  return {world,names}
}
// The two invented stories of 30 replies, whose trackers are wrong only where the author planned it.
for(const story of trackerStories){
  // `every`: the same values after each reply, so one doubt that lasts counts many times.
  const end:Record<string,number>={},every:Record<string,number>={},wrong=new Set<string>()
  for(const at of story.rows.keys())count(follow(story,at).world,keyOf(story,at),at===story.rows.length-1?end:every,line=>wrong.add(line))
  console.log('Story '+story.id+', after the last reply:',end,'\nAfter every other reply:',every)
  if(process.argv.includes('--read'))console.log([...wrong].join('\n'))
}
// One real reply after such a story. Its trackers were written by glm-5.3-flash.
const listedValues:Record<string,number>={},states:Record<string,number>={},differ=new Map<string,number>(),odd=new Map<string,number>(),distinct=new Map<string,string>()
let answers=0
for(const file of ['tracker-answers','tracker-answers-second'])for(const answer of (JSON.parse(readFileSync('test/fixtures/'+file+'.json','utf8')) as {answers:{moment:string;text:string}[]}).answers){
  const moment=trackerMoments.find(row=>row.id===answer.moment)!,story=trackerStories.find(row=>row.id===moment.story)!,key=keyOf(story,moment.at),{world,names}=follow(story,moment.at)
  answers++
  for(const {kind,name,field,value} of listed(answer.text)){
    const right=key.get(kind,name,field)
    if(right===undefined){add(listedValues,'not in the key');continue}
    add(listedValues,(kind==='item'&&field==='owner'?'owner':kind==='pair'&&field!=='bond'?'number':'other')+(same(right,value)?' same as before':' differs'))
    if(!same(right,value)&&!(kind==='pair'&&field!=='bond'))differ.set([name,field,right+' => '+value].join(' | '),(differ.get([name,field,right+' => '+value].join(' | '))??0)+1)
  }
  stepWorld(world,{id:'answer',place:2*moment.at+4,...readOmp(answer.text,contract)},names)
  count(world,key,states,line=>odd.set(line,(odd.get(line)??0)+1))
  for(const {kind,name,attribute,waits} of activeSlots(world)){
    const right=key.get(kind,name,attribute)
    if(waits&&right!==undefined)distinct.set([story.id,name,attribute,waits.value].join('|'),same(waits.value,right)?'new value right':'not')
  }
}
console.log('\nReal answers:',answers,'\nWhat their trackers list, against the key before the answer:',listedValues,'\nThe engine after them:',states)
console.log('Longer lines with both values, tokens each:',(['Brass sextant: owner probably Corin (Maud until message 6)','Dar o recado a Benta: provavelmente Concluída (Ativa até a mensagem 12)']).map(text=>fallback.output('[message 44] '+text)))
console.log('Different doubts:',distinct.size,'with the new value right:',[...distinct.values()].filter(row=>row==='new value right').length)
if(process.argv.includes('--read'))console.log('\nListed otherwise than before, to be read by hand:\n'+[...differ].map(([a,b])=>b+'x '+a).join('\n')+'\n\nNot simply right:\n'+[...odd].map(([a,b])=>b+'x '+a).join('\n'))
