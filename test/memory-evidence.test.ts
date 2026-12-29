import {randomUUID} from 'node:crypto'
import {mkdtempSync} from 'node:fs'
import {join} from 'node:path'
import {afterEach,expect,test} from 'vitest'
import {SqliteRepository} from '../packages/database/src/index.ts'
import {nextConfiguration,type StoryFact} from '../packages/core/src/index.ts'
import {publishFacts,storyText} from '../packages/memory-engine/src/index.ts'
import {visibleChanges} from '../packages/memory-engine/src/facts.ts'
import {activeSlots,newWorld,stepWorld,type ActiveWorld} from '../packages/world-engine/src/index.ts'
import {WorldEngine} from '../apps/server/src/world-engine.ts'
import type {WorldReader} from '../apps/server/src/world-sources.ts'
import type {DocumentStore} from '../apps/server/src/platform.ts'
import {PresetLibrary} from '../apps/server/src/presets.ts'
import {ompPreset} from './fixtures/omp.ts'
import {worldHost} from './fixtures/world-host.ts'
import {factCast,factCases} from './fixtures/memory-facts.ts'
import {changesIn,memoryObservations} from './memory-facts-reader.ts'

// What time does to facts as evidence, with the records and paths of the real app: docs/plans/P1_1_MEMORY_EVIDENCE.md.
// The reader below is an experiment. The app does not have it.

const documents=():DocumentStore=>{
  const files=new Map<string,string>()
  return {read:name=>files.get(name)??null,write:(name,text)=>{files.set(name,text)},create:(name,text)=>{files.set(name,text)},exists:name=>files.has(name),remove:name=>{files.delete(name)}}
}
const closing:(()=>unknown)[]=[]
afterEach(async()=>{for(const close of closing.splice(0))await close()})
/** Every fact on this path, at the message it names. What a fact said before it changed counts at its own message. */
const factReader:WorldReader=(state,view)=>{
  const sent=new Set(view.sent.map(row=>row.id)),hidden=new Set(view.history.filter(row=>!sent.has(row.id)).map(row=>row.id)),facts=new Map<string,StoryFact[]>()
  for(const {change} of visibleChanges(state,state.branches[view.guard.branch]!.story,view.history,hidden))if('set' in change)
    facts.set(change.set.source,[...facts.get(change.set.source)??[],change.set])
  return message=>({observations:(facts.get(message.id)??[]).flatMap(fact=>memoryObservations(fact)),people:factCast,prose:storyText(message.text)})
}
async function start(){
  const repo=new SqliteRepository(join(mkdtempSync(join(process.env.TAVERN_TEST_ROOT!,'evidence-')),'stories.sqlite')),chat=await worldHost(repo,documents(),false,{},true)
  closing.push(()=>chat.host.close())
  repo.write(state=>{
    const session=state.sessions[state.branches[chat.branch]!.story]!
    state.sessionConfigurations.memory={...nextConfiguration(state.sessionConfigurations[session.configuration]!,'memory',Date.now()),automaticMemory:true}
    session.configuration='memory'
  })
  const world=(branch=chat.branch,engine=new WorldEngine(repo,()=>true,factReader))=>{const state=chat.app.story(branch);return engine.read(state,chat.app.view(branch,state))}
  return {...chat,repo,world,
    async tells(text:string){await chat.say(text);return (await chat.view()).history.at(-1)!.id},
    /** What the memory writes about these messages, some replies later. */
    remember(sources:string[],source:string,text:string,id='lantern'){
      expect(repo.write(state=>publishFacts(state,chat.branch,{id:randomUUID(),sources,changes:[{set:{id,kind:'object',title:'brass lantern',text,knows:'*',source}}]},Date.now()))).toBe('published')
    }}
}
const has=(world:ActiveWorld)=>activeSlots(world).find(slot=>slot.attribute==='owner'&&!slot.waits)?.value
const path=async(chat:Awaited<ReturnType<typeof start>>)=>(await chat.view()).history.map(row=>row.id)

test('a fact that comes late changes the state from its own message on, so a kept state has to depend on the facts',async()=>{
  const chat=await start(),kept=new WorldEngine(chat.repo,()=>true,factReader)
  const given=await chat.tells('Marta gives Edric the brass lantern.');await chat.tells('It rains.')
  expect(has(await chat.world(chat.branch,kept))).toBeUndefined()
  chat.remember(await path(chat),given,'Marta gave Edric the brass lantern.')
  expect(has(await chat.world())).toBe('Edric')
  // The engine of today keeps what it read before the fact came. Whoever connects this source has to change that first.
  expect(has(await chat.world(chat.branch,kept))).toBeUndefined()
  await chat.tells('It still rains.')
  expect(has(await chat.world(chat.branch,kept))).toBeUndefined()
})
test('a later change counts from its message, also on a branch that begins before it',async()=>{
  const chat=await start(),given=await chat.tells('Marta gives Edric the brass lantern.'),rain=await chat.tells('It rains.')
  chat.remember(await path(chat),given,'Marta gave Edric the brass lantern.')
  const first=(await path(chat)).length,again=await chat.tells('Edric gives Lena the brass lantern.')
  chat.remember((await path(chat)).slice(first),again,'Edric gave Lena the brass lantern.')
  expect(has(await chat.world())).toBe('Lena')
  expect(has(await chat.world(await chat.act('fork',rain)))).toBe('Edric')
})
test('an edit, another answer or a hidden message takes its facts away, and nothing of the other path stays',async()=>{
  const chat=await start();await chat.tells('Marta polishes the brass lantern.')
  const given=await chat.tells('Marta gives Edric the brass lantern.')
  chat.remember(await path(chat),given,'Marta gave Edric the brass lantern.')
  expect(has(await chat.world())).toBe('Edric')
  await chat.act('hide',given);expect(has(await chat.world())).toBeUndefined()
  await chat.act('unhide',given);expect(has(await chat.world())).toBe('Edric')
  const other=await chat.act('fork',given);expect(has(await chat.world(other))).toBe('Edric')
  expect(has(await chat.world(await chat.act('edit',given,other,'Marta keeps the brass lantern.')))).toBeUndefined()
  await chat.say('Marta shakes her head.','alternative');expect(has(await chat.world())).toBeUndefined()
})
test('an edit of any message takes the facts of its whole passage, until the memory reads it again',async()=>{
  const chat=await start(),given=await chat.tells('Marta gives Edric the brass lantern.'),rain=await chat.tells('It rains.')
  chat.remember(await path(chat),given,'Marta gave Edric the brass lantern.')
  expect(has(await chat.world(await chat.act('edit',rain,chat.branch,'It snows.')))).toBeUndefined()
})
test('a fact that names another message than the one that tells it leaves a doubt, and no value',async()=>{
  const chat=await start();await chat.tells('Marta gives Edric the brass lantern.')
  const rain=await chat.tells('It rains.')
  chat.remember(await path(chat),rain,'Marta gave Edric the brass lantern.')
  const world=await chat.world()
  expect(has(world)).toBeUndefined();expect(activeSlots(world)).toMatchObject([{waits:{value:'Edric',why:'not-in-text'}}])
})
test('a change of preset changes nothing about the facts',async()=>{
  const chat=await start(),given=await chat.tells('Marta gives Edric the brass lantern.')
  chat.remember(await path(chat),given,'Marta gave Edric the brass lantern.')
  const before=activeSlots(await chat.world()),library=new PresetLibrary(chat.repo),preset=ompPreset(),session=chat.app.view(chat.branch).story
  expect(before).toMatchObject([{value:'Edric'}])
  for(const next of [{preset:preset.preset,revision:preset.id,order:preset.orders[0]!.id,strategy:'native' as const},null]){
    library.bindSession(session,chat.app.view(chat.branch).configuration!.id,next)
    expect(activeSlots(await chat.world())).toEqual(before)
  }
})
test('a shared name and a fact with an unsure name decide nothing',()=>{
  const fact={text:'Marta gave Edric the brass lantern.',knows:'*' as const},step=(observations:ReturnType<typeof memoryObservations>,shared:string[])=>{
    const world=newWorld();stepWorld(world,{id:'m',place:1,prose:'Marta gives Edric the brass lantern.',people:['Marta','Edric'],observations},{shared:new Set(shared),players:new Set()});return world}
  expect(has(step(memoryObservations(fact),[]))).toBe('Edric')
  expect(activeSlots(step(memoryObservations(fact),['edric']))).toMatchObject([{waits:{why:'shared-name'}}])
  expect(memoryObservations({...fact,unsure:true})).toEqual([])
})
test('what only some know is never told, and what is claimed, believed or planned is no fact',()=>{
  expect(memoryObservations({text:'Lena stole the map.',knows:['Lena']})).toMatchObject([{audience:'doubtful'}])
  for(const row of factCases.filter(row=>['lie','belief','intention','open offer','refused offer','dream'].includes(row.about)))expect(changesIn(row.fact).filter(one=>one.modality==='fact')).toEqual([])
})
