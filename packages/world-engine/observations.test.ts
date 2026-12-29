import {readFileSync} from 'node:fs'
import {expect,it} from 'vitest'
import {ompTrackers} from '@tavern/core'
import {activeSlots,nameKey,newWorld,ompSource,readOmp,recentTransitions,stepWorld,tellState,undoWorld,type ActiveReply,type Observation,type ObservationSource,type Subject} from './src/index.ts'
import {defaultTrackers,reply,withRecords} from '../../test/fixtures/world-stories.ts'

// docs/architecture/EVIDENCE_BOUNDARY.md: the engine takes observations and does not know where they were written.

const keeper:ObservationSource={contract:1,id:'other',version:3,authority:'keeper'},witness:ObservationSource={...keeper,id:'heard',authority:'witness'}
const see=(source:ObservationSource,subject:Subject,attribute:string,value:string,rest:Partial<Observation>={}):Observation=>
  ({source,subject,attribute,value,modality:'fact',time:'lasting',span:{start:0,end:1},...rest})
const names=(shared:string[]=[])=>({shared:new Set(shared.map(nameKey)),players:new Set<string>()})
const run=(turns:[prose:string,...Observation[]][],shared?:string[])=>{
  const world=newWorld()
  turns.forEach(([prose,...observations],index)=>stepWorld(world,{id:'m'+index,place:index+1,prose,observations,people:['Ana','Rui','Ivo'],configuration:'c1'},names(shared)))
  return world
}
const at=(world:ReturnType<typeof run>,attribute:string)=>activeSlots(world).find(row=>row.attribute===attribute)
const lantern=(owner:string):Subject=>({kind:'item',name:'Lantern',owner}),pair:Subject={kind:'pair',from:'Ana',to:'Rui'},ivo:Subject={kind:'person',name:'Ivo'}

it('keeps the engine free of any preset: only the source of the trackers knows them',()=>{
  for(const file of ['names','observations','evidence','active','telling']){
    const code=readFileSync(new URL('./src/'+file+'.ts',import.meta.url),'utf8')
    expect(code,file).not.toMatch(/@tavern\/core|claims\.ts|omp-source|\bomp|\bobs[_-]|\bT\d\d\b|tracker/i)
  }
})
it('works from another source, with its own scale and words, without knowing it',()=>{
  const scale={least:-10,most:10,step:3},bond=(value:number,change?:number)=>see(keeper,pair,'esteem',String(value),{number:{scale,...(change===undefined?{}:{change})}})
  const world=run([['Ana nods.',bond(-9),see(keeper,lantern('Ana'),'owner','Ana')],['Ana nods.',bond(-10,-3)],['Ana gives Rui the lantern.',bond(-7,3),see(keeper,lantern('Rui'),'owner','Rui')]])
  expect(at(world,'esteem')).toMatchObject({value:'-7',since:3});expect(at(world,'owner')).toMatchObject({value:'Rui',source:'m2'})
  // Four is more than this source allows, although the trackers of Obsidian RP allow it.
  expect(at(run([['Ana nods.',bond(0)],['Ana nods.',bond(4,4)]]),'esteem')).toMatchObject({value:'0',waits:{value:'4',why:'number'}})
  expect(recentTransitions(world).find(row=>row.attribute==='owner'&&row.from)).toMatchObject({id:'m2\nitem:lantern\nowner',origin:{by:'other/3',span:{start:0,end:1},configuration:'c1'}})
})
it('gives no limits to a number whose source states none: it is a text that has to be told',()=>{
  const world=run([['Ana nods.',see(keeper,pair,'esteem','5')],['Ana nods.',see(keeper,pair,'esteem','6')]])
  expect(at(world,'esteem')).toMatchObject({value:'5',waits:{value:'6',why:'not-in-text'}})
})
it('takes nothing from a witness that the text does not tell, not even the first value or the place',()=>{
  const all=(source:ObservationSource)=>[see(source,lantern('Ana'),'owner','Ana'),see(source,ivo,'location','Mill',{time:'moving'}),see(source,{kind:'scene'},'location','Quay',{time:'moving'}),
    see(source,pair,'esteem','5',{number:{scale:{least:0,most:9,step:9}}})]
  expect(activeSlots(run([['It rains.',...all(witness)],['It rains.',...all(witness)]])).filter(row=>row.value!==undefined)).toEqual([])
  expect(activeSlots(run([['It rains.',...all(keeper)]])).filter(row=>row.value!==undefined)).toHaveLength(4)
  expect(at(run([['Ana takes the lantern.',see(witness,lantern('Ana'),'owner','Ana')]]),'owner')).toMatchObject({value:'Ana'})
})
it('never turns what is said, believed or wanted into the world, however well the text tells it',()=>{
  for(const modality of ['claim','belief','intention'] as const){
    const world=run([['Ana holds the lantern.',see(keeper,lantern('Ana'),'owner','Ana')],['Ana gives Rui the lantern.',see(keeper,lantern('Rui'),'owner','Rui',{modality}),see(keeper,lantern('Ana'),'owner','Ana',{modality})]])
    expect(activeSlots(world)).toEqual(activeSlots(run([['Ana holds the lantern.',see(keeper,lantern('Ana'),'owner','Ana')],['Ana gives Rui the lantern.']])))
    expect(world.several.size).toBe(0)
  }
})
it('ends something only by a value that means so, and only when the text tells it',()=>{
  const debt:Subject={kind:'quest',name:'The debt'},state=(value:string,rest:Partial<Observation>={})=>see(keeper,debt,'state',value,rest)
  expect(at(run([['A debt.',state('open')],['It rains.',state('settled',{ends:'done'})]]),'state')).toMatchObject({value:'open',waits:{value:'settled',ends:true}})
  expect(at(run([['A debt.',state('open')],['Ana has paid the debt.',state('settled',{ends:'done'})]]),'state')).toMatchObject({value:'settled',over:true})
})
it('tells no prompt what passes, or what perhaps not everybody may know',()=>{
  const world=run([['Ivo waits.',see(keeper,ivo,'location','Mill',{time:'moving'}),see(keeper,ivo,'mood','calm',{time:'passing'}),see(keeper,ivo,'past','He stole it',{audience:'doubtful'})]])
  expect(activeSlots(world)).toHaveLength(3)
  expect(tellState(world,{sent:()=>false,asked:'Where is Ivo?',players:new Set(),room:999,cost:()=>1}).map(row=>row.text)).toEqual(['[message 1] Ivo: location Mill'])
})
it('leaves two sources that disagree in doubt, whatever their order and rank',()=>{
  const one=see(keeper,ivo,'location','Mill',{time:'moving',rank:0}),two=see({...keeper,id:'second'},ivo,'location','Pier',{time:'moving',rank:1})
  for(const rows of [[one,two],[two,one]])expect(at(run([['Ivo waits.',...rows]]),'location')).toMatchObject({waits:{why:'two-values'}})
  // Inside one source the rank decides.
  expect(at(run([['Ivo waits.',{...two,source:keeper},one]]),'location')).toMatchObject({value:'Mill'})
})
it('does not guess who is meant by a name that two people share',()=>{
  expect(at(run([['Ivo walks to the mill.',see(keeper,ivo,'location','Mill',{time:'moving'})]],['Ivo']),'location')).toMatchObject({waits:{why:'shared-name'}})
})
it('changes nothing without observations, and takes back what another source said',()=>{
  const world=run([['Ivo waits.',see(keeper,ivo,'location','Mill',{time:'moving'})]]),before=activeSlots(world),empty:Omit<ActiveReply,'id'|'place'>={prose:'Ivo dies. Ana takes the lantern.',observations:[],people:[]}
  stepWorld(world,{...empty,id:'x',place:2},names())
  expect(activeSlots(world)).toEqual(before);expect(world.counts.applied).toBe(1)
  expect([undoWorld(world),undoWorld(world),activeSlots(world).length]).toEqual([true,true,0])
})
it('reads trackers only by the contract they were written with, and points at the place',()=>{
  const text=withRecords(reply({at:'Quay',present:'Ana'},'Rain.',[['Ana','Rui',50,50,'0','0','Allies']]),['obs_inventory',[['Owner','Ana'],['Item','Lantern'],['Quantity','0'],['Condition','Good'],['Notes','Unknown']]])
  const {observations,people,prose}=readOmp(text,{...defaultTrackers,trackers:ompTrackers.map(row=>row.id)})
  expect(people).toEqual(['Ana','Ana']);expect(prose).not.toContain('obs_')
  expect(observations.every(row=>row.source===ompSource&&row.modality==='fact')).toBe(true)
  const quantity=observations.find(row=>row.attribute==='quantity')!
  expect(quantity).toMatchObject({subject:{kind:'item',name:'Lantern',owner:'Ana'},value:'0',ends:'gone',time:'lasting'})
  expect(text.slice(quantity.span.start,quantity.span.end)).toContain('Item: Lantern')
  // Of a thing its owner comes first.
  expect(observations.find(row=>row.subject.kind==='item')!.attribute).toBe('owner')
  expect(readOmp(text,undefined)).toMatchObject({observations:[],people:[]})
})
