import {expect,test} from 'vitest'
import {randomUUID} from 'node:crypto'
import {mkdtempSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {MemoryRepository,SqliteRepository} from '@tavern/database'
import type {Gateway,Mode,Repository} from '@tavern/core'
import type {CharacterRepository} from '@tavern/core'
import {namedIn,speakerReply,waitingMembers} from '@tavern/chat-engine'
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
import {startAgain} from './src/chat-list.ts'
import {searchMessages} from './src/message-search.ts'
import {ShadowMemory} from './src/memory-shadow.ts'
import {literalPreset} from '../../test/fixtures/compilation.ts'
import {ompBlock,prose} from '../../test/fixtures/omp.ts'
import {reviewOmpPreset} from '../../test/fixtures/omp-reference.ts'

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
  const save=(members:{revision:string;muted?:true;talk?:number}[],order?:'list'|'natural'|'asked')=>
    service.saveGroup({session:branch,expectedConfiguration:configuration().id,members,...(order?{order}:{})})
  let reply='A synthetic reply.'
  const gateway:Gateway={capabilities:{model:'synthetic-model',contextLimit:8192,maxOutput:256,streaming:false,maxChoices:1},responseTokens:128,
    async discoverModels(){return ['synthetic-model']},
    async *generate(request){
      yield {version:1,id:request.id,seq:1,type:'textDelta',choice:0,text:reply}
      yield {version:1,id:request.id,seq:2,type:'choiceEnd',choice:0,reason:'stop'}
      yield {version:1,id:request.id,seq:3,type:'completed'}
    }}
  const answer=(text:string)=>{reply=text}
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
  return {repo,app,gateway,answer,library,service,branch,mira,rowan,ash,configuration,save,prepare,say,view,lines,bind}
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
  // After the history, but before what a preset puts behind it: as the last line it made a real AI drop the trackers.
  if(preset)expect(history.indexOf(nudge)).toBeLessThan(history.indexOf('The end marker.'))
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
  h.save([{revision:h.mira},{revision:h.rowan}],'list')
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
  for(const replies of [{order:'loud'},{order:'natural',talk:{a:101}},{order:'natural',talk:[]},{order:'natural',more:1},null])
    expect(change(config=>{config.replies=replies})).toThrow('invalid-group')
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

test('a greeting and a reply the AI ended were not cut off, also without trackers',async()=>{
  const h=setup(),presets=new PresetLibrary(h.repo as MemoryRepository),{preset}=reviewOmpPreset()
  presets.save('Structures',preset)
  const branch=h.app.createSession(owner,{key:'greet',title:'Pier',presetFree:true,characterRevision:h.mira,group:[{revision:h.mira},{revision:h.ash}],greet:true})
  const configuration=()=>h.app.view(branch).configuration!.id,view=()=>chatView(h.app,h.repo,branch,owner)
  presets.bindSession(branch,configuration(),{preset:preset.preset,revision:preset.id,strategy:'native',order:preset.orders[0]!.id})
  expect(view()).toMatchObject({ompContinue:'ambiguous',tailImported:true})
  // Also after a correction, which makes a message of its own.
  const fixed=h.app.execute(owner,{op:'edit',key:'fix',guard:h.app.view(branch).guard,target:view().history.at(-1)!.id,text:'Ash bows.'})
  const after=chatView(h.app,h.repo,fixed,owner)
  expect(after.history.at(-1)!.text).toBe('Ash bows.')
  expect(after).toMatchObject({ompContinue:'ambiguous',tailImported:true})
  // What the AI wrote and ended by itself was not cut off either.
  const wide:Gateway={...h.gateway,capabilities:{...h.gateway.capabilities,contextLimit:128000}}
  const prepared=prepareGeneration(h.app,owner,{key:randomUUID(),mode:'normal',guard:h.app.view(branch).guard,text:'Hello.',configuration:configuration()},gatewaySettings(wide))
  h.answer(prose.replaceAll(/[“”]/g,''))
  await generate(h.app,wide,owner,h.app.execute(owner,prepared.command),new AbortController().signal,async()=>{},true,undefined,prepared.inspection)
  expect(view()).toMatchObject({ompContinue:'ambiguous',tailFinished:true})
  expect(view()).not.toHaveProperty('tailImported')
})

test('a long campaign drops a whole group turn, never part of it',()=>{
  const rows=(['user','assistant','assistant','user'] as const).map(role=>({role,content:role}))
  const units=(group:boolean)=>historyBudgetUnits(rows,['a','b','c','d'],true,group).map(unit=>[unit.group,unit.optional])
  expect(units(true)).toEqual([['a','history'],['a','history'],['a','history'],['d',undefined]])
  expect(units(false)[0]).toEqual(['a',undefined])
})

test('a message calls whoever it names, by whole words',()=>{
  const person=(...names:string[])=>({names}),called=(text:string,...people:{names:string[]}[])=>namedIn(text,people).map(item=>item.names[0])
  const misaka=person('Misaka Mikoto','Railgun'),joao=person('João da Silva'),rowan=person('Rowan Vale'),mira=person('Mira Vale')
  expect(called('MIKOTO, are you there?',misaka,rowan)).toEqual(['Misaka Mikoto'])
  expect(called('A railgun!',misaka)).toEqual(['Misaka Mikoto'])
  for(const text of ['Misa?','misakas','','...'])expect(called(text,misaka)).toEqual([])
  expect(called('joao, vem cá. E o SILVA?',joao,rowan)).toEqual(['João da Silva'])
  expect(called('A casa da praia',joao)).toEqual([])
  // In the order of the message, and a decomposed accent is the same letter.
  expect(called("Rowan's here. Joa\u0303o too, and Mira.",mira,joao,rowan)).toEqual(['Rowan Vale','João da Silva','Mira Vale'])
  // A shared part calls both, a full name only its own.
  expect(called('The Vale twins',mira,rowan)).toEqual(['Mira Vale','Rowan Vale'])
  expect(called('Mira Vale, come here',mira,rowan)).toEqual(['Mira Vale'])
  expect(called('Mira Vale and the other Vale',mira,rowan)).toEqual(['Mira Vale','Rowan Vale'])
  // A name with nothing but short words still works.
  expect(called('Is Bo here?',person('Bo'),person('Dr. Al'))).toEqual(['Bo'])
  expect(called('A Dr. came',person('Dr. Mira'))).toEqual([])
})

test('who fits: the named one replies, the others by how talkative they are',async()=>{
  const h=setup(),names=()=>{const {members,waiting}=h.view().group!;return waiting.map(id=>members.find(member=>member.revision===id)!.name)}
  h.save([{revision:h.mira,talk:0},{revision:h.rowan,talk:0},{revision:h.ash,talk:0}],'natural')
  await h.say('Ash, where is Rowan?','Gone.')
  expect(h.lines().at(-1)).toBe('Ash: Gone.')
  expect(names()).toEqual(['Rowan'])
  await h.say('','Here.')
  expect(names()).toEqual([])
  // Always joins in, after the one who was called. Out of the round is not called.
  h.save([{revision:h.mira,muted:true},{revision:h.rowan,talk:100},{revision:h.ash}])
  expect(h.view().group).toMatchObject({order:'natural',members:[{talk:0,muted:true},{talk:100},{talk:0}]})
  await h.say('Mira? Ash?','What?')
  expect(h.lines().at(-1)).toBe('Ash: What?')
  expect(names()).toEqual(['Rowan'])
  // Another version keeps its speaker.
  await h.say('','What now?',{mode:'regenerate'})
  expect(h.lines().at(-1)).toBe('Ash: What now?')
  // When nobody is called and nobody is talkative, one still replies.
  h.save([{revision:h.mira,talk:0},{revision:h.rowan,talk:0},{revision:h.ash,talk:0}])
  await h.say('It rains.','Yes.')
  expect(names()).toEqual([])
  expect(h.lines().at(-1)).toMatch(/: Yes\.$/)
})

test('the draw is the same every time, and "Sometimes" is near half',()=>{
  const h=setup()
  h.app.execute(owner,{op:'say',key:'rain',guard:h.app.view(h.branch).guard,text:'It rains.'})
  const state=h.repo.read(),{head}=h.app.view(h.branch).guard,said=state.revisions[head]!
  const members=([['mira',50],['rowan',20],['ash',100]] as const).map(([revision,talk])=>({revision,talk,names:[revision]}))
  // A newer revision of a card is the same character, so it draws the same.
  const cast=(version='')=>({order:'natural' as const,members:members.map(member=>({...member,revision:member.revision+version})),characterOf:(id:string)=>id.replace(version,''),proseOf:(text:string)=>text})
  const joined:Record<string,number>={}
  for(let turn=0;turn<1000;turn++){
    const id='u-op-'+randomUUID(),at={...state,revisions:{...state.revisions,[id]:{...said,id}}}
    const waiting=waitingMembers(at,{head:id},cast())
    expect(waitingMembers(at,{head:id},cast('-2')).map(name=>name.slice(0,-2))).toEqual(waiting)
    for(const name of waiting)joined[name]=(joined[name]??0)+1
  }
  expect(joined.ash).toBe(1000)
  expect(joined.mira).toBeGreaterThan(420);expect(joined.mira).toBeLessThan(580)
  expect(joined.rowan).toBeGreaterThan(140);expect(joined.rowan).toBeLessThan(260)
  // A branch at the same message waits for the same ones.
  h.save([h.mira,h.rowan,h.ash].map(revision=>({revision})),'natural')
  const {guard}=h.app.view(h.branch),fork=h.app.execute(owner,{op:'fork',key:'other',guard,target:guard.head})
  expect(chatView(h.app,h.repo,fork,owner).group!.waiting).toEqual(h.view().group!.waiting)
})

test('the card says how talkative a character is until the player does',()=>{
  const h=setup(),card=(name:string,talkativeness:unknown)=>h.library.save({fields:{...blank,name,extensions:{talkativeness} as never},tags:[],collections:[]}).revision.id
  const made=[card('Quiet','0.2'),card('Loud',1),card('Odd','often'),card('Wide',7),card('Empty','')]
  h.save(made.map(revision=>({revision})),'natural')
  const talk=()=>h.view().group!.members.map(member=>member.talk)
  expect(talk()).toEqual([20,100,50,50,50])
  h.save(made.map((revision,index)=>({revision,...(index===1?{talk:0}:{})})))
  expect(talk()).toEqual([20,0,50,50,50])
  expect(Object.values(h.configuration().replies!.talk!)).toEqual([0])
  // The choice goes with a character that leaves, and the others keep theirs.
  h.save([{revision:made[0]!,talk:100},{revision:made[1]!}]);h.save([{revision:made[0]!},{revision:made[2]!}])
  expect(h.configuration().replies).toEqual({order:'natural',talk:{[h.repo.readLibrary().characterRevisions[made[0]!]!.character]:100}})
  expect(()=>h.save(made.map(revision=>({revision,talk:101})))).toThrow()
})

test('only when asked: a message is stored and nobody replies until the player asks',async()=>{
  const h=setup()
  h.save([{revision:h.mira},{revision:h.rowan},{revision:h.ash}],'asked')
  const before=Object.keys(h.repo.read().attempts).length
  const say=(text:string,key:string)=>h.app.execute(owner,{op:'say',key,guard:h.app.view(h.branch).guard,text})
  const guard=h.app.view(h.branch).guard
  h.app.execute(owner,{op:'say',key:'one',guard,text:'Mira, Rowan?'})
  // A repeated request stores nothing twice, and an old page is told.
  h.app.execute(owner,{op:'say',key:'one',guard,text:'Mira, Rowan?'})
  expect(()=>h.app.execute(owner,{op:'say',key:'two',guard,text:'Late'})).toThrow('stale')
  for(const text of ['',' ','x'.repeat(8001)])expect(()=>say(text,'three')).toThrow('invalid-text')
  expect(Object.keys(h.repo.read().attempts)).toHaveLength(before)
  expect(h.view().group).toMatchObject({order:'asked',waiting:[]})
  expect(h.lines()).toEqual(['User: Mira, Rowan?'])
  const messages=await h.say('','Yes?',{speaker:h.rowan})
  expect(JSON.stringify(messages)).toContain('Mira, Rowan?')
  expect(h.lines()).toEqual(['User: Mira, Rowan?','Rowan: Yes?'])
  expect(h.view().group!.waiting).toEqual([])
})

test('groups made before keep the list order, and store nothing new',()=>{
  const h=setup()
  expect(h.configuration().replies).toBeUndefined()
  expect(h.view().group!.order).toBe('list')
  h.save([{revision:h.rowan},{revision:h.mira}])
  expect(h.configuration()).not.toHaveProperty('replies')
  h.save([{revision:h.rowan},{revision:h.mira}],'natural')
  h.save([{revision:h.rowan},{revision:h.mira}],'list')
  expect(h.configuration()).not.toHaveProperty('replies')
  // A chat that becomes a group starts with who fits.
  h.save([{revision:h.mira}]);h.save([{revision:h.mira},{revision:h.ash}])
  expect(h.configuration().replies).toEqual({order:'natural'})
  h.save([{revision:h.mira}])
  expect(h.configuration()).not.toHaveProperty('replies')
})

test('talking among themselves: the one named goes next, and nobody speaks twice in a row',async()=>{
  const h=setup(),talker=()=>h.view().group!.talker
  const on=(speaker:string,answer:string)=>h.say('',answer,{speaker})
  h.save([{revision:h.mira,talk:0},{revision:h.rowan,talk:0},{revision:h.ash,talk:100}],'natural')
  // Only the greeting of Mira so far, so somebody else goes on.
  expect(talker()).toBe(h.ash)
  await h.say('Good evening.','Rowan, did you hear that?')
  expect(h.lines().at(-1)).toBe('Ash: Rowan, did you hear that?')
  expect(talker()).toBe(h.rowan)
  // The first one named, and never the speaker, also when it names itself.
  await on(talker()!,'Rowan heard it. Mira and Ash did too.')
  expect(talker()).toBe(h.mira)
  await on(talker()!,'Nobody here.')
  expect(talker()).toBe(h.ash)
  // The same after opening the chat again, and a character out of the round is left out also when named.
  expect(talker()).toBe(h.ash)
  await on(h.ash,'Mira?')
  h.save([{revision:h.mira,muted:true},{revision:h.rowan},{revision:h.ash}])
  expect(talker()).toBe(h.rowan)
  h.save([{revision:h.mira,muted:true},{revision:h.rowan,muted:true},{revision:h.ash}])
  expect(talker()).toBe(h.ash)
  // In every way of replying, and with a message of the player last.
  h.save([{revision:h.mira},{revision:h.rowan},{revision:h.ash}],'asked')
  h.app.execute(owner,{op:'say',key:'say',guard:h.app.view(h.branch).guard,text:'What about you, Rowan?'})
  expect(talker()).toBe(h.rowan)
  h.save([{revision:h.mira},{revision:h.rowan},{revision:h.ash}],'list')
  expect(talker()).toBe(h.mira)
  h.save([{revision:h.mira}])
  expect(h.view().group).toBeUndefined()
})

test('who goes on is read from the story, not from the trackers that list everybody present',async()=>{
  const h=setup(),talker=()=>h.view().group!.talker,present=ompBlock('obs_world',[['Present','Mira, Rowan, Ash']])
  h.save([{revision:h.mira,talk:0},{revision:h.rowan,talk:0},{revision:h.ash,talk:100}],'natural')
  // As the preset writes them: the scene before the story and the notes after it, here cut off by the limit.
  await h.say('Good evening.',present+'\n\nMira looks at the pier.\n\n<obs_nexus>\n'+ompBlock('obs_memory',[['Fact','Rowan was here']])+'\n<obs_relation>\nFrom: Mira\nTo: Rowan',{speaker:h.mira})
  expect(h.lines().at(-1)).toContain('To: Rowan')
  expect(talker()).toBe(h.ash)
  // A name in the story still calls.
  await h.say('',present+'\n\nAsh turns around. "Rowan, your turn."',{speaker:h.ash})
  expect(talker()).toBe(h.rowan)
})

test('everybody greets: each greeting is a message of its own, which a later card does not change',async()=>{
  const h=setup(),silent=h.library.save({fields:{...blank,name:'Quiet'},tags:[],collections:[]}).revision.id
  const rowan=h.repo.readLibrary().characterRevisions[h.rowan]!
  const edited=h.library.save({id:rowan.character,expectedRevision:rowan.id,fields:{...rowan.fields,firstMessage:'{{char}} nods at {{user}}.'},tags:[],collections:[]}).revision
  const request={key:'greet',title:'Pier',presetFree:true as const,characterRevision:h.mira,
    group:[h.mira,edited.id,silent,h.ash].map(revision=>({revision})),replies:{order:'natural' as const},greet:true as const}
  const branch=h.app.createSession(owner,request)
  // A repeated request finds the same chat, with the greetings once.
  expect(h.app.createSession(owner,request)).toBe(branch)
  const view=()=>chatView(h.app,h.repo,branch,owner),lines=()=>view().history.map(row=>row.speaker?.name+': '+row.text)
  expect(view().session!.openingText).toBe('I am Mira.')
  expect(lines()).toEqual(['Rowan: Rowan nods at User.','Ash: I am Ash.'])
  // Greetings are no round, in any way of replying.
  const service=new ChronicleService(h.app,()=>false,()=>false)
  const save=(order:'list'|'natural'|'asked')=>service.saveGroup({session:branch,expectedConfiguration:h.app.view(branch).configuration!.id,members:request.group,order})
  for(const order of ['list','asked','natural'] as const){save(order);expect(view().group!.waiting).toEqual([])}
  expect(view().group!.talker).not.toBe(h.ash)
  const prompt=(speaker:string)=>prepareGeneration(h.app,owner,{key:randomUUID(),mode:'normal',guard:h.app.view(branch).guard,text:'Good evening.',
    configuration:h.app.view(branch).configuration!.id,speaker},gatewaySettings(h.gateway)).inspection.messages.map(message=>message.content)
  const sent=prompt(h.ash),at=(text:string)=>sent.findIndex(content=>content===text)
  expect(at('Mira: I am Mira.')).toBeGreaterThanOrEqual(0)
  expect([at('Rowan: Rowan nods at User.'),at('Ash: I am Ash.'),at('Good evening.')]).toEqual([1,2,3].map(step=>at('Mira: I am Mira.')+step))
  // Another version of a greeting is still one, by the same character.
  const alone=h.app.createSession(owner,{...request,key:'other',replies:{order:'list'}}),shown=()=>chatView(h.app,h.repo,alone,owner)
  const swipe=prepareGeneration(h.app,owner,{key:'swipe',mode:'regenerate',guard:h.app.view(alone).guard,text:'',
    configuration:h.app.view(alone).configuration!.id},gatewaySettings(h.gateway))
  h.answer('Ash: Ash bows.')
  const written=await generate(h.app,h.gateway,owner,h.app.execute(owner,swipe.command),new AbortController().signal,async()=>{},true,undefined,swipe.inspection)
  expect(written.status).toBe('accepted')
  expect(shown().history.map(row=>row.speaker?.name+': '+row.text)).toEqual(['Rowan: Rowan nods at User.','Ash: Ash bows.'])
  expect(shown().group!.waiting).toEqual([])
  // The text stays when the card changes, and a correction keeps who said it.
  h.library.save({id:rowan.character,expectedRevision:edited.id,fields:{...edited.fields,firstMessage:'Changed.'},tags:[],collections:[]})
  const [first]=view().history
  h.app.execute(owner,{op:'correct',key:'fix',guard:h.app.view(branch).guard,target:first!.id,text:'Rowan waves.'})
  expect(lines()).toEqual(['Rowan: Rowan waves.','Ash: I am Ash.'])
  expect(exportChat(h.repo,branch,'text')).toContain('Mira:\nI am Mira.\n\nRowan:\nRowan waves.\n\nAsh:\nI am Ash.')
  // Starting again greets again, as the cards say now.
  const again=startAgain(h.app,owner,{session:branch,key:'again'},()=>{}).branch
  expect(chatView(h.app,h.repo,again,owner).history.map(row=>row.speaker?.name+': '+row.text)).toEqual(['Rowan: Changed.','Ash: I am Ash.'])
  // Without the choice, only the first character greets, and nothing new is stored.
  const plain=h.app.createSession(owner,{key:'plain',title:'Pier',presetFree:true,characterRevision:h.mira,group:request.group})
  expect(chatView(h.app,h.repo,plain,owner).history).toEqual([])
})

for(const preset of [false,true])test('lore reads the greeting of a group without the name before it, whoever speaks, '+(preset?'with':'without')+' a preset',()=>{
  const h=setup()
  if(preset)h.bind()
  const studio=new LorebookStudio(h.repo as MemoryRepository),target={kind:'session' as const,id:h.branch}
  // The greeting is "I am Mira.", also in the turn of Rowan. The second key only fits with the name in front.
  const saved=studio.save({entries:[{keys:['I am Mira'],order:1,content:'Said.'},{keys:['/^Mira:/'],order:2,content:'Named.'}]}),pins=[{book:saved.summary.id,revision:saved.revision}]
  studio.bind({...target,pins,expectedRevision:studio.binding(target).revision})
  studio.bind({...target,pins,expectedRevision:studio.binding(target).revision,runtime:true})
  for(const speaker of [h.mira,h.rowan]){
    const {messages}=h.prepare('normal','Hello.',speaker).inspection
    expect(messages.filter(row=>row.content.includes('Said.'))).toHaveLength(1)
    expect(messages.some(row=>row.content.includes('Named.'))).toBe(false)
  }
})
