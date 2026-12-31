import {expect,test as base,type Page} from '@playwright/test'
import {mkdtempSync,rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {randomUUID} from 'node:crypto'
import {defaults,modelDefaults,type EngineBinding,type EnginePreview,type Inspection} from '../../packages/contracts/src/index.ts'
import type {Completion,Gateway,ModuleRevision,PresetRevision,ProviderEvent} from '../../packages/core/src/index.ts'
import {SqliteRepository} from '../../packages/database/src/index.ts'
import {ChronicleService} from '../../apps/server/src/chronicles.ts'
import {ModelLibrary} from '../../apps/server/src/models.ts'
import {PersonaService} from '../../apps/server/src/personas.ts'
import {EngineManager} from '../../apps/server/src/engine.ts'
import {Narrative} from '../../apps/server/src/index.ts'
import {openLocal} from '../../apps/server/src/http.ts'
import {PresetLibrary} from '../../apps/server/src/presets.ts'
import {Profiles} from '../../apps/server/src/profiles.ts'
import {closing,fullNexus,ompPreset,opening,prose} from '../fixtures/omp.ts'
import {restrictNetwork} from '../network.ts'
import {openWorkspaceNavigation} from './navigation.ts'
import {nodeRegexSandbox} from '../../apps/server/src/regex-sandbox.ts'
import {desktopProfiles} from '../../apps/server/src/desktop-platform.ts'
import {DesktopDocuments} from '../../apps/server/src/desktop-documents.ts'

const name='Copper Quay Controls'
const markerText='A warm copper glint marks the far landing.'
const mainTitle='Copper Quay'
const peerTitle='Second Watch'
function gate(){
  let resolve!:()=>void
  const promise=new Promise<void>(done=>{resolve=done})
  return {promise,resolve}
}
function quickPreset(){
  const source=ompPreset()
  const identified=(module:ModuleRevision):ModuleRevision=>({...module,source:{identifier:module.id,name:module.name}})
  const template=(id:string,name:string,changes:Partial<ModuleRevision>={}):ModuleRevision=>identified({
    id,name,revision:source.id,category:'style',kind:'template',role:'system',template:name,dependencies:[],source:{},...changes})
  const heading=template('style-heading','━━ 03 · Style ━━',{kind:'separator',template:''})
  const guide=template('scope-anchor','Landing guide',{template:'Guide the ferry to the last landing.'})
  const warm=template('warm-style','Copper light',{template:markerText})
  const depends=template('dependent-style','Copper reflection',{dependencies:[
    {kind:'requires',module:warm.id},{kind:'after',module:guide.id}
  ]})
  const cooler=template('cool-style','Cool dusk')
  const fillers=Array.from({length:103},(_,index)=>template('margin-'+index,'Harbor margin '+index,
    {category:'uncategorized',budgetOptional:true}))
  const unverified={...template('unverified-plain','Unverified template'),source:{}}
  const modules=[...source.modules.map(identified),heading,guide,warm,depends,cooler,unverified,...fillers]
  return {...source,modules,conflicts:[{id:'copper-over-cool',kind:'prefer',winner:warm.id,suppress:[cooler.id]}],
    orders:source.orders.map(order=>({...order,entries:modules.map(module=>({
      module:module.id,enabled:module.id!==warm.id&&!module.id.startsWith('margin-'),source:{}
    }))}))} satisfies PresetRevision
}

type Fixture={
  story:Narrative;repo:SqliteRepository;library:PresetLibrary;engine:EngineManager;models:ModelLibrary;profiles:Profiles;preset:PresetRevision;binding:EngineBinding
  branch:string;peer:string;unbound:string;archived:string;
  calls:Completion[];writes:{path:string;body:unknown}[];outside:string[];hold:(releasing:Promise<void>)=>void
}
const test=base.extend<{f:Fixture}>({
  f:async({page,context},use)=>{
    page.setDefaultTimeout(8000)
    const root=mkdtempSync(join(tmpdir(),'tavern-quick-presets-'))
    const repo=new SqliteRepository(join(root,'synthetic.sqlite'),undefined,true)
    const story=new Narrative(repo,Date.now)
    const library=new PresetLibrary(repo)
    const engine=new EngineManager(repo,Date.now,nodeRegexSandbox)
    const profiles=desktopProfiles(root)
    const models=new ModelLibrary(new DesktopDocuments(root),story)
    const preset=quickPreset()
    library.save(name,preset)
    const binding:EngineBinding={preset:preset.preset,revision:preset.id,order:'fixture',strategy:'native'}
    const branch=story.execute('synthetic',{op:'create',key:'main',title:mainTitle})
    const peer=story.execute('synthetic',{op:'create',key:'peer',title:peerTitle})
    const archived=story.execute('synthetic',{op:'create',key:'archived',title:'Former Crossing'})
    const unbound=story.execute('synthetic',{op:'create',key:'unbound',title:'Blank Notebook'})
    for(const target of [branch,peer,archived])library.bindSession(target,target,binding)
    repo.write(state=>{
      const session=state.sessions[archived]!
      const original=state.campaigns[session.campaign]!
      const id=randomUUID()
      state.campaigns[id]={...original,id,title:'Former Ferry Campaign',archived:true}
      session.campaign=id
    })
    const calls:Completion[]=[]
    let held:Promise<void>|undefined
    const gateway:Gateway={capabilities:{model:'copper-fixture',contextLimit:32000,maxOutput:4096,streaming:true,maxChoices:1},
      responseTokens:2048,async discoverModels(){throw Error('Unexpected discovery')},
      async *generate(request,signal):AsyncGenerator<ProviderEvent>{
        calls.push(request)
        yield {version:1,id:request.id,seq:1,type:'textDelta',choice:0,text:opening+'\n\n'+prose}
        if(held)await Promise.race([held,new Promise<void>(done=>{
          if(signal.aborted)done()
          else signal.addEventListener('abort',()=>done(),{once:true})
        })])
        yield {version:1,id:request.id,seq:2,type:'textDelta',choice:0,text:'\n\n'+fullNexus+'\n\n'+closing}
        yield {version:1,id:request.id,seq:3,type:'choiceEnd',choice:0,reason:'stop'}
        yield {version:1,id:request.id,seq:4,type:'completed'}
      }}
    const host=await openLocal(repo,gateway,true,root)
    const writes:Fixture['writes']=[],outside:string[]=[]
    try{
      await context.route('**/*',route=>{
        const origin=new URL(route.request().url()).origin
        if(origin===host.origin)return route.continue()
        outside.push(origin)
        return route.abort()
      })
      await context.routeWebSocket('**/*',socket=>socket.close())
      page.on('request',req=>{
        const path=new URL(req.url()).pathname
        if(req.method()==='POST'&&['/api/engine/save','/api/engine/bind'].includes(path))
          writes.push({path,body:req.postDataJSON()})
      })
      await page.goto(host.link)
      await use({story,repo,library,engine,models,profiles,preset,binding,branch,peer,unbound,archived,calls,writes,outside,
        hold:releasing=>{held=releasing}})
    }finally{
      await host.close()
      rmSync(root,{recursive:true,force:true})
    }
  }
})
test.beforeAll(()=>restrictNetwork())
test.use({viewport:{width:1440,height:900},deviceScaleFactor:1})

const button=(page:Page,label:string)=>page.getByRole('button',{name:label,exact:true})
const trigger=(page:Page)=>page.locator('.quickPresetsTrigger')
const dialog=(page:Page)=>page.getByRole('dialog',{name:/^(Quick presets and modules|Presets e módulos rápidos)$/})
const current=(page:Page)=>dialog(page).getByRole('region',{name:'Current session binding'})
const save=(page:Page)=>button(page,'Save revision')
const apply=(page:Page)=>button(page,'Apply to this session')
const scope=(page:Page)=>dialog(page).getByRole('combobox',{name:'Order scope'})
const spin=(page:Page,id:string)=>dialog(page).getByRole('checkbox',{name:'Enable module · '+id,exact:true,includeHidden:true})
const composer=(page:Page)=>page.getByRole('textbox',{name:'Write a message…'})
const closePreset=(page:Page)=>button(page,'Close presets').click()
// The full panel opens from the list of switches of the chat.
const more=(page:Page)=>page.locator('.chatPreset').getByRole('button',{name:/^(Revisions and preview|Revisões e prévia)$/})
async function open(page:Page){
  await trigger(page).click()
  await more(page).click()
  await expect(dialog(page)).toBeVisible()
  await expect(dialog(page).getByRole('combobox',{name:/^(Saved preset|Preset salvo)$/})).toBeEnabled()
}
async function choose(page:Page,title:string,heading=title){
  await openWorkspaceNavigation(page)
  await button(page,title).click()
  await expect(page.locator('header h1')).toHaveText(heading)
}
async function preview(page:Page){
  const response=page.waitForResponse('**/api/engine/preview')
  await button(page,'Run activation preview').click()
  return await (await response).json() as EnginePreview
}
async function shot(page:Page,file:string,anchor?:string){
  if(anchor)await dialog(page).getByText(anchor,{exact:true}).first().scrollIntoViewIfNeeded()
  expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBe(page.viewportSize()!.width)
  expect(await page.evaluate(()=>location.hash.includes('pair='))).toBe(false)
  if(await dialog(page).isVisible()){
    const box=await dialog(page).boundingBox()
    expect(box?.x).toBeGreaterThanOrEqual(0)
    expect((box?.x??0)+(box?.width??0)).toBeLessThanOrEqual(page.viewportSize()!.width)
    expect(await dialog(page).evaluate(el=>el.scrollWidth<=el.clientWidth+1)).toBe(true)
  }
  await page.screenshot({path:'test-results/obs-005/'+file+'.png',animations:'disabled'})
}
function seedFork(f:Fixture){
  for(let index=0;index<6;index++){
    const attempt=f.story.execute('synthetic',{op:'begin',guard:f.story.view(f.branch).guard,key:'history-'+index,
      mode:'normal',text:'Synthetic harbor log '+index})
    f.story.finish('synthetic',attempt,('The copper tide marks a new landing. '.repeat(9)+'\n\n').repeat(3),'stop')
    f.story.execute('synthetic',{op:'accept',attempt,key:'accept-'+index})
  }
  const guard=f.story.view(f.branch).guard
  const fork=f.story.execute('synthetic',{op:'fork',guard,target:guard.head,key:'quick-fork'})
  const attempt=f.story.execute('synthetic',{op:'begin',guard:f.story.view(fork).guard,key:'quick-swipe',mode:'regenerate',text:''})
  f.story.finish('synthetic',attempt,'A synthetic alternate reply.','stop')
  f.story.execute('synthetic',{op:'accept',attempt,key:'accepted-quick-swipe'})
  return fork
}

test('groups exact scope entries and separates an immutable save from an explicit session apply',async({page,f})=>{
  test.setTimeout(75000)
  const persona=PersonaService.open(f.repo,()=>false)!.save({fields:{name:'Jules of the Quay',avatar:null,description:'',
    background:'',appearance:'',personality:'',privateNotes:''},tags:[]})
  const session=f.repo.read().sessions[f.branch]!
  new ChronicleService(f.story,()=>false,()=>false).update({
    id:session.id,title:session.title,campaign:session.campaign,provider:null,characterRevision:null,
    expectedConfiguration:session.configuration,personaRevision:persona.revision.id
  })
  const revisionProfile=f.models.save({id:randomUUID(),expected:null,
    fields:{...modelDefaults(),name:'Copper narration',scope:'offline',model:'copper-fixture'}})
  const model={profile:{id:revisionProfile.id,revision:revisionProfile.revision},temperature:0}
  f.models.bind({branch:f.branch,configuration:f.story.view(f.branch).configuration!.id,model})
  const fork=seedFork(f)
  await choose(page,mainTitle+' · Branch',mainTitle)
  await button(page,'Previous reply').click()
  await expect(page.getByText('1 / 2')).toBeVisible()
  await composer(page).fill('Unsent copper crossing draft.')
  const feed=page.locator('.feed')
  const top=await feed.evaluate(el=>{
    el.scrollTop=180
    el.dispatchEvent(new Event('scroll'))
    return el.scrollTop
  })
  expect(top).toBe(180)
  const before=f.story.view(fork)
  expect(before.configuration?.model).toEqual(model)
  expect(before.configuration?.persona?.revision).toBe(persona.revision.id)
  const peerConfig=f.story.view(f.peer).configuration
  await trigger(page).focus()
  await page.keyboard.press('Enter')
  await more(page).click()
  await expect(scope(page)).toHaveValue('fixture')
  await expect(current(page)).toContainText('Revision 1 · fixture · Native Mode')
  await expect(dialog(page).getByRole('combobox',{name:'Saved preset'})).toBeFocused()
  await expect(dialog(page).locator('[data-category=uncategorized] summary')).toContainText('0/103 enabled')
  await expect(spin(page,'Copper light')).not.toBeChecked()
  await expect(spin(page,'Unverified template')).toBeDisabled()
  await expect(spin(page,'obs-O01')).toBeDisabled()
  await expect(spin(page,'chatHistory')).toBeDisabled()
  await expect(spin(page,'━━ 03 · Style ━━')).toBeDisabled()
  await expect(save(page)).toBeDisabled()
  await expect(apply(page)).toBeDisabled()
  await shot(page,'01-groups-desktop-en')

  const search=dialog(page).getByRole('searchbox',{name:'Search modules'})
  await search.fill('Harbor margin')
  await expect(dialog(page).getByRole('checkbox')).toHaveCount(103)
  await dialog(page).getByRole('combobox',{name:'Module status'}).selectOption('enabled')
  await expect(dialog(page).getByText('No matching modules.')).toBeVisible()
  await dialog(page).getByRole('combobox',{name:'Module status'}).selectOption('disabled')
  await expect(dialog(page).getByRole('checkbox')).toHaveCount(103)
  await search.fill('Harbor margin 102')
  await expect(spin(page,'Harbor margin 102')).toBeEnabled()
  await shot(page,'02-filter-desktop-en')
  await search.fill('')
  await dialog(page).getByRole('combobox',{name:'Module status'}).selectOption('all')
  await scope(page).selectOption('second')
  await button(page,'Preview activation').click()
  const prior=await preview(page)
  expect(prior).toMatchObject({status:'activation-only',dispatchEligible:false})
  expect(prior.trace.find(row=>row.module==='dependent-style')).toMatchObject({reason:'dependency',rule:'warm-style'})
  await expect(dialog(page).getByText('Required module inactive', {exact:false})).toBeVisible()
  await button(page,'Modules').click()
  await spin(page,'Copper light').check()
  await expect(apply(page)).toBeDisabled()
  page.once('dialog',confirm=>confirm.dismiss())
  await page.keyboard.press('Escape')
  await expect(dialog(page)).toBeVisible()
  await expect(spin(page,'Copper light')).toBeChecked()
  await button(page,'Restore saved modules').click()
  await expect(spin(page,'Copper light')).not.toBeChecked()
  await expect(save(page)).toBeDisabled()
  expect(f.writes).toEqual([])
  await spin(page,'Copper light').check()
  await button(page,'Preview activation').click()
  const after=await preview(page)
  const expected=prior.ordered.filter(id=>id!=='cool-style')
  const index=expected.indexOf('scope-anchor')+1
  expected.splice(index,0,'warm-style','dependent-style')
  expect(after.ordered).toEqual(expected)
  expect(after.trace.find(row=>row.module==='cool-style')).toMatchObject({reason:'conflict',rule:'copper-over-cool'})
  await expect(dialog(page).getByText('Suppressed by conflict', {exact:false})).toBeVisible()
  await shot(page,'03-attested-preview-desktop-en','Cool dusk')
  await button(page,'Effective order').click()
  await expect(dialog(page).getByText('Copper light', {exact:false})).toBeVisible()
  await save(page).click()
  await expect(dialog(page).getByRole('status').filter({hasText:'Revision saved.'})).toBeVisible()
  await expect(current(page)).toContainText('Revision 1 · fixture · Native Mode')
  const records=f.repo.readPresets()
  const revision=records.presets[f.preset.preset]!.revision
  const stored=records.presetRevisions[revision]!
  expect(stored.prior).toBe(f.preset.id)
  expect(stored.orders[0]).toEqual(f.preset.orders[0])
  expect(stored.orders[1]!.entries).toEqual(f.preset.orders[1]!.entries.map(row=>
    row.module==='warm-style'?{...row,enabled:true}:row))
  expect(stored.modules.map(({revision:_revision,...module})=>module)).toEqual(f.preset.modules.map(({revision:_revision,...module})=>module))
  expect(stored.outputs).toEqual(f.preset.outputs)
  expect(stored.conflicts).toEqual(f.preset.conflicts)
  expect(f.story.view(fork).configuration).toEqual(before.configuration)
  expect(f.story.view(f.peer).configuration).toEqual(peerConfig)
  await shot(page,'04-revision-saved-desktop-en','Apply to this session')
  await apply(page).click()
  await expect(current(page)).toContainText('Revision 2 · second · Native Mode')
  await expect(apply(page)).toBeDisabled()
  expect(f.writes.map(({path})=>path)).toEqual(['/api/engine/save','/api/engine/bind'])
  expect(f.story.view(fork).configuration).toMatchObject({...before.configuration,
    id:expect.any(String),number:before.configuration!.number+1,prior:before.configuration!.id,created:expect.any(Number),
    preset:{...f.binding,revision,order:'second'}})
  expect(f.story.view(f.peer).configuration).toEqual(peerConfig)
  await shot(page,'05-applied-desktop-en','Current session binding')
  await closePreset(page)
  await expect(trigger(page)).toBeFocused()
  await expect(composer(page)).toHaveValue('Unsent copper crossing draft.')
  expect(await feed.evaluate(el=>el.scrollTop)).toBe(top)
  await expect(page.getByText('1 / 2')).toBeVisible()
  expect(f.story.view(fork).history).toEqual(before.history)
  expect(f.calls).toEqual([])
  expect(f.outside).toEqual([])
})

test('rejects late activation and inspects the freshly bound compilation before synthetic OMP generation',async({page,f})=>{
  test.setTimeout(75000)
  await choose(page,mainTitle)
  await composer(page).fill('What marks the first quay?')
  await button(page,'Send').click()
  await expect(page.locator('.ompNexus')).toHaveCount(1)
  await expect(button(page,'Stop')).toHaveCount(0)
  const oldConfig=f.story.view(f.branch).configuration!.id
  const oldHead=f.story.view(f.branch).guard.head
  await open(page)
  await expect(scope(page)).toHaveValue('fixture')
  await button(page,'Preview activation').click()
  const delayed=gate(),release=gate()
  await page.route('**/api/engine/preview',async route=>{
    const captured=await route.fetch()
    expect((await captured.json()).trigger).toBe('normal')
    delayed.resolve()
    await release.promise
    await route.fulfill({response:captured})
  },{times:1})
  await button(page,'Run activation preview').click()
  await delayed.promise
  const mode=dialog(page).getByRole('combobox',{name:'Preview generation mode'})
  await mode.selectOption('continue')
  const continuation=await preview(page)
  expect(continuation.trigger).toBe('continue')
  expect(continuation.trace.find(item=>item.module==='obs-O01')?.reason).toBe('mode')
  await mode.selectOption('normal')
  const old=page.waitForResponse('**/api/engine/preview')
  release.resolve()
  await (await old).finished()
  await page.evaluate(()=>new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(done))))
  await expect(dialog(page).getByRole('button',{name:'Effective order'})).toHaveCount(0)
  const checked=await preview(page)
  expect(checked.trigger).toBe('normal')
  await expect(dialog(page).getByRole('button',{name:'Effective order'})).toBeVisible()
  await dialog(page).getByRole('checkbox',{name:'Group context'}).check()
  expect((await preview(page)).trigger).toBe('group_chat')
  await dialog(page).getByRole('checkbox',{name:'Group context'}).uncheck()
  await dialog(page).getByRole('combobox',{name:'Compilation strategy'}).selectOption('compatibility')
  expect(await preview(page)).toMatchObject({status:'activation-only',dispatchEligible:false,trigger:'normal'})
  await dialog(page).getByRole('combobox',{name:'Binding strategy'}).selectOption('native')
  await button(page,'Modules').click()
  await spin(page,'Copper light').check()
  await save(page).click()
  await expect(dialog(page).getByRole('status').filter({hasText:'Revision saved.'})).toBeVisible()
  await apply(page).click()
  await expect(current(page)).toContainText('Revision 2')
  expect(f.story.view(f.branch).guard.head).toBe(oldHead)
  const configuration=f.story.view(f.branch).configuration!
  expect(configuration.id).not.toBe(oldConfig)
  const response=page.waitForResponse(res=>res.url().endsWith('/api/inspect/preview')&&res.request().method()==='POST'&&
    res.request().postDataJSON().configuration===configuration.id)
  await button(page,'Inspect bound prompt').click()
  const fresh=await (await response).json() as Inspection
  expect(fresh.binding).toEqual(configuration.preset)
  expect(fresh.messages.some(message=>message.content.includes(markerText))).toBe(true)
  await expect(page.getByRole('dialog')).toContainText(configuration.preset!.revision)
  await button(page,'Close').click()
  const hold=gate()
  f.hold(hold.promise)
  await composer(page).fill('What marks the next quay?')
  await button(page,'Send').click()
  await expect.poll(()=>f.calls.length).toBe(2)
  // The preset can be looked at while a reply comes in, not changed.
  await trigger(page).click()
  await expect(page.locator('.chatPreset')).toContainText('Wait for the reply to finish')
  await expect(page.locator('.chatPreset').getByRole('combobox',{name:'Preset'})).toBeDisabled()
  await expect(more(page)).toBeDisabled()
  await trigger(page).click()
  expect(f.calls[0]!.messages.some(message=>message.content.includes(markerText))).toBe(false)
  expect(f.calls[1]!.messages.some(message=>message.content.includes(markerText))).toBe(true)
  hold.resolve()
  await expect(button(page,'Stop')).toHaveCount(0)
  await expect(page.locator('.ompNexus')).toHaveCount(2)
  const state=f.repo.read()
  const used=Object.values(state.attempts).filter(item=>item.status==='accepted'&&item.branch===f.branch)
  expect(used.map(item=>item.configuration)).toEqual([oldConfig,configuration.id])
  expect(used.map(item=>item.compilation?.binding)).toEqual([f.binding,configuration.preset])
  expect(f.outside).toEqual([])
})

test('reconciles a lost save, acknowledged partial refresh and stale preset head',async({page,f})=>{
  await choose(page,mainTitle)
  await open(page)
  await expect(scope(page)).toHaveValue('fixture')
  await spin(page,'Copper light').check()
  await page.route('**/api/engine/save',async route=>{
    expect((await route.fetch()).ok()).toBe(true)
    await route.abort()
  },{times:1})
  await page.route('**/api/engine',route=>route.abort(),{times:1})
  await save(page).click()
  await expect(dialog(page).getByRole('alert')).toContainText('saved revision could not be identified')
  await expect(save(page)).toBeDisabled()
  await expect(apply(page)).toBeDisabled()
  await button(page,'Refresh preset library').click()
  await expect(dialog(page).getByRole('status').filter({hasText:'Matching saved revision verified.'})).toBeVisible()
  await expect(current(page)).toContainText('Revision 1')
  expect(f.writes).toHaveLength(1)
  expect(f.story.view(f.branch).configuration?.preset).toEqual(f.binding)
  await spin(page,'Cool dusk').uncheck()
  await page.route('**/api/engine',route=>route.abort(),{times:1})
  await save(page).click()
  await expect(dialog(page).getByRole('status').filter({hasText:'The revision was saved. The library list could not be refreshed.'})).toBeVisible()
  await expect(apply(page)).toBeEnabled()
  await button(page,'Refresh preset library').click()
  await expect(button(page,'Refresh preset library')).toHaveCount(0)
  expect(f.writes).toHaveLength(2)
  const head=f.engine.list().find(item=>item.id===f.preset.preset)!
  expect(head.number).toBe(3)
  await spin(page,'Cool dusk').check()
  const currentEditor=f.engine.read({preset:head.id,revision:head.revision})
  f.engine.save({base:currentEditor.base,draft:{...currentEditor.draft,name:'External synthetic head'}})
  await save(page).click()
  await expect(dialog(page).getByRole('alert')).toContainText('saved revision or binding changed')
  await expect(save(page)).toBeDisabled()
  await expect(apply(page)).toBeDisabled()
  await expect(spin(page,'Cool dusk')).toBeChecked()
  page.once('dialog',confirm=>confirm.accept())
  await button(page,'Reopen latest revision').click()
  await expect(dialog(page).getByRole('combobox',{name:'Saved revision'}).locator('option:checked')).toHaveText('Revision 4 · Latest')
  await expect(spin(page,'Cool dusk')).not.toBeChecked()
  const fourth=f.engine.list().find(item=>item.id===f.preset.preset)!
  expect(fourth.number).toBe(4)
  expect(f.writes).toHaveLength(3)
  await spin(page,'Cool dusk').check()
  await page.route('**/api/engine/save',async route=>{
    const saved=f.engine.read({preset:fourth.id,revision:fourth.revision})
    f.engine.save({base:saved.base,draft:{...saved.draft,name:'Another synthetic edit'}})
    await route.abort()
  },{times:1})
  await save(page).click()
  await expect(dialog(page).getByRole('alert')).toContainText('advanced to a different revision')
  await expect(save(page)).toBeDisabled()
  await expect(apply(page)).toBeDisabled()
  expect(f.engine.list().find(item=>item.id===f.preset.preset)?.name).toBe('Another synthetic edit')
  expect(f.writes).toHaveLength(4)
  expect(f.story.view(f.branch).configuration?.preset).toEqual(f.binding)
  expect(f.story.view(f.peer).configuration?.preset).toEqual(f.binding)
  expect(f.calls).toEqual([])
  expect(f.outside).toEqual([])
})

test('keeps a saved revision through a refused bind and checks authoritative state after lost bind replies',async({page,f})=>{
  test.setTimeout(70000)
  await choose(page,mainTitle)
  await open(page)
  await expect(scope(page)).toHaveValue('fixture')
  await spin(page,'Copper light').check()
  await save(page).click()
  await expect(dialog(page).getByRole('status').filter({hasText:'Revision saved.'})).toBeVisible()
  const revision=f.repo.readPresets().presets[f.preset.preset]!.revision
  // Advance the session configuration in another local writer before submitting the old expected value.
  const old=f.story.view(f.branch).configuration!.id
  f.library.bindSession(f.branch,old,{...f.binding,order:'second'})
  await apply(page).click()
  await expect(dialog(page).getByRole('alert')).toContainText('saved revision or binding changed')
  await expect(current(page)).toContainText('Revision 1 · second')
  expect(f.repo.readPresets().presets[f.preset.preset]?.revision).toBe(revision)
  expect(f.story.view(f.branch).configuration?.preset).toEqual({...f.binding,order:'second'})

  await page.route('**/api/engine/bind',async route=>{
    const result=await route.fetch()
    expect(result.ok()).toBe(true)
    await page.route('**/api/engine/bindings',request=>request.abort(),{times:1})
    await route.abort()
  },{times:1})
  await apply(page).click()
  await expect(dialog(page).getByRole('alert')).toContainText('The binding response was lost.')
  await expect(apply(page)).toBeDisabled()
  expect(f.story.view(f.branch).configuration?.preset).toEqual({...f.binding,revision})
  await shot(page,'06-bind-recovery-desktop-en','Refresh session binding')
  await closePreset(page)
  await expect(composer(page)).toBeDisabled()
  await expect(button(page,'Send')).toBeDisabled()
  await expect(page.locator('.tavernToolStrip button[aria-label="Search library"]')).toBeDisabled()
  await button(page,'Verify preset binding').click()
  await expect(current(page)).toContainText('Revision 2 · fixture')
  await closePreset(page)
  await expect(composer(page)).toBeEnabled()

  await open(page)
  await expect(scope(page)).toHaveValue('fixture')
  await scope(page).selectOption('second')
  await page.route('**/api/engine/bind',async route=>{
    const result=await route.fetch()
    expect(result.ok()).toBe(true)
    await page.route('**/api/engine/bindings',request=>request.abort(),{times:1})
    await route.fulfill({response:result})
  },{times:1})
  await apply(page).click()
  await expect(dialog(page).getByRole('alert')).toContainText('Binding saved. Refresh')
  await button(page,'Refresh session binding').click()
  await expect(current(page)).toContainText('Revision 2 · second')
  await expect(dialog(page).getByRole('status').filter({hasText:'Session binding applied.'})).toBeVisible()
  expect(f.story.view(f.peer).configuration?.preset).toEqual(f.binding)
  expect(f.writes.map(({path})=>path)).toEqual(['/api/engine/save','/api/engine/bind','/api/engine/bind','/api/engine/bind'])
  expect(f.calls).toEqual([])
  expect(f.outside).toEqual([])
})

test('shows unbound, unavailable, archived and historical states and guards pending review',async({page,f})=>{
  test.setTimeout(75000)
  const original=f.engine.read({preset:f.preset.preset,revision:f.preset.id})
  const latest=f.engine.save({base:original.base,draft:{...original.draft}})
  await choose(page,'Blank Notebook')
  await open(page)
  await expect(current(page)).toContainText('No preset bound')
  await dialog(page).getByRole('combobox',{name:'Saved preset'}).selectOption(f.preset.preset)
  await expect(scope(page)).toHaveValue('fixture')
  await dialog(page).getByRole('combobox',{name:'Saved revision'}).selectOption(f.preset.id)
  await expect(dialog(page).getByText('Historical revision · Read-only.',{exact:false})).toBeVisible()
  await expect(spin(page,'Copper light')).toBeDisabled()
  await expect(save(page)).toBeDisabled()
  await expect(apply(page)).toBeEnabled()
  await dialog(page).getByRole('combobox',{name:'Binding strategy'}).selectOption('compatibility')
  await apply(page).click()
  await expect(current(page)).toContainText('Revision 1 · fixture · Compatibility Mode')
  expect(f.story.view(f.unbound).configuration?.preset).toEqual({...f.binding,strategy:'compatibility'})
  page.once('dialog',confirm=>confirm.dismiss())
  await button(page,'Clear session binding').click()
  expect(f.writes).toHaveLength(1)
  page.once('dialog',confirm=>confirm.accept())
  await button(page,'Clear session binding').click()
  await expect(current(page)).toContainText('No preset bound')
  expect(f.story.view(f.unbound).configuration?.preset).toBeNull()
  await closePreset(page)

  await choose(page,'Former Crossing')
  await open(page)
  await expect(current(page)).toContainText('Archived session · Read-only')
  await expect(spin(page,'Copper light')).toBeDisabled()
  await expect(button(page,'Clear session binding')).toBeDisabled()
  await closePreset(page)

  await choose(page,peerTitle)
  await page.route('**/api/chats/'+f.peer,async route=>{
    const response=await route.fetch()
    const view=await response.json()
    await route.fulfill({response,json:{...view,presetStatus:{...view.presetStatus,available:false}}})
  },{times:1})
  await open(page)
  await expect(current(page)).toContainText('pinned revision or order scope is unavailable')
  await expect(dialog(page).getByRole('combobox',{name:'Saved preset'})).toHaveValue('')
  expect(f.story.view(f.peer).configuration?.preset).toEqual(f.binding)
  await page.setViewportSize({width:390,height:844})
  await shot(page,'10-unavailable-mobile-en','Current session binding')
  await closePreset(page)
  await page.setViewportSize({width:1440,height:900})

  const profile={...defaults(randomUUID()),base:'https://quick-preview.example.invalid/v1',
    name:'Review-only fixture',auth:'keyless' as const,model:'fixture-preview'}
  f.profiles.save(profile);f.profiles.select(profile.id)
  await page.reload()
  await choose(page,mainTitle)
  await page.getByRole('navigation',{name:'Tavern tools'}).getByRole('button',{name:'Connected',exact:true}).click()
  await button(page,'Disconnect').click()
  await page.getByText('Optional limits',{exact:true}).click()
  await page.getByLabel('Use per-message review for diagnostics').check()
  await button(page,'Back to chat').click()
  await composer(page).fill('Only review this synthetic text.')
  await button(page,'Review prompt').click()
  await expect(page.getByRole('dialog')).toContainText('Waiting for authorization')
  await expect(page.locator('.tavernToolStrip button[aria-label="Search library"]')).toBeDisabled()
  await expect(trigger(page)).toBeDisabled()
  await button(page,'Close').click()
  await expect(trigger(page)).toBeEnabled()
  expect(f.calls).toEqual([])
  expect(f.engine.list().find(item=>item.id===f.preset.preset)?.revision).toBe(latest.base.revision)

  await openWorkspaceNavigation(page)
  await button(page,'API Connections').click()
  await button(page,'Language').click()
  await page.getByLabel('Interface language',{exact:true}).selectOption('pt-BR')
  await button(page,'Taverna').click()
  await open(page)
  await expect(dialog(page).getByRole('combobox',{name:'Revisão salva'})).toHaveValue(f.preset.id)
  await shot(page,'07-historical-desktop-pt')
  await page.keyboard.press('Escape')
  await expect(trigger(page)).toBeFocused()
  await page.setViewportSize({width:390,height:844})
  await trigger(page).focus()
  await page.keyboard.press('Enter')
  await more(page).click()
  await expect(dialog(page).getByRole('combobox',{name:'Preset salvo'})).toBeFocused()
  await expect(dialog(page).getByText('Revisão histórica · Somente leitura.',{exact:false})).toBeVisible()
  await shot(page,'08-historical-mobile-pt','Módulos')
  await dialog(page).getByRole('combobox',{name:'Revisão salva'}).selectOption(latest.base.revision)
  await dialog(page).getByRole('searchbox',{name:'Buscar módulos'}).fill('Copper light')
  await dialog(page).getByRole('checkbox',{name:'Ativar módulo · Copper light'}).check()
  await expect(button(page,'Salvar revisão')).toBeEnabled()
  await shot(page,'09-dirty-mobile-pt','Salvar revisão')
  await button(page,'Restaurar módulos salvos').click()
  await page.keyboard.press('Escape')
  await expect(trigger(page)).toBeFocused()
  expect(f.writes.map(({path})=>path)).toEqual(['/api/engine/bind','/api/engine/bind'])
  expect(f.outside).toEqual([])
})
