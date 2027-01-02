import {randomUUID} from 'node:crypto'
import {mkdirSync} from 'node:fs'
import {createRequire} from 'node:module'
import {join} from 'node:path'
import {pathToFileURL} from 'node:url'
import {expect,test,vi} from 'vitest'
import {workspaceDefaults,type ContextExposureReport} from '../packages/contracts/src/index.ts'
import type {Mode,Repository} from '../packages/core/src/index.ts'
import {MemoryRepository,SqliteRepository} from '../packages/database/src/index.ts'
import {SqlRepository} from '../packages/database/src/repository.ts'
import {wasmDatabase,type WasmDb} from '../apps/android/src/worker/wasm-sql.ts'
import {exposeFacts} from '../packages/memory-engine/src/index.ts'
import {WorldShadow} from '../apps/server/src/world-shadow.ts'
import {DesktopDocuments} from '../apps/server/src/desktop-documents.ts'
import {at,worldHost} from './fixtures/world-host.ts'

type Ready=Extract<ContextExposureReport,{status:'ready'}>
const wasm=createRequire(new URL('../apps/android/package.json',import.meta.url)).resolve('@sqlite.org/sqlite-wasm')
const sqlite3=await ((await import(pathToFileURL(wasm).href)) as {default:()=>Promise<any>}).default()
const databases={Windows:():Repository=>new SqliteRepository(join(root(),'stories.sqlite'),undefined,true),Android:():Repository=>new SqlRepository(wasmDatabase(new sqlite3.oo1.DB(':memory:') as WasmDb))}
const root=()=>{const path=join(process.env.TAVERN_TEST_ROOT!,randomUUID());mkdirSync(path,{recursive:true});return path}
async function open(repo:Repository=new MemoryRepository(),group=true){
  const chat=await worldHost(repo,new DesktopDocuments(root()),group,{Ana:{firstMessage:'Ana waves.'}})
  const show=(on:boolean)=>chat.call('POST','/workspace/preferences',{...workspaceDefaults,contextExposure:on})
  const ask=async(mode:Mode='normal',branch=chat.branch,speaker?:number,text='Where is the lantern of the lighthouse?')=>{
    const {guard,session}=await chat.view(branch),configuration=session!.configuration.id
    const revision=speaker===undefined?undefined:repo.read().sessionConfigurations[configuration]!.group![speaker]!.revision
    return chat.call<ContextExposureReport>('POST','/inspect/exposure',{key:randomUUID(),mode,text:mode==='normal'?text:'',guard,configuration,...(revision?{speaker:revision}:{})})
  }
  const ready=async(...input:Parameters<typeof ask>)=>{
    const report=await ask(...input)
    if(report.status!=='ready')throw Error(report.status)
    return report
  }
  return {...chat,show,ask,ready}
}
type Chat=Awaited<ReturnType<typeof open>>
const fact=(report:Ready,title:string)=>report.knowledge.facts.find(row=>row.title===title)!
const reached=(report:Ready,title:string)=>(report.sent[fact(report,title)?.id]??[]).map(({by,certainty,place,noted,earlier})=>[by,certainty,place,...(noted?['noted']:[]),...(earlier?[earlier]:[])].join(' '))
const person=(report:Ready,name:string)=>report.knowledge.people.find(row=>row.name===name)!
/** Three exchanges. The first is summarized and has a secret of Ana and Helena, a public fact and one without anybody. */
async function story(chat:Chat){
  await chat.memory(true)
  await chat.say(at('Quay','Ana, Helena',[['Ana','Helena',70,70,'0','0','Allies']])+'\nAna hides the lantern of the lighthouse.')
  await chat.remember('NEW | secret | lantern | Ana hid the lantern. | Ana, Helena | 2\nNEW | object | tide | The tide is low. | all | 2\nNEW | threat | storm | A storm comes. | - | 2',undefined,'Ana hid something.')
  await chat.say(at('Tower','Ana, Rui')+'\nRui sweeps the stairs.')
  await chat.show(true)
}

test('it is off by default, and then nothing is read',async()=>{
  const chat=await open()
  await chat.say(at('Quay'))
  expect(await chat.ask()).toEqual({status:'disabled'})
  await chat.host.close()
})
test.for(['Windows','Android'] as const)('says through which parts a fact is in the request, and who is recorded as knowing it, on the %s database',async kind=>{
  const chat=await open(databases[kind]())
  await story(chat)
  const report=await chat.ready('normal',chat.branch,1)
  expect(report.speaker).toBe('Rui')
  // The message itself is behind the summary, so only what was made from it is sent, and the passage that the question finds.
  expect(reached(report,'lantern')).toEqual(['facts exact 2 noted','summary probable 2','passage probable 2'])
  expect(reached(report,'tide')).toEqual(['facts exact 2','summary probable 2','passage probable 2'])
  expect(fact(report,'tide').known).toBe('everybody')
  expect(fact(report,'storm').known).toBe('unstated')
  expect(reached(report,'storm')[0]).toBe('facts exact 2')
  expect(person(report,'Ana').knows).toMatchObject([{fact:fact(report,'lantern').id}])
  // Nothing is recorded about Rui. The report names them, and does not say that they know or learned it.
  expect(person(report,'Rui')).toMatchObject({knows:[],before:[],maybe:[]})
  const part=(name:string)=>report.components.find(row=>row.kind===name)
  expect(part('summaries')).toMatchObject({items:1,places:[1,2],origin:'probable'})
  expect(part('facts')).toMatchObject({items:3,places:[2],origin:'exact'})
  expect(part('passages')).toMatchObject({items:1,places:[2],origin:'exact'})
  expect(part('history')).toMatchObject({places:[3,4],origin:'exact'})
  expect(part('trackers')).toMatchObject({places:[4],inside:true})
  expect(part('character')!.origin).toBe('unknown')
  expect(part('preset')!.tokens).toBeGreaterThan(0)
  const {budget,components}=report
  expect(components.reduce((sum,row)=>sum+(row.inside?0:row.tokens),0)+budget.overhead).toBe(budget.input)
  await chat.host.close()
})
test('a message that is sent word for word is the exact origin',async()=>{
  const chat=await open(undefined,false)
  await story(chat)
  // A fact of a message that no summary covers yet: the owner turned to it by hand.
  const before=await chat.ready()
  expect(before.sent[fact(before,'lantern').id]!.some(row=>row.by==='message')).toBe(false)
  await chat.say(at('Quay')+'\nAna gives the lantern to Rui.')
  await chat.remember('CHANGE | F1 | lantern | Rui has the lantern. | Ana, Rui | 2',undefined,'Rui got the lantern.')
  const after=await chat.ready(),id=fact(after,'lantern').id
  expect(after.sent[id]!.map(row=>[row.by,row.certainty,row.place,row.earlier])).toContainEqual(['message','exact',6,undefined])
  // The first summary may still tell it as it was.
  expect(after.sent[id]!.map(row=>[row.by,row.certainty,row.place,row.earlier])).toContainEqual(['summary','probable',2,'Ana hid the lantern.'])
  expect(after.conflicts).toEqual([{fact:id,summary:1,reason:'changed',text:'Ana hid the lantern.',place:2,later:true}])
  await chat.host.close()
})
test('a branch, and every kind of reply, has its own answer',async()=>{
  const chat=await open()
  await story(chat)
  const {history}=await chat.view(),branch=await chat.act('fork',history[1]!.id)
  await chat.say(at('Cellar')+'\nHelena waits for the lighthouse','normal',branch)
  expect(reached(await chat.ready('normal'),'lantern')).toContain('facts exact 2 noted')
  // Without the last reply the story is too short for a summary, so the message itself goes, and nothing says who knows it.
  for(const mode of ['regenerate','alternative'] as const)expect(reached(await chat.ready(mode),'lantern')).toEqual(['message exact 2'])
  const place=(report:Ready)=>report.components.find(row=>row.kind==='history')!.places
  expect(place(await chat.ready('normal'))).toEqual([3,4])
  // The reply that is written anew is not in its own request.
  expect(place(await chat.ready('regenerate'))).toEqual([1,2,3])
  expect((await chat.ready('normal',branch)).guard.branch).toBe(branch)
  // A draft for the user goes out without the memory, and so all messages do.
  const draft=await chat.ready('impersonate')
  expect(draft.mode).toBe('impersonate')
  // Nobody asked for the rule about what the persona knows: it is of the app.
  expect(draft.components.some(row=>row.kind==='app')).toBe(true)
  expect(draft.components.some(row=>row.kind==='guidance')).toBe(false)
  // This chat has no persona chosen, and the characters do not write this one.
  expect(draft.speaker).toBeUndefined()
  expect(draft.components.some(row=>row.kind==='facts'||row.kind==='summaries')).toBe(false)
  // It reads the messages without their trackers, so not word for word.
  expect(reached(draft,'lantern')).toEqual(['message probable 2'])
  // A reply with complete trackers can not be continued, so there is no request to look at.
  expect((await chat.ask('continue')).status).toBe('blocked')
  await chat.say('Helena waits on the stair for the')
  const continued=await chat.ready('continue')
  expect(place(continued)).toContain((await chat.view()).history.length)
  await chat.host.close()
})
test('what the owner corrected or ended may still be told by a summary',async()=>{
  const chat=await open(undefined,false)
  await story(chat)
  const rows=chat.app.facts(chat.branch),row=(title:string)=>rows.find(item=>item.title===title)!
  chat.app.chooseFact(chat.branch,{fact:row('lantern').id,seen:row('lantern').seen,choice:{title:'lantern',text:'Helena hid the lantern.',knows:['Helena']}})
  chat.app.chooseFact(chat.branch,{fact:row('storm').id,seen:row('storm').seen,choice:'end'})
  const report=await chat.ready(),lantern=fact(report,'lantern').id
  expect(report.conflicts).toEqual(expect.arrayContaining([
    {fact:lantern,summary:1,reason:'owner',text:'Ana hid the lantern.',place:2,later:false},{fact:row('storm').id,summary:1,reason:'ended',text:'A storm comes.',place:2,later:false}]))
  expect(report.conflicts).toHaveLength(2)
  expect(person(report,'Helena').knows).toMatchObject([{fact:lantern}])
  // A summary in the owner's own words agrees with them.
  await chat.say(at('Quay'))
  const summary=Object.values(chat.app.story(chat.branch).memories).find(item=>item.version===2&&item.kind==='summary')!
  expect(chat.app.reviseSummary(chat.branch,{replaces:summary.id,text:'Helena hid it.',use:'auto'})).toBe('published')
  expect((await chat.ready()).conflicts).toEqual([])
  await chat.host.close()
})
test('looking changes no request and stores nothing, and its failure costs no reply',async()=>{
  const seen:unknown[][]=[]
  for(const look of [false,true]){
    const repo=new MemoryRepository(),chat=await open(repo)
    await story(chat)
    if(look){
      const before=JSON.stringify(repo.read())
      for(const mode of ['normal','regenerate','alternative','impersonate'] as const)await chat.ready(mode)
      expect(JSON.stringify(repo.read())).toBe(before)
      expect(chat.requests).toHaveLength(2)
      // A reading that fails is an answer of its own route only.
      await expect(chat.call('POST','/inspect/exposure',{branch:'nonsense'})).rejects.toThrow()
      const read=repo.readPersonas
      repo.readPersonas=()=>{throw Error('broken')}
      await expect(chat.ask()).rejects.toThrow()
      repo.readPersonas=read
    }
    expect((await chat.say(at('Quay')+'\nThe lantern of the lighthouse swings.')).status).toBe('accepted')
    seen.push(chat.requests)
    await chat.host.close()
  }
  expect(seen[1]).toEqual(seen[0])
})
test('a fact of one branch, or of another chat, is in no other report',async()=>{
  const repo=new MemoryRepository(),chat=await open(repo)
  await story(chat)
  const {history}=await chat.view(),branch=await chat.act('fork',history[1]!.id)
  await chat.say(at('Cellar')+'\nHelena digs up a coin.','normal',branch)
  await chat.remember('NEW | secret | coin | Helena found a coin. | Helena | 2',branch,'Helena dug.')
  await chat.say(at('Cellar')+'\nHelena digs on.','normal',branch)
  await chat.say(at('Cellar')+'\nHelena rests.','normal',branch)
  await chat.say(at('Quay'))
  const [main,other]=[await chat.ready(),await chat.ready('normal',branch)],titles=(report:Ready)=>report.knowledge.facts.map(row=>row.title).sort()
  expect([titles(main),titles(other)]).toEqual([['lantern','storm','tide'],['coin','lantern','storm','tide']])
  expect(reached(other,'coin')).not.toEqual([])
  expect(JSON.stringify(main)).not.toContain('coin')
  const more=await chat.app.createSession('owner',{key:'second',title:'Second',characterRevision:repo.read().sessionConfigurations[(await chat.view()).session!.configuration.id]!.group![0]!.revision,presetFree:true})
  expect(titles(await chat.ready('normal',more))).toEqual([])
  await chat.host.close()
})
test('what the app cannot trace is called unknown, and goes to whoever answers',async()=>{
  const repo=new MemoryRepository(),chat=await worldHost(repo,new DesktopDocuments(root()),true,{Ana:{description:'Ana hides anacard.'},Rui:{description:'Rui hides ruicard.'}})
  const session=(await chat.view()).session!.id,now=async()=>({session,expectedConfiguration:(await chat.view()).session!.configuration.id})
  await chat.say(at('Quay','Ana, Helena',[['Ana','Helena',70,70,'0','0','trackerword']])+'\nAna waits.')
  await chat.call('POST','/workspace/preferences',{...workspaceDefaults,contextExposure:true})
  await chat.call('POST','/sessions/persona',{...await now(),persona:chat.persona})
  await chat.call('POST','/sessions/author-note',{...await now(),note:{text:'Only Ana knows noteword.',depth:1,role:'system',enabled:true}})
  await chat.call('POST','/sessions/manual-memory',{guard:(await chat.view()).guard,...await now(),text:'Only Ana knows memoryword.',enabled:true})
  const {guard,session:view}=await chat.view(),group=repo.read().sessionConfigurations[view!.configuration.id]!.group!
  const words=['anacard','ruicard','noteword','memoryword','A traveler.','trackerword'],told:string[][]=[]
  for(const {revision} of group){
    const input=()=>({key:randomUUID(),mode:'normal',text:'Hello.',guard,configuration:view!.configuration.id,speaker:revision})
    const text=JSON.stringify((await chat.call('POST','/inspect/preview',input())).messages),report=await chat.call<Ready>('POST','/inspect/exposure',input())
    told.push(words.filter(word=>text.includes(word)))
    const origins=Object.fromEntries(report.components.map(row=>[row.kind,row.origin]))
    expect(origins).toMatchObject({character:'unknown',persona:'unknown',note:'unknown','manual-memory':'unknown',preset:'unknown',history:'exact',trackers:'exact'})
    expect(report.sent).toEqual({})
  }
  // Ana, then Rui. Only the cards tell them apart.
  expect(told).toEqual([['anacard','noteword','memoryword','A traveler.','trackerword'],['ruicard','noteword','memoryword','A traveler.','trackerword']])
  await chat.host.close()
})
test('a message that a prompt rule changed is only a probable origin, and a chat that moved on gives no report',async()=>{
  const chat=await open(undefined,false)
  await story(chat)
  const {story:id,history}=chat.app.view(chat.branch),state=chat.app.story(chat.branch),lantern=chat.app.facts(chat.branch).find(row=>row.title==='lantern')!.id,source=history[1]!.id
  const by=(message:object)=>exposeFacts(state,id,history,{messages:[{id:source,at:3,...message}],summaries:[],facts:[],passages:[]}).facts[lantern]
  expect(by({})).toEqual([{by:'message',certainty:'exact',place:2,at:3}])
  expect(by({changed:true})).toEqual([{by:'message',certainty:'probable',place:2,at:3}])
  const live=vi.spyOn(WorldShadow.prototype,'live').mockReturnValue(false)
  try{expect(await chat.ask()).toEqual({status:'stale'})}finally{live.mockRestore()}
  await chat.host.close()
})
