import { expect, test, type Page } from '@playwright/test'
import { mkdirSync,mkdtempSync,writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { openLocal } from '../../apps/server/src/http.ts'
import { SqliteRepository } from '../../packages/database/src/index.ts'
import { restrictNetwork } from '../network.ts'
import {openWorkspaceNavigation} from './navigation.ts'
import {v2Fixture} from '../fixtures/card-fixtures.ts'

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
  host=await openLocal(new SqliteRepository(join(root,'ui.sqlite'),undefined,true),undefined,true,root)
  await context.route('**/*',route=>new URL(route.request().url()).origin===host.origin?route.continue():route.abort())
  await context.routeWebSocket('**/*',ws=>ws.close())
  await page.goto(host.link)
})
test.afterEach(async()=>{await host.close()})

async function open(page:Page){
  await openWorkspaceNavigation(page)
  await page.getByRole('link',{name:'Characters',exact:true}).click()
  await page.getByRole('button',{name:'Import from SillyTavern'}).click()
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
