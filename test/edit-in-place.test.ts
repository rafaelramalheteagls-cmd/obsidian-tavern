import {randomUUID} from 'node:crypto'
import {mkdtempSync} from 'node:fs'
import {join} from 'node:path'
import {afterEach,expect,test} from 'vitest'
import {MemoryRepository,SqliteRepository} from '../packages/database/src/index.ts'
import {ensureUnfiled,nextConfiguration,withHistoryTrim,type Mode,type Repository} from '../packages/core/src/index.ts'
import {captureGateway,literalPreset} from './fixtures/compilation.ts'
import {gatewaySettings} from '../apps/server/src/bound-planner.ts'
import {CharacterLibraryService} from '../apps/server/src/characters.ts'
import {chatView} from '../apps/server/src/chat-view.ts'
import {exportChat} from '../apps/server/src/chat-export.ts'
import {Narrative} from '../apps/server/src/index.ts'
import {searchMessages} from '../apps/server/src/message-search.ts'
import {prepareGeneration} from '../apps/server/src/prepare-generation.ts'
import {PresetLibrary} from '../apps/server/src/presets.ts'
import {WorldEngine} from '../apps/server/src/world-engine.ts'
import {trackerReader} from '../apps/server/src/world-sources.ts'

const owner='owner',opened:SqliteRepository[]=[]
const sqlite=()=>{
  const repo=new SqliteRepository(join(mkdtempSync(join(process.env.TAVERN_TEST_ROOT!,'edit-')),'stories.sqlite'))
  opened.push(repo)
  return repo
}
afterEach(()=>{for(const repo of opened.splice(0))repo.close()})
function setup(repo:Repository,{preset=true,characterRevision}:{preset?:boolean;characterRevision?:string}={}){
  const texts=Array.from({length:8},(_,index)=>'Letter '+index+'.')
  let now=1000
  const app=new Narrative(repo,()=>now++),presets=new PresetLibrary(repo),fixture=literalPreset()
  presets.save('Fixture',fixture)
  if(preset)repo.write(state=>{ensureUnfiled(state,1).defaultPreset={preset:fixture.preset,revision:fixture.id,strategy:'native',order:'main'}})
  const branch=app.createSession(owner,{key:'a',title:'Harbor',...(characterRevision?{characterRevision}:{}),...(preset?{}:{presetFree:true as const})})
  repo.write(state=>{
    const session=state.sessions[branch]!,id=randomUUID()
    state.sessionConfigurations[id]={...nextConfiguration(state.sessionConfigurations[session.configuration]!,id,43),automaticMemory:true,
      ...(preset?{model:withHistoryTrim(undefined)}:{})}
    session.configuration=id
  })
  app.execute(owner,{op:'import',key:'history',guard:app.view(branch).guard,turns:texts.map((text,index)=>
    ({role:index%2?'assistant' as const:'user' as const,texts:[text],selected:0,at:index}))})
  const ids=app.view(branch).history.map(row=>row.id)
  const act=(op:'hide'|'remove'|'restore'|'fork'|'rollback'|'edit'|'correct',index:number,text='',target=branch)=>
    app.execute(owner,{op,key:randomUUID(),guard:app.view(target).guard,target:ids[index]!,text} as Parameters<Narrative['execute']>[1])
  const texts_=(target=branch)=>app.view(target).history.map(row=>row.text)
  const sent=(target=branch,mode:Mode='normal')=>prepareGeneration(app,owner,{key:randomUUID(),guard:app.view(target).guard,
    configuration:app.view(target).configuration!.id,mode,text:mode==='normal'?'New question.':''},gatewaySettings(captureGateway([],16000)))
    .inspection.messages.map(message=>message.content).join('\n')
  return {repo,app,branch,ids,act,texts:texts_,sent}
}
const databases=[['memory',()=>new MemoryRepository()],['sqlite',sqlite]] as const

for(const [name,open] of databases)for(const preset of [true,false])test(`an older message is corrected where it is (${name}, preset ${preset})`,()=>{
  const {repo,app,branch,ids,act,texts,sent}=setup(open(),{preset}),stored=repo.read(),before=sent()
  expect(act('correct',2,'Letter two.')).toBe(branch)
  expect(texts()).toEqual(['Letter 0.','Letter 1.','Letter two.','Letter 3.','Letter 4.','Letter 5.','Letter 6.','Letter 7.'])
  const now=repo.read()
  expect(Object.keys(now.branches)).toEqual(Object.keys(stored.branches))
  for(const [id,row] of Object.entries(stored.revisions))expect(now.revisions[id]).toEqual(row)
  // The same messages, in the same places and with the same times.
  expect(app.view(branch).history.map(row=>[row.id,row.at])).toEqual(ids.map((id,index)=>[id,index]))
  expect(sent()).toBe(before.replace('Letter 2.','Letter two.'))
  expect(sent(branch,'regenerate')).toContain('Letter two.')
  expect(chatView(app,repo,branch,owner).history[2]).toMatchObject({text:'Letter two.',edited:{original:'Letter 2.'}})
  // Again, a reply, and back to the original.
  act('correct',2,'Letter 2, again.');act('correct',3,'Letter three.')
  expect(texts().slice(2,4)).toEqual(['Letter 2, again.','Letter three.'])
  act('correct',3,'Letter 3.');act('correct',2,'Letter 2.')
  expect(repo.read().branches[branch]!.edited).toBeUndefined()
  expect(sent()).toBe(before)
})

test('other branches keep their text, and one made later starts with the corrections',()=>{
  const {repo,act,texts,branch,ids}=setup(new MemoryRepository()),earlier=act('fork',5)
  act('correct',2,'Letter two.');act('correct',4,'Letter four.')
  expect(texts(earlier)[2]).toBe('Letter 2.')
  // It ends at a corrected message, which is then an ordinary one with its original as another version.
  const later=act('fork',4)
  expect(texts(later)).toEqual(['Letter 0.','Letter 1.','Letter two.','Letter 3.','Letter four.'])
  expect(Object.keys(repo.read().branches[later]!.edited!)).toEqual([ids[2]])
  act('correct',2,'Letter TWO.',later)
  expect(texts()[2]).toBe('Letter two.')
  expect(texts(later)[2]).toBe('Letter TWO.')
  act('rollback',4)
  expect(texts()).toEqual(['Letter 0.','Letter 1.','Letter two.','Letter 3.','Letter four.'])
  const recovery=Object.values(repo.read().branches).find(item=>item.name==='Recovery')!
  expect(texts(recovery.branch)).toEqual(['Letter 0.','Letter 1.','Letter two.','Letter 3.','Letter four.','Letter 5.','Letter 6.','Letter 7.'])
  expect(branch).not.toBe(recovery.branch)
})

test('removing the end of the chat shows the correction of the message before it',()=>{
  const {app,branch,act,texts,sent}=setup(new MemoryRepository())
  act('correct',6,'Letter six.');act('hide',6)
  act('remove',7)
  expect(texts().at(-1)).toBe('Letter six.')
  // It was hidden and stays so.
  expect(app.view(branch).sent.at(-1)).toMatchObject({omitted:true,text:''})
  expect(sent()).not.toMatch(/Letter (6|six)/)
})

test('the search and the export have the corrected text',()=>{
  const {repo,branch,act}=setup(new MemoryRepository()),other=act('fork',5)
  act('correct',3,'Letter three.')
  const find=(query:string,open=branch)=>searchMessages(repo,{query,scope:'chat',branch:open}).results.map(row=>row.branch)
  expect(find('Letter three')).toEqual([branch])
  // The other branch still says what it said, also when this one is read first.
  expect(find('Letter 3')).toEqual([other])
  expect(find('Letter 3',other)).toEqual([other])
  expect(find('Letter 1')).toEqual([branch])
  expect(exportChat(repo,branch,'text')).toContain('Letter three.')
  expect(exportChat(repo,branch,'text')).not.toContain('Letter 3.')
  const line=exportChat(repo,branch,'sillytavern').trim().split('\n').map(row=>JSON.parse(row) as {mes?:string;swipe_id?:number;swipes?:string[]}).find(row=>row.mes==='Letter three.')!
  expect(line.swipes![line.swipe_id!]).toBe('Letter three.')
})

test('a branch does not export what was edited only in another one, but keeps the other replies of the AI',()=>{
  const {repo,app,branch,ids,act}=setup(new MemoryRepository()),generated=(target:string,mode:Mode,text:string)=>{
    const attempt=app.execute(owner,{op:'begin',key:randomUUID(),guard:app.view(target).guard,mode,text:''})
    app.finish(owner,attempt,text,'stop')
    app.execute(owner,{op:'accept',key:randomUUID(),attempt})
  }
  const swipes=(target:string,start:string)=>exportChat(repo,target,'sillytavern').trim().split('\n').map(row=>JSON.parse(row) as {mes?:string;swipe_id?:number;swipes?:string[]})
    .find(row=>row.mes===start)!
  const other=act('fork',7)
  generated(branch,'regenerate','Another letter 7.')
  act('correct',3,'First private fix.');act('correct',3,'Private fix.')
  const apart=act('edit',5,'Private branch.')
  generated(apart,'continue',' Private end.')
  expect(exportChat(repo,other,'sillytavern')).not.toMatch(/private/i)
  expect(swipes(other,'Letter 3.').swipes).toBeUndefined()
  // Where it was corrected, the file has the text now and the reply as the AI wrote it, not the first try.
  expect(swipes(branch,'Private fix.')).toMatchObject({swipe_id:1,swipes:['Letter 3.','Private fix.']})
  expect(exportChat(repo,branch,'sillytavern')).not.toContain('First private fix.')
  expect(exportChat(repo,branch,'sillytavern')).not.toContain('Private branch.')
  expect(swipes(other,'Letter 7.')).toMatchObject({swipe_id:0,swipes:['Letter 7.','Another letter 7.']})
  expect(ids).toHaveLength(8)
})

test('what refers to a corrected message still finds it: summaries, facts and manual memory',()=>{
  const {app,repo,branch,ids,act,sent}=setup(new MemoryRepository())
  app.summarize(branch,{id:'s',sources:ids.slice(0,4),text:'They crossed the river.',origin:'model'},
    {id:'f',changes:[{set:{id:'key',kind:'object',title:'key',text:'The copper key is under the bridge.',knows:'*',source:ids[1]!}}]})
  act('correct',1,'Letter one.')
  expect(sent()).toContain('They crossed the river.')
  expect(app.facts(branch).map(row=>row.title)).toEqual(['key'])
  expect(chatView(app,repo,branch,owner).history[1]!.summarized).toBe(true)
})

test('the state of the story is read again from the corrected text',async()=>{
  const app=setup(new MemoryRepository()),{repo,branch,act}=app,seen:string[]=[]
  const engine=new WorldEngine(repo,()=>true,(...input)=>{const observe=trackerReader(...input);return message=>{seen.push(message.text);return observe(message)}})
  const read=()=>engine.read(app.app.story(branch),app.app.view(branch))
  await read()
  expect(seen).toHaveLength(4);seen.length=0
  act('correct',5,'Letter five.')
  await read()
  // Only from the corrected reply on.
  expect(seen).toEqual(['Letter five.','Letter 7.'])
  engine.close()
})

test('the window of the experimental memory has the corrected text',()=>{
  const repo=sqlite(),card=new CharacterLibraryService(repo,()=>false).save({fields:{name:'Mira',kind:'character',description:'',personality:'',scenario:'',
    firstMessage:'',alternateGreetings:[],exampleDialogue:'',systemPrompt:'',postHistoryInstructions:'',creatorNotes:'',privateNotes:'',creator:'',
    characterVersion:'',lorebook:null,extensions:{},avatar:null,cover:null},tags:[],collections:[]}).revision.id
  const {branch,act}=setup(repo,{characterRevision:card})
  act('correct',5,'Letter five.')
  expect(repo.readMemoryWindow(branch,128).path.map(row=>row.text)).toEqual(['Letter 1.','Letter 3.','Letter five.','Letter 7.'])
})

test('only a visible message of this chat can be corrected, late replies go stale, and damaged records are refused',()=>{
  const {app,repo,branch,ids,act}=setup(sqlite())
  const guard=app.view(branch).guard,root=repo.read().stories[branch]!.root
  expect(()=>app.execute(owner,{op:'correct',key:'root',guard,target:root,text:'x'})).toThrow('invalid-edit')
  const attempt=app.execute(owner,{op:'begin',key:'reply',guard,mode:'regenerate',text:''})
  act('correct',2,'Letter two.')
  expect(app.finish(owner,attempt,'Late.','stop')).toBe('stale')
  expect(()=>app.execute(owner,{op:'correct',key:'late',guard,target:ids[3]!,text:'x'})).toThrow('stale')
  act('remove',3)
  expect(()=>act('correct',3,'x')).toThrow('invalid-edit')
  for(const edited of [{missing:ids[2]!},{[ids[2]!]:ids[4]!},{[ids[2]!]:'missing'}])
    expect(()=>repo.write(state=>{state.branches[branch]!.edited=edited})).toThrow('invalid-branch')
  // The newest message is edited as always.
  act('correct',7,'Letter seven.')
  expect(app.view(branch).history.at(-1)!.kind).toBe('edit')
  expect(app.view(branch).guard.head).not.toBe(ids[7])
})
