import {randomUUID} from 'node:crypto'
import {expect,test} from 'vitest'
import {MemoryRepository,SqliteRepository} from '@tavern/database'
import {Narrative} from './src/index.ts'
import {CharacterLibraryService} from './src/characters.ts'
import {labelChat,listChats} from './src/chat-list.ts'
import {storyMap} from './src/story-map.ts'
import {playOn} from '../../test/fixtures/play-on.ts'

const owner='map'
function chat(count:number,repo:SqliteRepository|MemoryRepository=new SqliteRepository(':memory:',undefined,true)){
  let clock=0
  const app=new Narrative(repo,()=>++clock)
  const card=new CharacterLibraryService(repo,()=>false).save({fields:{name:'Nell',kind:'character',description:'',personality:'',scenario:'',firstMessage:'The quay is *quiet*.',alternateGreetings:[],exampleDialogue:'',
    systemPrompt:'',postHistoryInstructions:'',creatorNotes:'',privateNotes:'',creator:'',characterVersion:'',lorebook:null,extensions:{},avatar:null,cover:null},tags:[],collections:[]})
  const main=app.createSession(owner,{key:randomUUID(),title:'Quay',characterRevision:card.revision.id,presetFree:true})
  const say=(branch:string,...texts:string[][])=>playOn(repo,branch,()=>++clock,texts)
  if(count)say(main,...Array.from({length:count},(_,index)=>['Message '+(index+1)]))
  const ids=(branch=main)=>app.view(branch).history.map(row=>row.id)
  const fork=(from:string,number:number)=>String(app.execute(owner,{op:'fork',key:randomUUID(),guard:app.view(from).guard,target:ids(from)[number-1]!}))
  return {repo,app,main,say,ids,fork,map:(branch=main)=>storyMap(repo,branch)}
}

test('the map tells where each path leaves, from any branch of the chat, and changes nothing',()=>{
  const {repo,main,say,ids,fork,map}=chat(6),before=JSON.stringify(repo.read())
  expect(map()).toEqual([expect.objectContaining({branch:main,parent:null,messages:6,first:{message:ids()[0],text:'Message 1'}})])
  expect(JSON.stringify(repo.read())).toBe(before)
  const boat=fork(main,2)
  say(boat,['I take the boat.'],['The boat leaks.','The boat sings.','The boat waits.'])
  const inner=fork(boat,4),empty=fork(main,4)
  say(inner,['I swim.'])
  labelChat(repo,{branch:boat,title:'By boat'})
  const rows=map()
  expect(rows.map(row=>[row.branch,row.parent,row.messages,row.split?.number,row.first?.text])).toEqual([
    [main,null,6,undefined,'Message 1'],[boat,main,2,2,'I take the boat.'],[inner,boat,1,4,'I swim.'],[empty,main,0,4,undefined]])
  expect(rows[1]).toMatchObject({name:'By boat',split:{message:ids()[1],text:'Message 2'}})
  expect(rows[2]!.split).toMatchObject({text:'The boat leaks.',versions:3})
  expect(map(inner)).toEqual(rows)
  expect(()=>map('unknown')).toThrow('unknown-branch')
})

test('a path that went back, an edited message and a deleted one',()=>{
  const {app,main,ids,fork,map}=chat(6),all=ids()
  const act=(op:string,target:string,more={})=>String(app.execute(owner,{op,key:randomUUID(),guard:app.view(main).guard,target,text:'',...more} as never))
  act('rollback',all[2]!)
  const [first,recovery]=map()
  expect(first).toMatchObject({branch:main,messages:3})
  expect(recovery).toMatchObject({name:'Recovery',parent:main,messages:3,split:{message:all[2],number:3},first:{text:'Message 4'}})
  const edited=act('edit',all[0]!,{text:'Another start'})
  const begins=map().find(row=>row.branch===edited)!
  expect(begins).toMatchObject({parent:main,messages:1,first:{text:'Another start'}})
  expect(begins.split).toBeUndefined()
  // The branch does not show the deleted message, so the map neither counts it nor points at it.
  act('remove',all[1]!)
  const late=fork(main,3)
  expect(map().find(row=>row.branch===late)!.split).toMatchObject({number:2,message:all[2]})
})

test('a reply that begins with trackers is shown by its story, here and in the list of chats',()=>{
  const {repo,main,say,fork,map}=chat(2),world='<obs_world>\nDate: Rainwane 18\n</obs_world>\n\n'
  const boat=fork(main,2)
  say(boat,['Go.'],[world+'*Rain* falls.'])
  fork(boat,4)
  expect(map().at(-1)!.split!.text).toBe('Rain falls.')
  expect(listChats(repo).find(row=>row.branch===boat)!.preview).toBe('Rain falls.')
  say(boat,['And?'],[world])
  expect(listChats(repo).find(row=>row.branch===boat)!.preview).toBe('Date: Rainwane 18')
})

test('an empty chat shows its greeting, and a long one with many paths is quick',()=>{
  expect(chat(0).map()).toEqual([expect.objectContaining({parent:null,messages:0,greeting:'The quay is quiet.'})])
  // In memory and in one change: what is measured is the map.
  const {main,ids,map,repo}=chat(2000,new MemoryRepository()),all=ids()
  const paths=Array.from({length:60},(_,index)=>'path-'+index)
  repo.write(state=>{
    for(const [index,branch] of paths.entries()){
      const from=all[(index+1)*30-1]!
      state.branches[branch]={branch,story:main,source:main,name:'Branch',fork:from,head:from,epoch:0}
    }
  })
  for(const [index,branch] of paths.entries())playOn(repo,branch,()=>10_000+index,[['Path '+index]])
  const started=performance.now(),rows=map()
  expect(performance.now()-started).toBeLessThan(1500)
  expect(rows).toHaveLength(61)
  expect(rows.slice(1).every((row,index)=>row.parent===main&&row.split?.number===(index+1)*30&&row.messages===1)).toBe(true)
})
