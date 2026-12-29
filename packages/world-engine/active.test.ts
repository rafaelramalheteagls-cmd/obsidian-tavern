import {expect,it} from 'vitest'
import {ompTrackers} from '@tavern/core'
import {activeLimits,activeSlots,copyWorld,nameKey,newWorld,proseOf,readWorld,recentTransitions,saidBefore,stepWorld,undoWorld,type ActiveReply,type ActiveWorld} from './src/index.ts'
import {tell} from '../../test/active-world.ts'
import {defaultTrackers,reply,withRecords,type Pair} from '../../test/fixtures/world-stories.ts'
import type {FieldRows} from '../../test/fixtures/omp.ts'

// The rules of docs/plans/WORLD_ENGINE_ACTIVE.md, on invented replies.

const contract={...defaultTrackers,trackers:ompTrackers.map(row=>row.id)}
type Turn={id?:string;prose:string;pairs?:Pair[];records?:(readonly [string,FieldRows])[];cut?:true}
const item=(owner:string,name:string,quantity='1',condition='Good')=>['obs_inventory',[['Owner',owner],['Item',name],['Quantity',quantity],['Condition',condition],['Notes','Unknown']]] as const
const quest=(title:string,state:string)=>['obs_quest',[['Title',title],['State',state],['Objective','Unknown'],['Progress','Unknown'],['Reward','Unknown']]] as const
const npc=(name:string,location:string,condition='Well')=>['obs_npc',[['Name',name],['Location',location],['Activity','Unknown'],['Condition',condition],['Availability','Unknown']]] as const
const path=(turns:Turn[]):ActiveReply[]=>turns.map(({id,prose,pairs=[],records=[],cut},index)=>({id:id??'r'+(index+1),place:2*index+2,prose,...(cut?{cut}:{}),
  claims:readWorld(withRecords(reply({at:'Quay',present:'Ana, Rui'},prose,pairs),...records),contract)}))
const names=(shared:string[]=[],player='')=>({shared:new Set(shared.map(nameKey)),players:new Set(player?[nameKey(player)]:[])})
const advance=(replies:readonly ActiveReply[],own=names())=>{const state=newWorld();for(const row of replies)stepWorld(state,row,own);return state}
const world=(turns:Turn[],shared?:string[])=>advance(path(turns),names(shared))
const shown=(state:ActiveWorld)=>({slots:activeSlots(state),counts:state.counts,recent:recentTransitions(state),several:[...state.several].sort()})
const things=(state:ActiveWorld)=>activeSlots(state).filter(row=>row.kind!=='scene')
const at=(state:ReturnType<typeof advance>,name:string,attribute:string)=>activeSlots(state).find(row=>row.name===name&&row.attribute===attribute)

it('follows a story without asking anybody',()=>{
  const state=world([
    {prose:'Ana shows her lantern.',records:[item('Ana','Lantern'),quest('Find the ferry','Active'),npc('Ivo','Pier')]},
    {prose:'Ivo walks up to the mill.',records:[item('Ana','Lantern'),npc('Ivo','Mill')]},
    {prose:'Ana gives Rui the lantern for good. The ferry is found.',records:[item('Rui','Lantern'),quest('Find the ferry','Completed')]}])
  expect(at(state,'Ivo','location')).toMatchObject({value:'Mill',since:4,source:'r2'})
  expect(at(state,'Lantern','owner')).toMatchObject({value:'Rui',since:6})
  expect(at(state,'Find the ferry','state')).toMatchObject({value:'Completed',over:true})
  expect(activeSlots(state).filter(row=>row.waits)).toEqual([])
  expect(state.counts).toMatchObject({waited:0,settled:0,dropped:0})
  expect(at(state,'','location')).toMatchObject({value:'Quay',since:2,told:6})
  expect(at(state,'','present')).toMatchObject({value:'Ana; Rui'})
  expect(recentTransitions(state).find(row=>row.attribute==='owner'&&row.from)).toMatchObject({from:'Ana',to:'Rui',message:'r3',result:'applied'})
})
it('does not take an owner or an end that only the tracker tells, and takes it once the text does',()=>{
  const start:Turn={prose:'Ana holds up the lantern.',records:[item('Ana','Lantern')]},slip:Turn={prose:'It rains on the quay.',records:[item('Rui','Lantern')]}
  // The model copies its own tracker: three times is no proof.
  const waiting=world([start,slip,slip,slip])
  expect(at(waiting,'Lantern','owner')).toMatchObject({value:'Ana',waits:{value:'Rui',place:4,why:'not-in-text'}})
  expect(at(world([start,slip,start]),'Lantern','owner')?.waits).toBeUndefined()
  expect(at(world([start,slip,{prose:'Rui lifts his lantern.',records:[item('Rui','Lantern')]}]),'Lantern','owner')).toMatchObject({value:'Rui',since:6})
  const lost=world([start,{prose:'It rains.',records:[item('Ana','Lantern','0')]}])
  expect(at(lost,'Lantern','quantity')).toMatchObject({value:'1',waits:{value:'0'}})
})
it('does not look for the name of the player, whom the text calls you',()=>{
  const turns:Turn[]=[{prose:'Ana holds up the lantern.',records:[item('Ana','Lantern')]},{prose:'She hands you the lantern.',records:[item('Rui','Lantern')]}]
  expect(at(advance(path(turns),names([],'Rui')),'Lantern','owner')).toMatchObject({value:'Rui'})
  // The thing itself still has to be named.
  expect(at(advance(path([turns[0]!,{prose:'You wait.',records:[item('Rui','Lantern')]}]),names([],'Rui')),'Lantern','owner')).toMatchObject({value:'Ana',waits:{value:'Rui'}})
})
it('silence ends nothing, and what is over does not come back by itself',()=>{
  const paid:Turn={prose:'Ana has paid the debt.',records:[quest('The debt','Completed')]}
  expect(at(world([{prose:'A debt.',records:[quest('The debt','Active')]},{prose:'Rain.'},{prose:'Wind.'}]),'The debt','state')).toMatchObject({value:'Active',told:2})
  expect(at(world([paid,{prose:'Rain.',records:[quest('The debt','Active')]}]),'The debt','state')).toMatchObject({value:'Completed',over:true,waits:{why:'after-its-end'}})
})
it('checks the numbers of a relationship',()=>{
  const pair=(to:number,step:string):Turn=>({prose:'Ana nods.',pairs:[['Ana','Rui',to,50,step,'0']]})
  expect(at(world([pair(50,'0'),pair(52,'+2')]),'Ana → Rui','affinity')).toMatchObject({value:'52'})
  expect(at(world([pair(50,'0'),pair(70,'+2')]),'Ana → Rui','affinity')).toMatchObject({value:'50',waits:{value:'70',why:'number'}})
  // The next correct reply clears the slip.
  expect(at(world([pair(50,'0'),pair(70,'+2'),pair(51,'+1')]),'Ana → Rui','affinity')).toMatchObject({value:'51'})
  expect(at(world([pair(50,'0'),pair(90,'+40')]),'Ana → Rui','affinity')?.waits?.value).toBe('90')
})
it('keeps two values of one reply, and a name that two cards share, apart from the state',()=>{
  const both=world([{prose:'Ivo is here.',records:[npc('Ivo','Pier')]},{prose:'Ivo is somewhere.',records:[npc('Ivo','Mill'),npc('Ivo','Inn')]}])
  expect(at(both,'Ivo','location')).toMatchObject({value:'Pier',waits:{why:'two-values'}})
  expect(at(world([{prose:'Ivo is here.',records:[npc('Ivo','Pier')]}],['Ivo']),'Ivo','location')).toMatchObject({waits:{why:'shared-name'}})
})
it('knows that two people can have the same kind of thing',()=>{
  const state=world([{prose:'Ana has a rope.',records:[item('Ana','Rope','1','Worn')]},{prose:'Rain.',records:[item('Ana','Rope','1','Worn'),item('Rui','Rope','3')]},{prose:'Rain.',records:[item('Rui','Rope','3')]}])
  expect(things(state).map(row=>[row.entity,row.attribute,row.value,row.waits])).toEqual([
    ['item:rope@ana','condition','Worn',undefined],['item:rope@ana','owner','Ana',undefined],['item:rope@ana','quantity','1',undefined],
    ['item:rope@rui','condition','Good',undefined],['item:rope@rui','owner','Rui',undefined],['item:rope@rui','quantity','3',undefined]])
})
it('takes nothing from a reply that was cut',()=>{
  const whole:Turn={prose:'Ivo is here.',records:[npc('Ivo','Pier')]}
  expect(shown(world([whole,{prose:'Ivo runs to the',records:[npc('Ivo','Mill')],cut:true}]))).toEqual(shown(world([whole])))
})
it('takes one tracker where two speak of the same person in other words',()=>{
  const party=['obs_party',[['Name','Ivo'],['Role','Scout'],['Condition','Fine'],['Location','By the river']]] as const
  const state=world([{prose:'Ivo waits.',records:[party,npc('Ivo','Pier')]}])
  expect(at(state,'Ivo','location')).toMatchObject({value:'Pier'})
  expect(at(state,'Ivo','party role')).toMatchObject({value:'Scout'})
  expect(things(state).some(row=>row.waits)).toBe(false)
})
it('follows a number again after a change it could not read',()=>{
  const pair=(to:number,step:string):Turn=>({prose:'Ana nods.',pairs:[['Ana','Rui',to,50,step,'0']]})
  const state=world([pair(50,'0'),pair(57,'+2'),pair(58,'+1')])
  expect(at(state,'Ana → Rui','affinity')).toMatchObject({value:'58'})
  expect(state.counts).toMatchObject({waited:1,settled:1,dropped:0})
})
it('leaves out trackers and thoughts from the text of the story, also a block that never ends',()=>{
  expect(proseOf('<obs_world>\nPresent: Ana\n</obs_world>\nRain. <obs_letter>Dear Rui</obs_letter>\n<obs_nexus>\n<obs_mind>Ivo').trim()).toBe('Rain. <obs_letter>Dear Rui</obs_letter>')
})

/** Repeatable, so that a failure can be seen again. */
const dice=(seed:number)=>()=>{seed=seed*1664525+1013904223>>>0;return seed/2**32}
it('is the same whether read from zero or step by step, over random swipes, branches and hidden replies',()=>{
  const roll=dice(7),pick=<T>(rows:readonly T[])=>rows[Math.floor(roll()*rows.length)]!
  let made=0
  const turn=():Turn=>{
    const people=['Ana','Rui','Ivo'],step=Math.floor(roll()*9)-4
    return {id:'m'+made++,prose:pick(['Rain.','Ivo and the lantern.','Ana gives Rui the rope.','Ivo dies. The debt is paid.']),
      pairs:roll()<.6?[['Ana','Rui',50+step,50,step<0?String(step):'+'+step,'0']]:[],...(roll()<.05?{cut:true as const}:{}),
      records:[...roll()<.7?[npc('Ivo',pick(['Pier','Mill']),pick(['Well','Dead']))]:[],...roll()<.7?[item(pick(people),'Lantern',pick(['1','0']))]:[],
        ...roll()<.4?[item(pick(people),'Rope'),item(pick(people),'Rope')]:[],...roll()<.4?[quest('The debt',pick(['Active','Paid']))]:[]]}
  }
  let turns=Array.from({length:30},turn),state=advance(path(turns))
  for(let round=0;round<300;round++){
    const back=Math.floor(roll()*Math.min(12,turns.length)),keep=turns.slice(0,turns.length-back),next=[...keep,...Array.from({length:Math.floor(roll()*12)},turn)]
    // A copy is what a new branch starts from. The state it came from must not notice.
    const old=shown(state),fork=copyWorld(state)
    for(let i=0;i<back;i++)expect(undoWorld(fork)).toBe(true)
    for(const row of path(next).slice(keep.length))stepWorld(fork,row,names())
    expect(shown(state)).toEqual(old)
    // Only the newest changes are kept; what they add up to is the same.
    const {recent,...fresh}=shown(advance(path(next))),{recent:own,...now}=shown(fork)
    expect(now).toEqual(fresh);expect(recent.slice(-own.length||recent.length)).toEqual(own)
    expect(new Set(recent.map(row=>row.id)).size).toBe(recent.length)
    turns=next.length?next:[turn()];state=next.length?fork:advance(path(turns))
    if(state.steps.length<13)state=advance(path(turns))
  }
})
it('cannot take back more than it kept, and says so',()=>{
  const state=advance(path(Array.from({length:activeLimits.steps+5},()=>({prose:'Rain.'}))))
  for(let i=0;i<activeLimits.steps;i++)expect(undoWorld(state)).toBe(true)
  expect(undoWorld(state)).toBe(false)
})
it('says what was not repeated for a while, without what is over or in doubt',()=>{
  const state=world([{prose:'Ana.',records:[item('Ana','Lantern'),quest('Debt','Paid'),npc('Ivo','Pier')]},{prose:'Rain.',records:[npc('Ivo','Pier')]}])
  expect(saidBefore(state,4).filter(row=>row.kind!=='scene').map(row=>row.name+' '+row.attribute)).toEqual(['Lantern condition','Lantern owner','Lantern quantity'])
  expect(saidBefore(state,1)).toEqual([])
})
it('tells a prompt only what matters and can no longer be read there',()=>{
  const state=world([
    {prose:'Ana holds the lantern. Ivo is at the pier.',records:[item('Ana','Lantern'),npc('Ivo','Pier'),npc('Olga','Tower'),quest('Find the ferry','Active'),quest('Old debt','Active')]},
    {prose:'The old debt is paid.',records:[quest('Old debt','Completed')]},
    {prose:'Rain.'},{prose:'Rui takes the lantern?',records:[npc('Rui','Quay')]}])
  const need={visible:7,present:['Ana','Rui'],asked:'Where is Ivo?',room:200,cost:(text:string)=>Math.ceil(text.length/3)}
  expect(tell(state,need)).toEqual(['[message 2] Ivo: condition Well; location Pier','[message 2] Lantern: condition Good; owner Ana; quantity 1','[message 2] Find the ferry: state Active'])
  // Everything is still in the messages that go out: nothing is added, and the request stays as it is.
  expect(tell(state,{...need,visible:1})).toEqual([])
  expect(tell(state,{...need,room:20})).toEqual(['[message 2] Ivo: condition Well; location Pier'])
  const doubt=world([{prose:'Ana holds the lantern.',records:[item('Ana','Lantern')]},{prose:'Rain.',records:[item('Rui','Lantern')]}])
  expect(tell(doubt,{...need,asked:'The lantern?'}).join()).not.toMatch(/Rui|owner/)
})
