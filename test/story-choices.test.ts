import {mkdtempSync} from 'node:fs'
import {createRequire} from 'node:module'
import {join} from 'node:path'
import {pathToFileURL} from 'node:url'
import {afterEach,describe,expect,test} from 'vitest'
import {wasmDatabase,type WasmDb} from '../apps/android/src/worker/wasm-sql.ts'
import {readableStoryChoice,storyChoices,storyChoiceLimits,writeStoryState,type Memory,type Repository,type StoryChoice} from '../packages/core/src/index.ts'
import {storyTextLimit,storyValueLimit,type StoryListView} from '../packages/contracts/src/index.ts'
import {SqliteRepository} from '../packages/database/src/index.ts'
import {SqlRepository} from '../packages/database/src/repository.ts'
import {activeSlots,conditionOf,newWorld,readOmp,stepWorld,tellState,undoWorld,type PlayerWord} from '../packages/world-engine/src/index.ts'
import {worldHost} from './fixtures/world-host.ts'
import {defaultTrackers,reply,withRecords,type Pair} from './fixtures/world-stories.ts'

// Step 3 of docs/plans/PRAGMATIC_STATE.md: the player corrects what the app understood.

const contract={...defaultTrackers,trackers:[...defaultTrackers.trackers,'obs-T04','obs-T05','obs-T06','obs-T12','obs-T15']},names={shared:new Set<string>(),players:new Set(['helena'])}
const scene={at:'Quay',present:'Ana, Helena'}
const lantern=(owner:string,prose='Rain.',pairs:Pair[]=[])=>withRecords(reply(scene,prose,pairs),['obs_inventory',[['Owner',owner],['Item','Lantern'],['Quantity','1'],['Condition','Good']]])
const owner='item:lantern\nowner',about={kind:'item' as const,name:'Lantern'}
const word=(id:string,choice:PlayerWord['choice'],attribute='owner'):PlayerWord=>({id,about,attribute,choice})
/** Reads replies one after the other. `words`: what the player decided, by place. */
function read(replies:string[],words:Record<number,PlayerWord[]>={}){
  const world=newWorld()
  replies.forEach((text,index)=>stepWorld(world,{...readOmp(text,contract),id:'m'+(index+1),place:index+1,...(words[index+1]?{words:words[index+1]!}:{})},names))
  return world
}
const slot=(world:ReturnType<typeof read>)=>world.slots.get(owner)!
const told=(world:ReturnType<typeof read>,sent:number[]=[],asked='')=>tellState(world,{sent:place=>sent.includes(place),asked,players:names.players,room:600,cost:texts=>texts.join('\n').length/3}).map(row=>row.text)

describe('what the player decides about a value',()=>{
  const gift=[lantern('Ana'),lantern('Rui'),lantern('Rui')]
  test('a probable value is confirmed, and the story goes on from there',()=>{
    expect(conditionOf(slot(read(gift)))).toBe('probable')
    const world=read(gift,{2:[word('a',{value:'Rui'})]})
    expect(slot(world)).toMatchObject({value:'Rui',since:2,told:3,proven:true,player:{said:'confirmed'}});expect(conditionOf(slot(world))).toBe('confirmed')
    // Something new counts by the same rules: beside it while only a tracker says so, and alone once the text tells it.
    expect(slot(read([...gift,lantern('Ana')],{2:[word('a',{value:'Rui'})]}))).toMatchObject({value:'Rui',waits:{value:'Ana',likely:true}})
    const back=slot(read([...gift,lantern('Ana','Rui gives the lantern to Ana.')],{2:[word('a',{value:'Rui'})]}))
    expect(back).toMatchObject({value:'Ana'});expect(back.player).toBeUndefined()
  })
  test('a correction outlives the same mistake, but not the story',()=>{
    const words={2:[word('a',{value:'Helena'})]},world=read(gift,words)
    expect(slot(world)).toMatchObject({value:'Helena',player:{said:'corrected',wrong:['ana','rui'],again:3}});expect(slot(world).waits).toBeUndefined()
    expect(slot(read([...gift,lantern('Rui','Helena gives the lantern to Rui.')],words))).toMatchObject({value:'Rui',since:4})
    expect(slot(read([...gift,lantern('Otto')],words))).toMatchObject({value:'Helena',waits:{value:'Otto',likely:true},player:{said:'corrected'}})
  })
  test('a rejected value gives way to the one that was settled before, or to nothing',()=>{
    expect(slot(read(gift,{2:[word('a',{not:'Rui'})]}))).toMatchObject({value:'Ana',player:{said:'rejected',was:'Rui',again:3}})
    // The text told it, and the player says that it did not.
    const taken=read([lantern('Ana'),lantern('Rui','Ana gives the lantern to Rui.'),lantern('Rui')],{2:[word('a',{not:'Rui'})]})
    expect(slot(taken)).toMatchObject({value:'Ana',since:1,player:{said:'rejected'}})
    const none=read([lantern('Ana'),lantern('Ana')],{1:[word('a',{not:'Ana'})]})
    expect(slot(none).value).toBeUndefined();expect(conditionOf(slot(none))).toBe('unknown');expect(told(none,[],'lantern')).toEqual(['[message 1] Lantern: condition Good; quantity 1'])
    expect(slot(read([lantern('Ana'),lantern('Rui')],{1:[word('a',{not:'Ana'})]}))).toMatchObject({value:'Rui'})
  })
  test('what is no longer true is unknown from then on, and repeating it does not bring it back',()=>{
    const world=read(gift,{2:[word('a',{value:'Rui'}),word('b',{over:'Rui'})]})
    expect(slot(world).value).toBeUndefined();expect(slot(world).player).toMatchObject({id:'b',said:'over',was:'Rui',again:3})
    expect(slot(read([...gift,lantern('Rui','Ana gives the lantern to Rui.')],{3:[word('b',{over:'Ana'})]})).value).toBe('Rui')
  })
  test('nothing follows for other values, and no decision makes something that is not there',()=>{
    const plain=read(gift),world=read(gift,{2:[word('a',{value:'Helena'}),{id:'x',about:{kind:'quest',name:'Nothing'},attribute:'state',choice:{value:'Done'}}]})
    const rest=(of:typeof plain)=>activeSlots(of).filter(row=>row.attribute!=='owner')
    expect(rest(world)).toEqual(rest(plain));expect(world.slots.size).toBe(plain.slots.size)
  })
  test('taking replies back also takes the decisions back',()=>{
    const words={2:[word('a',{value:'Helena'})],3:[word('b',{over:'Helena'})]},world=read(gift,words),state=(of:typeof world)=>[...of.slots].sort()
    undoWorld(world);expect(state(world)).toEqual(state(read(gift.slice(0,2),words)))
    undoWorld(world);expect(state(world)).toEqual(state(read(gift.slice(0,1))));undoWorld(world);expect(world.slots.size).toBe(0)
  })
  test('the AI is told a correction while a message that goes out says otherwise, and until a reply says it',()=>{
    const words={2:[word('a',{value:'Helena'})]},world=read(gift,words)
    for(const sent of [[1,2,3],[3],[]])expect(told(world,sent)[0]).toBe('[message 2] Lantern: owner Helena (corrected by the player)'+(sent.length?'':'; condition Good; quantity 1'))
    // Also when it is about nobody who is here.
    expect(told(read([lantern('Otto'),lantern('Ivo')],{2:[word('a',{value:'Rui'})]}),[2])).toEqual(['[message 2] Lantern: owner Rui (corrected by the player)'])
    const agreed=read([...gift,lantern('Helena')],words)
    expect(told(agreed,[2,3,4])).toEqual([]);expect(told(agreed,[2,3])[0]).toContain('owner Helena (corrected by the player)')
    // Without a decision nothing is different.
    expect(told(read(gift),[1,2,3])).toEqual([])
  })
})

test('a record that this version can not read changes nothing',()=>{
  const good:StoryChoice={id:'c',version:4,kind:'story-choice',story:'s',sources:['m'],about:{...about,attribute:'owner'},choice:{value:'Rui'},created:1}
  const others:StoryChoice[]=[{...good,choice:{undo:'x'}},{...good,about:{...about,owner:'Ana',attribute:'condition'}},{...good,about:{kind:'pair',from:'Ana',to:'Rui',attribute:'bond'}}]
  for(const row of [good,...others])expect(readableStoryChoice(row),JSON.stringify(row)).toBe(true)
  const bad=[null,{...good,extra:1},{...good,kind:'world-choice'},{...good,version:5},{...good,sources:[]},{...good,sources:['a','b']},{...good,created:.5},{...good,about:{...good.about,attribute:'hp'}},
    {...good,about:{...good.about,kind:'toString'}},{...good,about:{...good.about,card:'x'}},{...good,about:{...good.about,name:'\0'}},{...good,about:{kind:'person',name:'Ana',owner:'Rui',attribute:'role'}},
    {...good,choice:'release'},{...good,choice:{}},{...good,choice:{value:'a',not:'b'}},{...good,choice:{value:''}},{...good,choice:{value:'x'.repeat(501)}},{...good,choice:{hold:'x'}}]
  for(const row of bad)expect(readableStoryChoice(row),JSON.stringify(row)).toBe(false)
  expect(storyChoices({memories:Object.fromEntries([good,...bad.filter(row=>row)].map((row,index)=>[index,row as Memory]))},'s')).toEqual([good])
  expect([storyValueLimit,storyTextLimit]).toEqual([storyChoiceLimits.value,storyChoiceLimits.text])
})

const wasm=createRequire(new URL('../apps/android/package.json',import.meta.url)).resolve('@sqlite.org/sqlite-wasm')
const sqlite3=await ((await import(pathToFileURL(wasm).href)) as {default:()=>Promise<any>}).default()
const open:Record<string,()=>Repository>={
  Windows:()=>new SqliteRepository(join(mkdtempSync(join(process.env.TAVERN_TEST_ROOT!,'story-choices-')),'stories.sqlite')),
  Android:()=>new SqlRepository(wasmDatabase(new sqlite3.oo1.DB(':memory:') as WasmDb))
}
const closing:(()=>unknown)[]=[]
afterEach(async()=>{for(const close of closing.splice(0))await close()})
describe.each(Object.keys(open))('in the app, on the %s database',platform=>{
  const start=async()=>{
    const repo=open[platform]!(),chat=await worldHost(repo,{read:()=>null,write(){},create(){},exists:()=>false,remove(){}})
    closing.push(()=>chat.host.close())
    const list=(branch=chat.branch)=>chat.call<StoryListView>('GET','/sessions/story/'+branch)
    const value=(view:StoryListView,attribute='owner')=>view.entries.find(row=>row.name==='Lantern')?.values.find(row=>row.attribute===attribute)
    const choose=async(choice:object,attribute='owner',branch=chat.branch)=>{
      const now=value(await list(branch),attribute)!
      return chat.call<StoryListView>('POST','/sessions/story',{branch,entity:'item:lantern',attribute,...(now.value===undefined?{}:{value:now.value}),...(now.maybe?{maybe:now.maybe.value}:{}),choice})
    }
    const tell=async()=>{const {session,guard}=await chat.view();return chat.call('POST','/sessions/world-state',{session:session!.id,branch:guard.branch,expectedConfiguration:session!.configuration.id,enabled:true})}
    const undo=(id:string)=>chat.call<StoryListView>('POST','/sessions/story',{branch:chat.branch,undo:id})
    return {repo,chat,list,value,choose,undo,tell,history:async(branch=chat.branch)=>(await chat.view(branch)).history}
  }
  test('decisions follow swipes, edits, branches and hidden messages, and undo leaves no trace',async()=>{
    const {repo,chat,list,value,choose,undo,history}=await start()
    await chat.say(lantern('Ana'));await chat.say(lantern('Rui'));await chat.say(lantern('Rui'))
    const before=await list();expect(value(before)).toMatchObject({value:'Ana',open:true,maybe:{value:'Rui',probable:true}})
    const right=await choose({value:'Rui'});expect(value(right)).toMatchObject({value:'Rui',place:4,player:{said:'confirmed'}})
    const fixed=await choose({value:'Helena'});expect(value(fixed)).toMatchObject({value:'Helena',player:{said:'corrected',again:6}})
    // One at a time, back to exactly what there was.
    expect(await undo(value(fixed)!.player!.undo)).toEqual(right);expect(await undo(value(right)!.player!.undo)).toEqual(before)
    await expect(undo(value(right)!.player!.undo)).rejects.toThrow('stale')
    await choose({value:'Helena'})
    // A branch from after the message has it, one from before does not.
    const rows=await history(),after=await chat.act('fork',rows[5]!.id),early=await chat.act('fork',rows[1]!.id)
    expect(value(await list(after))?.value).toBe('Helena');expect(value(await list(early))).toMatchObject({value:'Ana'});expect(value(await list(early))?.player).toBeUndefined()
    // An answer that repeats the mistake, chosen instead of the newest one.
    await chat.say(lantern('Rui','The wind turns.'),'regenerate');expect(value(await list())).toMatchObject({value:'Helena'})
    const decided=(await history())[3]!
    await chat.act('hide',decided.id);expect(value(await list())).toMatchObject({value:'Ana',maybe:{value:'Rui'}})
    await chat.act('unhide',decided.id);expect(value(await list())).toMatchObject({value:'Helena'})
    // The decision was about the old text. The list says that one is gone, and going back to that text brings it back.
    await chat.act('correct',decided.id,chat.branch,decided.text.replace('Rain','Snow'))
    const edited=await list();expect(edited.dropped).toBe(1);expect(value(edited)?.player).toBeUndefined()
    await chat.act('correct',decided.id,chat.branch,decided.text);expect(value(await list())).toMatchObject({value:'Helena'});expect((await list()).dropped).toBeUndefined()
    // A backup has them, unchanged.
    const {records,schema}=(repo as SqliteRepository).exportRecords(),other=open[platform]!()
    ;(other as SqliteRepository).replaceRecords(records,schema)
    expect(Object.values(other.read().memories).filter(row=>row.version===4)).toEqual(Object.values(repo.read().memories).filter(row=>row.version===4))
    other.close()
  })
  test('what is over stays over when the newest reply is written again',async()=>{
    const {chat,list,value,choose}=await start()
    for(let i=0;i<3;i++)await chat.say(lantern('Ana'))
    expect(value(await choose({over:true}))).toMatchObject({player:{said:'over',was:'Ana',place:4,again:6}})
    await chat.say(lantern('Ana','Wind.'),'regenerate');expect(value(await list())?.value).toBeUndefined()
    // Now it can only be corrected. That is about the same message.
    expect(value(await choose({value:'Otto'}))).toMatchObject({value:'Otto',player:{said:'corrected'}})
  })
  test('a screen that is out of date decides nothing',async()=>{
    const {repo,chat,value,choose,list}=await start(),count=()=>Object.values(repo.read().memories).length
    await chat.say(lantern('Ana'));await chat.say(lantern('Rui'))
    const send=(body:object)=>chat.call('POST','/sessions/story',{branch:chat.branch,entity:'item:lantern',attribute:'owner',value:'Ana',maybe:'Rui',choice:{value:'Rui'},...body})
    await expect(send({maybe:undefined})).rejects.toThrow('stale');await expect(send({value:'Otto'})).rejects.toThrow('stale');await expect(send({entity:'item:rope'})).rejects.toThrow('stale')
    await expect(send({choice:{not:'Otto'}})).rejects.toThrow('stale');await expect(send({choice:{value:'x'.repeat(storyTextLimit+1)}})).rejects.toThrow('stale')
    await expect(send({attribute:'notes'})).rejects.toThrow('stale');await expect(send({choice:{value:' '}})).rejects.toThrow()
    expect(count()).toBe(0);expect(value(await choose({not:'Rui'}))).toMatchObject({value:'Ana',player:{said:'rejected',was:'Rui'}});expect(count()).toBe(1)
    // Such a record is never changed, and it goes with its chat.
    expect(()=>writeStoryState(repo,chat.branch,draft=>{(Object.values(draft.memories)[0] as StoryChoice).choice={value:'Otto'}})).toThrow('immutable')
    expect(value(await list())?.value).toBe('Ana')
    await chat.call('POST','/sessions/remove',{id:(await chat.view()).session!.id});expect(count()).toBe(0)
  })
  test('the next request is told the correction only where the chat asks for the state',async()=>{
    const sent:string[]=[]
    for(const decided of [false,true]){
      const {chat,choose,tell}=await start()
      await chat.say(lantern('Ana'));await chat.say(lantern('Rui'))
      if(decided)await choose({value:'Helena'})
      await chat.say(lantern('Rui'));sent.push(JSON.stringify(chat.requests))
      await tell();await chat.say(lantern('Rui'))
      const text=JSON.stringify(chat.requests.at(-1))
      if(decided)expect(text).toContain('Lantern: owner Helena (corrected by the player)')
      else expect(text).not.toContain('corrected by the player')
    }
    expect(sent[0]).toBe(sent[1])
  })
})
