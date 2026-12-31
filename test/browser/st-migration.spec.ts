import { expect, test, type Page } from '@playwright/test'
import { mkdirSync,mkdtempSync,writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { openLocal } from '../../apps/server/src/http.ts'
import { SqliteRepository } from '../../packages/database/src/index.ts'
import { restrictNetwork } from '../network.ts'
import {PersonaService} from '../../apps/server/src/personas.ts'
import {openWorkspaceNavigation} from './navigation.ts'
import {v2Fixture} from '../fixtures/card-fixtures.ts'

let repo:SqliteRepository
let host:Awaited<ReturnType<typeof openLocal>>
const shots='test-results/st-migration/'
const jsonl=(...lines:unknown[])=>lines.map(line=>JSON.stringify(line)).join('\n')

/** A synthetic SillyTavern data folder: one card, one world, two chats for it, one orphan chat and one broken chat. */
function folder(){
  const root=join(mkdtempSync(join(tmpdir(),'tavern-st-')),'default-user')
  for(const dir of ['characters','worlds','chats/Lantern Keeper','chats/Nobody Here','chats/Broken','thumbnails'])mkdirSync(join(root,dir),{recursive:true})
  writeFileSync(join(root,'characters/Lantern Keeper.json'),JSON.stringify({spec:'chara_card_v2',spec_version:'2.0',data:{
    name:'Lantern Keeper',description:'Keeps the lamps at the river crossing.',personality:'',scenario:'',first_mes:'Welcome.',
    mes_example:'',creator_notes:'',system_prompt:'',post_history_instructions:'',alternate_greetings:[],tags:[],creator:'',
    character_version:'',extensions:{}}}))
  writeFileSync(join(root,'worlds/Crossing.json'),JSON.stringify({entries:{0:{uid:0,key:['ferry'],keysecondary:[],comment:'Ferry',
    content:'The ferry runs at dusk.',constant:false,selective:true,order:100,position:0,disable:false}}}))
  const chat=(text:string)=>jsonl({user_name:'Traveler',character_name:'Lantern Keeper',create_date:'2026-12-18@01h05m22s'},
    {name:'Lantern Keeper',is_user:false,mes:'Welcome to the crossing.'},{name:'Traveler',is_user:true,mes:text},
    {name:'Lantern Keeper',is_user:false,mes:'At dusk.',swipe_id:0,swipes:['At dusk.','When the bell rings.']})
  writeFileSync(join(root,'chats/Lantern Keeper/2026-12-18@01h05m22s.jsonl'),chat('When does the ferry leave?'))
  writeFileSync(join(root,'chats/Lantern Keeper/2026-12-19@09h00m00s.jsonl'),chat('Is it late?'))
  writeFileSync(join(root,'chats/Nobody Here/2026-12-20@10h00m00s.jsonl'),chat('Hello?'))
  writeFileSync(join(root,'chats/Broken/2026-12-21@10h00m00s.jsonl'),'not json')
  writeFileSync(join(root,'chats/Broken/2026-12-22@10h00m00s.jsonl'),jsonl({user_name:'Traveler'},{name:'Lantern Keeper',mes:''}))
  writeFileSync(join(root,'chats/Lantern Keeper/2026-12-23@10h00m00s.jsonl'),jsonl({user_name:'Traveler'},{name:'Lantern Keeper',mes:'z'.repeat(40000)}))
  writeFileSync(join(root,'thumbnails/ignored.png'),'x')
  writeFileSync(join(root,'settings.json'),'{}')
  return root
}

test.beforeAll(()=>restrictNetwork())
test.beforeEach(async({context,page})=>{
  const root=mkdtempSync(join(tmpdir(),'tavern-ui-'))
  repo=new SqliteRepository(join(root,'ui.sqlite'),undefined,true)
  host=await openLocal(repo,undefined,true,root)
  await context.route('**/*',route=>new URL(route.request().url()).origin===host.origin?route.continue():route.abort())
  await context.routeWebSocket('**/*',ws=>ws.close())
  await page.goto(host.link)
})
test.afterEach(async()=>{await host.close()})

const backup={personas:{'fern.png':'Fern','rain.png':'Rain'},default_persona:'rain.png',
  persona_descriptions:{'fern.png':{description:'A ranger.',connections:[{type:'character',id:'Fox.png'}]},
    'rain.png':{description:'A mage.',position:9}}}
const pixel=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=','base64')

for(const pt of [false,true])test('imports presets with their regex rules and says what stays off '+(pt?'PT-BR':'EN'),async({page})=>{
  if(pt)await usePortuguese(page)
  await open(page,pt)
  const root=join(mkdtempSync(join(tmpdir(),'tavern-st-')),'default-user')
  mkdirSync(join(root,'OpenAI Settings'),{recursive:true})
  const rule={id:'a',scriptName:'Hide',findRegex:'/x/g',replaceString:'',trimStrings:[],placement:[2],disabled:false,markdownOnly:true,promptOnly:false,substituteRegex:0}
  writeFileSync(join(root,'settings.json'),JSON.stringify({api_server:'PRIVATE-SERVER',extension_settings:{regex:[rule]}}))
  writeFileSync(join(root,'OpenAI Settings/Harbor.json'),JSON.stringify({temperature:1,prompts:[
    {identifier:'main',name:'Main',content:'Write.'},{identifier:'dice',name:'Dice',content:'{{random::a::b}}'}],
    prompt_order:[{character_id:100001,order:[{identifier:'main',enabled:true},{identifier:'dice',enabled:true}]}],
    extensions:{regex_scripts:[{...rule,promptOnly:true}]}}))
  const panel=page.getByRole('region',{name:pt?'Importar do SillyTavern':'Import from SillyTavern'})
  const submit=panel.getByRole('button',{name:pt?'Importar 1 arquivos':'Import 1 files'})
  await panel.locator('input[type=file]').setInputFiles(root)
  const sent=page.waitForRequest(req=>req.url().endsWith('/engine/import/sillytavern'))
  await submit.click()
  expect((await sent).postData()).not.toContain('PRIVATE-SERVER')
  await expect(panel.locator('.stLog li')).toContainText(pt?'2 regras de regex · 1 prompt desligado (Dice), com macros ainda não suportadas: random':
    '2 regex rules · 1 prompt switched off (Dice), using macros not supported yet: random')
  await panel.screenshot({path:shots+(pt?'presets-pt':'presets-en')+'.png'})
  await expect(submit).toBeEnabled()
  await submit.click()
  await expect(panel.locator('.stLog li')).toContainText(pt?'Já está na biblioteca':'Already in the library')
  expect(Object.values(repo.readPresets().presets).map(preset=>preset.name)).toEqual(['Harbor'])
})

test('selects one persona and a matching image from an official backup',async({page})=>{
  await openWorkspaceNavigation(page)
  await page.getByRole('link',{name:'Personas',exact:true}).click()
  await page.getByText('Import a SillyTavern persona').click()
  await page.getByLabel('Backup and avatars').setInputFiles([
    {name:'personas_20261218.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(backup))},
    {name:'fern.png',mimeType:'image/png',buffer:pixel}])
  await page.getByRole('button',{name:'Import persona',exact:true}).click()
  await expect(page.locator('.personaCard img')).toBeVisible()
  await expect(page.locator('.personaCard')).toHaveCount(1)
  await expect(page.locator('.personaCard')).toContainText('A ranger.')
  await page.getByRole('button',{name:'Import persona',exact:true}).click()
  await expect(page.getByText(/Fern · Already imported/)).toBeVisible()
  expect(Object.keys(repo.readPersonas().personas)).toHaveLength(1)
})

async function usePortuguese(page:Page){
    await openWorkspaceNavigation(page)
    await page.getByRole('button',{name:'API Connections',exact:true}).click()
    await page.getByRole('button',{name:'Language',exact:true}).click()
    await page.getByLabel('Interface language',{exact:true}).selectOption('pt-BR')
    await page.getByRole('button',{name:'Taverna',exact:true}).click()
}

for(const pt of [false,true])test('recovers a failed avatar upload without duplicating the persona '+(pt?'PT-BR':'EN'),async({page})=>{
  if(pt)await usePortuguese(page)
  await openWorkspaceNavigation(page)
  await page.getByRole('link',{name:'Personas',exact:true}).click()
  const panel=page.locator('details').filter({hasText:'SillyTavern'})
  await panel.locator('summary').click()
  const file={name:'personas_20261218.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(backup))}
  const image={name:'fern.png',mimeType:'image/png',buffer:pixel}
  await panel.locator('input[type=file]').setInputFiles([file,image])
  const submit=panel.getByRole('button',{name:pt?'Importar persona':'Import persona'})
  await page.route('**/api/character-assets',route=>route.abort(),{times:1})
  await submit.click()
  await expect(panel.getByRole('status')).toContainText(pt?'Falha ao enviar o avatar':'Avatar upload failed')
  await submit.click()
  await expect(panel.getByRole('status')).toContainText(pt?'Avatar ausente adicionado':'Missing avatar added')
  await expect(page.locator('.personaCard img')).toBeVisible()
  await expect(page.locator('.personaCard')).toHaveCount(1)
  await panel.screenshot({path:shots+(pt?'retry-pt':'retry-en')+'.png'})
  const tooLong={...backup,persona_descriptions:{'fern.png':{description:'x'.repeat(32_769)}}}
  await panel.locator('input[type=file]').setInputFiles([{...file,buffer:Buffer.from(JSON.stringify(tooLong))},image])
  await submit.click()
  await expect(panel.getByRole('status')).toContainText(pt?'Nenhum texto foi cortado':'Nothing was truncated')
  expect(Object.keys(repo.readPersonas().personaRevisions)).toHaveLength(2)
})

for(const pt of [false,true])test('omits unresolved persona selection and preserves local defaults '+(pt?'PT-BR':'EN'),async({page})=>{
  if(pt)await usePortuguese(page)
  await open(page,pt)
  const local=new PersonaService(repo,()=>true).importSillyTavern({
    key:'local.png',name:'Local',defaultPersona:true,descriptor:'{}',avatar:null})
  const root=join(mkdtempSync(join(tmpdir(),'tavern-st-')),'default-user')
  mkdirSync(join(root,'chats/Fox'),{recursive:true})
  writeFileSync(join(root,'settings.json'),JSON.stringify({power_user:{personas:backup.personas,
    persona_descriptions:{'fern.png':backup.persona_descriptions['fern.png'],'rain.png':backup.persona_descriptions['fern.png']}}}))
  writeFileSync(join(root,'chats/Fox/ambiguous.jsonl'),jsonl({chat_metadata:{persona:'gone.png'}},{mes:'Hello'}))
  const panel=page.getByRole('region',{name:pt?'Importar do SillyTavern':'Import from SillyTavern'})
  await panel.locator('input[type=file]').setInputFiles(root)
  const sent=page.waitForRequest(req=>req.url().endsWith('/sessions/import/sillytavern'))
  await panel.getByRole('button',{name:pt?'Importar 2 arquivos':'Import 2 files'}).click()
  expect((await sent).postDataJSON()).not.toHaveProperty('personaRevision')
  await expect(panel.getByText(pt?/Trava de persona indisponível.*Várias personas vinculadas/:/Chat persona lock unavailable.*Multiple persona links/)).toBeVisible()
  const state=repo.read()
  const chat=Object.values(state.sessions).find(session=>session.title.endsWith('ambiguous'))!
  expect(state.sessionConfigurations[chat.configuration]!.persona).toEqual({revision:local.revision,source:'global'})
  await panel.locator('.stLog').screenshot({path:shots+(pt?'ambiguous-pt':'ambiguous-en')+'.png'})
})

test('migrates settings locally, prioritizes a chat lock and reuses personas and sessions',async({page})=>{
  const root=join(mkdtempSync(join(tmpdir(),'tavern-st-')),'default-user')
  for(const dir of ['User Avatars','chats/Fox','characters'])mkdirSync(join(root,dir),{recursive:true})
  writeFileSync(join(root,'characters/Fox.json'),JSON.stringify(v2Fixture('Fox')))
  writeFileSync(join(root,'settings.json'),JSON.stringify({power_user:backup,unrelated:'LOCAL-PREFERENCE'}))
  mkdirSync(join(root,'extensions/example'),{recursive:true})
  writeFileSync(join(root,'extensions/example/settings.json'),'not a persona file')
  writeFileSync(join(root,'User Avatars/fern.png'),pixel)
  for(const [name,chat_metadata] of [['locked',{persona:'rain.png'}],['connected',{}]]){
    writeFileSync(join(root,'chats/Fox/'+name+'.jsonl'),jsonl({chat_metadata},{mes:'Hello'}))
  }
  const requests:string[]=[]
  page.on('request',req=>{if(req.url().endsWith('/personas/import/sillytavern'))requests.push(req.postData()!)})
  await open(page)
  const panel=page.getByRole('region',{name:'Import from SillyTavern'})
  await panel.locator('input[type=file]').setInputFiles(root)
  const initial=repo.read().sessions
  expect(Object.keys(initial)).toHaveLength(1)
  for(const count of [4,0]){
    await panel.getByRole('button',{name:'Import 4 files'}).click()
    await expect(panel.getByRole('status')).toContainText('✓ '+count+' imported')
    await expect(panel.getByRole('status')).toContainText('4/4')
    await expect(panel.getByText(/Rain · .*Avatar missing/)).toBeVisible()
  }
  expect(requests).toHaveLength(4)
  expect(requests.join('')).not.toContain('LOCAL-PREFERENCE')
  const people=repo.readPersonas(),state=repo.read()
  expect(Object.keys(people.personas)).toHaveLength(2)
  expect(state.sessions).toMatchObject(initial)
  const imported=Object.values(state.sessions).filter(session=>!initial[session.id])
  expect(imported).toHaveLength(2)
  const fox=Object.values(repo.readLibrary().characters).find(card=>!card.archived)!
  const fern=Object.values(people.personas).find(p=>people.personaRevisions[p.revision]?.fields.name==='Fern')!
  expect(fern.connectedCharacters).toEqual([fox.id])
  for(const session of imported){
    const pinned=state.sessionConfigurations[session.configuration]!.persona!
    expect(people.personaRevisions[pinned.revision]!.fields.name).toBe(session.title.endsWith('locked')?'Rain':'Fern')
  }
})

async function open(page:Page,pt=false){
  await openWorkspaceNavigation(page)
  await page.getByRole('link',{name:pt?'Personagens':'Characters',exact:true}).click()
  await page.getByRole('button',{name:pt?'Importar do SillyTavern':'Import from SillyTavern'}).click()
}

test('imports a SillyTavern folder, links chats by name and reports failures',async({page})=>{
  await page.setViewportSize({width:1280,height:900})
  await open(page)
  const panel=page.getByRole('region',{name:'Import from SillyTavern'})
  await panel.screenshot({path:shots+'01-empty-desktop-en.png'})
  await panel.locator('input[type=file]').setInputFiles(folder())
  await expect(panel.getByText('8 files recognized')).toBeVisible()
  await panel.screenshot({path:shots+'02-found-desktop-en.png'})
  await panel.getByRole('button',{name:'Import 8 files'}).click()
  await expect(panel.getByRole('status')).toContainText('8/8')
  await expect(panel.getByRole('status')).toContainText('✓ 6 imported')
  await expect(panel.getByRole('status')).toContainText('1 without character')
  await expect(panel.getByRole('status')).toContainText('✗ 1 failed')
  // Failures are shown first, with a readable reason.
  await expect(panel.getByRole('button',{name:'Failed (1)'})).toHaveAttribute('aria-pressed','true')
  await expect(panel.getByText('Not a valid SillyTavern chat file.')).toBeVisible()
  // An empty chat is skipped, not failed; an over-long message is shortened with a warning.
  await panel.getByRole('button',{name:'All',exact:true}).click()
  await expect(panel.getByText('Empty chat: nothing to import')).toBeVisible()
  await expect(panel.getByText(/very long messages shortened/)).toBeVisible()
  await panel.getByRole('button',{name:'Failed (1)'}).click()
  await panel.screenshot({path:shots+'03-failed-filter-desktop-en.png'})
  await panel.getByRole('button',{name:'All',exact:true}).click()
  await expect(panel.locator('.stLog li')).toHaveCount(8)
  await panel.screenshot({path:shots+'04-all-desktop-en.png'})
  // Importing again duplicates nothing.
  await panel.getByRole('button',{name:'Import 8 files'}).click()
  await expect(panel.getByRole('status')).toContainText('8/8')
  await expect(panel.getByRole('status')).toContainText('✓ 0 imported')
  await expect(panel.getByRole('status')).toContainText('7 already present')
  await expect(panel.getByText(/^Linked to character/)).toHaveCount(0)
})

test('chats imported later link to a character that is already in the library',async({page})=>{
  // Folder choosers are a desktop feature; the narrow layout is checked after the import.
  await page.setViewportSize({width:1280,height:900})
  await open(page)
  const panel=page.getByRole('region',{name:'Import from SillyTavern'})
  const input=panel.locator('input[type=file]'),root=folder()
  await input.setInputFiles(root)
  // First only the character, then only the chats: they must still link by name.
  await panel.locator('.stKind').nth(1).click()
  await panel.locator('.stKind').nth(2).click()
  await panel.getByRole('button',{name:'Import 1 files'}).click()
  await expect(panel.getByRole('status')).toContainText('✓ 1 imported')
  await panel.getByRole('button',{name:'Back'}).click()
  await page.getByRole('button',{name:'Import from SillyTavern'}).click()
  await panel.locator('input[type=file]').setInputFiles(root)
  await panel.locator('.stKind').nth(0).click()
  await panel.locator('.stKind').nth(1).click()
  await panel.getByRole('button',{name:'Import 6 files'}).click()
  await expect(panel.getByRole('status')).toContainText('6/6')
  await expect(panel.getByRole('status')).toContainText('✓ 4 imported')
  await expect(panel.getByRole('status')).toContainText('1 without character')
  await panel.getByRole('button',{name:'All',exact:true}).click()
  await expect(panel.getByText(/^Linked to character|^Already imported/)).toHaveCount(0)
  await page.setViewportSize({width:390,height:844})
  await page.screenshot({path:shots+'05-linked-mobile-en.png',fullPage:true})
})

test('links a chat in a numbered folder by the character name in its messages, and only then',async({page})=>{
  await page.setViewportSize({width:1280,height:900})
  const root=join(mkdtempSync(join(tmpdir(),'tavern-st-')),'default-user')
  for(const dir of ['characters','chats/Fox1','chats/Nobody1','chats/Stranger'])mkdirSync(join(root,dir),{recursive:true})
  writeFileSync(join(root,'characters/Fox.json'),JSON.stringify(v2Fixture('Fox')))
  const chat=(speaker:string)=>jsonl({user_name:'Traveler',character_name:'unused'},
    {name:'Traveler',is_user:true,mes:'Hello?'},{name:speaker,is_user:false,mes:'Evening.'})
  writeFileSync(join(root,'chats/Fox1/2026-12-18@01h05m22s.jsonl'),chat('Fox'))
  writeFileSync(join(root,'chats/Nobody1/2026-12-18@01h05m22s.jsonl'),chat('Nobody'))
  writeFileSync(join(root,'chats/Stranger/2026-12-18@01h05m22s.jsonl'),chat('Fox'))
  await open(page)
  const panel=page.getByRole('region',{name:'Import from SillyTavern'})
  await panel.locator('input[type=file]').setInputFiles(root)
  await panel.getByRole('button',{name:'Import 4 files'}).click()
  await expect(panel.getByRole('status')).toContainText('4/4')
  await expect(panel.getByRole('status')).toContainText('✓ 4 imported')
  await expect(panel.getByRole('status')).toContainText('2 without character')
  await panel.getByRole('button',{name:'All',exact:true}).click()
  await expect(panel.getByText(/linked by the character name in its messages/)).toHaveCount(1)
  const fox=Object.values(repo.readLibrary().characters).find(card=>!card.archived)!
  const state=repo.read()
  const linked=(folder:string)=>{
    const session=Object.values(state.sessions).find(item=>item.title.startsWith(folder+' '))!
    return state.sessionConfigurations[session.configuration]!.characterRevision
  }
  expect(linked('Fox1')).toBe(fox.revision)
  expect(linked('Nobody1')).toBeNull()
  expect(linked('Stranger')).toBeNull()
})

test('links embedded card lorebooks and keeps a different same-name world as its own book',async({page})=>{
  await page.setViewportSize({width:1280,height:900})
  const root=join(mkdtempSync(join(tmpdir(),'tavern-st-')),'default-user')
  for(const dir of ['characters','worlds'])mkdirSync(join(root,dir),{recursive:true})
  writeFileSync(join(root,'characters/Harbor Keeper.json'),JSON.stringify(v2Fixture('Harbor Keeper')))
  writeFileSync(join(root,'worlds/Harbor markers.json'),JSON.stringify({name:'Harbor markers',entries:{0:{uid:0,key:['dock'],
    keysecondary:[],comment:'Dock',content:'A different dock entry.',constant:false,selective:true,order:100,position:0,disable:false}}}))
  await open(page)
  const panel=page.getByRole('region',{name:'Import from SillyTavern'})
  await panel.locator('input[type=file]').setInputFiles(root)
  await panel.getByRole('button',{name:'Import 2 files'}).click()
  await expect(panel.getByRole('status')).toContainText('✓ 2 imported')
  await expect(panel.getByText(/embedded lorebook linked/)).toBeVisible()
  await expect(panel.getByText(/kept separate from a lorebook with the same name/)).toBeVisible()
  await panel.getByRole('button',{name:'Import 2 files'}).click()
  await expect(panel.getByRole('status')).toContainText('✓ 0 imported')
  await expect(panel.getByRole('status')).toContainText('2 already present')
})


test('imports a full UTF-8 persona TXT and rejects excess without cutting it',async({page})=>{
  await openWorkspaceNavigation(page)
  await page.getByRole('link',{name:'Personas',exact:true}).click()
  const panel=page.locator('details').filter({hasText:'SillyTavern'})
  await panel.locator('summary').click()
  const text='Cartógrafa 🏮\r\n'+'Antiga torre do cais.\r\n'.repeat(530)
  expect(text.length).toBeGreaterThan(10_121)
  const picker=panel.getByLabel('Backup and avatars')
  await picker.setInputFiles({name:'Long persona.txt',mimeType:'text/plain',buffer:Buffer.from(text)})
  await panel.getByRole('button',{name:'Import persona',exact:true}).click()
  await expect(panel.getByRole('status')).toContainText('Imported')
  expect(Object.values(repo.readPersonas().personaRevisions)[0]?.fields.description).toBe(text)
  await picker.setInputFiles({name:'oversized.txt',mimeType:'text/plain',buffer:Buffer.from('x'.repeat(32_769))})
  await expect(panel.getByRole('status')).toContainText('Nothing was truncated')
  expect(Object.values(repo.readPersonas().personaRevisions)).toHaveLength(1)
})

for(const pt of [false,true])test('imports the chats of a group with who said each message '+(pt?'PT-BR':'EN'),async({page})=>{
  await page.setViewportSize({width:1280,height:900})
  if(pt)await usePortuguese(page)
  const root=join(mkdtempSync(join(tmpdir(),'tavern-st-')),'default-user')
  for(const dir of ['characters','groups','group chats'])mkdirSync(join(root,dir),{recursive:true})
  for(const name of ['Mira','Ash'])writeFileSync(join(root,'characters/'+name+'.json'),JSON.stringify(v2Fixture(name)))
  // Another card with the name of the first: only the file says who it is.
  const twin=v2Fixture('Ash');twin.data.description='The other one.'
  writeFileSync(join(root,'characters/Ash1.json'),JSON.stringify(twin))
  const group=(id:string,more:object)=>writeFileSync(join(root,'groups/'+id+'.json'),JSON.stringify({id,name:'Pier',members:['Mira.png','Ash1.png','Gone.png'],
    disabled_members:[],activation_strategy:1,chat_id:id,chats:[id],...more}))
  group('100',{})
  group('200',{name:'Silent'})
  writeFileSync(join(root,'groups/300.json'),'not json')
  const chat=jsonl({chat_metadata:{},user_name:'unused',character_name:'unused'},{name:'Mira',original_avatar:'Mira.png',mes:'Welcome.'},
    {name:'You',is_user:true,mes:'Hello.'},{name:'Ash',original_avatar:'Ash1.png',mes:'Hm.'},{name:'Gone',original_avatar:'Gone.png',mes:'I was here.'})
  writeFileSync(join(root,'group chats/100.jsonl'),chat)
  writeFileSync(join(root,'group chats/900.jsonl'),chat)
  await open(page,pt)
  const panel=page.getByRole('region',{name:pt?'Importar do SillyTavern':'Import from SillyTavern'})
  await panel.locator('input[type=file]').setInputFiles(root)
  await expect(panel.locator('.stKind').filter({hasText:pt?'Grupos':'Groups'}).locator('b')).toHaveText('4')
  await panel.getByRole('button',{name:pt?'Importar 7 arquivos':'Import 7 files'}).click()
  await expect(panel.getByRole('status')).toContainText('7/7')
  await expect(panel.getByRole('status')).toContainText(pt?'✗ 1 com falha':'✗ 1 failed')
  await panel.getByRole('button',{name:pt?'Todos':'All',exact:true}).click()
  const log=panel.locator('.stLog li')
  await expect(log.filter({hasText:'Pier · 100'})).toContainText(pt?'4 mensagens · 2 personagens · fora da biblioteca, nomes mantidos nas mensagens: Gone':
    '4 messages · 2 characters · not in the library, names kept in the messages: Gone')
  await expect(log.filter({hasText:'Silent'})).toContainText(pt?'O grupo não tem conversa':'The group has no chat')
  await expect(log.filter({hasText:' · 900'})).toContainText(pt?'o grupo dela não existe mais':'its group no longer exists')
  await expect(log.filter({hasText:' · 300'})).toContainText(pt?'Não é um grupo válido':'Not a valid SillyTavern group')
  await panel.screenshot({path:shots+(pt?'groups-pt':'groups-en')+'.png'})
  const state=repo.read(),cards=repo.readLibrary().characterRevisions
  const session=Object.values(state.sessions).find(item=>item.title==='Pier · 100')!,configuration=state.sessionConfigurations[session.configuration]!
  expect(configuration.group!.map(member=>cards[member.revision]!.fields.description)).toEqual([v2Fixture('Mira').data.description,'The other one.'])
  // Again: nothing twice.
  await panel.getByRole('button',{name:pt?'Importar 7 arquivos':'Import 7 files'}).click()
  await expect(panel.getByRole('status')).toContainText('7/7')
  await expect(panel.getByRole('status')).toContainText(pt?'✓ 0 importados':'✓ 0 imported')
})
