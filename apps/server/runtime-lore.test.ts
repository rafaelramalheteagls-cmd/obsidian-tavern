import {expect,test} from 'vitest'
import {randomUUID} from 'node:crypto'
import {DatabaseSync} from 'node:sqlite'
import {mkdtempSync} from 'node:fs'
import {join} from 'node:path'
import {MemoryRepository,SqliteRepository,restore} from '@tavern/database'
import {defaultLoreSettings,type Mode,type Message} from '@tavern/core'
import {LorebookStudio} from './src/lorebooks.ts'
import {Narrative} from './src/index.ts'
import {ChronicleService} from './src/chronicles.ts'
import {prepareGeneration,requireDispatchable} from './src/prepare-generation.ts'
import {strictBudget} from '@tavern/prompt-engine'
import {generate} from './src/generation.ts'
import {gatewaySettings} from './src/bound-planner.ts'
import {PresetLibrary} from './src/presets.ts'
import {captureGateway,literalPreset} from '../../test/fixtures/compilation.ts'

const owner='tester',literal='{{user}} {{setvar::port::1}}'
function fixture(repo:MemoryRepository|SqliteRepository=new MemoryRepository()){
  const studio=new LorebookStudio(repo),app=new Narrative(repo,Date.now,true)
  const id=app.createSession(owner,{key:'port',title:'Port',presetFree:true})
  const target={kind:'session',id}
  const saved=studio.save({name:'Beacon',entries:[
    {keys:['signal'],enabled:true,order:80.5,content:literal,role:'assistant'},
    {keys:['signal'],enabled:true,order:70,content:'after',position:'after-character',role:'user'},
    {keys:['signal'],enabled:true,order:60,content:'depth',position:'at-depth',depth:1},
    {keys:['signal'],enabled:true,order:50,content:'examples',position:'examples-start'},
    {keys:['signal'],enabled:true,order:40,content:'x'.repeat(4000)}]})
  const pins=[{book:saved.summary.id,revision:saved.revision}]
  const binding=()=>studio.binding(target)
  const bind=(runtime?:boolean)=>studio.bind({...target,pins,expectedRevision:binding().revision,runtime})
  /** A budget that does not shrink with the input, for tests where the whole prompt gets too small. */
  const fixed=()=>studio.bind({...target,pins,expectedRevision:binding().revision,settings:{...defaultLoreSettings,budget:{kind:'tokens',tokens:512}}})
  const guard=()=>app.view(id).guard
  const captured:{content:readonly Message[]}[]=[],gateway=captureGateway(captured)
  const preview=(text='signal',mode:Mode='normal',resume?:string)=>prepareGeneration(app,owner,
    {key:randomUUID(),guard:guard(),mode,text,configuration:binding().revision},gatewaySettings(gateway),resume?'offline-v1':undefined,resume)
  return {repo,app,id,studio,saved,target,binding,pins,bind,fixed,preview,guard,gateway,captured}
}
test('consent is separate, ordered, guarded and survives archive and SQLite restore',async()=>{
  const root=mkdtempSync(join(process.env.TAVERN_TEST_ROOT!,'runtime-'))
  const repo=new SqliteRepository(join(root,'main.sqlite'))
  const {studio,saved,target,app,pins,bind,binding,preview,gateway}=fixture(repo)
  expect(preview().inspection.runtimeLore).toBeUndefined()
  expect(()=>bind(true)).toThrow('invalid-lorebook-binding')
  const other=studio.save({name:'Second',entries:[]})
  pins.push({book:other.summary.id,revision:other.revision})
  const initial=bind()
  expect(preview().inspection.runtimeLore).toBeUndefined()
  bind(true)
  const prior=preview()
  expect(()=>studio.bind({...target,expectedRevision:initial.revision,pins,runtime:true})).toThrow('stale')
  pins.reverse()
  expect(bind().runtime).toBeUndefined()
  expect(()=>app.execute(owner,prior.command)).toThrow('stale')
  bind(true)
  const updated=studio.save({target:{book:saved.summary.id,expectedRevision:saved.revision,epoch:saved.summary.epoch},entries:[]})
  studio.archive({book:saved.summary.id,expectedRevision:updated.revision,epoch:updated.summary.epoch,archived:true})
  const prepared=preview(),attempt=app.execute(owner,prepared.command)
  expect(()=>bind(false)).toThrow('session-busy')
  await generate(app,gateway,owner,attempt,new AbortController().signal,async()=>{},true,undefined,prepared.inspection)
  const backup=join(root,'backup.sqlite'),copy=join(root,'copy.sqlite'),enabled=binding()
  repo.backup(backup)
  repo.close()
  restore(backup,copy)
  const restored=new SqliteRepository(copy)
  try{
    expect(new LorebookStudio(restored).binding(target)).toEqual(enabled)
    expect(restored.read().attempts[attempt]?.lorePlan?.runtime).toEqual(prepared.inspection.runtimeLore)
  }finally{restored.close()}
  const raw=new DatabaseSync(backup)
  raw.prepare("UPDATE sessionConfigurations SET data=json_set(data,'$.loreConsent','invalid') WHERE id=?").run(enabled.revision)
  raw.close()
  expect(()=>restore(backup,join(root,'bad.sqlite'))).toThrow('invalid-lorebook-binding')
})
test('a turn drafted for the player with lore is stored, and survives a backup',async()=>{
  const root=mkdtempSync(join(process.env.TAVERN_TEST_ROOT!,'runtime-draft-')),repo=new SqliteRepository(join(root,'main.sqlite'))
  const {app,bind,preview,guard,gateway}=fixture(repo)
  bind();bind(true)
  const sent=app.execute(owner,preview('safe').command)
  app.finish(owner,sent,'signal','stop')
  app.execute(owner,{key:randomUUID(),op:'accept',attempt:sent})
  const head=guard().head,prepared=preview('','impersonate'),attempt=app.execute(owner,prepared.command)
  expect(prepared.inspection.runtimeLore?.decisions[0]?.final).toBe('included')
  await generate(app,gateway,owner,attempt,new AbortController().signal,async()=>{},true,undefined,prepared.inspection)
  expect(repo.read().attempts[attempt]?.status).toBe('draft')
  // The draft is not part of the chat until the player sends it.
  expect(guard().head).toBe(head)
  const backup=join(root,'backup.sqlite'),copy=join(root,'copy.sqlite')
  repo.backup(backup)
  repo.close()
  restore(backup,copy)
  const restored=new SqliteRepository(copy)
  try{expect(restored.read().attempts[attempt]?.lorePlan?.runtime).toEqual(prepared.inspection.runtimeLore)}finally{restored.close()}
})
for(const bound of [false,true])test('literal placement, identity and captured dispatch, bound='+bound,async()=>{
  const {repo,app,id,bind,binding,preview,gateway,captured}=fixture()
  bind();bind(true)
  if(bound){
    const preset=literalPreset(),library=new PresetLibrary(repo)
    library.save('Local',preset)
    library.bindSession(id,binding().revision,{preset:preset.preset,revision:preset.id,strategy:'native',order:'main'})
  }
  const prepared=preview(),plan=prepared.inspection
  expect(plan.runtimeLore?.decisions.map(row=>row.final)).toEqual(['included','included','included','included','budget-excluded'])
  // Depth entries reach both planners; example entries sit with the examples (after character without a card).
  const contents=plan.messages.map(row=>row.content)
  expect(contents.indexOf('depth')).toBe(contents.lastIndexOf('signal')-1)
  expect(contents.indexOf('examples')).toBeGreaterThan(contents.indexOf('after'))
  expect(plan.messages.filter(row=>row.content===literal)).toEqual([{role:'assistant',content:literal}])
  const before=plan.messages.findIndex(row=>row.content===literal),after=plan.messages.findIndex(row=>row.content==='after')
  expect(plan.messages[after]?.role).toBe('user')
  expect(plan.messages.slice(before+1,after).some(row=>row.role==='system')).toBe(true)
  if(!bound)expect(plan.messages.slice(-2).map(item=>item.content)).toEqual(['depth','signal'])
  const again=prepareGeneration(app,owner,{key:prepared.command.key,mode:'normal',text:'signal',configuration:binding().revision,guard:app.view(id).guard},gatewaySettings(gateway))
  requireDispatchable(again.inspection,plan.digest)
  const attempt=app.execute(owner,again.command)
  await generate(app,gateway,owner,attempt,new AbortController().signal,async()=>{},false,undefined,again.inspection)
  expect(captured).toEqual([{content:plan.messages}])
  expect(repo.read().attempts[attempt]?.lorePlan?.digest).toBe(plan.digest)
  // Provenance must account for exactly the admitted costs.
  const stored=repo.read().attempts[attempt]!.lorePlan!.runtime
  expect(stored.used).toBe(stored.decisions.reduce((sum,row)=>sum+(row.reason==='included'?row.cost!:0),0))
  expect(()=>repo.write(state=>{state.attempts[attempt]!.lorePlan!.runtime.used+=1})).toThrow('invalid-attempt-configuration')
})
test('only selected accepted prose enters Continue, alternatives, edits, rollback and partial resume',()=>{
  const {app,id,bind,preview,guard,binding}=fixture()
  bind();bind(true)
  new ChronicleService(app,()=>false,()=>false).saveMemory({session:id,guard:guard(),expectedConfiguration:binding().revision,text:'signal',enabled:true})
  const active=(mode:Mode='normal',resume?:string)=>preview('',mode,resume).inspection.runtimeLore?.decisions[0]?.final
  const root=guard().head
  expect(active()).toBe('no-match')
  const first=app.execute(owner,preview('safe').command)
  app.finish(owner,first,'signal','stop')
  expect(active()).toBe('no-match')
  app.execute(owner,{key:randomUUID(),op:'accept',attempt:first})
  const original=guard().head
  expect(active('continue')).toBe('included')
  expect(active('alternative')).toBe('no-match')
  expect(active('regenerate')).toBe('no-match')
  expect(active('impersonate')).toBe('included')
  const second=app.execute(owner,preview('','alternative').command)
  app.finish(owner,second,'quiet','stop')
  app.execute(owner,{key:randomUUID(),op:'accept',attempt:second})
  expect(active()).toBe('no-match')
  app.execute(owner,{op:'select',key:randomUUID(),guard:guard(),target:original})
  expect(active()).toBe('included')
  app.execute(owner,{op:'edit',key:randomUUID(),guard:guard(),target:original,text:'quiet'})
  expect(active()).toBe('no-match')
  const partial=app.execute(owner,preview('safe').command)
  app.finish(owner,partial,'signal','length')
  expect(active('continue',partial)).toBe('no-match')
  app.execute(owner,{op:'discard',key:randomUUID(),attempt:partial})
  const late=app.execute(owner,preview().command)
  app.execute(owner,{op:'rollback',key:randomUUID(),guard:guard(),target:root})
  expect(app.finish(owner,late,'signal','stop')).toBe('stale')
  expect(active()).toBe('no-match')
})
test('oversize sources fail closed, cancellation and mismatched plans cannot dispatch',async()=>{
  const {app,bind,preview,gateway,captured}=fixture()
  bind();bind(true)
  // Past the per-line search bound a line is skipped with a diagnostic instead of failing the turn
  // (sent messages are capped at 8,000 characters; imported or generated history can be longer).
  const oversized=preview('a'.repeat(8193)).inspection
  expect(oversized.runtimeLore?.decisions[0]?.final).toBe('no-match')
  expect(oversized.diagnostics.map(item=>item.code)).toContain('lore-history-omp-search-limit')
  const prepared=preview(),wrong=preview('quiet')
  const attempt=app.execute(owner,prepared.command)
  await expect(generate(app,gateway,owner,attempt,new AbortController().signal,async()=>{},false,undefined,wrong.inspection)).rejects.toThrow('stale')
  const cancelled=app.execute(owner,preview().command)
  app.cancel(owner,cancelled)
  expect(app.finish(owner,cancelled,'signal','stop')).toBe('cancelled')
  expect(captured).toHaveLength(0)
})

test('disabled and absent markers exclude admitted entries without fallback injection',()=>{
  const {app,id,repo,bind,binding,preview}=fixture()
  bind();bind(true)
  const preset=literalPreset(),library=new PresetLibrary(repo)
  const keep=(id:string)=>id!=='worldInfoAfter'
  library.save('No World Info',{...preset,modules:preset.modules.filter(item=>keep(item.id)),
    orders:preset.orders.map(order=>({...order,entries:order.entries.filter(item=>keep(item.module)).map(item=>
      item.module==='worldInfoBefore'?{...item,enabled:false}:item)}))})
  library.bindSession(id,binding().revision,{preset:preset.preset,revision:preset.id,strategy:'compatibility',order:'main'})
  const plan=preview().inspection
  expect(plan.dispatchEligible).toBe(true)
  // Missing world-info markers exclude relative entries; depth entries do not depend on a marker.
  expect(plan.runtimeLore?.decisions.slice(0,3).map(item=>item.final)).toEqual(['placement-excluded','placement-excluded','included'])
  expect(plan.messages.some(item=>[literal,'after'].includes(item.content))).toBe(false)
  expect(plan.messages.filter(item=>item.content==='depth')).toHaveLength(1)
})
for(const bound of [true,false])test('shared allocation removes lore and preserves required blocks, bound='+bound,()=>{
  const {repo,app,id,bind,fixed,binding,guard,gateway}=fixture()
  bind();bind(true);fixed()
  if(bound){
    const preset=literalPreset(),library=new PresetLibrary(repo)
    library.save('Budget',preset)
    library.bindSession(id,binding().revision,{preset:preset.preset,revision:preset.id,strategy:'native',order:'main'})
  }
  const command={key:randomUUID(),configuration:binding().revision,guard:guard(),mode:'normal' as const,text:'signal'}
  const settings=gatewaySettings(gateway)
  const budgetConfig={...strictBudget,policy:{...strictBudget.policy,kind:'adaptive' as const,priorities:['lorebook' as const]}}
  const full=prepareGeneration(app,owner,command,{...settings,budgetConfig}).inspection
  const inputCeiling=full.budget.input-1
  const plan=prepareGeneration(app,owner,command,{...settings,budgetConfig,inputCeiling}).inspection
  expect(plan.dispatchEligible).toBe(true)
  expect(plan.budget.input).toBeLessThanOrEqual(inputCeiling)
  expect(plan.runtimeLore?.decisions[0]).toMatchObject({reason:'included',final:'shared-budget',position:null})
  expect(plan.messages.some(row=>row.content===literal)).toBe(false)
  expect(plan.messages.some(row=>row.content==='signal')).toBe(true)
  expect(()=>requireDispatchable(plan,full.digest)).toThrow('stale')
})
test('the suffix retains every depth from 0 to 128 and drops the 129th message',()=>{
  const {app,studio,target,guard,binding,gateway}=fixture()
  const entries=Object.fromEntries(Array.from({length:129},(_,scanDepth)=>[scanDepth,
    {uid:scanDepth,key:['signal'],disable:false,content:'match',order:scanDepth,scanDepth}]))
  const {ticket}=studio.stage(owner,{dialect:'sillytavern-1.19.1',text:JSON.stringify({entries})})
  const saved=studio.confirm(owner,{ticket,accept:true})
  const pins=[{book:saved.summary.id,revision:saved.revision}]
  studio.bind({...target,pins,expectedRevision:binding().revision})
  studio.bind({...target,pins,expectedRevision:binding().revision,runtime:true})
  for(let i=0;i<129;i++){
    const attempt=app.execute(owner,{key:randomUUID(),op:'begin',mode:'normal',guard:guard(),text:i===1?'signal':'quiet'})
    app.cancel(owner,attempt)
  }
  const preview=(text:string)=>prepareGeneration(app,owner,{key:randomUUID(),configuration:binding().revision,guard:guard(),mode:'normal',text},gatewaySettings(gateway)).inspection
  const rows=preview('').runtimeLore!.decisions
  expect(rows[0]).toMatchObject({order:128,final:'included'})
  expect(rows.slice(1).every(row=>row.final==='no-match')).toBe(true)
  expect(preview('quiet').runtimeLore!.decisions.every(row=>row.final==='no-match')).toBe(true)
})

test('retries use the committed input once and require the exact consent configuration',()=>{
  const {app,bind,preview,guard,binding,gateway}=fixture()
  bind();bind(true)
  const first=app.execute(owner,preview().command)
  app.cancel(owner,first)
  const command={key:randomUUID(),mode:'normal' as const,guard:guard(),retryTurn:guard().head,text:''}
  expect(()=>prepareGeneration(app,owner,command,gatewaySettings(gateway))).toThrow('stale')
  const retry=prepareGeneration(app,owner,{...command,configuration:binding().revision},gatewaySettings(gateway))
  expect(retry.inspection.messages.filter(item=>item.content==='signal')).toHaveLength(1)
  expect(retry.inspection.runtimeLore?.decisions[0]?.final).toBe('included')
  bind(false)
  expect(()=>app.execute(owner,retry.command)).toThrow('stale')
  expect(preview().inspection.runtimeLore).toBeUndefined()
})

const inspected=(result:ReturnType<ReturnType<typeof fixture>['preview']>)=>({
  lore:result.inspection.runtimeLore!.decisions.some(row=>row.final==='included'),
  skipped:JSON.stringify(result.inspection.diagnostics).includes('lore-history-omp-skipped')})
test.each([
  ['a word only in a tracker','<obs_world>\nsignal\n</obs_world>\n\nRain falls.',false,false],
  ['a word in the story','<obs_world>\nRain\n</obs_world>\n\nThe signal burns.\n\n<obs_nexus>\n<obs_mind>\nRain\n</obs_mind>\n</obs_nexus>',true,false],
  ['a tracker that never ends','Rain falls.\n\n<obs_nexus>\nsignal',false,false],
  ['a word only in a letter','Rain falls.\n\n<obs_letter>\nsignal\n</obs_letter>',false,false],
  ['a word in the story beside a letter','The signal burns.\n\n<obs_letter>\nRain\n</obs_letter>',true,false],
  ['a letter that never ends','The signal burns.\n\n<obs_letter>\nRain',false,true],
  ['an end without its start','signal\n</obs_world>\n\nThe signal burns.',false,true]
])('a reply with unverified trackers keeps the next turn going: %s',(_,reply,lore,skipped)=>{
  const imported=fixture(),written=fixture()
  imported.app.execute(owner,{op:'import',key:'import',guard:imported.guard(),turns:[{role:'user',texts:['Hi'],selected:0,at:0},{role:'assistant',texts:[reply],selected:0,at:1}]})
  const attempt=written.app.execute(owner,written.preview('safe').command)
  written.app.finish(owner,attempt,reply,'stop')
  written.app.execute(owner,{op:'accept',key:randomUUID(),attempt})
  for(const {bind,preview} of [imported,written]){
    bind();bind(true)
    for(const mode of ['normal','impersonate'] as const){
      const result=preview(mode==='normal'?'safe':'',mode)
      expect(inspected(result)).toEqual({lore,skipped})
      // The diagnostic never repeats the text it skipped.
      expect(JSON.stringify(result.inspection.diagnostics)).not.toContain('signal')
      expect(()=>requireDispatchable(result.inspection)).not.toThrow()
    }
  }
})

test.each([[3,true],[5,false]])('imported replies with trackers keep their place for the scan depth: %i messages after the word',(after,active)=>{
  const {app,bind,preview,guard}=fixture(),skipped='The signal burns.\n\n<obs_letter>\nRain'
  const turns=(...texts:string[])=>texts.map((text,index)=>({role:index%2?'assistant' as const:'user' as const,texts:[text],selected:0,at:index}))
  // Six messages are read: the new one and the last five.
  app.execute(owner,{op:'import',key:'import',guard:guard(),turns:turns('signal',skipped,'Rain.',skipped,'Rain.',skipped).slice(0,after+1)})
  bind();bind(true)
  expect(inspected(preview('safe')).lore).toBe(active)
})

test('a plain reply past the search bound keeps the next turn going and only skips that reply',()=>{
  const {app,bind,preview}=fixture()
  bind();bind(true)
  // A 2048-token reply can pass 8,192 characters; the history accepts up to 32,000.
  const long='The harbor is quiet. '.repeat(500)+'signal'
  expect(long.length).toBeGreaterThan(8192)
  const first=app.execute(owner,preview('safe').command)
  app.finish(owner,first,long,'stop')
  app.execute(owner,{key:randomUUID(),op:'accept',attempt:first})
  const skipped=preview('quiet').inspection
  expect(skipped.runtimeLore?.decisions[0]?.final).toBe('no-match')
  expect(skipped.diagnostics.map(item=>item.code)).toContain('lore-history-omp-search-limit')
  // A short message after it still activates lore.
  expect(preview('signal').inspection.runtimeLore?.decisions[0]?.final).toBe('included')
})

test('lore placed around the examples is budgeted as lore, not as example dialogue',()=>{
  const {repo,app,id:session,bind,fixed,guard,binding,gateway}=fixture()
  bind();bind(true);fixed()
  const preset=literalPreset(),library=new PresetLibrary(repo)
  library.save('Budget',preset)
  library.bindSession(session,binding().revision,{preset:preset.preset,revision:preset.id,strategy:'native',order:'main'})
  const command={key:randomUUID(),configuration:binding().revision,guard:guard(),mode:'normal' as const,text:'signal'}
  const settings=gatewaySettings(gateway)
  const budget=(priorities:('lorebook'|'examples')[])=>({...strictBudget,policy:{...strictBudget.policy,kind:'adaptive' as const,priorities}})
  const run=(priorities:('lorebook'|'examples')[],inputCeiling?:number)=>prepareGeneration(app,owner,command,
    {...settings,budgetConfig:budget(priorities),...(inputCeiling===undefined?{}:{inputCeiling})}).inspection
  type Removed={id:string;category:string;reason:string}
  const removed=(plan:ReturnType<typeof run>)=>(plan as {ledger?:{removed:Removed[]}}).ledger?.removed??[]
  const full=run(['lorebook'])
  const trace=full.trace as {id:string;source?:string;module?:string;reason:string}[]
  const row=trace.find(item=>item.source==='dialogueExamples'&&item.id!=='context/dialogueExamples'&&!item.module)!
  expect(row.reason).toBe('included')
  // Lower the ceiling until the compiled budget has to cut the entry (the lore planner admits it first).
  let cut
  for(let ceiling=full.budget.input-1;ceiling>0&&!cut;ceiling-=10){
    const plan=run(['lorebook'],ceiling)
    if(plan.runtimeLore?.decisions.find(item=>item.placement?.position==='examples-start')?.final==='budget-excluded')break
    cut={lore:plan,examples:run(['examples'],ceiling)}
    if(!removed(plan).some(item=>item.id===row.id))cut=undefined
  }
  expect(cut).toBeDefined()
  // Cutting lore first removes it as lore; cutting example dialogue first never takes it.
  expect(removed(cut!.lore).find(item=>item.id===row.id)).toMatchObject({category:'lorebook',reason:'optional-lorebook'})
  expect(removed(cut!.examples).some(item=>item.id===row.id)).toBe(false)
})
