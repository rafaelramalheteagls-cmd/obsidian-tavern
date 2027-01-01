import {randomUUID} from 'node:crypto'
import {mkdtempSync} from 'node:fs'
import {join} from 'node:path'
import {expect,test} from 'vitest'
import {MemoryRepository,SqliteRepository} from '@tavern/database'
import {ensureUnfiled,nextConfiguration,type Mode,type RangeSummary,type Repository} from '@tavern/core'
import {captureGateway,literalPreset} from '../../test/fixtures/compilation.ts'
import type {StoryFact} from '@tavern/core'
import {factsForReply,originalParts,type FactRow} from '@tavern/memory-engine'
import {compile} from '@tavern/prompt-engine'
import {gatewaySettings,type PlanSettings} from './src/bound-planner.ts'
import {generate} from './src/generation.ts'
import {Narrative} from './src/index.ts'
import {prepareGeneration} from './src/prepare-generation.ts'
import {PresetLibrary} from './src/presets.ts'

const owner='owner',block='context/automatic-memory'
/** Twenty messages: Letter 0 from the user, Letter 1 from the character, and so on. */
function setup({preset=true,enabled=true,repo=new MemoryRepository() as Repository}={}){
  const app=new Narrative(repo,()=>42),presets=new PresetLibrary(repo),fixture=literalPreset()
  presets.save('Fixture',fixture)
  if(preset)repo.write(state=>{ensureUnfiled(state,1).defaultPreset={preset:fixture.preset,revision:fixture.id,strategy:'native',order:'main'}})
  const branch=app.createSession(owner,{key:'a',title:'Harbor',...(preset?{}:{presetFree:true as const})})
  const toggle=(on:boolean)=>repo.write(state=>{
    const session=state.sessions[state.branches[branch]!.story]!
    const {automaticMemory:_,...config}=nextConfiguration(state.sessionConfigurations[session.configuration]!,randomUUID(),43)
    state.sessionConfigurations[config.id]={...config,...(on?{automaticMemory:true as const}:{})}
    session.configuration=config.id
  })
  if(enabled)toggle(true)
  app.execute(owner,{op:'import',key:'history',guard:app.view(branch).guard,turns:Array.from({length:20},(_,index)=>
    ({role:index%2?'assistant' as const:'user' as const,texts:['Letter '+index+'. '+'Old text. '.repeat(20)],selected:0,at:index}))})
  const ids=app.view(branch).history.map(row=>row.id)
  const add=(from:number,to:number,text:string,id=randomUUID() as string)=>app.summarize(branch,{id,sources:ids.slice(from,to),text,origin:'model'})
  const plan=(target=branch,settings:PlanSettings=gatewaySettings(captureGateway([],16000)),mode:Mode='normal')=>
    prepareGeneration(app,owner,{key:randomUUID(),guard:app.view(target).guard,configuration:app.view(target).configuration!.id,mode,
      text:mode==='normal'?'New question.':''},settings).inspection
  const text=(...input:Parameters<typeof plan>)=>plan(...input).messages.map(message=>message.content).join('\n')
  /** Plays whole turns: a message from the user and the reply it gets. */
  const play=(target:string,name:string,turns:number)=>{
    for(let index=0;index<turns;index++){
      const attempt=app.execute(owner,{op:'begin',key:randomUUID(),guard:app.view(target).guard,mode:'normal',text:name+' asks '+index+'.'})
      app.finish(owner,attempt,name+' answers '+index+'.','stop')
      app.execute(owner,{op:'accept',key:randomUUID(),attempt})
    }
  }
  return {repo,app,branch,ids,add,plan,text,toggle,play}
}
const row=(plan:{trace:readonly {id:string;reason:string}[]})=>plan.trace.find(item=>item.id===block)

test.each([true,false])('a summary takes the place of its messages in the prompt only (preset %s)',preset=>{
  const {app,branch,add,plan}=setup({preset})
  const before=app.view(branch).history
  expect(add(0,4,'Mira hid the copper key.')).toBe('published')
  expect(add(4,8,'The ferry sank.')).toBe('published')
  const result=plan(),contents=result.messages.map(message=>message.content),text=contents.join('\n')
  expect(result.dispatchEligible).toBe(true)
  for(const gone of [0,3,4,7])expect(text).not.toContain('Letter '+gone+'.')
  expect(text).toContain('Letter 8.')
  const at=contents.findIndex(content=>content.includes('Mira hid the copper key.\n\nThe ferry sank.'))
  expect(at).toBeGreaterThanOrEqual(0)
  expect(at).toBeLessThan(contents.findIndex(content=>content.includes('Letter 8.')))
  expect(row(result)?.reason).toBe('included')
  expect(app.view(branch).history).toEqual(before)
})

test('nothing changes while the owner has summaries off, and turning them off restores the messages',()=>{
  const off=setup({enabled:false})
  expect(off.add(0,4,'Never saved.')).toBe('stale')
  expect(off.repo.read().memories).toEqual({})
  const h=setup()
  h.add(0,4,'Mira hid the copper key.')
  h.toggle(false)
  const plan=h.plan()
  expect(row(plan)).toBeUndefined()
  expect(plan.messages.some(message=>message.content.includes('Letter 0.'))).toBe(true)
})

test.each([true,false])('exact old passages that match the newest message go right before it (preset %s)',preset=>{
  const h=setup({preset}),target=h.app.execute(owner,{op:'edit',key:'edit',guard:h.app.view(h.branch).guard,target:h.ids[1]!,text:'She buried the lantern under the seal rock. Then it rained.'})
  const branch=h.app.repo.read().branches[target]?target:Object.values(h.app.repo.read().branches).find(item=>h.app.view(item.branch).history.some(line=>line.text.includes('lantern')))!.branch
  h.play(branch,'After',10)
  const ids=h.app.view(branch).history.map(line=>line.id)
  const save=(id:string)=>h.app.summarize(branch,{id,sources:ids.slice(0,4),text:'They crossed the river.',origin:'model'})
  const ask=(text:string)=>prepareGeneration(h.app,owner,{key:randomUUID(),guard:h.app.view(branch).guard,configuration:h.app.view(branch).configuration!.id,mode:'normal',text},
    gatewaySettings(captureGateway([],16000))).inspection
  const recalled=(text:string)=>ask(text).messages.findIndex(message=>message.content.includes('seal rock')&&message.content.includes('[message 2, from the story]'))
  // Without a summary the message itself is in the prompt.
  expect(recalled('Where are the lanterns?')).toBe(-1)
  expect(save('one')).toBe('published')
  const plan=ask('Where are the lanterns?'),at=recalled('Where are the lanterns?')
  expect(at).toBeGreaterThan(0)
  expect(plan.dispatchEligible).toBe(true)
  expect(plan.messages.findIndex(message=>message.content==='Where are the lanterns?')).toBeGreaterThan(at)
  expect(plan.messages.findIndex(message=>message.content==='After answers 9.')).toBeLessThan(at)
  expect(recalled('And the weather?')).toBe(-1)
  // What the owner keeps from the AI is not found either.
  expect(h.app.reviseSummary(branch,{replaces:'one',text:'They crossed the river.',use:'never'})).toBe('published')
  expect(recalled('Where are the lanterns?')).toBe(-1)
})

test('old passages never cost a reply, and models that take instructions only first get them there',()=>{
  const h=setup({preset:false})
  h.add(0,4,'They crossed the river.')
  const ask=(settings:PlanSettings)=>prepareGeneration(h.app,owner,{key:randomUUID(),guard:h.app.view(h.branch).guard,
    configuration:h.app.view(h.branch).configuration!.id,mode:'normal',text:'What did letter 2 say?'},settings).inspection
  const found=(plan:ReturnType<typeof ask>)=>plan.messages.findIndex(message=>message.content.includes('[message 3, from the user]'))
  const settings=gatewaySettings(captureGateway([],16000))
  expect(found(ask(settings))).toBeGreaterThan(0)
  for(const leading of [true,false]){
    const {messages}=compile({modules:[{id:'rules',template:'Rules.',role:'system',place:'before',required:true},
      {id:'greeting',template:'Hello.',role:'assistant',place:'before'}],order:['rules','greeting'],values:{},mode:'normal',prefix:'',contextLimit:4000,output:100,margin:0,
      history:[{id:'a',role:'assistant',text:'Before.'},{id:'b',role:'user',text:'Now.'}] as unknown as Parameters<typeof compile>[0]['history'],
      automaticMemory:{reason:'included',leading,message:{role:'system',content:'Memory.'},facts:{role:'system',content:'Facts.'},passages:{role:'system',content:'Passages.'}}})
    expect(messages.map(message=>message.content)).toEqual(leading?['Memory.','Facts.','Passages.','Rules.','Hello.','Before.','Now.']:
      ['Rules.','Hello.','Memory.','Before.','Facts.','Passages.','Now.'])
  }
  for(let limit=600;limit<=3000;limit+=50){
    const small=gatewaySettings(captureGateway([],limit)),withMemory=ask(small)
    h.toggle(false)
    const without=ask(small)
    h.toggle(true)
    if(without.dispatchEligible)expect(withMemory.dispatchEligible).toBe(true)
  }
})

test.each([true,false])('facts go right before the newest message as dated notes (preset %s)',preset=>{
  const h=setup({preset}),fact=(id:string,text:string,at:number,extra:Partial<StoryFact>={})=>
    ({set:{id,kind:'object' as const,title:'title of '+id,text,knows:'*' as const,source:h.ids[at]!,...extra}})
  const save=(from:number,to:number,facts:ReturnType<typeof fact>[])=>
    h.app.summarize(h.branch,{id:'s'+from,sources:h.ids.slice(from,to),text:'Part '+from+'.',origin:'model'},{id:'f'+from,changes:facts})
  const find=(plan:ReturnType<typeof h.plan>)=>plan.messages.findIndex(message=>message.content.includes('[message '))
  const notes=()=>{const plan=h.plan();return plan.messages[find(plan)]?.content.match(/^\[message.*$/gm)??[]}
  expect(save(0,4,[fact('door','Mira found a door.',3,{knows:['Mira','Ari']}),fact('key','Mira has the key.',1),fact('map','Zoltan has the map.',2,{unsure:true})])).toBe('published')
  expect(save(4,8,[fact('key','Ari has the key.',6)])).toBe('published')
  const plan=h.plan(),at=find(plan)
  expect(plan.dispatchEligible).toBe(true)
  expect(notes()).toEqual(['[message 4] Mira found a door. (known by: Mira, Ari)','[message 7] Ari has the key.'])
  expect(plan.messages[at]!.content).not.toContain('title of')
  expect(plan.messages.findIndex(message=>message.content==='New question.')).toBeGreaterThan(at)
  expect(plan.messages.findIndex(message=>message.content.startsWith('Letter 19.'))).toBeLessThan(at)
  expect(plan.trace.find(row=>row.id==='context/story-facts')?.reason).toBe('included')
  // What the owner decides counts from the next message on.
  const choose=(id:string,choice:Parameters<typeof h.app.chooseFact>[1]['choice'])=>{
    const row=h.app.facts(h.branch).find(row=>row.id===id)!
    expect(h.app.chooseFact(h.branch,{fact:id,seen:row.seen,choice})).toBe('published')
  }
  choose('map',{title:'map',text:'Zoltan has the map.',knows:'*'})
  choose('key',{title:'key',text:'Lia has the key.',knows:['Lia']})
  choose('door','end')
  expect(notes()).toEqual(['[message 3] Zoltan has the map.','[message 7] Lia has the key. (known by: Lia)'])
  // A summary that is off keeps its facts from the AI too.
  expect(h.app.reviseSummary(h.branch,{replaces:'s0',text:'Part 0.',use:'never'})).toBe('published')
  expect(notes()).toEqual(['[message 7] Lia has the key. (known by: Lia)'])
  // A turn drafted for the player reads the same memory.
  expect(h.plan(h.branch,undefined,'impersonate').messages.some(row=>row.content.includes('Lia has the key.'))).toBe(true)
  h.toggle(false)
  expect(notes()).toEqual([])
})

test('a long list of facts keeps its share of the prompt and never costs a reply',()=>{
  const h=setup({preset:false})
  const changes=Array.from({length:120},(_,index)=>({set:{id:'k'+index,kind:'object' as const,title:'thing '+index,
    text:'Mira left thing number'+index+' in the harbor, behind the old warehouse with the green door.',knows:'*' as const,source:h.ids[index%8]!}}))
  h.app.summarize(h.branch,{id:'s',sources:h.ids.slice(0,8),text:'They crossed the river.',origin:'model'},{id:'f',changes})
  h.app.chooseFact(h.branch,{fact:'k0',seen:h.ids[0]!,choice:'pin'})
  const block=(limit:number)=>h.plan(h.branch,gatewaySettings(captureGateway([],limit))).messages.find(message=>message.content.startsWith('Facts noted'))?.content
  const large=block(16000)!,small=block(6000)!
  expect(large).toContain('number0 ')
  expect(small).toContain('number0 ')
  expect(large.length).toBeGreaterThan(small.length)
  expect(large.length).toBeLessThan(16000*.08*5)
  expect(large).not.toContain('number8 ')
  for(let limit=600;limit<=3000;limit+=50){
    const small=gatewaySettings(captureGateway([],limit)),withMemory=h.plan(h.branch,small)
    h.toggle(false)
    const without=h.plan(h.branch,small)
    h.toggle(true)
    if(without.dispatchEligible)expect(withMemory.dispatchEligible).toBe(true)
  }
})

test('facts for a reply: pinned first, then the scene, then the newest',()=>{
  const row=(id:string,text:string,extra:Partial<FactRow>={}):FactRow=>
    ({fact:{id,kind:'object',title:id,text,knows:'*',source:id},seen:id,owner:false,pinned:false,ended:false,...extra})
  const rows=[row('a','Mira hid a lantern in the tower.'),row('b','Mira owes forty coins.'),row('c','Mira lost the map.',{pinned:true}),
    row('d','Mira broke her arm.'),row('e','Mira sold the boat.',{ended:true})]
  const order=(scene:string,asked='')=>factsForReply(rows,scene,asked,source=>source.charCodeAt(0)).map(fact=>fact.id).join('')
  expect(order('Mira looks for the lanterns.')).toBe('cadb')
  // The name alone, which every fact has, does not count.
  expect(order('Mira waits.')).toBe('cdba')
  // Long replies about something else do not outweigh what the user asks now. Without the question they win.
  const replies='The lantern swings in the tower above the hiding place, and her broken arm hurts.'
  expect(order(replies).indexOf('b')).toBe(3)
  expect(order(replies+'\nHow many coins do I owe?','How many coins do I owe?')).toMatch(/^cb/)
})

test('a chapter stands for its summaries, and a branch that leaves it midway gets them back',()=>{
  const {app,branch,ids,add,text,play}=setup()
  add(0,4,'First part.');add(4,8,'Second part.')
  expect(add(0,8,'Both parts as a chapter.')).toBe('published')
  expect(text()).toContain('Both parts as a chapter.')
  expect(text()).not.toContain('First part.')
  const other=app.execute(owner,{op:'fork',key:'fork',guard:app.view(branch).guard,target:ids[5]!})
  play(other,'Other',6)
  expect(text(other)).toContain('First part.')
  expect(text(other)).not.toContain('Both parts as a chapter.')
  expect(text(other)).toContain('Letter 4.')
})

test('a chapter that is joined again starts from the first summaries',()=>{
  const {repo,app,branch,ids,add}=setup()
  add(0,4,'First part.');add(4,8,'Second part.');add(0,8,'A chapter.');add(8,12,'Third part.')
  app.summarize(branch,{id:'longer',sources:ids.slice(0,12),text:'A longer chapter.',origin:'model'})
  const state=repo.read(),row=(id:string)=>state.memories[id] as RangeSummary
  expect(originalParts(state,row('longer')).map(part=>part.text)).toEqual(['First part.','Second part.','Third part.'])
})

test('regeneration respects shared visibility and an edit cannot restore a fact from the old path',()=>{
  const {app,branch,ids,text,play}=setup()
  const save=(from:number,value:string)=>app.summarize(branch,{id:'s'+from,sources:ids.slice(from,from+4),text:'Part '+from+'.',origin:'model'},
    {id:'f'+from,changes:[{set:{id:'key'+from,kind:'object',title:'key '+from,text:value,knows:'*',source:ids[from+1]!}}]})
  expect(save(0,'The key is copper.')).toBe('published')
  expect(save(4,'Ari has the letter.')).toBe('published')
  const other=app.execute(owner,{op:'fork',key:'fork',guard:app.view(branch).guard,target:ids[9]!})
  play(other,'Other',5)
  expect(app.reviseSummary(other,{replaces:'s0',text:'Part 0.',use:'never'})).toBe('published')
  for(const path of [branch,other]){
    const prompt=text(path,undefined,'regenerate')
    expect(prompt).not.toContain('The key is copper.')
    expect(prompt).toContain('Ari has the letter.')
  }
  const edited=app.execute(owner,{op:'edit',key:'edit',guard:app.view(branch).guard,target:ids[1]!,text:'An edited scene.'})
  play(edited,'Edited',6)
  const off=app.summaries(app.repo.read(),app.view(other).configuration,app.view(other).history).automaticMemory![0]!
  expect(app.reviseSummary(other,{replaces:off.id,text:off.text,use:'auto'})).toBe('published')
  expect(text(other)).toContain('The key is copper.')
  expect(app.facts(edited)).toEqual([])
  expect(text(edited)).not.toContain('The key is copper.')
})

test('an old fact survives after its messages are trimmed, and trimming still works after a summary',()=>{
  const h=setup(),small=gatewaySettings(captureGateway([],1500))
  expect(h.text(h.branch,small)).not.toContain('Letter 0.')
  h.add(0,4,'Mira hid the copper key.')
  const plan=h.plan(h.branch,small),text=plan.messages.map(message=>message.content).join('\n')
  expect(plan.dispatchEligible).toBe(true)
  expect(text).toContain('copper key')
  expect(text).not.toContain('Letter 4.')
  expect(text).toContain('Letter 19.')
})

test('branches share only the summaries of the messages they share',()=>{
  const {app,branch,ids,add,text,play}=setup()
  add(0,4,'Shared past.')
  add(4,8,'Only on the first path.')
  const other=app.execute(owner,{op:'fork',key:'fork',guard:app.view(branch).guard,target:ids[5]!})
  play(other,'Other',6)
  expect(text(other)).toContain('Shared past.')
  expect(text(other)).not.toContain('Only on the first path.')
  expect(text(other)).toContain('Letter 4.')
  expect(text(branch)).toContain('Only on the first path.')
  // A summary that finishes after the owner has changed the branch does not enter it.
  expect(app.summarize(other,{id:'late',sources:ids.slice(4,8),text:'Late.',origin:'model'})).toBe('stale')
})

test('a branch that divides the shared messages in another way does not hide the summaries of the first one',()=>{
  const {app,branch,ids,add,text,play}=setup()
  add(0,8,'First eight.','eight');add(8,12,'The next four.')
  const other=app.execute(owner,{op:'fork',key:'fork',guard:app.view(branch).guard,target:ids[5]!})
  play(other,'Other',6)
  expect(app.summarize(other,{id:'short',sources:ids.slice(0,4),text:'Only four.',origin:'model'})).toBe('published')
  expect(text(other)).toContain('Only four.')
  expect(text(branch)).toContain('First eight.')
  expect(text(branch)).toContain('The next four.')
  expect(text(branch)).not.toContain('Only four.')
  // What the owner hides on one branch stays hidden on the other, even if less is summarized then.
  expect(app.reviseSummary(other,{replaces:'short',text:'Only four.',use:'never'})).toBe('published')
  expect(text(branch)).not.toContain('First eight.')
  expect(text(branch)).not.toContain('Letter 0.')
  expect(text(branch)).toContain('Letter 8.')
})

test('editing a message drops the summary that covers it and keeps the earlier one',()=>{
  const {app,branch,ids,add,text,play}=setup()
  add(0,4,'Before the edit.')
  add(4,8,'Covers the edited message.')
  const target=app.execute(owner,{op:'edit',key:'edit',guard:app.view(branch).guard,target:ids[5]!,text:'Letter 5 rewritten.'})
  const edited=app.repo.read().branches[target]?target:Object.values(app.repo.read().branches).find(item=>app.view(item.branch).history.some(line=>line.text==='Letter 5 rewritten.'))!.branch
  play(edited,'After',6)
  expect(text(edited)).toContain('Before the edit.')
  expect(text(edited)).toContain('Letter 5 rewritten.')
  expect(text(edited)).not.toContain('Covers the edited message.')
})

test('a summary that arrives after new messages is saved, and the newest version of a range wins',()=>{
  const {app,branch,ids,add,text,play}=setup()
  play(branch,'Newer',1)
  expect(add(0,4,'First version.','one')).toBe('published')
  expect(add(0,4,'First version.','one')).toBe('published')
  expect(()=>add(0,4,'Same id.','one')).toThrow('invalid-summary')
  expect(app.summarize(branch,{id:'two',sources:ids.slice(0,4),text:'Owner version.',origin:'owner'})).toBe('published')
  expect(text()).toContain('Owner version.')
  expect(text()).not.toContain('First version.')
})

test('recent turns stay word for word, also after going back in the story',()=>{
  const {app,branch,ids,add,text}=setup()
  add(0,8,'Eight messages.')
  add(8,20,'Too recent.')
  expect(text()).toContain('Eight messages.')
  expect(text()).not.toContain('Too recent.')
  const back=app.execute(owner,{op:'fork',key:'back',guard:app.view(branch).guard,target:ids[7]!})
  expect(text(back)).not.toContain('Eight messages.')
  expect(text(back)).toContain('Letter 0.')
})

test('a summary covers whole turns of one unbroken stretch and has a bounded text',()=>{
  const {app,branch,ids,add}=setup()
  expect(()=>add(1,4,'Starts at a reply.')).toThrow('invalid-summary')
  expect(()=>add(0,3,'Ends at a question.')).toThrow('invalid-summary')
  expect(add(0,0,'Nothing.')).toBe('stale')
  expect(app.summarize(branch,{id:'gap',sources:[ids[0]!,ids[3]!],text:'Gap.',origin:'model'})).toBe('stale')
  for(const text of ['  ','x'.repeat(8001),'broken\ud800'])expect(()=>add(0,4,text)).toThrow('invalid-summary')
  expect(app.repo.read().memories).toEqual({})
})

test('summaries keep to their share of the prompt, oldest out first, and never block a reply',()=>{
  const h=setup()
  h.add(0,4,'Oldest. '+'a'.repeat(3000))
  h.add(4,8,'Newer. '+'b'.repeat(3000))
  const one=h.plan(h.branch,gatewaySettings(captureGateway([],6000))),text=one.messages.map(message=>message.content).join('\n')
  expect(text).toContain('Newer.')
  expect(text).not.toContain('Oldest.')
  expect(text).not.toContain('Letter 0.')
  const none=h.plan(h.branch,gatewaySettings(captureGateway([],1500)))
  expect(none.dispatchEligible).toBe(true)
  expect(row(none)?.reason).toBe('budget')
  // It fits its share, but the protected turns need that space.
  const tight=setup()
  tight.add(0,4,'Short. '+'c'.repeat(500))
  for(let limit=600;limit<=1600;limit+=25){
    const settings=gatewaySettings(captureGateway([],limit)),withMemory=tight.plan(tight.branch,settings)
    tight.toggle(false)
    const without=tight.plan(tight.branch,settings)
    tight.toggle(true)
    if(without.dispatchEligible)expect(withMemory.dispatchEligible).toBe(true)
  }
})

test.each([true,false])('models that take instructions only first get the summary ahead of the conversation (preset %s)',preset=>{
  const h=setup({preset})
  h.add(0,4,'Mira hid the copper key.')
  const settings=gatewaySettings(captureGateway([],16000))
  const plan=h.plan(h.branch,{...settings,budgetConfig:{policy:{kind:'strict',protect:2,priorities:[]},reasoning:0,uncertainty:'estimated',
    projection:{roles:['system','user','assistant'],system:'leading-only',consecutive:'allow',normalization:'exact',continuation:'allow'}}})
  const codes='diagnostics' in plan?plan.diagnostics.map(item=>item.code):[]
  const without=setup({preset,enabled:false}).plan(undefined,{...settings})
  expect(without.dispatchEligible).toBe(true)
  if(plan.dispatchEligible){
    const roles=plan.messages.map(message=>message.role),at=plan.messages.findIndex(message=>message.content.includes('copper key'))
    expect(at).toBeGreaterThanOrEqual(0)
    expect(roles.slice(0,at).every(role=>role==='system')).toBe(true)
  // This preset places its own instructions inside the conversation, which such a model refuses anyway.
  }else expect(codes).toContain('model-intermediate-system')
})

test('drafting for the user reads the summary too',()=>{
  const h=setup()
  h.add(0,4,'Mira hid the copper key.')
  expect(h.text(h.branch,undefined,'impersonate')).toContain('copper key')
  expect(h.text(h.branch,undefined,'impersonate')).not.toContain('Letter 0.')
})

test('a reply is generated from the summary, and storage keeps it across a restart',async()=>{
  const file=join(mkdtempSync(join(process.env.TAVERN_TEST_ROOT!,'automatic-memory-')),'stories.sqlite')
  const h=setup({repo:new SqliteRepository(file)}),calls:Parameters<typeof captureGateway>[0]=[]
  h.add(0,4,'Mira hid the copper key.','kept')
  const gateway=captureGateway(calls,16000)
  const prepared=prepareGeneration(h.app,owner,{key:randomUUID(),guard:h.app.view(h.branch).guard,configuration:h.app.view(h.branch).configuration!.id,
    mode:'normal',text:'New question.'},gatewaySettings(gateway))
  const attempt=h.app.execute(owner,prepared.command)
  // Saving another summary while the reply is on its way does not disturb it.
  h.add(4,8,'The ferry sank.')
  const result=await generate(h.app,gateway,owner,attempt,new AbortController().signal,async()=>{},true,undefined,prepared.inspection)
  expect(result.status).toBe('accepted')
  expect(calls[0]!.content.some(message=>message.content.includes('copper key'))).toBe(true)
  h.repo.close()
  const reopened=new SqliteRepository(file)
  try{
    expect(reopened.read().memories.kept).toMatchObject({version:2,text:'Mira hid the copper key.'})
    const state=reopened.read()
    expect(()=>reopened.write(draft=>{(draft.memories.kept as RangeSummary).text='Changed.'})).toThrow('immutable')
    expect(()=>reopened.write(draft=>{draft.memories.bad={...state.memories.kept!,id:'bad',sources:[h.ids[0]!,h.ids[2]!]}})).toThrow('invalid-summary')
    const session=state.branches[h.branch]!.story
    reopened.removeSession!(session)
    expect(reopened.read().memories).toEqual({})
  }finally{reopened.close()}
})

test('an owner version replaces the summary, and the model never writes over it',()=>{
  const {app,branch,ids,add,text,play}=setup()
  add(0,4,'Mira lost the key.','first')
  expect(app.reviseSummary(branch,{replaces:'first',text:'Mira hid the key.',use:'auto'})).toBe('published')
  expect(text()).toContain('Mira hid the key.')
  expect(text()).not.toContain('Mira lost the key.')
  // An old version is not a base for another change, and a late model summary of the same messages is refused.
  expect(app.reviseSummary(branch,{replaces:'first',text:'Late.',use:'auto'})).toBe('stale')
  expect(add(0,4,'Model again.')).toBe('stale')
  // Another branch summarizes the same beginning in another length; the owner's text stays on this one.
  const other=app.execute(owner,{op:'fork',key:'fork',guard:app.view(branch).guard,target:ids[3]!})
  play(other,'Other',5)
  expect(app.summarize(other,{id:'short',sources:ids.slice(0,2),text:'Short model text.',origin:'model'})).toBe('published')
  expect(text()).toContain('Mira hid the key.')
  expect(text()).not.toContain('Short model text.')
  expect(app.repo.read().memories.first).toMatchObject({text:'Mira lost the key.',origin:'model'})
  for(const bad of [' ','x'.repeat(8001)]){
    const current=Object.values(app.repo.read().memories).find(row=>row.version===2&&row.origin==='owner')!.id
    expect(()=>app.reviseSummary(branch,{replaces:current,text:bad,use:'auto'})).toThrow('invalid-summary')
  }
})

test.each([true,false])('a summary that is off leaves with its messages, and can come back (preset %s)',preset=>{
  const {app,branch,add,plan,text}=setup({preset})
  const newest=()=>Object.values(app.repo.read().memories).filter(row=>row.version===2).sort((a,b)=>b.created-a.created)[0]!.id
  add(0,4,'Mira hid the key.','one')
  app.reviseSummary(branch,{replaces:'one',text:'Mira hid the key.',use:'never'})
  // The only summary is off: nothing stands for the messages.
  expect(row(plan())?.reason).toBe('off')
  for(const gone of ['Mira hid the key.','Letter 0.','Letter 3.'])expect(text()).not.toContain(gone)
  expect(text()).toContain('Letter 4.')
  add(4,8,'The ferry sank.','two')
  expect(text()).toContain('The ferry sank.')
  expect(text()).not.toContain('Mira hid the key.')
  const off=Object.values(app.repo.read().memories).find(row=>row.version===2&&row.use==='never')!.id
  expect(app.reviseSummary(branch,{replaces:off,text:'Mira hid the key.',use:'auto'})).toBe('published')
  expect(app.repo.read().memories[newest()]).toMatchObject({origin:'model'})
  expect(text()).toContain('Mira hid the key.')
})

test('a pinned summary stays when there is no room for all of them',()=>{
  const {app,branch,add,text}=setup(),small=gatewaySettings(captureGateway([],6000))
  add(0,4,'Oldest. '+'a'.repeat(3000),'old')
  add(4,8,'Newer. '+'b'.repeat(3000))
  expect(text(branch,small)).not.toContain('Oldest.')
  app.reviseSummary(branch,{replaces:'old',text:'Oldest. '+'a'.repeat(3000),use:'always'})
  expect(text(branch,small)).toContain('Oldest.')
  expect(text(branch,small)).not.toContain('Newer.')
})
