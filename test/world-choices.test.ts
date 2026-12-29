import {createHash} from 'node:crypto'
import {mkdtempSync} from 'node:fs'
import {createRequire} from 'node:module'
import {join} from 'node:path'
import {pathToFileURL} from 'node:url'
import {describe,expect,test} from 'vitest'
import {wasmDatabase,type WasmDb} from '../apps/android/src/worker/wasm-sql.ts'
import {omittedIds,writeStoryState,type Memory,type Repository} from '../packages/core/src/index.ts'
import {SqliteRepository} from '../packages/database/src/index.ts'
import {SqlRepository} from '../packages/database/src/repository.ts'
import {readWorld} from '../packages/world-engine/src/index.ts'
import type {FieldRows} from './fixtures/omp.ts'
import {at,worldHost} from './fixtures/world-host.ts'
import {defaultTrackers,reply,withRecords} from './fixtures/world-stories.ts'
import {decide,readableChoice,type About,type WorldChoice,type WorldChoiceValue} from './world-choices.ts'

// The rules of docs/plans/PHASE_5_VERSION_4_REVIEW.md, tried with the prototype.

const contract={...defaultTrackers,trackers:[...defaultTrackers.trackers,'obs-T04','obs-T05','obs-T06','obs-T12','obs-T15']}
type Said=readonly [string,FieldRows]
const npc=(name:string,location:string):Said=>['obs_npc',[['Name',name],['Location',location]]]
const item=(owner:string,name:string,quantity:string):Said=>['obs_inventory',[['Owner',owner],['Item',name],['Quantity',quantity]]]
const ivo:About={kind:'person',name:'Ivo',attribute:'location'}
/** A story of replies, with the owner's decisions at a message. */
function story(...replies:Said[][]){
  const path=replies.map((_,index)=>'m'+(index+1)),rows:WorldChoice[]=[]
  const messages=replies.map((records,index)=>({id:path[index]!,place:index+1,claims:readWorld(withRecords(reply({at:'Quay',present:'Ana'},'Rain.'),...records),contract)}))
  const world=(options={})=>decide(messages,rows,'s',path,options)
  return {rows,world,choose(place:number,about:About,choice:WorldChoiceValue){rows.push({id:'c'+rows.length,version:4,kind:'world-choice',story:'s',sources:['m'+place],about,choice,created:rows.length})},
    place:(options={})=>world(options).entities.find(row=>row.name==='Ivo')!.values.find(row=>row.attribute==='location')!}
}

describe('one decision about a value',()=>{
  test('what a tracker said is confirmed, and what nobody said is a correction',()=>{
    const chat=story([npc('Ivo','Pier')])
    expect(chat.place().owner).toBeUndefined()
    chat.choose(1,ivo,{value:'pier'});expect(chat.place()).toMatchObject({now:{value:{text:'Pier'}},owner:{value:'pier',place:1,said:'confirmed'}})
    chat.choose(1,ivo,{value:'Mill'});expect(chat.place()).toMatchObject({now:{value:{text:'Pier'}},owner:{value:'Mill',said:'corrected'}})
    chat.choose(1,ivo,'release');expect(chat.place().owner).toBeUndefined()
    // Taking a decision back deletes nothing.
    expect(chat.rows).toHaveLength(3)
  })
  test('a story goes on after a confirmation, without a conflict and without another decision',()=>{
    const chat=story([npc('Ivo','Pier')],[npc('Ivo','Pier')],[npc('Ivo','Harbor')],[npc('Ivo','Pier')])
    chat.choose(1,ivo,{value:'Pier'})
    expect(chat.place({end:2}).owner).toEqual({value:'Pier',place:1,said:'confirmed'})
    expect(chat.place({end:3})).toMatchObject({now:{value:{text:'Harbor'}},was:{value:'Pier',place:1,said:'confirmed'}});expect(chat.place({end:3}).owner).toBeUndefined()
    // Back at the pier is news of its own. The old confirmation does not speak for it.
    expect(chat.place().owner).toBeUndefined()
  })
  test('a correction outlives the same mistake, and ends with the first thing that is new',()=>{
    const chat=story([npc('Ivo','Pier')],[npc('Ivo','Pier')],[npc('Ivo','Mill')],[npc('Ivo','Pier')],[npc('Ivo','Harbor')],[npc('Ivo','Pier')])
    chat.choose(1,ivo,{value:'Mill'})
    expect(chat.place({end:1}).owner).toEqual({value:'Mill',place:1,said:'corrected'})
    expect(chat.place({end:2}).owner).toEqual({value:'Mill',place:1,said:'corrected',again:true})
    expect(chat.place({end:3}).owner).toEqual({value:'Mill',place:1,said:'corrected'})
    expect(chat.place({end:4}).owner).toMatchObject({value:'Mill',again:true})
    for(const end of [5,6]){expect(chat.place({end}).owner).toBeUndefined();expect(chat.place({end}).was).toEqual({value:'Mill',place:1,said:'corrected'})}
  })
  test('only what a story seldom changes can be held, and then nothing replaces it',()=>{
    const rank:About={kind:'person',name:'Ivo',attribute:'rank'},said=(rank:string):Said=>['obs_status',[['Name','Ivo'],['Rank',rank]]]
    const chat=story([said('Sergeant')],[said('Captain')]),value=()=>chat.world().entities[0]!.values.find(row=>row.attribute==='rank')!
    chat.choose(1,rank,{hold:'Sergeant'})
    expect(value().owner).toMatchObject({value:'Sergeant',said:'held',later:{value:{text:'Captain'},place:2}})
    chat.choose(2,rank,'release');expect(value().owner).toBeUndefined()
    chat.choose(1,ivo,{hold:'Pier'});expect(chat.world().unread).toBe(1)
  })
  test('two values in one reply are settled by the owner alone',()=>{
    const chat=story([npc('Ivo','Mill'),npc('Ivo','Harbor')])
    expect(chat.place().now.value).toEqual({text:'Mill',or:['Harbor']})
    chat.choose(1,ivo,{value:'Harbor'})
    expect(chat.place()).toMatchObject({now:{value:{text:'Mill',or:['Harbor']}},owner:{value:'Harbor',said:'confirmed'}})
  })
  test('what was called wrong stays wrong, and is pointed out when it is said again',()=>{
    const chat=story([npc('Ivo','Pier')],[npc('Ivo','Pier')],[npc('Ivo','Harbor')])
    chat.choose(1,ivo,{not:'Pier'})
    expect(chat.place({end:1}).rejected).toEqual({place:1});expect(chat.place({end:2}).rejected).toEqual({place:1,again:true})
    expect(chat.place().rejected).toBeUndefined()
  })
  test('the role in a party is not the role in life',()=>{
    const chat=story([['obs_status',[['Name','Ivo'],['Role','Ferryman']]],['obs_party',[['Name','Ivo'],['Role','Guide']]]])
    chat.choose(1,{kind:'person',name:'Ivo',attribute:'party role'},{value:'Scout'})
    expect(chat.world().entities[0]!.values.map(row=>[row.by,row.owner?.value])).toEqual([['T04',undefined],['T12','Scout']])
  })
})

describe('one decision about who or what it is',()=>{
  const long:About={kind:'person',name:'the ferryman'}
  test('two names are one only once the owner says so, and only until it is taken back',()=>{
    const chat=story([npc('Ivo','Pier')],[npc('the ferryman','Mill')])
    const names=()=>chat.world().entities.map(row=>row.names)
    expect(names()).toEqual([['Ivo'],['the ferryman']])
    chat.choose(2,long,{same:{name:'Ivo'}})
    expect(names()).toEqual([['Ivo','the ferryman']]);expect(chat.place()).toMatchObject({now:{value:{text:'Mill'}},before:[{value:{text:'Pier'}}]})
    // A decision made about one of the names goes with it, and comes back with it.
    chat.choose(2,{...long,attribute:'location'},{value:'Barn'});expect(chat.place().owner).toMatchObject({value:'Barn'})
    chat.choose(2,long,'release')
    expect(names()).toEqual([['Ivo'],['the ferryman']]);expect(chat.place().owner).toBeUndefined()
  })
  test('an item that changed hands is the same item only by a decision',()=>{
    const chat=story([item('Ana','Rope','1')],[item('Rui','Rope','1')])
    expect(chat.world().entities).toHaveLength(2)
    chat.choose(2,{kind:'item',name:'Rope',owner:'Ana'},{same:{name:'Rope',owner:'Rui'}})
    expect(chat.world().entities).toMatchObject([{name:'Rope',owner:'Rui',first:1,last:2}])
  })
  test('names that point at each other join nothing',()=>{
    const chat=story([npc('Ivo','Pier'),npc('the ferryman','Mill')])
    chat.choose(1,long,{same:{name:'Ivo'}});chat.choose(1,{kind:'person',name:'Ivo'},{same:{name:'the ferryman'}})
    expect(chat.world().entities.map(row=>row.name)).toEqual(['Ivo','the ferryman'])
  })
})

test('rows this version cannot read are counted and change nothing',()=>{
  const good:WorldChoice={id:'c',version:4,kind:'world-choice',story:'s',sources:['m1'],about:ivo,choice:{value:'Mill'},created:1}
  expect(readableChoice(good)).toBe(true)
  const bad=[null,{...good,extra:1},{...good,kind:'world'},{...good,sources:[]},{...good,sources:['m1','m2']},{...good,created:.5},{...good,about:{...ivo,attribute:'hp'}},{...good,about:{...ivo,owner:'Ana'}},
    {...good,about:{...ivo,kind:'toString'}},{...good,about:{...ivo,card:'x'}},{...good,choice:'maybe'},{...good,choice:{value:'a',not:'b'}},{...good,choice:{value:''}},{...good,choice:{value:'x'.repeat(501)}},
    {...good,choice:{same:{name:'Rui'}}},{...good,about:{kind:'person',name:'Ivo'}},{...good,about:{...ivo,name:'\u0000'}}]
  for(const row of bad)expect(readableChoice(row),JSON.stringify(row)).toBe(false)
  const chat=story([npc('Ivo','Pier')]);chat.rows.push(...bad as WorldChoice[])
  expect(chat.world()).toMatchObject({unread:bad.length-1,elsewhere:0});expect(chat.place().owner).toBeUndefined()
})

const wasm=createRequire(new URL('../apps/android/package.json',import.meta.url)).resolve('@sqlite.org/sqlite-wasm')
const sqlite3=await ((await import(pathToFileURL(wasm).href)) as {default:()=>Promise<any>}).default()
const open:Record<string,()=>Repository>={
  Windows:()=>new SqliteRepository(join(mkdtempSync(join(process.env.TAVERN_TEST_ROOT!,'choices-')),'stories.sqlite')),
  Android:()=>new SqlRepository(wasmDatabase(new sqlite3.oo1.DB(':memory:') as WasmDb))
}
const documents={read:()=>null,write(){},create(){},exists:()=>false,remove(){}}
describe.each(Object.keys(open))('with the real chat of the app on the %s database',platform=>{
  const start=async()=>{
    const repo=open[platform]!(),chat=await worldHost(repo,documents)
    let next=0
    const say=(...records:Said[])=>chat.say(withRecords(at('Quay'),...records))
    const choose=(source:string,about:About,choice:WorldChoiceValue,branch=chat.branch)=>{
      const id='choice-'+ ++next,story=repo.read().branches[branch]!.story
      writeStoryState(repo,branch,draft=>{draft.memories[id]={id,version:4,kind:'world-choice',story,sources:[source],about,choice,created:next} as unknown as Memory})
    }
    const look=(branch=chat.branch,from:Repository=repo)=>{
      const state=from.read(),view=chat.app.view(branch,state)
      const messages=view.history.flatMap((row,index)=>row.role==='assistant'?[{id:row.id,place:index+1,claims:readWorld(row.text,contract)}]:[])
      const world=decide(messages,Object.values(state.memories),view.story,view.history.map(row=>row.id),{hidden:new Set(omittedIds(view.sent))})
      const value=world.entities.find(row=>row.name==='Ivo')?.values[0]
      return [value?.now.value.text,value?.owner?.value,value?.owner?.later?.value.text,world.elsewhere]
    }
    return {repo,chat,say,choose,look}
  }
  test('a decision follows edits, swipes, branches, hidden messages, backup and deletion',async()=>{
    const {repo,chat,say,choose,look}=await start()
    await say(npc('Ivo','Pier'));await chat.say(at('Inn'))
    const history=async(branch=chat.branch)=>(await chat.view(branch)).history,first=(await history())[1]!
    choose(first.id,ivo,{value:'Mill'})
    expect(look()).toEqual(['Pier','Mill',undefined,0])
    // A branch from after that message has the decision too, and one from before it does not.
    const after=await chat.act('fork',(await history())[3]!.id),before=await chat.act('fork',(await history())[0]!.id)
    expect(look(after)).toEqual(['Pier','Mill',undefined,0]);expect(look(before)).toEqual([undefined,undefined,undefined,1])
    // A decision about an old message counts in every branch that has the message, also when made in one of them.
    choose(first.id,ivo,{value:'Barn'},after)
    expect(look()).toEqual(['Pier','Barn',undefined,0])
    await chat.act('hide',first.id);expect(look()).toEqual([undefined,undefined,undefined,2])
    await chat.act('unhide',first.id);expect(look()).toEqual(['Pier','Barn',undefined,0])
    // The newest reply is replaced: what was decided about it waits with it.
    await say(npc('Ivo','Harbor'));const last=(await history()).at(-1)!
    expect(look()).toEqual(['Harbor',undefined,undefined,0])
    choose(last.id,ivo,{value:'Harbor'});expect(look()).toEqual(['Harbor','Harbor',undefined,0])
    await chat.say(withRecords(at('Quay'),npc('Ivo','Tower')),'regenerate');expect(look()).toEqual(['Tower',undefined,undefined,1])
    await chat.act('select',last.id);expect(look()).toEqual(['Harbor','Harbor',undefined,0])
    // The text the owner edits is another message, so a decision about the old one no longer holds there. It is counted.
    const edited=await chat.act('edit',first.id,chat.branch,first.text.replace('Rain','Snow'))
    expect(look(edited).slice(0,2)).toEqual(['Pier',undefined]);expect(look(edited)[3]).toBeGreaterThan(0)
    const {schema,records}=(repo as SqliteRepository).exportRecords(),other=open[platform]!() as SqliteRepository
    other.replaceRecords(records,schema);expect(look(chat.branch,other)).toEqual(look());other.close()
    // Rows can not be rewritten, so an undo is one more row.
    expect(()=>writeStoryState(repo,chat.branch,draft=>{(draft.memories['choice-1'] as unknown as WorldChoice).choice='release'})).toThrow('immutable')
    const {session}=await chat.view();await chat.call('POST','/sessions/remove',{id:session!.id})
    expect(Object.values(repo.read().memories)).toEqual([])
    chat.host.close()
  })
  test('requests are the same with such rows and without them',async()=>{
    const sent:string[]=[]
    for(const rows of [false,true]){
      const {chat,say,choose}=await start()
      await chat.memory(true);await say(npc('Ivo','Pier'));await chat.remember('NEW | secret | hidden door | There is a hidden door. | Ana | 2')
      // The memory enters a request once its messages are no longer among the newest.
      for(let turn=0;turn<8;turn++)await say(npc('Ivo','Pier'))
      if(rows){const source=(await chat.view()).history[1]!.id;choose(source,ivo,{value:'Mill'});choose(source,{kind:'person',name:'Ivo'},{same:{name:'Ana'}})}
      await say(npc('Ivo','Harbor'));await chat.say(at('Inn'),'regenerate');await chat.say(at('Inn'),'impersonate')
      sent.push(createHash('sha256').update(JSON.stringify(chat.requests)).digest('hex'))
      expect(JSON.stringify(chat.requests)).toContain('There is a hidden door.')
      expect(chat.requests).toHaveLength(12);chat.host.close()
    }
    expect(sent[0]).toBe(sent[1])
  })
})
