import {expect,test} from 'vitest'
import {randomUUID} from 'node:crypto'
import {mkdtempSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {decodeSillyTavernChat} from '@tavern/compatibility'
import {chatScenarioLimit} from '@tavern/contracts'
import type {CharacterRepository,Repository} from '@tavern/core'
import {MemoryRepository,SqliteRepository} from '@tavern/database'
import {Narrative} from './src/index.ts'
import {CharacterLibraryService} from './src/characters.ts'
import {ChronicleService} from './src/chronicles.ts'
import {PresetLibrary} from './src/presets.ts'
import {startAgain} from './src/chat-list.ts'
import {gatewaySettings} from './src/bound-planner.ts'
import {prepareGeneration} from './src/prepare-generation.ts'
import {scanSources} from './src/runtime-lore.ts'
import {chatView} from './src/chat-view.ts'
import {exportChat} from './src/chat-export.ts'
import {captureGateway,literalPreset} from '../../test/fixtures/compilation.ts'

const owner='fixture'
const blank={kind:'character' as const,description:'',personality:'',scenario:'',firstMessage:'',alternateGreetings:[],exampleDialogue:'',
  systemPrompt:'',postHistoryInstructions:'',creatorNotes:'',privateNotes:'',creator:'',characterVersion:'',lorebook:null,extensions:{},avatar:null,cover:null}
function setup(repo:Repository&CharacterRepository=new MemoryRepository(),grouped=false){
  const app=new Narrative(repo,Date.now,true),library=new CharacterLibraryService(repo,()=>false)
  const card=(name:string,scenario:string)=>library.save({fields:{...blank,name,description:name+' is a keeper.',scenario,firstMessage:'Hello.'},tags:[],collections:[]}).revision.id
  const mira=card('Mira','A quiet harbor.'),rowan=card('Rowan','A dry mill.')
  const branch=app.createSession(owner,{key:'one',title:'Harbor',presetFree:true,characterRevision:mira,...(grouped?{group:[{revision:mira},{revision:rowan}]}:{})})
  const service=new ChronicleService(app,()=>false,()=>false),gateway=captureGateway([],8192)
  const configuration=(target=branch)=>app.view(target).configuration!
  const save=(scenario:string|null,target=branch)=>service.saveScenario({session:target,expectedConfiguration:configuration(target).id,scenario})
  const sent=(speaker?:string,target=branch)=>prepareGeneration(app,owner,{key:randomUUID(),mode:'normal',guard:app.view(target).guard,text:'Where now?',
    ...(speaker?{speaker}:{})},gatewaySettings(gateway)).inspection.messages.map(item=>item.content).join('\n')
  return {repo,app,library,mira,rowan,branch,service,configuration,save,sent}
}

for(const preset of [false,true])test('the scenario of the chat takes the place of the one of the card, '+(preset?'with':'without')+' a preset',()=>{
  const h=setup()
  if(preset){
    const presets=new PresetLibrary(h.repo as MemoryRepository),revision=literalPreset()
    presets.save('Synthetic preset',revision)
    presets.bindSession(h.branch,h.configuration().id,{preset:revision.preset,revision:revision.id,strategy:'native',order:revision.orders[0]!.id})
  }
  expect(h.sent()).toContain('A quiet harbor.')
  h.save('  {{char}} and {{user}} cross the desert.  ')
  expect(h.sent()).toContain('Mira and User cross the desert.')
  expect(h.sent()).not.toContain('A quiet harbor.')
  expect(h.sent()).toContain('Mira is a keeper.')
  // Lorebook entries that look at the scenario see the same text.
  expect(scanSources(h.app.view(h.branch)).matchScenario).toBe('{{char}} and {{user}} cross the desert.')
  // The card and other chats with it stay as they were.
  expect(h.repo.readLibrary!().characterRevisions[h.mira]!.fields.scenario).toBe('A quiet harbor.')
  const other=h.app.createSession(owner,{key:'two',title:'Other',presetFree:true,characterRevision:h.mira})
  expect(h.sent(undefined,other)).toContain('A quiet harbor.')
  h.save(null)
  expect(h.sent()).toContain('A quiet harbor.')
  expect(chatView(h.app,h.repo,h.branch,owner)).not.toHaveProperty('scenario')
})

test('in a group it takes the place of the scenario of whoever speaks',()=>{
  const h=setup(undefined,true)
  expect(h.sent(h.rowan)).toContain('A dry mill.')
  h.save('A shared train.')
  for(const speaker of [h.mira,h.rowan]){
    expect(h.sent(speaker)).toContain('A shared train.')
    expect(h.sent(speaker)).not.toMatch(/quiet harbor|dry mill/)
  }
})

test('it stays through other changes, a restart and a new chat like this one',()=>{
  const file=join(mkdtempSync(join(tmpdir(),'chat-scenario-')),'chat.sqlite')
  const h=setup(new SqliteRepository(file,undefined,true))
  h.save('A shared train.')
  h.service.saveNote({session:h.branch,expectedConfiguration:h.configuration().id,note:{text:'Slow.',depth:4,role:'system',enabled:true}})
  const again=startAgain(h.app,owner,{session:h.branch,key:'again'},()=>{}).branch
  expect(h.configuration(again).scenario).toBe('A shared train.')
  expect(chatView(h.app,h.repo,h.branch,owner).scenario).toBe('A shared train.')
  ;(h.repo as SqliteRepository).close()
  const reopened=new SqliteRepository(file,undefined,true)
  expect(new Narrative(reopened,Date.now,true).view(h.branch).configuration!.scenario).toBe('A shared train.')
  reopened.close()
})

test('stale, busy and invalid saves change nothing',()=>{
  const h=setup(),first=h.configuration().id
  expect(()=>h.save('   ')).toThrow()
  expect(()=>h.save('x'.repeat(chatScenarioLimit+1))).toThrow()
  expect(()=>h.save('a\0b')).toThrow('invalid-text')
  expect(h.configuration().id).toBe(first)
  h.save('A train.')
  expect(()=>h.service.saveScenario({session:h.branch,expectedConfiguration:first,scenario:'Late.'})).toThrow('stale')
  h.app.execute(owner,{op:'begin',key:randomUUID(),mode:'normal',guard:h.app.view(h.branch).guard,text:'Go'})
  expect(()=>h.save('During a reply.')).toThrow('session-busy')
  expect(h.configuration().scenario).toBe('A train.')
})

test('SillyTavern chats bring their scenario, and exports take it back',()=>{
  const h=setup()
  const chat=(metadata:unknown)=>[{user_name:'Rui',character_name:'Mira',chat_metadata:metadata},
    {name:'Rui',is_user:true,mes:'Hello'},{name:'Mira',is_user:false,mes:'Hi'}].map(line=>JSON.stringify(line)).join('\n')
  const read=(text:string)=>decodeSillyTavernChat(new TextEncoder().encode(text))
  for(const metadata of [undefined,null,[],{scenario:' '},{scenario:7}])expect(read(chat(metadata)).scenario).toBeNull()
  const long=read(chat({scenario:'y'.repeat(chatScenarioLimit+5)}))
  expect(long.scenario).toHaveLength(chatScenarioLimit)
  expect(long.warnings).toContain('scenario-shortened')
  const request={key:'st-scene',title:'Imported',text:chat({scenario:'A shared train.',note_prompt:'Slow burn.'}),characterRevision:h.mira}
  const {branch}=h.service.importSillyTavern(owner,request)
  expect(chatView(h.app,h.repo,branch,owner)).toMatchObject({scenario:'A shared train.',authorNote:{text:'Slow burn.'}})
  expect(h.sent(undefined,branch)).toContain('A shared train.')
  expect(read(exportChat(h.repo,branch,'sillytavern'))).toMatchObject({scenario:'A shared train.',note:{text:'Slow burn.'}})
  // Importing the same file again does not undo what the owner changed since.
  h.save(null,branch)
  expect(h.service.importSillyTavern(owner,request).repeated).toBe(true)
  expect(h.configuration(branch).scenario).toBeUndefined()
})
