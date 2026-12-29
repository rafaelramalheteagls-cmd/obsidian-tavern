import {expect,it} from 'vitest'
import {readWorld} from '../packages/world-engine/src/index.ts'
import {ompTrackers} from '../packages/core/src/index.ts'
import {advance,named,tell,type Reply} from './active-world.ts'
import {defaultTrackers,reply,withRecords,type Pair} from './fixtures/world-stories.ts'
import type {FieldRows} from './fixtures/omp.ts'

// Tries the rules of docs/plans/WORLD_ENGINE_ACTIVE.md. Invented replies; the app does not use any of this.

const contract={...defaultTrackers,trackers:ompTrackers.map(row=>row.id)}
type Turn={id?:string;prose:string;pairs?:Pair[];records?:(readonly [string,FieldRows])[];cut?:true}
const item=(owner:string,name:string,quantity='1',condition='Good')=>['obs_inventory',[['Owner',owner],['Item',name],['Quantity',quantity],['Condition',condition],['Notes','Unknown']]] as const
const quest=(title:string,state:string)=>['obs_quest',[['Title',title],['State',state],['Objective','Unknown'],['Progress','Unknown'],['Reward','Unknown']]] as const
const npc=(name:string,location:string,condition='Well')=>['obs_npc',[['Name',name],['Location',location],['Activity','Unknown'],['Condition',condition],['Availability','Unknown']]] as const
const path=(turns:Turn[]):Reply[]=>turns.map(({id,prose,pairs=[],records=[],cut},index)=>({id:id??'r'+(index+1),place:2*index+2,prose,...(cut?{cut}:{}),
  claims:readWorld(withRecords(reply({at:'Quay',present:'Ana, Rui'},prose,pairs),...records),contract)}))
const world=(turns:Turn[],shared?:(name:string)=>boolean)=>advance(path(turns),shared)
const at=(state:ReturnType<typeof advance>,name:string,attribute:string)=>state.slots.find(row=>row.name===name&&row.attribute===attribute)

it('follows a story without asking anybody',()=>{
  const state=world([
    {prose:'Ana shows her lantern.',records:[item('Ana','Lantern'),quest('Find the ferry','Active'),npc('Ivo','Pier')]},
    {prose:'Ivo walks up to the mill.',records:[item('Ana','Lantern'),npc('Ivo','Mill')]},
    {prose:'Ana gives Rui the lantern for good. The ferry is found.',records:[item('Rui','Lantern'),quest('Find the ferry','Completed')]}])
  expect(at(state,'Ivo','location')).toMatchObject({value:'Mill',since:4,source:'r2'})
  expect(at(state,'Lantern','owner')).toMatchObject({value:'Rui',since:6})
  expect(at(state,'Find the ferry','state')).toMatchObject({value:'Completed',over:true})
  expect(state.slots.filter(row=>row.waits)).toEqual([])
  expect(state.log.find(row=>row.attribute==='owner'&&row.from)).toMatchObject({from:'Ana',to:'Rui',message:'r3',result:'applied'})
})
it('does not take an owner or an end that only the tracker tells, and takes it once the text does',()=>{
  const start:Turn={prose:'Ana holds up the lantern.',records:[item('Ana','Lantern')]},slip:Turn={prose:'It rains on the quay.',records:[item('Rui','Lantern')]}
  // The model copies its own tracker: three times is no proof.
  const waiting=world([start,slip,slip,slip])
  expect(at(waiting,'Lantern','owner')).toMatchObject({value:'Ana',waits:{value:'Rui',place:4,why:'not in the story text'}})
  expect(at(world([start,slip,start]),'Lantern','owner')?.waits).toBeUndefined()
  expect(at(world([start,slip,{prose:'Rui lifts his lantern.',records:[item('Rui','Lantern')]}]),'Lantern','owner')).toMatchObject({value:'Rui',since:6})
  const lost=world([start,{prose:'It rains.',records:[item('Ana','Lantern','0')]}])
  expect(at(lost,'Lantern','quantity')).toMatchObject({value:'1',waits:{value:'0'}})
})
it('does not look for the name of the player, whom the text calls you',()=>{
  const turns:Turn[]=[{prose:'Ana holds up the lantern.',records:[item('Ana','Lantern')]},{prose:'She hands you the lantern.',records:[item('Rui','Lantern')]}]
  expect(at(advance(path(turns),undefined,'Rui'),'Lantern','owner')).toMatchObject({value:'Rui'})
  // The thing itself still has to be named.
  expect(at(advance(path([turns[0]!,{prose:'You wait.',records:[item('Rui','Lantern')]}]),undefined,'Rui'),'Lantern','owner')).toMatchObject({value:'Ana',waits:{value:'Rui'}})
})
it('silence ends nothing, and what is over does not come back by itself',()=>{
  const paid:Turn={prose:'Ana has paid the debt.',records:[quest('The debt','Completed')]}
  expect(at(world([{prose:'A debt.',records:[quest('The debt','Active')]},{prose:'Rain.'},{prose:'Wind.'}]),'The debt','state')).toMatchObject({value:'Active',told:2})
  expect(at(world([paid,{prose:'Rain.',records:[quest('The debt','Active')]}]),'The debt','state')).toMatchObject({value:'Completed',over:true,waits:{why:'back after its end'}})
})
it('checks the numbers of a relationship',()=>{
  const pair=(to:number,step:string):Turn=>({prose:'Ana nods.',pairs:[['Ana','Rui',to,50,step,'0']]})
  expect(at(world([pair(50,'0'),pair(52,'+2')]),'Ana → Rui','affinity')).toMatchObject({value:'52'})
  expect(at(world([pair(50,'0'),pair(70,'+2')]),'Ana → Rui','affinity')).toMatchObject({value:'50',waits:{value:'70',why:'number does not follow'}})
  // The next correct reply clears the slip.
  expect(at(world([pair(50,'0'),pair(70,'+2'),pair(51,'+1')]),'Ana → Rui','affinity')).toMatchObject({value:'51'})
  expect(at(world([pair(50,'0'),pair(90,'+40')]),'Ana → Rui','affinity')?.waits?.value).toBe('90')
})
it('keeps two values of one reply, and a name that two cards share, apart from the state',()=>{
  const both=world([{prose:'Ivo is here.',records:[npc('Ivo','Pier')]},{prose:'Ivo is somewhere.',records:[npc('Ivo','Mill'),npc('Ivo','Inn')]}])
  expect(at(both,'Ivo','location')).toMatchObject({value:'Pier',waits:{why:'two values'}})
  expect(at(world([{prose:'Ivo is here.',records:[npc('Ivo','Pier')]}],name=>name==='Ivo'),'Ivo','location')).toMatchObject({waits:{why:'shared name'}})
})
it('knows that two people can have the same kind of thing',()=>{
  const state=world([{prose:'Ana has a rope.',records:[item('Ana','Rope','1','Worn')]},{prose:'Rain.',records:[item('Ana','Rope','1','Worn'),item('Rui','Rope','3')]},{prose:'Rain.',records:[item('Rui','Rope','3')]}])
  expect(state.slots.filter(row=>row.attribute!=='notes').map(row=>[row.entity,row.attribute,row.value,row.waits])).toEqual([
    ['item:rope@ana','owner','Ana',undefined],['item:rope@ana','quantity','1',undefined],['item:rope@ana','condition','Worn',undefined],
    ['item:rope@rui','owner','Rui',undefined],['item:rope@rui','quantity','3',undefined],['item:rope@rui','condition','Good',undefined]])
})
it('takes nothing from a reply that was cut',()=>{
  expect(world([{prose:'Ivo is here.',records:[npc('Ivo','Pier')]},{prose:'Ivo runs to the',records:[npc('Ivo','Mill')],cut:true}])).toEqual(world([{prose:'Ivo is here.',records:[npc('Ivo','Pier')]}]))
})
it('gives each path its own state, and the same path always the same one',()=>{
  const turns=Array.from({length:40},(_,index):Turn=>({id:'x'+index,prose:index%3?'Ivo and the lantern.':'Rain.',
    pairs:[['Ana','Rui',50+index%7,50,index%2?'+1':'0','0']],records:[npc('Ivo',['Pier','Mill','Inn'][index%3]!),item(index%5?'Ana':'Rui','Lantern')]}))
  const all=path(turns),whole=advance(all)
  expect(advance(structuredClone(all))).toEqual(whole)
  for(let cut=1;cut<40;cut++){
    const fork=[...all.slice(0,cut),...path([{id:'other',prose:'Ivo dies.',records:[npc('Ivo','Grave','Dead')]}]).map(row=>({...row,place:2*cut+2}))]
    expect(advance(fork).log.filter(row=>row.message!=='other')).toEqual(whole.log.filter(row=>all.slice(0,cut).some(item=>item.id===row.message)))
    expect(JSON.stringify(whole)).not.toContain('Grave')
  }
  // Transitions have an identity of their own, so that telling them twice changes nothing.
  expect(new Set(whole.log.map(row=>row.id)).size).toBe(whole.log.length)
})
it('tells a prompt only what matters and can no longer be read there',()=>{
  const state=world([
    {prose:'Ana holds the lantern. Ivo is at the pier.',records:[item('Ana','Lantern'),npc('Ivo','Pier'),npc('Olga','Tower'),quest('Find the ferry','Active'),quest('Old debt','Active')]},
    {prose:'The old debt is paid.',records:[quest('Old debt','Completed')]},
    {prose:'Rain.'},{prose:'Rui takes the lantern?',records:[npc('Rui','Quay')]}])
  const need={visible:7,present:['Ana','Rui'],asked:'Where is Ivo?',room:200,cost:(text:string)=>Math.ceil(text.length/3)}
  expect(tell(state,need)).toEqual(['[message 2] Ivo: location Pier; condition Well','[message 2] Lantern: owner Ana; quantity 1; condition Good','[message 2] Find the ferry: state Active'])
  // Everything is still in the messages that go out: nothing is added, and the request stays as it is.
  expect(tell(state,{...need,visible:1})).toEqual([])
  expect(tell(state,{...need,room:20})).toEqual(['[message 2] Ivo: location Pier; condition Well'])
  const doubt=world([{prose:'Ana holds the lantern.',records:[item('Ana','Lantern')]},{prose:'Rain.',records:[item('Rui','Lantern')]}])
  expect(tell(doubt,{...need,asked:'The lantern?'}).join()).not.toMatch(/Rui|owner/)
})
it('finds a name in the text by any of its longer words',()=>{
  expect([named('A lanterna cai.','Lanterna azul'),named('O avô ri.','Avó'),named('Rain.','Ana')]).toEqual([true,false,false])
})
