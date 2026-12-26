import {expect,test} from 'vitest'
import {randomUUID} from 'node:crypto'
import {mkdtempSync} from 'node:fs'
import {join} from 'node:path'
import {decodeSillyTavernChat} from '@tavern/compatibility'
import {MemoryRepository,SqliteRepository} from '@tavern/database'
import {type Mode,type Repository} from '@tavern/core'
import {start,type AuthorNote} from '@tavern/contracts'
import {Narrative} from './src/index.ts'
import {ChronicleService} from './src/chronicles.ts'
import {PresetLibrary} from './src/presets.ts'
import {gatewaySettings} from './src/bound-planner.ts'
import {prepareGeneration} from './src/prepare-generation.ts'
import {generate} from './src/generation.ts'
import {chatView} from './src/chat-view.ts'
import {exportChat} from './src/chat-export.ts'
import {captureGateway,literalPreset} from '../../test/fixtures/compilation.ts'

const owner='fixture'
const tense:AuthorNote={text:'Keep {{user}} on edge.',depth:2,role:'system',enabled:true}
function setup(repo:Repository=new MemoryRepository(),limit=8192){
  const app=new Narrative(repo,Date.now,true)
  const branch=app.createSession(owner,{key:'initial',title:'Copper watch',presetFree:true})
  const service=new ChronicleService(app,()=>false,()=>false)
  const calls:Parameters<typeof captureGateway>[0]=[]
  const gateway=captureGateway(calls,limit)
  const configuration=()=>app.view(branch).configuration!.id
  const save=(note:AuthorNote|null)=>service.saveNote({session:branch,expectedConfiguration:configuration(),note})
  const command=(mode:Mode='normal',target=branch,text='Where now?')=>({key:randomUUID(),mode,guard:app.view(target).guard,text:mode==='normal'?text:''})
  const prepare=(mode:Mode='normal',target=branch)=>prepareGeneration(app,owner,command(mode,target),gatewaySettings(gateway)).inspection
  const turn=(text:string,reply:string)=>{
    const id=app.execute(owner,{op:'begin',...command('normal',branch,text)})
    app.finish(owner,id,reply,'stop')
    app.execute(owner,{op:'accept',key:randomUUID(),attempt:id})
  }
  const bind=()=>{
    const library=new PresetLibrary(repo),preset=literalPreset()
    library.save('Synthetic preset',preset)
    library.bindSession(branch,configuration(),{preset:preset.preset,revision:preset.id,strategy:'native',order:preset.orders[0]!.id})
  }
  turn('One','Two');turn('Three','Four')
  return {repo,app,branch,service,calls,gateway,configuration,save,command,prepare,turn,bind}
}
type Plan=ReturnType<ReturnType<typeof setup>['prepare']>
const after=(plan:Plan,text:string)=>{
  const at=plan.messages.findIndex(item=>item.content===text)
  return at<0?undefined:plan.messages.slice(at+1).filter(item=>['One','Two','Three','Four','Where now?'].includes(item.content)).map(item=>item.content)
}

for(const preset of [false,true])test('the note sits before the last messages, '+(preset?'with':'without')+' a preset',()=>{
  const h=setup()
  if(preset)h.bind()
  const before=h.prepare()
  h.save(tense)
  const plan=h.prepare(),user=chatView(h.app,h.repo,h.branch,owner).session?'User':''
  const sent=plan.messages.find(item=>/^Keep .+ on edge\.$/.test(item.content))!
  expect(sent.role).toBe('system')
  expect(sent.content).not.toContain('{{')
  expect(user).toBe('User')
  expect(after(plan,sent.content)).toEqual(['Four','Where now?'])
  expect(plan.messages).toHaveLength(before.messages.length+1)
  expect(plan.digest).not.toBe(before.digest)
  expect(plan.trace.find(row=>row.id==='context/author-note')).toMatchObject({depth:2,reason:'included'})

  h.save({...tense,text:'Now.',depth:0,role:'user'})
  const last=h.prepare()
  expect(after(last,'Now.')).toEqual([])
  expect(last.messages.find(item=>item.content==='Now.')?.role).toBe('user')
  h.save({...tense,text:'Early.',depth:99})
  expect(after(h.prepare(),'Early.')).toHaveLength(5)
  expect(h.prepare().trace.find(row=>row.id==='context/author-note')?.reason).toBe('clamped')

  for(const note of [{...tense,enabled:false},null]){
    h.save(note)
    expect(h.prepare().messages).toEqual(before.messages)
  }
})

test('every kind of reply gets the note, but a draft of the user message does not',async()=>{
  const h=setup()
  h.save({...tense,text:'Stay tense.'})
  const sent=(mode:Mode)=>h.prepare(mode).messages.some(item=>item.content==='Stay tense.')
  expect((['normal','regenerate','alternative','continue'] as const).map(sent)).toEqual([true,true,true,true])
  expect(sent('impersonate')).toBe(false)
  // The plain path, without a prepared plan, sends it too.
  const id=h.app.execute(owner,{op:'begin',...h.command()})
  await generate(h.app,h.gateway,owner,id,new AbortController().signal,async()=>{})
  expect(JSON.stringify(h.calls)).toContain('Stay tense.')
})

test('the note is kept across branches, other settings and a restart, and only its own chat has it',()=>{
  const file=join(mkdtempSync(join(process.env.TAVERN_TEST_ROOT!,'note-')),'stories.sqlite')
  const h=setup(new SqliteRepository(file))
  h.save(tense)
  h.bind()
  const guard=h.app.view(h.branch).guard
  const fork=h.app.execute(owner,{op:'fork',key:'fork',target:guard.head,guard})
  const other=h.app.createSession(owner,{key:'other',title:'Other',presetFree:true})
  h.repo.close()
  const repo=new SqliteRepository(file),app=new Narrative(repo,Date.now)
  try{
    for(const branch of [h.branch,fork])expect(chatView(app,repo,branch,owner).authorNote).toEqual(tense)
    expect(chatView(app,repo,other,owner).authorNote).toBeUndefined()
  }finally{repo.close()}
})

test('refuses bad notes, an outdated chat and a chat that is replying',()=>{
  const h=setup(),old=h.configuration()
  for(const note of [{...tense,text:'  '},{...tense,text:'x'.repeat(4001)},{...tense,text:'broken\ud800'},{...tense,depth:-1},{...tense,depth:129},{...tense,depth:1.5}])
    expect(()=>h.save(note)).toThrow()
  expect(h.configuration()).toBe(old)
  h.save(tense)
  expect(()=>h.service.saveNote({session:h.branch,expectedConfiguration:old,note:null})).toThrow('stale')
  const running=h.app.execute(owner,{op:'begin',...h.command()})
  expect(()=>h.save(null)).toThrow('session-busy')
  h.app.cancel(owner,running)
  h.save(null)
  expect(chatView(h.app,h.repo,h.branch,owner).authorNote).toBeUndefined()
})

test('a note that does not fit is reported, never dropped in silence',()=>{
  const h=setup(undefined,900)
  h.save({...tense,text:'word '.repeat(790)})
  const plan=h.prepare()
  expect(plan.messages).toEqual([])
  expect('dispatchEligible' in plan&&plan.dispatchEligible).toBe(false)
})

test('SillyTavern chats bring their note, and exports take it back',()=>{
  const h=setup()
  const chat=(metadata:unknown)=>[{user_name:'Rui',character_name:'Mira',chat_metadata:metadata},
    {name:'Rui',is_user:true,mes:'Hello'},{name:'Mira',is_user:false,mes:'Hi'}].map(line=>JSON.stringify(line)).join('\n')
  const read=(metadata:unknown)=>{
    const {note,warnings}=decodeSillyTavernChat(new TextEncoder().encode(chat(metadata)))
    return {note,adjusted:warnings.includes('author-note-adjusted')}
  }
  expect(read({note_prompt:'Slow burn.'})).toEqual({note:{text:'Slow burn.',depth:4,role:'system',enabled:true},adjusted:false})
  expect(read({note_prompt:'x',note_interval:0,note_depth:'2',note_role:2,note_position:1})).toEqual({note:{text:'x',depth:2,role:'assistant',enabled:false},adjusted:false})
  expect(read({note_prompt:'x',note_interval:3})).toMatchObject({adjusted:true})
  expect(read({note_prompt:'x'.repeat(5000),note_position:0,note_depth:999})).toMatchObject({note:{depth:128},adjusted:true})
  for(const metadata of [undefined,null,[],{note_prompt:'  '},{note_prompt:7}])expect(read(metadata)).toEqual({note:null,adjusted:false})

  const request={key:'st-note',title:'Imported',text:chat({note_prompt:'Slow burn.',note_depth:1}),characterRevision:null}
  const {branch}=h.service.importSillyTavern(owner,request)
  expect(chatView(h.app,h.repo,branch,owner).authorNote).toEqual({text:'Slow burn.',depth:1,role:'system',enabled:true})
  expect(decodeSillyTavernChat(new TextEncoder().encode(exportChat(h.repo,branch,'sillytavern'))).note).toEqual({text:'Slow burn.',depth:1,role:'system',enabled:true})
  expect(exportChat(h.repo,branch,'text')).not.toContain('Slow burn.')
  // Importing the same file again does not undo what the owner changed since.
  h.service.saveNote({session:branch,expectedConfiguration:h.app.view(branch).configuration!.id,note:null})
  expect(h.service.importSillyTavern(owner,request).repeated).toBe(true)
  expect(chatView(h.app,h.repo,branch,owner).authorNote).toBeUndefined()
})

for(const preset of [false,true])test('a request goes with one new version of the reply only, '+(preset?'with':'without')+' a preset',async()=>{
  const h=setup()
  if(preset)h.bind()
  h.save({text:'Stay tense.',depth:0,role:'system',enabled:true})
  const plain=h.command('regenerate'),asked={...plain,key:randomUUID(),guidance:'Shorter, {{char}}. Do not speak for {{user}}.'}
  const sent=(command:typeof plain)=>prepareGeneration(h.app,owner,command,gatewaySettings(h.gateway)).inspection.messages
  const before=sent(plain),withRequest=sent(asked)
  const added=withRequest.filter(item=>!before.some(other=>other.content===item.content))
  expect(added).toHaveLength(1)
  expect(added[0]).toMatchObject({role:'system'})
  expect(added[0]!.content).toMatch(/for this reply only[^]*\nShorter, .+\. Do not speak for User\.$/)
  expect(added[0]!.content).not.toContain('{{')
  // It comes after the last message and the note.
  const at=(text:string)=>withRequest.findIndex(item=>item.content.includes(text))
  expect(at('for this reply only')).toBeGreaterThan(at('Stay tense.'))
  expect(at('for this reply only')).toBeGreaterThan(at('Three'))
  // A cut reply that is taken up again keeps the request; the next one does not have it, and the chat never shows it.
  const attempt=h.app.execute(owner,{op:'begin',key:asked.key,guard:asked.guard,mode:'regenerate',text:'',guidance:asked.guidance})
  h.app.finish(owner,attempt,'A cut rep','length')
  const next=h.app.execute(owner,{op:'resume',key:randomUUID(),attempt})
  expect(h.app.context(owner,next)).toMatchObject({guidance:asked.guidance})
  h.app.finish(owner,next,'ly.','stop')
  h.app.execute(owner,{op:'accept',key:randomUUID(),attempt:next})
  expect(JSON.stringify(sent(h.command('regenerate')))).not.toContain('for this reply only')
  expect(JSON.stringify(chatView(h.app,h.repo,h.branch,owner))).not.toContain('Do not speak')
})

test('a request is only for a new version, and is bounded',()=>{
  const {app,branch}=setup(),command={key:randomUUID(),guard:app.view(branch).guard,mode:'regenerate',text:''}
  expect(start.safeParse({...command,guidance:'x'.repeat(1000)}).success).toBe(true)
  for(const bad of [{guidance:'x'.repeat(1001)},{guidance:'  '},{guidance:'x',mode:'normal',text:'Hi'},{guidance:'x',mode:'continue'},{guidance:'x',mode:'alternative'}])
    expect(start.safeParse({...command,...bad}).success).toBe(false)
  expect(()=>app.execute(owner,{op:'begin',key:randomUUID(),guard:command.guard,mode:'continue',text:'',guidance:'x'})).toThrow('invalid-request')
})
