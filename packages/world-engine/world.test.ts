import {describe,expect,test} from 'vitest'
import {compareWorlds,listedPeople,projectWorld,readWorld,similarNames,type WorldMessage,type WorldState} from './src/index.ts'
import {defaultTrackers,reply,worldStories,type Pair} from '../../test/fixtures/world-stories.ts'

const messages=(texts:readonly string[]):WorldMessage[]=>texts.map((text,index)=>({id:'m'+index,place:index+1,claims:readWorld(text,defaultTrackers)}))
const name=(world:WorldState,id:string)=>world.people.find(person=>person.id===id)!.name
const one=(pair:Pair)=>reply({at:'Quay',present:'Ana, Rui'},'Rain.',[pair])

describe.each(worldStories)('$title ($language)',story=>{
  const known=[{ref:'c',kind:'character' as const,name:story.character},{ref:'p',kind:'persona' as const,name:story.persona}]
  test.each(story.turns.map((turn,index)=>({index,...turn})))('after reply $index',({index,expected})=>{
    const world=projectWorld(messages(story.turns.slice(0,index+1).map(turn=>turn.reply)),known)
    expect(world.scene.location?.value).toBe(expected.location)
    expect(world.scene.present?.value.map(row=>name(world,row.person))).toEqual(expected.present)
    expect(world.people.map(person=>person.name)).toEqual(expected.people)
    expect(world.people.flatMap((person,at)=>person.similar.filter(id=>world.people.findIndex(row=>row.id===id)>at).map(id=>[person.name,name(world,id)]))).toEqual(expected.similar)
    const [from,to,affinity,trust]=expected.pair!
    expect(world.relations.find(row=>name(world,row.from)===from&&name(world,row.to)===to)?.now.value).toMatchObject({affinity,trust})
    expect(world.relations.flatMap(row=>row.conflicts)).toEqual([])
  })
})

test('without trackers, or without their contract, a story has only the people of its cards',()=>{
  const known=[{ref:'c',kind:'character' as const,name:'Ana'}]
  const plain:WorldMessage[]=[{id:'a',place:1,claims:readWorld('Ana is at the quay with Rui.',defaultTrackers)},{id:'b',place:2,claims:readWorld(one(['Ana','Rui',50,50,'0','0']),undefined)}]
  expect(plain.map(row=>row.claims.status)).toEqual(['none','none'])
  const world=projectWorld(plain,known)
  expect(world).toMatchObject({scene:{},relations:[]})
  expect(world.people).toEqual([{id:'p1',name:'Ana',names:['Ana'],known:['character'],similar:[]}])
})

test('a damaged block is left out and the whole ones around it are read',()=>{
  const text=one(['Ana','Rui',60,50,'0','0'])
  expect(readWorld(text,defaultTrackers).status).toBe('read')
  const cut=readWorld(text.slice(0,text.indexOf('Trust:')),defaultTrackers)
  expect(cut).toMatchObject({status:'partial',relations:[],scenes:[{location:'Quay'}]})
  expect(readWorld(text.replace('Affinity: 60','Affinity: high'),defaultTrackers)).toMatchObject({status:'partial',relations:[]})
  expect(readWorld(text.replace('Location: Quay\n',''),defaultTrackers).scenes).toEqual([])
  expect(readWorld(text,{...defaultTrackers,trackers:['obs-T01']}).relations).toEqual([])
})

test('a relationship with its fields in another order, or without one of them, is still read',()=>{
  const text=one(['Ana','Rui',60,50,'+2','0']),moved=text.replace('Trust: 50\n','').replace('TrustChange: 0','TrustChange: 0\nTrust: 50')
  expect(moved).not.toBe(text)
  for(const changed of [moved,text.replace('Bond: Acquaintance\n','').replace('Dynamic: Polite\n','')])
    expect(readWorld(changed,defaultTrackers)).toMatchObject({status:'read',relations:[{from:'Ana',to:'Rui',affinity:60,trust:50,affinityChange:2}]})
  expect(readWorld(text.replace('Trust: 50','Trust: 50\nTrust: 90'),defaultTrackers)).toMatchObject({status:'partial',relations:[]})
})

test('a step after a damaged block is not called wrong, and the one after it is checked again',()=>{
  const lost=one(['Ana','Rui',60,50,'+10','0']).replace('Affinity: 60','Affinity: high')
  const conflicts=(...rest:string[])=>projectWorld(messages([one(['Ana','Rui',50,50,'0','0']),...rest]),[]).relations[0]!.conflicts
  expect(conflicts(lost,one(['Ana','Rui',62,50,'+2','0']))).toEqual([])
  expect(conflicts(lost,one(['Ana','Rui',62,50,'+2','0']),one(['Ana','Rui',80,50,'+2','0']))).toMatchObject([{kind:'change',place:4}])
})

test('presence keeps what the reply adds and cuts no name by guessing',()=>{
  expect(listedPeople('Rowan Reed; Mira Vale; Tobb Kell (ferryman, down on the slipway); ferryman approaching (unseen)')).toEqual([
    {name:'Rowan Reed'},{name:'Mira Vale'},{name:'Tobb Kell',note:'ferryman, down on the slipway'},{name:'ferryman approaching',note:'unseen'}])
  expect(listedPeople('Hent at the east landing, Ana — asleep')).toEqual([{name:'Hent at the east landing'},{name:'Ana',note:'asleep'}])
  expect(listedPeople('Ana, Bruno e Carla')).toEqual([{name:'Ana'},{name:'Bruno'},{name:'Carla'}])
  // Real replies group a party between semicolons. A title after a name is not a second person.
  const names=(text:string)=>listedPeople(text)?.map(row=>row.name)
  expect(names('Helena Duarte; Kazuma, Aqua, Megumin, Darkness; Luna at the counter')).toEqual(['Helena Duarte','Kazuma','Aqua','Megumin','Darkness','Luna at the counter'])
  expect(names('Helena; Kazuma, Megumin e Aqua (na porta)')).toEqual(['Helena','Kazuma, Megumin e Aqua'])
  expect(names('Rui; Ana, Captain; Bento, the baker, asleep')).toEqual(['Rui','Ana, Captain','Bento, the baker, asleep'])
  expect(listedPeople('the ferry and its poler')).toEqual([{name:'the ferry and its poler'}])
  expect(listedPeople('Ninguém')).toEqual([])
  expect(listedPeople('Unknown')).toBeUndefined()
})

test('names that look alike are suggested, never joined',()=>{
  for(const [a,b] of [['Rowan','Rowan Reed'],['Andorinha','Andorinho'],['Hent at the east landing','Hent crossing the river'],['Mario','Maria'],['José','Jose'],['avó','avô']])expect(similarNames(a!,b!)).toBe(true)
  for(const [a,b] of [['Ana','Eva'],['Maria Lima','Maria Souza'],['Bo','Bob'],['Ana Lima','Rui Lima']])expect(similarNames(a!,b!)).toBe(false)
  const world=projectWorld(messages([reply({at:'Quay',present:'Mario, Maria'},'Rain.')]),[])
  expect(world.people.map(person=>person.name)).toEqual(['Mario','Maria'])
})

test('one card with two names is one person, and a name that two personas share is marked',()=>{
  const world=projectWorld(messages([reply({at:'Quay',present:'Old Name, New Name, Ana'},'Rain.')]),[
    {ref:'c',kind:'character',name:'New Name'},{ref:'c',kind:'character',name:'Old Name'},{ref:'p1',kind:'persona',name:'Ana'},{ref:'p2',kind:'persona',name:'Ana'}])
  expect(world.people.map(({name,names,shared})=>({name,names,shared}))).toEqual([{name:'New Name',names:['New Name','Old Name'],shared:undefined},{name:'Ana',names:['Ana'],shared:true}])
  expect(world.scene.present?.value).toHaveLength(2)
})

test('relationships are directed, keep their history and show a contradiction',()=>{
  const world=projectWorld(messages([one(['Ana','Rui',50,50,'0','0']),one(['Rui','Ana',10,10,'0','0']),one(['Ana','Rui',50,50,'0','0']),
    one(['Ana','Rui',55,50,'+5','0']),one(['Ana','Rui',80,50,'+2','0'])]),[])
  expect(world.relations).toHaveLength(2)
  const row=world.relations[0]!
  expect(row.history.map(item=>[item.place,item.value.affinity])).toEqual([[1,50],[4,55],[5,80]])
  expect(row.conflicts).toMatchObject([{kind:'change',place:5}])
  const both=projectWorld(messages([reply({at:'Quay',present:'Ana, Rui'},'Rain.',[['Ana','Rui',50,50,'0','0'],['Ana','Rui',90,50,'0','0']])]),[])
  expect(both.relations[0]!.conflicts).toMatchObject([{kind:'values',values:[{affinity:50},{affinity:90}]}])
})

test('comparing worlds names what changed in each direction',()=>{
  const texts=worldStories[0]!.turns.map(turn=>turn.reply),at=(count:number)=>projectWorld(messages(texts.slice(0,count)),[])
  expect(compareWorlds(at(3),at(3))).toEqual([])
  const forward=compareWorlds(at(1),at(3))
  expect(forward).toEqual(expect.arrayContaining([{kind:'location',before:'Old market',after:'Mill'},{kind:'arrived',person:'Maria'},{kind:'left',person:'Maria Lima'},{kind:'met',person:'Maria Souza'}]))
  expect(forward).toContainEqual(expect.objectContaining({kind:'relation',from:'Maria Lima',to:'Rui',before:expect.objectContaining({affinity:50}),after:expect.objectContaining({affinity:52})}))
  expect(compareWorlds(at(3),at(1))).toHaveLength(forward.length)
})

test('random paths: the world of a path never holds a value of another',()=>{
  let seed=7
  const random=(limit:number)=>(seed=(seed*1103515245+12345)%2147483648)%limit
  type Node={parent:number;text:string;mark:string}
  const nodes:Node[]=[]
  for(let index=0;index<240;index++){
    const mark='Mark'+index+'x'
    nodes.push({parent:index?Math.max(0,index-1-random(6)):-1,mark,text:random(5)?reply({at:'Place '+mark,present:mark+', Ana'},'Rain.',[[mark,'Ana',random(101),50,'Unknown','0']]):'No trackers.'})
  }
  for(let round=0;round<40;round++){
    const path:Node[]=[]
    for(let at=random(nodes.length);at>=0;at=nodes[at]!.parent)path.unshift(nodes[at]!)
    const world=projectWorld(messages(path.map(node=>node.text)),[]),own=new Set(path.map(node=>node.mark))
    expect(projectWorld(messages(path.map(node=>node.text)),[])).toEqual(world)
    for(const mark of JSON.stringify(world).match(/Mark\d+x/g)??[])expect(own.has(mark)).toBe(true)
  }
})

test('limits hold the lists and say so',()=>{
  const crowd=(from:number)=>reply({at:'Fair',present:Array.from({length:60},(_,index)=>'Guest'+(from+index)+'q').join('; ')},'Noise.')
  const world=projectWorld(messages(Array.from({length:6},(_,index)=>crowd(index*60))),[])
  expect(world.people).toHaveLength(300)
  expect(world.limited).toBe(true)
})
