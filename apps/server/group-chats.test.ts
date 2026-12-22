import {expect,test} from 'vitest'
import {randomUUID} from 'node:crypto'
import {mkdtempSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {MemoryRepository,SqliteRepository} from '@tavern/database'
import type {Gateway,Mode,Repository} from '@tavern/core'
import type {CharacterRepository} from '@tavern/core'
import {speakerReply} from '@tavern/chat-engine'
import {historyBudgetUnits} from '@tavern/prompt-engine'
import {Narrative} from './src/index.ts'
import {CharacterLibraryService} from './src/characters.ts'
import {ChronicleService} from './src/chronicles.ts'
import {LorebookStudio} from './src/lorebooks.ts'
import {PresetLibrary} from './src/presets.ts'
import {gatewaySettings} from './src/bound-planner.ts'
import {prepareGeneration} from './src/prepare-generation.ts'
import {generate} from './src/generation.ts'
import {chatView} from './src/chat-view.ts'
import {exportChat} from './src/chat-export.ts'
import {searchMessages} from './src/message-search.ts'
import {ShadowMemory} from './src/memory-shadow.ts'
import {literalPreset} from '../../test/fixtures/compilation.ts'

const owner='fixture'
const blank={kind:'character' as const,description:'',personality:'',scenario:'',firstMessage:'',alternateGreetings:[],exampleDialogue:'',
  systemPrompt:'',postHistoryInstructions:'',creatorNotes:'',privateNotes:'',creator:'',characterVersion:'',lorebook:null,extensions:{},avatar:null,cover:null}

function setup(repo:Repository&CharacterRepository=new MemoryRepository()){
  let clock=1000
  const app=new Narrative(repo,()=>++clock,true),library=new CharacterLibraryService(repo,()=>false),service=new ChronicleService(app,()=>false,()=>false)
  const revisions=['Mira','Rowan','Ash'].map(name=>library.save({fields:{...blank,name,description:name+' keeps {{char}} secrets.',
    firstMessage:'I am {{char}}.'},tags:[],collections:[]}).revision.id)
  const [mira,rowan,ash]=revisions as [string,string,string]
  const branch=app.createSession(owner,{key:'group',title:'Harbor',presetFree:true,characterRevision:mira,group:revisions.map(revision=>({revision}))})
  const configuration=()=>app.view(branch).configuration!
  const save=(members:{revision:string;muted?:true}[])=>service.saveGroup({session:branch,expectedConfiguration:configuration().id,members})
  let reply='A synthetic reply.'
  const gateway:Gateway={capabilities:{model:'synthetic-model',contextLimit:8192,maxOutput:256,streaming:false,maxChoices:1},responseTokens:128,
    async discoverModels(){return ['synthetic-model']},
    async *generate(request){
      yield {version:1,id:request.id,seq:1,type:'textDelta',choice:0,text:reply}
      yield {version:1,id:request.id,seq:2,type:'choiceEnd',choice:0,reason:'stop'}
      yield {version:1,id:request.id,seq:3,type:'completed'}
    }}
  const prepare=(mode:Mode='normal',text='',speaker?:string)=>prepareGeneration(app,owner,{key:randomUUID(),mode,guard:app.view(branch).guard,text,
    configuration:configuration().id,...(speaker?{speaker}:{})},gatewaySettings(gateway))
  /** One reply, as the host runs it. Returns the messages the AI received. */
  const say=async(text:string,answer:string,{mode='normal' as Mode,speaker}:{mode?:Mode;speaker?:string}={})=>{
    reply=answer
    const prepared=prepare(mode,text,speaker),id=app.execute(owner,prepared.command)
    const result=await generate(app,gateway,owner,id,new AbortController().signal,async()=>{},true,undefined,prepared.inspection)
    expect(result.status).toBe('accepted')
    return prepared.inspection.messages
  }
  const view=()=>chatView(app,repo,branch,owner)
  const lines=()=>view().history.map(row=>(row.role==='user'?'User':row.speaker?.name)+': '+row.text)
  const bind=()=>{
    const presets=new PresetLibrary(repo as MemoryRepository),preset=literalPreset()
    presets.save('Synthetic preset',preset)
    presets.bindSession(branch,configuration().id,{preset:preset.preset,revision:preset.id,strategy:'native',order:preset.orders[0]!.id})
  }
  return {repo,app,library,service,branch,mira,rowan,ash,configuration,save,prepare,say,view,lines,bind}
}

for(const preset of [false,true])test('each member answers in order as itself, '+(preset?'with':'without')+' a preset',async()=>{
  const h=setup()
  if(preset)h.bind()
  expect(h.view().group).toMatchObject({waiting:[],members:[{name:'Mira'},{name:'Rowan'},{name:'Ash'}]})
  const first=await h.say('Who is there?','Me.')
  expect(h.view().group!.waiting).toEqual([h.rowan,h.ash])
  const second=await h.say('','Rowan: Me too.')
  const third=await h.say('','And me.\nMira: I heard you.')
  expect(h.view().group!.waiting).toEqual([])
  expect(h.lines()).toEqual(['User: Who is there?','Mira: Me.','Rowan: Me too.','Ash: And me.'])

  const text=(messages:typeof first)=>messages.map(item=>item.content)
  expect(text(first)).toContain('Mira: I am Mira.')
  expect(JSON.stringify(first)).toContain('Mira keeps Mira secrets.')
  expect(JSON.stringify(first)).not.toContain('Rowan keeps')
  // The opening stays with the character that said it.
  expect(text(second)).toContain('Mira: I am Mira.')
  expect(JSON.stringify(second)).toContain('Rowan keeps Rowan secrets.')
  expect(JSON.stringify(second)).not.toContain('Mira keeps')
  const history=text(third),nudge='[Group chat with Mira, Rowan, Ash. Write the next reply only as Ash.]'
  const at=history.indexOf('Who is there?')
  expect(history.slice(at,at+3).filter(line=>!line.startsWith('One marked')&&line!=='Watch the tide.'&&line!=='Stay near the bank.')[0]).toBe('Who is there?')
  expect(history.indexOf('Mira: Me.')).toBeGreaterThan(at)
  expect(history.indexOf('Rowan: Me too.')).toBeGreaterThan(history.indexOf('Mira: Me.'))
  expect(history.indexOf(nudge)).toBeGreaterThan(history.indexOf('Rowan: Me too.'))
  expect(third.filter(item=>item.content===nudge)).toEqual([{role:'system',content:nudge}])
  // A new message starts the round again.
  expect(h.prepare('normal','And now?').context.character?.fields.name).toBe('Mira')
})

test('another version, a continuation and a retry keep the speaker',async()=>{
  const h=setup()
  await h.say('Hello','One.');await h.say('','Two.')
  await h.say('','Two again.',{mode:'regenerate'})
  expect(h.lines()).toEqual(['User: Hello','Mira: One.','Rowan: Two again.'])
  const messages=await h.say('',' More.',{mode:'continue'})
  expect(h.lines().at(-1)).toBe('Rowan: Two again. More.')
  expect(messages.some(item=>item.content==='Two again.'&&item.role==='assistant')).toBe(true)
  expect(h.view().group!.waiting).toEqual([h.ash])
  // Taking a member out does not change who wrote its replies, nor who rewrites them.
  h.save([{revision:h.mira},{revision:h.ash}])
  expect(h.prepare('alternative').context.character?.fields.name).toBe('Rowan')
  expect(h.lines().at(-1)).toMatch(/^Rowan/)
  const guard=h.app.view(h.branch).guard,id=h.app.execute(owner,{op:'begin',key:'fails',guard,mode:'normal',text:'Again'})
  h.app.finish(owner,id,'','failed')
  const retryTurn=h.view().retryTurn!
  expect(retryTurn).toBeTruthy()
  const retried=h.app.execute(owner,{op:'begin',key:'retry',guard:h.app.view(h.branch).guard,mode:'normal',text:'',retryTurn})
  expect(h.repo.read().attempts[retried]!.speaker).toBe(h.mira)
})

test('a muted member waits to be asked, and the order can change',async()=>{
  const h=setup()
  h.save([{revision:h.ash},{revision:h.mira,muted:true},{revision:h.rowan}])
  expect(h.view().group!.members.map(member=>member.name+(member.muted?' muted':''))).toEqual(['Ash','Mira muted','Rowan'])
  // The opening is still Mira's.
  expect(h.view().session!.openingSpeaker?.name).toBe('Mira')
  await h.say('Hello','One.')
  expect(h.view().group!.waiting).toEqual([h.rowan])
  await h.say('','Psst.',{speaker:h.mira})
  expect(h.lines()).toEqual(['User: Hello','Ash: One.','Mira: Psst.'])
  expect(h.view().group!.waiting).toEqual([h.rowan])
  expect(()=>h.prepare('normal','',randomUUID())).toThrow('stale')
})

test('a chat becomes a group and goes back, keeping its opening and past speakers',async()=>{
  const h=setup()
  h.save([{revision:h.mira}])
  expect(h.configuration().group).toBeUndefined()
  expect(h.view().group).toBeUndefined()
  const alone=await h.say('Hello','Mira: Hi.')
  expect(alone.some(item=>item.content.includes('Group chat'))).toBe(false)
  expect(h.lines()).toEqual(['User: Hello','undefined: Mira: Hi.'].map(line=>line.replace('undefined','Mira')))
  h.save([{revision:h.mira},{revision:h.rowan}])
  expect(h.view().group!.waiting).toEqual([h.rowan])
  await h.say('','Hey.')
  h.save([{revision:h.rowan}])
  expect(h.configuration()).toMatchObject({characterRevision:h.rowan,opening:{kind:'first',text:'I am {{char}}.'}})
  expect(h.lines().slice(1)).toEqual(['Mira: Mira: Hi.','Rowan: Hey.'])
})

test('refuses groups that cannot work',()=>{
  const h=setup()
  const renamed=h.library.save({id:h.repo.readLibrary().characterRevisions[h.mira]!.character,expectedRevision:h.mira,fields:{...blank,name:'Mira II'},tags:[],collections:[]})
  expect(()=>h.save([{revision:h.mira},{revision:renamed.revision.id}])).toThrow('invalid-character-binding')
  expect(()=>h.save([{revision:h.mira},{revision:randomUUID()}])).toThrow('invalid-character-binding')
  expect(()=>h.save([{revision:h.mira,muted:true},{revision:h.rowan,muted:true}])).toThrow('invalid-request')
  h.save([{revision:h.mira},{revision:h.rowan}])
  h.library.select({ids:[h.repo.readLibrary().characterRevisions[h.ash]!.character,h.repo.readLibrary().characterRevisions[h.rowan]!.character],operation:'archive'})
  expect(()=>h.save([{revision:h.mira},{revision:h.ash}])).toThrow('archived-character')
  // A member already in the chat stays usable.
  h.save([{revision:h.rowan},{revision:h.mira}])
  const session=h.service.list().sessions[0]!
  expect(session.configuration.group).toEqual([h.rowan,h.mira])
  expect(()=>h.service.update({id:session.id,expectedConfiguration:h.configuration().id,title:'Harbor',campaign:session.campaign,provider:null,
    characterRevision:h.ash})).toThrow('invalid-character-binding')
  h.service.saveNote({session:h.branch,expectedConfiguration:h.configuration().id,note:{text:'Stay calm.',depth:0,role:'system',enabled:true}})
  expect(h.configuration().group).toHaveLength(2)
})

test('export, search, lorebook filters and automatic memory know the speakers',async()=>{
  const h=setup(),studio=new LorebookStudio(h.repo as MemoryRepository)
  await h.say('Hello','One.');await h.say('','Two.')
  expect(exportChat(h.repo,h.branch,'text')).toContain('Mira:\nOne.\n\nRowan:\nTwo.')
  expect(exportChat(h.repo,h.branch,'sillytavern').trim().split('\n').slice(1).map(line=>JSON.parse(line).name)).toEqual(['Mira','User','Mira','Rowan'])
  expect(searchMessages(h.repo,{query:'Two',scope:'chat',branch:h.branch}).results[0]!.speaker).toBe('Rowan')
  const book=studio.save({name:'Coast',entries:[{keys:[],constant:true,enabled:true,content:'Only Ash knows.',filter:[{type:'character',name:'Ash',state:'oneOf'}]}]})
  const target={kind:'session' as const,id:h.app.view(h.branch).story},pins=[{book:book.summary.id,revision:book.revision}]
  for(const consent of [{},{runtime:true}])studio.bind({...target,pins,expectedRevision:studio.binding(target).revision,...consent})
  expect(JSON.stringify(h.prepare().inspection.messages)).toContain('Only Ash knows.')
  expect(JSON.stringify(h.prepare('normal','',h.mira).inspection.messages)).not.toContain('Only Ash knows.')
  const memory=new ShadowMemory(h.repo,{} as never,()=>true)
  expect(JSON.stringify(memory.inspect(h.branch,'One',true,false))).not.toContain('"text"')
})

test('a stored group survives reopening, and the database refuses a broken one',async()=>{
  const file=join(mkdtempSync(join(tmpdir(),'tavern-group-')),'group.sqlite')
  let repo=new SqliteRepository(file)
  const h=setup(repo)
  await h.say('Hello','One.');await h.say('','Two.')
  const change=(edit:(config:Record<string,unknown>)=>void)=>()=>repo.write(state=>{
    const session=state.sessions[h.branch]!,current=state.sessionConfigurations[session.configuration]!
    const next={...current,id:'broken',prior:current.id,number:current.number+1}
    edit(next)
    state.sessionConfigurations.broken=next
    session.configuration='broken'
  })
  expect(change(config=>{config.group=[{revision:h.mira}]})).toThrow('invalid-group')
  expect(change(config=>{config.group=[{revision:h.mira},{revision:h.mira}]})).toThrow('invalid-group')
  expect(()=>repo.write(state=>{Object.values(state.attempts)[0]!.speaker=h.ash})).toThrow('invalid-attempt-configuration')
  repo.close()
  repo=new SqliteRepository(file)
  expect(chatView(new Narrative(repo,Date.now),repo,h.branch,owner)).toMatchObject({group:{waiting:[h.ash]},history:[{},{speaker:{name:'Mira'}},{speaker:{name:'Rowan'}}]})
  repo.close()
})

test('a reply loses its own name and stops before somebody else speaks',()=>{
  const whole={fresh:true,cut:true}
  expect(speakerReply('  mira: Hi.\nRowan nods.','Mira',['Rowan'],whole)).toBe('Hi.\nRowan nods.')
  expect(speakerReply('Hi.\n\nRowan: Hello.\nAsh: Yes.','Mira',['Ash','Rowan'],whole)).toBe('Hi.')
  expect(speakerReply('\nRowan: Hello.','Mira',['Rowan'],whole)).toBe('\nRowan: Hello.')
  expect(speakerReply('Mira: more\nRowan: x','Mira',['Rowan'],{fresh:false,cut:false})).toBe('Mira: more\nRowan: x')
})

test('a long campaign drops a whole group turn, never part of it',()=>{
  const rows=(['user','assistant','assistant','user'] as const).map(role=>({role,content:role}))
  const units=(group:boolean)=>historyBudgetUnits(rows,['a','b','c','d'],true,group).map(unit=>[unit.group,unit.optional])
  expect(units(true)).toEqual([['a','history'],['a','history'],['a','history'],['d',undefined]])
  expect(units(false)[0]).toEqual(['a',undefined])
})
