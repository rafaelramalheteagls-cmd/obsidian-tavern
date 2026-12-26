import {expect,test as base,type Page} from '@playwright/test'
import {mkdtempSync,rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {randomUUID} from 'node:crypto'
import {SqliteRepository} from '../../packages/database/src/index.ts'
import {Narrative} from '../../apps/server/src/index.ts'
import {ChronicleService} from '../../apps/server/src/chronicles.ts'
import {CharacterLibraryService} from '../../apps/server/src/characters.ts'
import {PersonaService} from '../../apps/server/src/personas.ts'
import {EngineManager} from '../../apps/server/src/engine.ts'
import {openLocal} from '../../apps/server/src/http.ts'
import {restrictNetwork} from '../network.ts'
import {openWorkspaceNavigation,openSettingsPart} from './navigation.ts'
import {nodeRegexSandbox} from '../../apps/server/src/regex-sandbox.ts'

function seed(repo:SqliteRepository){
  const cards=new CharacterLibraryService(repo,()=>false)
  const people=new PersonaService(repo,()=>false)
  const engine=new EngineManager(repo,Date.now,nodeRegexSandbox)
  const story=new Narrative(repo,Date.now)
  const chronicles=new ChronicleService(story,()=>false,()=>false)
  const collection=cards.collection({name:'Faróis do Sul'})
  const fields={name:'Íris Vale',kind:'character',description:'Harbor watch',avatar:null,cover:null,
    personality:'',scenario:'',firstMessage:'GREETING_CANARY',alternateGreetings:[],exampleDialogue:'',
    systemPrompt:'PROMPT_CANARY',postHistoryInstructions:'',creatorNotes:'',privateNotes:'PRIVATE_CANARY',
    creator:'',characterVersion:'',lorebook:null,extensions:{}}
  const first=cards.save({fields,tags:['Cais'],collections:[]})
  const second=cards.save({fields,tags:['Guia'],collections:[collection.id]})
  const card=cards.save({id:second.character.id,expectedRevision:second.revision.id,
    fields:{...fields,description:'Eastern guide'},tags:['Guia'],collections:[collection.id]})
  const rtl=cards.save({fields:{...fields,name:'ميناء القمر '+('العربية'.repeat(11))},tags:['Lua'],collections:[]})
  const persona=people.save({fields:{name:'Íris Vale',description:'Rain courier',avatar:null,background:'',
    appearance:'',personality:'',privateNotes:'PRIVATE_CANARY'},tags:['Viajante']})
  const preset=engine.create({name:'Tidal charts'})
  engine.create({name:'Tidal charts'})
  const saved=engine.save({base:preset.base,draft:preset.draft})
  const campaign=(description:string)=>chronicles.campaign({title:'Maré alta',description,cover:null,
    character:null,defaultCharacterRevision:null,defaultPersonaRevision:null}).id
  const west=campaign('Western route'),east=campaign('Eastern route'),past=campaign('Old ferry')
  const session=(campaign:string,key:string)=>chronicles.create('mock',{title:'Moonrise',key,campaign,
    provider:null,opening:{kind:'empty'}}).branch
  const current=session(west,'west'),peer=session(east,'east'),archived=session(past,'past')
  chronicles.archive({id:past,archived:true})
  for(let n=0;n<5;n++){
    const id=story.execute('mock',{op:'begin',guard:story.view(current).guard,key:'turn-'+n,mode:'normal',text:'Where is the ferry?'})
    story.finish('mock',id,'A lantern marks the landing. '.repeat(25),'stop')
    story.execute('mock',{op:'accept',attempt:id,key:'publish-'+n})
  }
  const guard=story.view(peer).guard
  const fork=story.execute('mock',{op:'fork',key:'fork',target:guard.head,guard})
  return {fields,first,card,rtl,persona,saved,cards,people,engine,chronicles,story,west,east,current,peer,archived,fork}
}
type Fixture=ReturnType<typeof seed>&{repo:SqliteRepository;reads:string[];writes:string[]}
const test=base.extend<{f:Fixture}>({
  f:async({page,context},use)=>{
    page.setDefaultTimeout(7000)
    const root=mkdtempSync(join(tmpdir(),'tavern-search-'))
    const repo=new SqliteRepository(join(root,'offline.sqlite'),undefined,true)
    const fixture=seed(repo)
    const host=await openLocal(repo,undefined,true,root)
    const outside:string[]=[],reads:string[]=[],writes:string[]=[]
    try{
      await context.route('**/*',route=>{
        const url=new URL(route.request().url())
        if(url.origin!==host.origin){outside.push(url.origin);return route.abort()}
        return route.continue()
      })
      await context.routeWebSocket('**/*',socket=>socket.close())
      page.on('request',request=>{
        const url=new URL(request.url())
        if(url.pathname.startsWith('/api/')&&!url.pathname.startsWith('/api/drafts'))(request.method()==='GET'?reads:writes).push(url.pathname)
      })
      await page.addInitScript(branch=>localStorage.setItem('branch',branch),fixture.current)
      await page.goto(host.link)
      await expect(page.locator('.feed .messageBody')).toHaveCount(10)
      reads.length=0
      writes.length=0
      await use({...fixture,repo,reads,writes})
      expect(outside).toEqual([])
      expect(writes.filter(path=>/generate|live|bind|candidate|action|default|play|discovery/.test(path))).toEqual([])
    }finally{
      await host.close()
      rmSync(root,{recursive:true,force:true})
    }
  }
})
test.beforeAll(()=>restrictNetwork())
test.use({viewport:{width:1440,height:900},deviceScaleFactor:1})
test.setTimeout(45000)
const dialog=(page:Page)=>page.getByRole('dialog')
const input=(page:Page)=>dialog(page).locator('input')
const rows=(page:Page)=>dialog(page).locator('.finderRow')
const button=(page:Page,name:string)=>page.getByRole('button',{name,exact:true})
const category=(page:Page)=>dialog(page).locator('select').first()
const status=(page:Page)=>dialog(page).getByRole('status')
const trigger=(page:Page)=>page.getByRole('button',{name:/^(Search library|Buscar na biblioteca)$/})
const composer=(page:Page)=>page.locator('.composer textarea')
async function open(page:Page){
  if(!await trigger(page).isVisible())await openWorkspaceNavigation(page)
  // Choosing a result moves the focus to the title in the next frame. A key pressed before that would go to the title.
  await page.evaluate(()=>new Promise<void>(done=>requestAnimationFrame(()=>requestAnimationFrame(()=>done()))))
  await trigger(page).press('Enter')
  await expect(input(page)).toBeFocused()
}
async function ready(page:Page){
  await open(page)
  await expect(status(page)).toHaveText(/^(Results|Resultados) · \d+$/)
}
async function choose(page:Page,kind:string,id:string){
  await category(page).selectOption(kind)
  await dialog(page).getByTitle(id,{exact:true}).click()
}
async function shot(page:Page,name:string){
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth&&!location.hash.includes('pair='))).toBe(true)
  expect(await page.locator('.finderBody,.finderResults,.finderRow').evaluateAll(nodes=>
    nodes.every(node=>node.scrollWidth<=node.clientWidth+1))).toBe(true)
  await expect(page.locator('body')).not.toContainText('PRIVATE_CANARY')
  await page.screenshot({path:'test-results/obs-008/'+name+'.png',animations:'disabled'})
}

test('finds exact duplicate heads, protects dirty editors and opens saved presets without binding',async({page,f})=>{
  const before=f.repo.read()
  await composer(page).fill('Unsent on the west quay')
  await ready(page)
  await input(page).fill('IRIS  vale')
  await expect(rows(page)).toHaveCount(3)
  await shot(page,'01-duplicates-desktop-en')
  await input(page).fill('farois guia')
  await expect(rows(page)).toHaveCount(1)
  await expect(rows(page)).toContainText('Revision 2')
  await choose(page,'character',f.card.character.id)
  await expect(page.locator('.characterHeading')).toContainText('Revision 2')
  const name=page.getByLabel('Name',{exact:true})
  await expect(name).toHaveValue('Íris Vale')
  await shot(page,'02-editor-desktop-en')
  await name.fill('Unsaved east')
  await ready(page)
  page.once('dialog',d=>d.dismiss())
  await choose(page,'character',f.first.character.id)
  await expect(status(page)).toContainText('Results')
  await page.keyboard.press('Escape')
  await expect(name).toHaveValue('Unsaved east')
  await ready(page)
  page.once('dialog',d=>d.accept())
  await choose(page,'character',f.first.character.id)
  await expect(page.locator('.characterHeading')).toContainText('Revision 1')
  await ready(page)
  await choose(page,'persona',f.persona.persona.id)
  await expect(page.locator('.personaEditor')).toBeVisible()
  await expect(name).toHaveValue('Íris Vale')
  await ready(page)
  await choose(page,'preset',f.saved.base.preset)
  await expect(page.getByLabel('Selected revision',{exact:true})).toHaveValue(f.saved.base.revision)
  await shot(page,'03-preset-desktop-en')
  await ready(page)
  await choose(page,'campaign',f.east)
  await expect(page.locator('.campaignDescription')).toHaveText('Eastern route')
  await page.goBack()
  await expect(page.locator('header h1')).toContainText('Preset editor')
  await button(page,'Tavern').click()
  await expect(composer(page)).toHaveValue('Unsent on the west quay')
  expect(f.repo.read().sessions).toEqual(before.sessions)
  expect(f.people.list().defaultId).toBeNull()
  expect(f.writes).toEqual([])
})

test('only explicit resume updates recents and never leaks an unsent draft into another branch',async({page,f})=>{
  const selected=()=>page.evaluate(()=>localStorage.getItem('branch'))
  const before=f.repo.read()
  await composer(page).fill('Only on this branch')
  const scroll=await page.locator('.feed').evaluate(el=>{el.scrollTop=83;return el.scrollTop})
  await ready(page)
  await input(page).fill('moonrise')
  await category(page).selectOption('branch')
  await expect(rows(page)).toHaveCount(3)
  await shot(page,'04-branches-desktop-en')
  await page.keyboard.press('Escape')
  await expect(trigger(page)).toBeFocused()
  await expect(composer(page)).toHaveValue('Only on this branch')
  expect(await page.locator('.feed').evaluate(el=>el.scrollTop)).toBe(scroll)
  await ready(page)
  expect(await selected()).toBe(f.current)
  expect(f.writes).toEqual([])
  // Nothing is lost by leaving, so nothing is asked.
  let asked=0
  page.on('dialog',d=>{asked++;void d.dismiss()})
  await choose(page,'branch',f.fork)
  await expect.poll(selected).toBe(f.fork)
  await expect(composer(page)).toHaveValue('')
  await ready(page)
  await choose(page,'branch',f.current)
  await expect.poll(selected).toBe(f.current)
  await expect(composer(page)).toHaveValue('Only on this branch')
  await ready(page)
  await choose(page,'branch',f.fork)
  await expect.poll(selected).toBe(f.fork)
  await expect(composer(page)).toHaveValue('')
  expect(asked).toBe(0)
  await ready(page)
  await choose(page,'session',f.peer)
  await expect.poll(selected).toBe(f.peer)
  expect(f.repo.read().sessions[f.peer]!.lastOpened).toBeGreaterThan(before.sessions[f.peer]!.lastOpened)
  await ready(page)
  await dialog(page).getByLabel('Availability').selectOption('archived')
  await choose(page,'session',f.archived)
  await expect.poll(selected).toBe(f.archived)
  await expect(composer(page)).toBeDisabled()
  const after=f.repo.read()
  expect(after.sessions[f.archived]).toEqual(before.sessions[f.archived])
  expect(after.branches).toEqual(before.branches)
  expect(after.sessionConfigurations).toEqual(before.sessionConfigurations)
  expect(f.writes).toEqual(Array(5).fill('/api/sessions/resume'))
})

test('isolates failed and stale reads, retries one source and refuses an outdated editor',async({page,f})=>{
  await page.route('**/api/personas',r=>r.abort(),{times:1})
  await open(page)
  await expect(dialog(page).getByRole('alert')).toContainText('Personas')
  await expect(status(page)).not.toContainText('Loading')
  await expect(status(page)).toContainText('Partial results')
  await input(page).fill('iris')
  await expect(rows(page)).toHaveCount(2)
  await shot(page,'05-partial-desktop-en')
  const reads=f.reads.length
  await button(page,'Retry').click()
  await expect(rows(page)).toHaveCount(3)
  expect(f.reads.slice(reads)).toEqual(['/api/personas'])
  for(const q of ['PROMPT_CANARY','PRIVATE_CANARY','GREETING_CANARY','marks the landing']){
    await input(page).fill(q)
    await expect(rows(page)).toHaveCount(0)
  }
  expect(f.reads).toHaveLength(reads+1)
  await shot(page,'06-empty-desktop-en')
  await input(page).fill('iris')
  const {character,revision}=f.first
  f.cards.save({id:character.id,expectedRevision:revision.id,fields:{...f.fields,name:'New keeper'},tags:[],collections:[]})
  await choose(page,'character',character.id)
  await expect(dialog(page).getByRole('alert')).toContainText('Could not open')
  await expect(page.locator('.characterEditor')).toHaveCount(0)
  await button(page,'Refresh library').click()
  await expect(rows(page)).toHaveCount(1)
  await expect(status(page)).toHaveText('Results · 1')
  for(const reopen of [false,true]){
    let release!:()=>void
    const hold=new Promise<void>(resolve=>{release=resolve})
    const path='**/api/characters'
    const started=page.waitForRequest(path)
    await page.route(path,async route=>{
      await hold
      await route.fulfill({json:{characters:[],collections:[]}})
    },{times:1})
    await button(page,'Refresh library').click()
    await started
    await expect(status(page)).toContainText('Loading')
    if(reopen){
      await page.keyboard.press('Escape')
      await ready(page)
      await expect(input(page)).toHaveValue('')
      await category(page).selectOption('character')
    }else await button(page,'Refresh library').click()
    await input(page).fill('new keeper')
    await expect(rows(page)).toHaveCount(1)
    const late=page.waitForResponse(path)
    release()
    await (await late).finished()
    await expect(rows(page)).toContainText('New keeper')
    await expect(status(page)).toHaveText('Results · 1')
  }
  expect(f.writes).toEqual([])
})

test('paginates hundreds of saved records with bounded DOM, keyboard focus, RTL and Portuguese mobile layouts',async({page,f})=>{
  f.repo.writeLibrary(state=>{
    for(let index=0;index<240;index++){
      const id=randomUUID(),revision=randomUUID()
      state.characters[id]={id,revision,created:1,favorite:false,archived:false,collections:[],tags:['Vigias']}
      state.characterRevisions[revision]={id:revision,character:id,number:1,prior:null,created:1,
        fields:{...f.card.revision.fields,name:'Guarda '+String(index).padStart(3,'0')}}
    }
  })
  f.repo.writePersonas(state=>{
    for(let index=0;index<120;index++){
      const id=randomUUID(),revision=randomUUID()
      state.personas[id]={id,revision,created:1,archived:false,tags:['Vigias']}
      state.personaRevisions[revision]={id:revision,persona:id,number:1,prior:null,created:1,
        fields:{...f.persona.revision.fields,name:'Navegante '+index}}
    }
  })
  const begin=Date.now()
  await ready(page)
  const loaded=Date.now()
  await input(page).fill('VIGIAS')
  await expect(status(page)).toHaveText('Results · 360')
  await expect(rows(page)).toHaveCount(24)
  console.log('Synthetic library open and query including automation (ms)',loaded-begin,Date.now()-loaded)
  await shot(page,'07-large-desktop-en')
  await button(page,'Next page').press('Enter')
  await expect(rows(page).first()).toContainText('Guarda 024')
  await button(page,'Previous page').click()
  await expect(rows(page).first()).toContainText('Guarda 000')
  await page.setViewportSize({width:390,height:844})
  await category(page).selectOption('persona')
  await expect(status(page)).toHaveText('Results · 120')
  await shot(page,'08-large-mobile-en')
  await page.keyboard.press('Escape')
  await expect(trigger(page)).toBeFocused()
  expect(f.writes).toEqual([])
  expect(f.reads.filter(read=>['/api/engine','/api/chronicles','/api/personas','/api/characters'].includes(read))).toHaveLength(4)
  expect(f.reads.some(read=>read.startsWith('/api/chats/'))).toBe(false)
  await openWorkspaceNavigation(page)
  await button(page,'API Connections').click()
  await openSettingsPart(page,'Language')
  await page.getByLabel('Interface language',{exact:true}).selectOption('pt-BR')
  await button(page,'Taverna').click()
  await ready(page)
  await input(page).fill('ميناء')
  await expect(rows(page)).toHaveCount(1)
  await expect(rows(page)).toContainText(f.rtl.character.name)
  await shot(page,'09-rtl-mobile-pt')
  await input(page).fill('iris')
  await category(page).selectOption('character')
  await expect(rows(page)).toHaveCount(2)
  await shot(page,'10-filter-mobile-pt')
  await page.setViewportSize({width:1440,height:900})
  await shot(page,'11-filter-desktop-pt')
  await page.setViewportSize({width:390,height:844})
  await choose(page,'character',f.card.character.id)
  await expect(page.locator('.characterHeading')).toContainText('Revisão 2')
  await shot(page,'12-editor-mobile-pt')
  await ready(page)
  await page.keyboard.press('Escape')
  await expect(trigger(page)).toBeFocused()
  await expect(page.locator('.workspaceNav')).toBeVisible()
})
