import {randomUUID} from 'node:crypto'
import {mkdtempSync} from 'node:fs'
import {join} from 'node:path'
import {expect,test} from 'vitest'
import {MemoryRepository,SqliteRepository} from '@tavern/database'
import {nextConfiguration,omittedIds,type FactChange,type RangeFacts,type Repository,type StoryFact} from '@tavern/core'
import {changedFacts,exposeFacts,factTimeline,factsAt,projectKnowledge,readFactsReply,readReview,replayed} from '@tavern/memory-engine'
import {Narrative} from './src/index.ts'

// A fact whose message nobody named must not look like a fact of the last message of its passage.

const owner='owner',words='Mira has the copper key. Ari has the old map. The boat is blue.'
const key=(extra:Partial<StoryFact>={}):StoryFact=>({id:'key',kind:'object',title:'copper key',text:'Mira has the copper key.',knows:'*',source:'m1',...extra})
const read=(rows:string,sources:readonly string[],extra:Partial<Parameters<typeof readFactsReply>[1]>={})=>{
  let next=0
  return readFactsReply('SUMMARY:\nThey talked.\n\nFACTS:\n'+rows,{known:[],all:[],sources,source:words,cut:false,id:()=>'f'+ ++next,...extra})!.facts!
}
/** Messages m0 to m11 of a chat with memory on. */
function chat(repo:Repository=new MemoryRepository()){
  const app=new Narrative(repo,()=>42),branch=app.createSession(owner,{key:'a',title:'Harbor',presetFree:true})
  repo.write(state=>{
    const session=state.sessions[branch]!,id=randomUUID()
    state.sessionConfigurations[id]={...nextConfiguration(state.sessionConfigurations[session.configuration]!,id,43),automaticMemory:true}
    session.configuration=id
  })
  app.execute(owner,{op:'import',key:'history',guard:app.view(branch).guard,turns:Array.from({length:12},(_,index)=>
    ({role:index%2?'assistant' as const:'user' as const,texts:['Letter '+index+'.'],selected:0,at:index}))})
  const ids=app.view(branch).history.map(row=>row.id)
  const act=(op:'hide'|'unhide'|'fork',index:number,target=branch)=>app.execute(owner,{op,key:randomUUID(),guard:app.view(target).guard,target:ids[index]!})
  const save=(from:number,to:number,changes:FactChange[])=>
    expect(app.summarize(branch,{id:'s'+from,sources:ids.slice(from,to),text:'Part '+from+'.',origin:'model'},{id:'r'+from,changes})).toBe('published')
  const titles=(target=branch)=>app.facts(target).map(row=>row.title)
  const record=(id:string)=>repo.read().memories[id] as RangeFacts
  /** What an answer about messages `from` to `to` changes. */
  const answer=(rows:string,from:number,to:number,extra:Parameters<typeof read>[2]={})=>changedFacts([],read(rows,ids.slice(from,to),extra))
  return {repo,app,branch,ids,act,save,titles,record,answer}
}
const three='NEW | object | copper key | Mira has the copper key. | all\nNEW | object | old map | Ari has the old map. | all | 99\nNEW | object | blue boat | The boat is blue. | all | 4'

test('a line without the number of a message of the passage names no message',()=>{
  const facts=read(three,['m0','m1','m2','m3'])
  expect(facts.map(({title,source,among})=>[title,source,among])).toEqual([
    ['copper key','m3',['m0','m1','m2','m3']],['old map','m3',['m0','m1','m2','m3']],['blue boat','m3',undefined]])
  expect(read('NEW | object | copper key | Mira has the copper key. | all | 0',['m0','m1'])[0]!.among).toEqual(['m0','m1'])
  // Only one message, or only one that could be read, leaves no doubt.
  expect(read(three,['m0'])[0]).not.toHaveProperty('among')
  expect(read(three,['m0','m1','m2'],{read:['m1']})[0]).toEqual(key({id:'f1',source:'m1'}))
  expect(read(three,['m0','m1','m2'],{read:['m0','m1']})[0]).toMatchObject({source:'m1',among:['m0','m1']})
})

test('the mark is saved in a form that installed apps read as the same facts',()=>{
  const file=join(mkdtempSync(join(process.env.TAVERN_TEST_ROOT!,'origins-')),'stories.sqlite'),first=new SqliteRepository(file)
  const {app,branch,ids,save,record,answer}=chat(first)
  save(0,4,answer(three,0,4))
  let next=0
  save(4,8,answer(three,4,8,{read:[ids[4]!,ids[6]!,ids[7]!],id:()=>'late'+ ++next}))
  const facts=()=>app.facts(branch).map(row=>[row.title,row.from,row.message])
  const expected=[['copper key',1,4],['old map',1,4],['blue boat',undefined,4]]
  expect(facts().slice(0,3)).toEqual(expected)
  // No new field, and the plain replay of older versions gives each fact once, with the message it always had.
  for(const id of ['r0','r4'])for(const change of record(id).changes)expect(Object.keys((change as {set:StoryFact}).set).sort()).toEqual(['id','kind','knows','source','text','title'])
  expect(replayed([],record('r0').changes).map(row=>[row.title,row.source])).toEqual([['copper key',ids[3]],['old map',ids[3]],['blue boat',ids[3]]])
  // The message nobody could read is kept apart.
  expect(record('r4').changes.map(change=>(change as {set:StoryFact}).set.source)).toEqual([ids[5],ids[7],ids[5],ids[7],ids[7]])
  first.close()
  const again=new SqliteRepository(file),later=new Narrative(again,()=>43),{story,history}=later.view(branch)
  expect(later.facts(branch).slice(0,3).map(row=>[row.title,row.from,row.message])).toEqual(expected)
  expect(factsAt(again.read(),story,history.slice(4,8)).map(row=>row.among)).toEqual([[ids[4],ids[6],ids[7]],[ids[4],ids[6],ids[7]],undefined])
  again.close()
})

test('a record written before stays as it is, and a full one loses the mark and no fact',()=>{
  const h=chat()
  h.save(0,4,[{set:key({source:h.ids[3]!})}])
  expect(h.app.facts(h.branch)[0]).toMatchObject({message:4});expect(h.app.facts(h.branch)[0]).not.toHaveProperty('from')
  const many=Array.from({length:199},(_,index)=>({set:key({id:'k'+index,title:'key '+index,source:h.ids[7]!,among:h.ids.slice(4,8)})}))
  h.save(4,8,many)
  expect(h.record('r4').changes).toHaveLength(200)
  expect(h.app.facts(h.branch)).toHaveLength(200)
  expect(h.app.facts(h.branch).filter(row=>row.from)).toHaveLength(1)
})

test('a fact that may come from a hidden message leaves with it and comes back',()=>{
  const h=chat()
  h.save(0,4,h.answer(three,0,4))
  h.act('hide',1)
  expect(h.titles()).toEqual(['blue boat'])
  h.act('unhide',1)
  expect(h.titles()).toEqual(['copper key','old map','blue boat'])
  // Hidden before the passage was read: no fact can come from it. Another message still can be the one.
  h.act('hide',5)
  h.save(4,8,h.answer('NEW | object | silver ring | Mira has the silver ring. | all',4,8,{read:[h.ids[4]!,h.ids[6]!,h.ids[7]!],id:()=>'ring'}))
  expect(h.titles()).toContain('silver ring')
  h.act('hide',6)
  expect(h.titles()).not.toContain('silver ring')
})

test('the text of the owner about such a fact goes with it, and an older version does not take its place',()=>{
  const h=chat(),texts=()=>h.app.facts(h.branch).map(row=>row.text)
  h.save(0,4,[{set:key({source:h.ids[1]!})}])
  h.save(4,8,[{set:key({text:'Ari has the copper key.',source:h.ids[7]!,among:h.ids.slice(4,8)})}])
  expect(h.app.chooseFact(h.branch,{fact:'key',seen:h.ids[7]!,choice:{title:'copper key',text:'Lia has the copper key.',knows:'*'}})).toBe('published')
  expect(h.app.facts(h.branch)).toMatchObject([{text:'Lia has the copper key.',owner:true,from:5,message:8,proposal:null}])
  h.act('hide',5)
  expect(texts()).toEqual([])
  h.act('hide',7);h.act('unhide',5);h.act('unhide',7)
  expect(texts()).toEqual(['Lia has the copper key.'])
})

test('an older version does not come back as true when the newer one may come from a hidden message',()=>{
  const h=chat(),texts=(target=h.branch)=>h.app.facts(target).map(row=>row.text),mira='Mira has the copper key.',ari='Ari has the copper key.'
  h.save(0,4,[{set:key({source:h.ids[1]!})}])
  h.save(4,8,[{set:key({text:ari,source:h.ids[7]!,among:h.ids.slice(4,8)})}])
  const timeline=()=>{
    const state=h.repo.read(),{story,history,sent}=h.app.view(h.branch)
    return factTimeline(state,story,history,{hidden:new Set(omittedIds(sent))})
  }
  h.act('hide',5)
  expect(texts()).toEqual([])
  expect(timeline()).toEqual([])
  h.act('unhide',5)
  expect(texts()).toEqual([ari])
  // With the whole passage hidden nobody read the change, so what came before it holds.
  for(const at of [4,5,6,7])h.act('hide',at)
  expect(texts()).toEqual([mira])
  for(const at of [4,6,7])h.act('unhide',at)
  expect(texts()).toEqual([])
  // A later message that tells it again settles it.
  h.save(8,12,[{set:key({text:'Lia has the copper key.',source:h.ids[9]!})}])
  expect(texts()).toEqual(['Lia has the copper key.'])
})

test('the text of the owner stays when the AI wrote another one that may come from a hidden message',()=>{
  const h=chat(),own='Mira wears the copper key.'
  h.save(0,4,[{set:key({source:h.ids[1]!})}])
  expect(h.app.chooseFact(h.branch,{fact:'key',seen:h.ids[1]!,choice:{title:'copper key',text:own,knows:'*'}})).toBe('published')
  h.save(4,8,[{set:key({text:'Ari has the copper key.',source:h.ids[7]!,among:h.ids.slice(4,8)})}])
  expect(h.app.facts(h.branch)).toMatchObject([{text:own,proposal:{text:'Ari has the copper key.'}}])
  h.act('hide',5)
  expect(h.app.facts(h.branch)).toMatchObject([{text:own,owner:true,proposal:null}])
})

test('branches and edits keep the doubt where the whole passage is still there',()=>{
  const h=chat()
  h.save(0,4,h.answer(three,0,4))
  const inside=h.act('fork',2),after=h.act('fork',5)
  expect(h.titles(inside)).toEqual([])
  expect(h.app.facts(after)[0]).toMatchObject({title:'copper key',from:1,message:4})
  h.act('hide',1,after)
  expect(h.titles(after)).toEqual(['blue boat'])
  expect(h.titles()).toEqual(['copper key','old map','blue boat'])
  const edit=(target:string,at:number)=>{
    h.app.execute(owner,{op:'edit',key:randomUUID(),guard:h.app.view(target).guard,target:h.app.view(target).history[at]!.id,text:'Corrected.'})
    return h.app.facts(target).map(row=>[row.title,row.from,row.message])
  }
  expect(edit(after,5)).toEqual([['blue boat',undefined,4]])
  expect(edit(h.branch,11)).toEqual([['copper key',1,4],['old map',1,4],['blue boat',undefined,4]])
})

test('a review takes a fact as proof only when it is surely at least as new, and names no message itself',()=>{
  const place=(source:string)=>Number(source.slice(1)),known=[key({id:'a',source:'m5'}),key({id:'b',title:'bronze key',text:'Ari has the copper key.',source:'m8',among:['m1','m8']})]
  const review=(facts:StoryFact[],row:string)=>readReview(row,{known:facts,all:facts,summary:'Ari took the copper key from Mira.',read:['m7','m8'],position:place})
  expect(review(known,'END | F1 | F2')).toHaveLength(2)
  expect(review([known[0]!,{...known[1]!,among:['m6','m8']}],'END | F1 | F2')).toHaveLength(1)
  expect(review([known[0]!,key({...known[1]!,source:'m8'})].map(({among:_,...row})=>row),'END | F1 | F2')).toHaveLength(1)
  expect(review(known,'CHANGE | F1 | Ari has the copper key now. | all | took the copper key')[0]).toMatchObject({text:'Ari has the copper key now.',source:'m8',among:['m7','m8']})
})

test('the views of the Inspector say between which messages it was',()=>{
  const h=chat(),among=h.ids.slice(4,8),later=key({text:'Ari has the copper key.',knows:['Ari'],source:h.ids[7]!,among})
  h.save(0,4,[{set:key({source:h.ids[1]!,knows:['Mira']})}]);h.save(4,8,[{set:later}])
  const state=h.repo.read(),{story,history,sent}=h.app.view(h.branch),hidden=new Set(omittedIds(sent))
  expect(factTimeline(state,story,history,{hidden})[0]!.events).toMatchObject([{kind:'new',place:2},{kind:'changed',from:5,place:8}])
  // Whoever is in the scene of the last message is not said to have been there.
  const scenes=[{place:8,present:['Tomas']},{place:2,present:['Lia']}]
  const {facts,people}=projectKnowledge(state,story,history,{hidden,scenes})
  expect(facts[0]).toMatchObject({from:5,place:8})
  expect(people.find(row=>row.name==='Ari')!.knows).toEqual([{fact:'key',from:5,place:8}])
  expect(people.map(row=>row.name).sort()).toEqual(['Ari','Lia','Mira'])
  const sentNow={messages:[{id:h.ids[7]!,at:1}],summaries:[],facts:[],passages:[]}
  expect(exposeFacts(state,story,history,sentNow,hidden).facts.key).toEqual([{by:'message',certainty:'probable',from:5,place:8,at:1}])
})
