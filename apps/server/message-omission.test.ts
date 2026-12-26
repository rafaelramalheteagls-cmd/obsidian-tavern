import {randomUUID} from 'node:crypto'
import {mkdtempSync} from 'node:fs'
import {join} from 'node:path'
import {expect,test} from 'vitest'
import {MemoryRepository,SqliteRepository} from '@tavern/database'
import {ensureUnfiled,nextConfiguration,withHistoryTrim,type Mode,type Repository} from '@tavern/core'
import {historyBudgetUnits} from '@tavern/prompt-engine'
import {captureGateway,literalPreset} from '../../test/fixtures/compilation.ts'
import {gatewaySettings} from './src/bound-planner.ts'
import {chatView} from './src/chat-view.ts'
import {exportChat} from './src/chat-export.ts'
import {Narrative} from './src/index.ts'
import {searchMessages} from './src/message-search.ts'
import {prepareGeneration} from './src/prepare-generation.ts'
import {PresetLibrary} from './src/presets.ts'

const owner='owner'
/** Letter 0 from the user, Letter 1 from the character, and so on. */
function setup({preset=true,count=8,memory=false,repo=new MemoryRepository() as Repository}={}){
  const app=new Narrative(repo,()=>42),presets=new PresetLibrary(repo),fixture=literalPreset()
  presets.save('Fixture',fixture)
  if(preset)repo.write(state=>{ensureUnfiled(state,1).defaultPreset={preset:fixture.preset,revision:fixture.id,strategy:'native',order:'main'}})
  const branch=app.createSession(owner,{key:'a',title:'Harbor',...(preset?{}:{presetFree:true as const})})
  if(memory)repo.write(state=>{
    const session=state.sessions[branch]!,id=randomUUID()
    state.sessionConfigurations[id]={...nextConfiguration(state.sessionConfigurations[session.configuration]!,id,43),automaticMemory:true,
      ...(preset?{model:withHistoryTrim(undefined)}:{})}
    session.configuration=id
  })
  app.execute(owner,{op:'import',key:'history',guard:app.view(branch).guard,turns:Array.from({length:count},(_,index)=>
    ({role:index%2?'assistant' as const:'user' as const,texts:['Letter '+index+'. '+'Old text. '.repeat(5)],selected:0,at:index}))})
  const ids=app.view(branch).history.map(row=>row.id)
  const act=(op:'hide'|'unhide'|'remove'|'restore'|'fork'|'rollback',index:number,target=branch)=>
    app.execute(owner,{op,key:randomUUID(),guard:app.view(target).guard,target:ids[index]!})
  const plan=(target=branch,mode:Mode='normal',limit=16000)=>prepareGeneration(app,owner,{key:randomUUID(),guard:app.view(target).guard,
    configuration:app.view(target).configuration!.id,mode,text:mode==='normal'?'New question.':''},gatewaySettings(captureGateway([],limit))).inspection
  const letters=(...input:Parameters<typeof plan>)=>[...plan(...input).messages.map(message=>message.content).join('\n').matchAll(/Letter (\d+)/g)].map(match=>Number(match[1]))
  const shown=(target=branch)=>chatView(app,repo,target,owner).history.map(row=>Number(/Letter (\d+)/.exec(row.text)?.[1])*(row.hidden?-1:1))
  return {repo,app,branch,ids,act,plan,letters,shown}
}

test.each([true,false])('a hidden message stays on the screen and out of the prompt until it is shown again (preset %s)',preset=>{
  const {repo,branch,ids,act,letters,shown}=setup({preset})
  const stored=JSON.stringify(repo.read().revisions)
  act('hide',2);act('hide',5)
  expect(shown()).toEqual([0,1,-2,3,4,-5,6,7])
  expect(letters()).toEqual([0,1,3,4,6,7])
  expect(letters(branch,'regenerate')).toEqual([0,1,3,4,6])
  act('unhide',2)
  expect(letters()).toEqual([0,1,2,3,4,6,7])
  expect(JSON.stringify(repo.read().revisions)).toBe(stored)
  expect(repo.read().branches[branch]!.head).toBe(ids[7])
})

test.each([true,false])('a removed message leaves the screen, the prompt, the search and the export, and can come back (preset %s)',preset=>{
  const {repo,app,branch,act,letters,shown}=setup({preset})
  act('hide',1);act('remove',3)
  expect(shown()).toEqual([0,-1,2,4,5,6,7])
  expect(letters()).toEqual([0,2,4,5,6,7])
  expect(chatView(app,repo,branch,owner).removed).toBe(1)
  expect(searchMessages(repo,{query:'Letter 3',scope:'chat',branch}).total).toBe(0)
  expect(exportChat(repo,branch,'text')).not.toContain('Letter 3')
  const lines=exportChat(repo,branch,'sillytavern').trim().split('\n').slice(1).map(line=>JSON.parse(line) as {mes:string;is_system:boolean}).filter(line=>line.mes.startsWith('Letter'))
  expect(lines.map(line=>line.is_system)).toEqual([false,true,false,false,false,false,false])
  // A branch made here starts the same way, and changing it leaves this one alone.
  const other=act('fork',5)
  expect(shown(other)).toEqual([0,-1,2,4,5])
  act('restore',5,other)
  expect(shown(other)).toEqual([0,-1,2,3,4,5])
  expect(shown()).toEqual([0,-1,2,4,5,6,7])
})

test('removing the newest message undoes it and keeps the old end as a branch',()=>{
  const {repo,branch,ids,act,shown,app}=setup()
  act('remove',6)
  act('remove',7)
  // Letter 6 was already gone, so the chat ends with the message before it.
  expect(repo.read().branches[branch]!.head).toBe(ids[5])
  expect(shown()).toEqual([0,1,2,3,4,5])
  const recovery=Object.values(repo.read().branches).find(item=>item.name==='Recovery')!
  expect(shown(recovery.branch)).toEqual([0,1,2,3,4,5,7])
  for(let index=5;index>=0;index--)act('remove',index)
  expect(app.view(branch).history).toEqual([])
})

test('only messages of this chat can be left out, and a reply in progress goes stale',()=>{
  const {app,branch,ids,act,repo}=setup()
  const guard=app.view(branch).guard,root=repo.read().stories[branch]!.root
  expect(()=>app.execute(owner,{op:'hide',key:'root',guard,target:root})).toThrow('invalid-message')
  expect(()=>app.execute(owner,{op:'remove',key:'none',guard,target:'other'})).toThrow('invalid-message')
  const attempt=app.execute(owner,{op:'begin',key:'reply',guard,mode:'regenerate',text:''})
  act('hide',2)
  expect(app.finish(owner,attempt,'Late.','stop')).toBe('stale')
  expect(()=>app.execute(owner,{op:'hide',key:'late',guard,target:ids[3]!})).toThrow('stale')
  act('remove',3)
  expect(()=>act('hide',3)).toThrow('invalid-message')
})

test('correcting a hidden message keeps it hidden',()=>{
  const {app,branch,ids,act}=setup()
  act('hide',7)
  app.execute(owner,{op:'edit',key:'fix',guard:app.view(branch).guard,target:ids[7]!,text:'Letter 7, corrected.'})
  expect(app.view(branch).sent.at(-1)).toMatchObject({omitted:true,text:''})
})

test('a summary keeps its place beside a left-out message, whose facts and exact words the AI no longer gets',()=>{
  const {app,repo,branch,ids,act,plan,letters}=setup({count:12,memory:true})
  const fact=(id:string,text:string,source:number)=>({set:{id,kind:'object' as const,title:id,text,knows:'*' as const,source:ids[source]!}})
  expect(app.summarize(branch,{id:'s',sources:ids.slice(0,4),text:'They crossed the river.',origin:'model'},
    {id:'f',changes:[fact('key','The copper key is under the bridge.',1),fact('boat','The boat is blue.',2)]})).toBe('published')
  act('hide',1);act('remove',6)
  const text=plan().messages.map(message=>message.content).join('\n')
  expect(text).toContain('They crossed the river.')
  expect(text).toContain('The boat is blue.')
  expect(text).not.toContain('copper key')
  expect(letters().filter(value=>value>=4)).toEqual([4,5,7,8,9,10,11])
  expect(app.facts(branch).map(row=>row.title)).toEqual(['boat'])
  const view=chatView(app,repo,branch,owner)
  expect(view.history[1]).toMatchObject({hidden:true,summarized:true})
  expect(view.history[5]!.summarized).toBeUndefined()
})

test('turns that lost a message can still make room in a long chat',()=>{
  const roles=['user','user','assistant','assistant','user','assistant','user'] as const,rows=roles.map(role=>({role,content:role}))
  const optional=(gaps:boolean)=>historyBudgetUnits(rows,rows.map((_,index)=>'m'+index),true,false,gaps).map(unit=>!!unit.optional)
  expect(optional(false)).toEqual([false,false,false,false,true,true,false])
  expect(optional(true).slice(0,6)).toEqual([true,true,true,true,true,true])
  // The greeting is never one of them.
  expect(historyBudgetUnits([{role:'assistant',content:'Hi'},...rows.slice(2)],['opening/a','b','c','d','e','f'],true,false,true)[0]!.optional).toBeUndefined()
})

test('what was left out survives a restart, and damaged records are refused',()=>{
  const file=join(mkdtempSync(join(process.env.TAVERN_TEST_ROOT!,'omission-')),'stories.sqlite'),first=new SqliteRepository(file)
  const {branch,act,ids}=setup({repo:first})
  act('hide',2);act('remove',3)
  first.close()
  const again=new SqliteRepository(file)
  expect(again.read().branches[branch]!.omitted).toEqual({[ids[2]!]:'hidden',[ids[3]!]:'removed'})
  expect(()=>again.write(state=>{state.branches[branch]!.omitted={missing:'hidden'}})).toThrow('invalid-branch')
  expect(()=>again.write(state=>{state.branches[branch]!.omitted={[ids[7]!]:'removed'}})).toThrow('invalid-branch')
  again.close()
})
