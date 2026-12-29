import {createHash} from 'node:crypto'
import {mkdtempSync} from 'node:fs'
import {join} from 'node:path'
import {createRequire} from 'node:module'
import {pathToFileURL} from 'node:url'
import {afterEach,describe,expect,test} from 'vitest'
import {SqlRepository} from '../packages/database/src/repository.ts'
import {SqliteRepository} from '../packages/database/src/index.ts'
import type {Repository} from '../packages/core/src/index.ts'
import type {DocumentStore} from '../apps/server/src/platform.ts'
import {wasmDatabase,type WasmDb} from '../apps/android/src/worker/wasm-sql.ts'
import {at,place,worldHost} from './fixtures/world-host.ts'
import {knowledgeStories} from './fixtures/knowledge-stories.ts'
import {reply,withRecords} from './fixtures/world-stories.ts'
import type {KnowledgeView} from '../packages/contracts/src/index.ts'

const wasm=createRequire(new URL('../apps/android/package.json',import.meta.url)).resolve('@sqlite.org/sqlite-wasm')
const sqlite3=await ((await import(pathToFileURL(wasm).href)) as {default:()=>Promise<any>}).default()
const documents=():DocumentStore=>{
  const files=new Map<string,string>()
  return {read:name=>files.get(name)??null,write:(name,text)=>{files.set(name,text)},create:(name,text)=>{files.set(name,text)},
    exists:name=>files.has(name),remove:name=>{files.delete(name)}}
}
const open:Record<string,()=>Repository>={
  Windows:()=>new SqliteRepository(join(mkdtempSync(join(process.env.TAVERN_TEST_ROOT!,'world-')),'stories.sqlite')),
  Android:()=>new SqlRepository(wasmDatabase(new sqlite3.oo1.DB(':memory:') as WasmDb))
}
const closing:(()=>unknown)[]=[]
afterEach(async()=>{for(const close of closing.splice(0))await close()})
const start=async(platform:string,group=false)=>{
  const repo=open[platform]!(),chat=await worldHost(repo,documents(),group)
  closing.push(()=>chat.host.close())
  return {repo,...chat}
}
/** Titles instead of IDs, as the answer keys have them. */
const byPerson=({facts,people}:KnowledgeView)=>{
  const title=new Map(facts.map(row=>[row.id,row.title]))
  const list=(kind:'knows'|'before'|'maybe')=>Object.fromEntries(people.filter(row=>row[kind].length).map(row=>[row.name,row[kind].map(item=>[title.get(item.fact),item.place])]))
  const of=(known:string)=>facts.filter(row=>row.known===known).map(row=>row.title)
  return {everybody:of('everybody'),unstated:of('unstated'),knows:list('knows'),before:list('before'),maybe:list('maybe')}
}
const digest=(repo:Repository)=>createHash('sha256').update(JSON.stringify(repo.read())).digest('hex')

describe.each(Object.keys(open))('story world on the %s database',platform=>{
  test('is off until the owner turns it on, and an older settings screen does not turn it off',async()=>{
    const chat=await start(platform)
    await chat.say(at('Quay'))
    expect(await chat.world()).toEqual({status:'disabled'})
    await chat.shadow(true)
    expect(place(await chat.ready())).toBe('Quay')
    const {worldShadow,...older}=await chat.call('GET','/workspace/preferences')
    expect(worldShadow).toBe(true)
    await chat.call('POST','/workspace/preferences',older)
    expect(place(await chat.ready())).toBe('Quay')
    await chat.shadow(false)
    expect(await chat.world()).toEqual({status:'disabled'})
  })

  test.each([false,true])('requests are the same with it on or off, and reading it writes and sends nothing (group %s)',async group=>{
    const runs:string[]=[]
    for(const on of [false,true]){
      const chat=await start(platform,group)
      await chat.shadow(on)
      const look=async()=>{
        const before=digest(chat.repo),sent=chat.requests.length
        expect((await chat.world()).status).toBe(on?'ready':'disabled')
        expect(digest(chat.repo)).toBe(before)
        expect(chat.requests).toHaveLength(sent)
      }
      await look()
      await chat.memory(true)
      expect(await chat.say(at('Quay'))).toMatchObject({type:'end',status:'accepted'})
      await chat.remember('NEW | secret | rain at the quay | It rains at the quay. | Ana | 2\nNEW | object | old rope | A rope lies there. |  | 2')
      await look()
      if(group){await chat.say(at('Inn'));await look()}
      for(const mode of ['alternative','regenerate','continue','impersonate','normal'] as const){
        await chat.say(mode==='continue'?' More rain.':mode==='impersonate'?'I wait.':at('Pier '+mode),mode)
        await look()
      }
      expect(chat.requests.length).toBeGreaterThan(4)
      runs.push(JSON.stringify(chat.requests))
    }
    expect(runs[1]).toBe(runs[0])
  })

  test('swipes, edits, branches and rollbacks each keep their own world',async()=>{
    const chat=await start(platform)
    await chat.shadow(true)
    await chat.say(at('Quay','Ana, Helena',[['Ana','Helena',50,50,'0','0']]))
    await chat.say(at('Inn'))
    const inn=(await chat.view()).guard.head
    await chat.say(at('Cellar'),'alternative')
    expect(place(await chat.ready())).toBe('Cellar')
    await chat.act('select',inn)
    expect(JSON.stringify((await chat.ready()).world)).not.toContain('Cellar')
    const other=await chat.act('fork',inn)
    await chat.say(at('Tower','Ana, Helena, Bento',[['Ana','Helena',55,50,'+5','0']]),'normal',other)
    expect(place(await chat.ready())).toBe('Inn')
    expect(place(await chat.ready({at:2}))).toBe('Quay')
    expect(place(await chat.ready({at:0}))).toBeUndefined()
    const compared=await chat.ready({branch:other,against:{branch:chat.branch}})
    expect(compared.branches).toHaveLength(2)
    expect(compared.changes).toEqual(expect.arrayContaining([{kind:'location',before:'Inn',after:'Tower'},{kind:'arrived',person:'Bento'}]))
    const edited=await chat.act('edit',inn,chat.branch,at('Attic'))
    const report=await chat.ready({branch:edited})
    expect(report.world.scene.location).toMatchObject({value:'Attic',place:4,edited:true})
    await chat.act('rollback',(await chat.view()).history[1]!.id)
    expect(place(await chat.ready())).toBe('Quay')
  })

  test.each(knowledgeStories)('who knows what matches the answer key after every turn ($language)',async story=>{
    const chat=await start(platform)
    await chat.shadow(true)
    expect((await chat.ready()).knowledge).toEqual({memory:false,facts:[],people:[]})
    await chat.call('POST','/sessions/persona',{session:chat.branch,expectedConfiguration:(await chat.view()).session!.configuration.id,persona:chat.persona})
    await chat.memory(true)
    for(const turn of story.turns){
      await chat.say(turn.reply)
      await chat.remember(turn.facts)
      const before=digest(chat.repo)
      expect(byPerson((await chat.ready()).knowledge)).toEqual(turn.expected)
      expect(digest(chat.repo)).toBe(before)
    }
    // Looking back gives what was recorded then, in a chat that went on.
    for(const [index,turn] of story.turns.entries())expect(byPerson((await chat.ready({at:index*2+2})).knowledge),String(index)).toEqual(turn.expected)
    const helena=(await chat.ready()).knowledge.people.find(row=>row.name==='Helena')!
    expect(helena.before[0]!.text).toContain(story.language==='en'?'behind the barrels':'atrás dos barris')
    // Caio was there for the first version, before it changed.
    expect((await chat.ready({at:8})).knowledge.people.find(row=>row.name==='Caio')!.maybe.map(row=>row.text)).toEqual([helena.before[0]!.text,undefined])
  })

  test('a longer name of somebody who knows a fact is not pointed at',async()=>{
    const chat=await start(platform)
    await chat.shadow(true);await chat.memory(true)
    await chat.say(at('Inn','Ana; Bento at the counter; Caio'))
    await chat.remember('NEW | secret | hidden door | There is a hidden door. | Ana, Bento | 2')
    expect(byPerson((await chat.ready()).knowledge).maybe).toEqual({Caio:[['hidden door',2]]})
  })

  test('who knows what follows branches, hidden messages and the owner',async()=>{
    const [story]=knowledgeStories,chat=await start(platform)
    await chat.shadow(true);await chat.memory(true)
    for(const turn of story!.turns.slice(0,2)){await chat.say(turn.reply);await chat.remember(turn.facts)}
    const {history}=await chat.view(),other=await chat.act('fork',history[1]!.id)
    expect(byPerson((await chat.ready({branch:other})).knowledge)).toEqual(story!.turns[0]!.expected)
    await chat.act('hide',history[3]!.id)
    expect(byPerson((await chat.ready()).knowledge)).toEqual(story!.turns[0]!.expected)
    await chat.act('unhide',history[3]!.id)
    const door=chat.app.facts(chat.branch)[0]!
    chat.app.chooseFact(chat.branch,{fact:door.id,seen:door.seen,choice:{title:door.title,text:door.text,knows:['Ana','Helena Vaz']}})
    const {people,facts}=(await chat.ready()).knowledge
    expect(facts[0]).toMatchObject({owner:true,known:'names'})
    expect(people.map(({name,knows,before,similar})=>({name,knows:knows.map(({place,owner})=>[place,owner]),before:before.length,similar}))).toEqual([
      {name:'Ana',knows:[[2,undefined]],before:0,similar:[]},{name:'Helena Vaz',knows:[[4,true]],before:0,similar:['Helena']},
      {name:'Helena',knows:[],before:1,similar:['Helena Vaz']},{name:'Bento',knows:[],before:1,similar:[]},{name:'Caio',knows:[],before:0,similar:[]}])
    // A decision taken later does not show at an earlier message.
    expect((await chat.ready({at:2})).knowledge.facts[0]).toMatchObject({owner:false})
  })

  test('what changed in the facts, and what is over, follows branches, hidden messages and the owner',async()=>{
    const chat=await start(platform)
    await chat.shadow(true);await chat.memory(true)
    const lines=async(input={})=>(await chat.ready(input)).timeline.map(({title,text,over,events})=>[title,text,over,...events.map(row=>
      (row.owner?'owner ':'')+row.kind+' '+('from' in row&&row.from!==row.place?row.from+'-':'')+row.place+('people' in row?' '+row.people:''))])
    const turns=['NEW | threat | rope bridge | The rope bridge is down. | all | 2\nNEW | secret | hidden door | There is a hidden door. | Ana | 2',
      'CHANGE | F1 | rope bridge | The rope bridge is rebuilt. | all | 2\nCHANGE | F2 | hidden door | There is a hidden door. | Ana, Rui | 2',
      'END | F1 | 1\nKEEP | F2']
    for(const [index,answer] of turns.entries()){await chat.say(at('Quay '+index));await chat.remember(answer)}
    const bridge=['rope bridge','The rope bridge is rebuilt.',true,'new 2','changed 4','ended 5'],door=['hidden door','There is a hidden door.',false,'new 2','known 4 Rui']
    expect(await lines()).toEqual([bridge,door])
    // Looking back, nothing later shows.
    expect(await lines({at:4})).toEqual([['rope bridge','The rope bridge is rebuilt.',false,'new 2','changed 4'],door])
    expect(await lines({at:2})).toEqual([])
    const {history}=await chat.view(),other=await chat.act('fork',history[3]!.id)
    expect(await lines({branch:other})).toEqual(await lines({at:4}))
    await chat.act('hide',history[3]!.id)
    expect(await lines()).toEqual([['rope bridge','The rope bridge is down.',true,'new 2','ended 5']])
    await chat.act('unhide',history[3]!.id)
    // The message of the end is hidden: the fact is still over, as before, but only the passage can be named.
    await chat.act('hide',history[4]!.id)
    expect((await lines())[0]).toEqual(['rope bridge','The rope bridge is rebuilt.',true,'new 2','changed 4','ended 5-6'])
    await chat.act('unhide',history[4]!.id)
    const secret=chat.app.facts(chat.branch).find(row=>row.title==='hidden door')!,choose=(choice:Parameters<typeof chat.app.chooseFact>[1]['choice'])=>chat.app.chooseFact(chat.branch,{fact:secret.id,seen:secret.seen,choice})
    choose({title:'hidden door',text:'The door is behind the shelf.',knows:['Ana']})
    expect((await lines())[1]).toEqual(['hidden door','The door is behind the shelf.',false,'new 2','known 4 Rui','owner changed 4'])
    // What the owner corrected does not come back when their correction is hidden.
    await chat.act('hide',history[3]!.id);expect(JSON.stringify(await lines())).not.toContain('door')
    await chat.act('unhide',history[3]!.id)
    choose('end');expect((await lines()).find(row=>row[0]==='hidden door')).toEqual(['hidden door','The door is behind the shelf.',true,'new 2','known 4 Rui','owner changed 4','owner ended 4'])
    choose('restore');expect((await lines()).find(row=>row[0]==='hidden door')![2]).toBe(false)
  })

  test('people, items and quests of the trackers follow edits, branches, swipes and hidden messages, and stay the word of the trackers',async()=>{
    const chat=await start(platform)
    await chat.shadow(true)
    const say=(where:string,...records:Parameters<typeof withRecords>[1][])=>chat.say(withRecords(at(where),...records))
    const lines=async(input={})=>(await chat.ready(input)).stated.entities.map(row=>[row.name,row.owner??'',...row.values.map(value=>value.attribute+' '+[value.now.value.text,...value.now.value.or??[]].join('/')+' @'+value.now.place+(value.last>value.now.place?'-'+value.last:''))])
    await say('Quay',['obs_inventory',[['Owner','Ana'],['Item','Copper key'],['Quantity','1']]],['obs_quest',[['Title','Raise the lantern'],['State','Active']]],['obs_npc',[['Name','Ivo'],['Location','Pier']]])
    await say('Inn')
    const first=[['Copper key','Ana','quantity 1 @2'],['Raise the lantern','','state Active @2'],['Ivo','','location Pier @2']]
    // The second reply says nothing about them. That ends nothing.
    expect(await lines()).toEqual(first)
    await say('Mill',['obs_quest',[['Title','Raise the lantern'],['State','Completed']]],['obs_npc',[['Name','Ivo'],['Location','Mill']]],['obs_npc',[['Name','Ivo'],['Location','Harbor']]])
    const later=[first[0],['Raise the lantern','','state Completed @6'],['Ivo','','location Mill/Harbor @6']]
    expect(await lines()).toEqual(later)
    expect(await lines({at:4})).toEqual(first)
    const {history}=await chat.view(),other=await chat.act('fork',history[3]!.id)
    expect(await lines({branch:other})).toEqual(first)
    await chat.act('hide',history[5]!.id);expect(await lines()).toEqual(first)
    await chat.act('unhide',history[5]!.id);expect(await lines()).toEqual(later)
    await chat.say(at('Tower'),'regenerate');expect(await lines()).toEqual(first)
    // A correction by the owner is read like the reply it replaces, and is marked.
    const key=(await chat.view()).history[1]!,edited=await chat.act('edit',key.id,chat.branch,key.text.replace('Quantity: 1','Quantity: 2'))
    expect((await chat.ready({branch:edited})).stated.entities[0]!.values[0]!.now).toMatchObject({value:{text:'2'},edited:true})
    expect(await lines()).toEqual(first)
  })

  test('two facts that cannot both be true stay side by side, and nothing is chosen',async()=>{
    const chat=await start(platform)
    await chat.shadow(true);await chat.memory(true)
    await chat.say(at('Quay'));await chat.remember('NEW | promise | course to Santa Clara | The ship sails to Santa Clara. | all | 2')
    await chat.say(at('Deck'));await chat.remember('KEEP | F1\nNEW | promise | course to Porto Novo | The ship sails to Porto Novo. | all | 2')
    const report=await chat.ready()
    expect(report.knowledge.facts.map(row=>[row.text,row.place])).toEqual([['The ship sails to Santa Clara.',2],['The ship sails to Porto Novo.',4]])
    // Neither ended the other, so neither is told as a change or an end.
    expect(report.timeline).toEqual([])
  })

  test('one look reads its story once and never the whole library, also when it compares, and notices a chat that moved on',async()=>{
    const chat=await start(platform)
    await chat.shadow(true)
    await chat.say(at('Quay'))
    const read=chat.repo.read.bind(chat.repo),story=chat.repo.readStory!.bind(chat.repo)
    let whole=0,stories=0
    chat.repo.read=()=>{whole++;return read()}
    chat.repo.readStory=(...input)=>{stories++;return story(...input)}
    await chat.ready();expect([whole,stories]).toEqual([0,1])
    await chat.ready({against:{branch:chat.branch,at:0}});expect([whole,stories]).toEqual([0,2])
    const {guard}=await chat.view(),look=chat.world()
    await chat.act('rollback',(await chat.view()).history[0]!.id)
    expect(guard.head).not.toBe((await chat.view()).guard.head)
    expect(await look).toEqual({status:'stale'})
  })

  test('a message the owner hides or removes tells nothing, on that branch only',async()=>{
    const chat=await start(platform)
    await chat.shadow(true)
    await chat.say(at('Quay'))
    await chat.say(at('Secret vault','Ana, Hidden Guest'))
    await chat.say('No trackers here.')
    const [,,,secret]=(await chat.view()).history,other=await chat.act('fork',(await chat.view()).guard.head)
    for(const [off,on] of [['hide','unhide'],['remove','restore']] as const){
      await chat.act(off,secret!.id)
      const report=await chat.ready()
      expect(place(report)).toBe('Quay')
      expect(report.replies.omitted).toBe(1)
      expect(JSON.stringify(report.world)).not.toMatch(/Secret vault|Hidden Guest/)
      expect(place(await chat.ready({branch:other}))).toBe('Secret vault')
      await chat.act(on,secret!.id)
      expect(place(await chat.ready())).toBe('Secret vault')
    }
  })

  test('knows the personas of earlier messages and the members of a group',async()=>{
    const chat=await start(platform,true)
    await chat.shadow(true)
    await chat.call('POST','/sessions/persona',{session:chat.branch,expectedConfiguration:(await chat.view()).session!.configuration.id,persona:chat.persona})
    await chat.say(at('Quay'))
    await chat.say(at('Quay'))
    await chat.call('POST','/sessions/persona',{session:chat.branch,expectedConfiguration:(await chat.view()).session!.configuration.id,persona:null})
    expect((await chat.ready()).world.people.map(({name,known})=>[name,known])).toEqual([['Ana',['character']],['Rui',['character']],['Helena',['persona']]])
  })

  test('refuses a branch of another chat and a bad point, and damaged trackers do not stop it',async()=>{
    const chat=await start(platform)
    await chat.shadow(true)
    await chat.say(at('Quay').replace('</obs_relation>',''))
    expect((await chat.ready()).replies).toMatchObject({partial:1})
    const {branch}=await chat.call('POST','/chats',{key:'other',title:'Other'})
    await expect(chat.world({against:{branch}})).rejects.toThrow('unknown-branch')
    await expect(chat.world({branch:'missing'})).rejects.toThrow('unknown-branch')
    await expect(chat.world({at:-1})).rejects.toThrow()
  })
})

test('a long chat gives way to other work while it is read',async()=>{
  const chat=await start('Windows')
  await chat.shadow(true)
  const head=(await chat.view()).guard
  const {Narrative}=await import('../apps/server/src/index.ts')
  new Narrative(chat.repo,Date.now).execute('fixture',{op:'import',key:'long',guard:head,turns:Array.from({length:1200},(_,index)=>
    ({role:index%2?'assistant' as const:'user' as const,texts:[index%2?reply({at:'Place '+index,present:'Ana, Helena'},'Rain.\n'.repeat(1500)):'Onward.'],selected:0,at:index}))})
  let turns=0,reading=true
  const report=chat.ready().finally(()=>{reading=false})
  while(reading){await new Promise(resolve=>setTimeout(resolve,0));turns++}
  expect(place(await report)).toBe('Place 1199')
  expect(turns).toBeGreaterThan(5)
})
