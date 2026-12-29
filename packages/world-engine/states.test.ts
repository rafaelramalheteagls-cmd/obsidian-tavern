import {describe,expect,test} from 'vitest'
import {projectStates,projectWorld,readWorld,stateLimits,type WorldMessage} from './src/index.ts'
import {defaultTrackers,reply,withRecords} from '../../test/fixtures/world-stories.ts'
import type {FieldRows} from '../../test/fixtures/omp.ts'

const contract={...defaultTrackers,trackers:[...defaultTrackers.trackers,'obs-T04','obs-T05','obs-T06','obs-T12','obs-T15']}
type Record=readonly [string,FieldRows]
const said=(...records:Record[])=>withRecords(reply({at:'Quay',present:'Ana'},'Rain.'),...records)
const messages=(...replies:Record[][]):WorldMessage[]=>replies.map((records,index)=>({id:'m'+index,place:index+1,claims:readWorld(said(...records),contract)}))
const npc=(name:string,location:string,condition='Unknown'):Record=>['obs_npc',[['Name',name],['Location',location],['Activity','Unknown'],['Condition',condition],['Availability','Unknown']]]
const item=(owner:string,name:string,quantity='1'):Record=>['obs_inventory',[['Owner',owner],['Item',name],['Quantity',quantity],['Condition','Good'],['Notes','Unknown']]]
const quest=(title:string,state:string):Record=>['obs_quest',[['Title',title],['State',state],['Objective','Unknown'],['Progress','Unknown'],['Reward','Unknown']]]
const short=(...replies:Record[][])=>projectStates(messages(...replies)).entities.map(({name,owner,values,others})=>({name,...(owner?{owner}:{}),...(others?{others}:{}),
  values:Object.fromEntries(values.map(row=>[row.by+' '+row.attribute,[row.now.value.text,...row.now.value.or??[]].join(' / ')+' @'+row.now.place]))}))

describe('what is not said',()=>{
  test('an item, a person or a quest that later replies leave out stays, with the message that named it',()=>{
    expect(short([item('Ana','Copper key'),npc('Ivo','Pier'),quest('Raise the lantern','Active')],[],[item('Ana','Rope')])).toEqual([
      {name:'Copper key',owner:'Ana',values:{'T05 quantity':'1 @1','T05 condition':'Good @1'}},{name:'Ivo',values:{'T15 location':'Pier @1'}},
      {name:'Raise the lantern',values:{'T06 state':'Active @1'}},{name:'Rope',owner:'Ana',values:{'T05 quantity':'1 @3','T05 condition':'Good @3'}}])
  })
  test('an empty tracker, "Unknown" and a missing field erase nothing',()=>{
    expect(short([npc('Ivo','Pier','Hurt')],[['obs_npc',[['State','None']]]],[npc('Ivo','Unknown','Unknown')],[['obs_npc',[['Name','Ivo'],['Activity','Asleep']]]],[item('Ana','None')]))
      .toEqual([{name:'Ivo',values:{'T15 location':'Pier @1','T15 condition':'Hurt @1','T15 activity':'Asleep @4'}}])
  })
  test('a tracker that is off is not read, even when a reply has it',()=>{
    expect(readWorld(said(npc('Ivo','Pier')),defaultTrackers)).toMatchObject({states:[],damagedStates:0})
    expect(readWorld(said(npc('Ivo','Pier')),undefined).states).toEqual([])
  })
})

describe('what does not add up',()=>{
  test('two values in one reply are both kept, and the next reply settles it',()=>{
    expect(short([npc('Ivo','Pier')],[npc('Ivo','Mill'),npc('Ivo','Harbor')])).toEqual([{name:'Ivo',values:{'T15 location':'Mill / Harbor @2'}}])
    const [ivo]=projectStates(messages([npc('Ivo','Pier')],[npc('Ivo','Mill'),npc('Ivo','Harbor')],[npc('Ivo','Harbor')])).entities
    expect(ivo!.values[0]).toMatchObject({now:{value:{text:'Harbor'},place:3},changes:2,before:[{value:{text:'Pier'}},{value:{text:'Mill',or:['Harbor']}}]})
  })
  test('the same values in another order, or with other capitals, are no change',()=>{
    const [ivo]=projectStates(messages([npc('Ivo','Mill'),npc('Ivo','Harbor')],[npc('IVO','harbor'),npc('Ivo','MILL')])).entities
    expect(ivo!.values[0]).toMatchObject({changes:0,last:2,now:{place:1}})
  })
  test('two trackers that say different things of one message are pointed out, and older words are not',()=>{
    const party=(location:string):Record=>['obs_party',[['Name','Ivo'],['Role','Guide'],['Condition','Unknown'],['Location',location]]]
    const differs=(...replies:Record[][])=>projectStates(messages(...replies)).entities[0]!.values.filter(row=>row.differs).map(row=>row.by+' '+row.attribute)
    expect(differs([party('Mill'),npc('Ivo','Harbor')])).toEqual(['T12 location','T15 location'])
    expect(differs([party('Mill'),npc('Ivo','mill')])).toEqual([])
    expect(differs([party('Mill')],[npc('Ivo','Harbor')])).toEqual([])
  })
})

describe('who and what it is',()=>{
  test('an item with another owner is another entry, and each points at the other',()=>{
    expect(short([item('Ana','Rope')],[item('Rui','Rope')]).map(({name,owner,others})=>[name,owner,others])).toEqual([['Rope','Ana',['Rui']],['Rope','Rui',['Ana']]])
  })
  test('a name that two cards have is marked, and nothing is said about which one it is',()=>{
    const rows=messages([npc('Maria','Inn'),npc('Ivo','Pier')]),world=projectWorld(rows,[{ref:'a',kind:'character',name:'Maria'},{ref:'b',kind:'character',name:'Maria'}])
    const shared=new Set(world.people.filter(row=>row.shared).map(row=>row.name))
    expect(projectStates(rows,name=>shared.has(name)).entities.map(row=>[row.name,row.shared])).toEqual([['Maria',true],['Ivo',undefined]])
  })
  test('names that are only alike stay apart',()=>{
    expect(short([npc('Maria Lima','Inn')],[npc('Maria','Mill')]).map(row=>row.name)).toEqual(['Maria Lima','Maria'])
  })
})

test('damaged blocks are counted and left out, without a doubt about scenes and relationships',()=>{
  const bad:Record=['obs_status',[['Name','Ana'],['HP','many']]]
  expect(readWorld(said(bad,npc('Ivo','Pier')),contract)).toMatchObject({status:'read',damagedStates:1,states:[{name:'Ivo'}]})
})

test('long chats keep the newest values and a limited list',()=>{
  const many=projectStates(messages(...Array.from({length:60},(_,index)=>[npc('Ivo','Place '+index)]))).entities[0]!.values[0]!
  expect(many.changes).toBe(59);expect(many.before).toHaveLength(stateLimits.before);expect(many.before.at(-1)!.value.text).toBe('Place 58')
  const crowd=projectStates(messages(...Array.from({length:6},(_,part)=>Array.from({length:100},(_,index)=>npc('Guard '+(part*100+index),'Gate')))))
  expect(crowd.entities).toHaveLength(stateLimits.entities);expect(crowd.limited).toBe(true)
})

test('accents tell two people, items and values apart, and other ways to write the same letters do not',()=>{
  expect(short([npc('Avó','Cozinha')],[npc('Avô','Pomar')]).map(row=>row.name)).toEqual(['Avó','Avô'])
  expect(short([item('Ana','Maçã')],[item('Ana','Maca')]).map(row=>row.name)).toEqual(['Maçã','Maca'])
  expect(short([npc('Jose\u0301','Quay')],[npc(' JOSÉ','Quay')]).map(row=>row.name)).toEqual(['Jose\u0301'])
  // What was in the kitchen is not what the orchard says of somebody else.
  expect(projectStates(messages([npc('Avó','Cozinha')],[npc('Avô','Pomar')])).entities.map(row=>row.values[0]!.changes)).toEqual([0,0])
})
