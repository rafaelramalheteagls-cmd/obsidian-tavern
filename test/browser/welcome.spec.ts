import { expect, test, type BrowserContext, type Page } from '@playwright/test'
import { mkdtempSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { openLocal } from '../../apps/server/src/http.ts'
import { SqliteRepository } from '../../packages/database/src/index.ts'
import { restrictNetwork } from '../network.ts'
import {openSettingsPart} from './navigation.ts'

let host:Awaited<ReturnType<typeof openLocal>>
let root:string

test.beforeAll(()=>restrictNetwork())
test.afterEach(async()=>{await host.close()})

async function launch(context:BrowserContext,page:Page,welcome:boolean){
  root=mkdtempSync(join(tmpdir(),'tavern-welcome-'))
  host=await openLocal(new SqliteRepository(join(root,'ui.sqlite'),undefined,true),undefined,true,root,undefined,[],{welcome})
  await context.route('**/*',route=>new URL(route.request().url()).origin===host.origin?route.continue():route.abort())
  await context.routeWebSocket('**/*',ws=>ws.close())
  await page.goto(host.link)
}
const saved=()=>JSON.parse(readFileSync(join(root,'workspace-preferences.json'),'utf8')) as {welcome?:string;language:string;interfaceMode?:string}

test('existing and test installs never see the welcome guide',async({context,page})=>{
  await launch(context,page,false)
  await page.waitForLoadState('networkidle')
  await expect(page.getByRole('textbox',{name:'Write a message…'}).or(page.getByPlaceholder('Write a message…'))).toBeVisible()
  await expect(page.getByRole('dialog',{name:'Welcome to Obsidian Tavern'})).toHaveCount(0)
  expect(saved().welcome).toBeUndefined()
})

test('a fresh install chooses Portuguese and goes straight to the SillyTavern import',async({context,page})=>{
  await launch(context,page,true)
  const dialog=page.getByRole('dialog',{name:'Welcome to Obsidian Tavern'})
  await expect(dialog).toBeVisible()
  // The secondary button has the app's own border and padding, with no second ring unless it has the focus.
  const skip=dialog.getByRole('button',{name:"I'll explore on my own"})
  await expect(skip).toHaveCSS('outline-style','none')
  await expect(skip).toHaveCSS('padding','10px 17px')
  await dialog.getByRole('button',{name:'Português (BR)'}).click()
  const pt=page.getByRole('dialog',{name:'Boas-vindas ao Obsidian Tavern'})
  await expect(pt.getByRole('button',{name:'Português (BR)'})).toHaveAttribute('aria-pressed','true')
  await pt.getByRole('button',{name:/Trazer meus dados do SillyTavern/}).click()
  await expect(page.getByRole('region',{name:'Importar do SillyTavern'})).toBeVisible()
  await expect(pt).toHaveCount(0)
  await expect.poll(()=>saved()).toMatchObject({welcome:'done',language:'pt-BR'})
  await page.reload()
  await expect(page.getByRole('dialog',{name:'Boas-vindas ao Obsidian Tavern'})).toHaveCount(0)
})

test('connecting an AI opens a new profile prefilled for the chosen provider',async({context,page})=>{
  await launch(context,page,true)
  const dialog=page.getByRole('dialog',{name:'Welcome to Obsidian Tavern'})
  await dialog.getByRole('button',{name:/Connect an AI/}).click()
  const providers=page.getByRole('dialog',{name:'Choose your AI'})
  await expect(providers.getByRole('button',{name:/OpenRouter.*Good first choice/})).toBeVisible()
  await providers.getByRole('button',{name:/^Ollama/}).click()
  await expect(page.getByRole('heading',{name:'New profile',level:2})).toBeVisible()
  await expect(page.getByText('Start Ollama on this device and save. Its models load next.')).toBeVisible()
  await expect(page.getByLabel('Display name')).toHaveValue('Ollama')
  await expect(page.getByRole('combobox',{name:'Provider'})).toHaveValue('ollama')
  await expect.poll(()=>saved().welcome).toBe('done')
})

test('opening the example or skipping closes the guide for good',async({context,page})=>{
  await launch(context,page,true)
  await page.getByRole('dialog',{name:'Welcome to Obsidian Tavern'}).getByRole('button',{name:/See an example/}).click()
  await expect(page.getByRole('dialog',{name:'Welcome to Obsidian Tavern'})).toHaveCount(0)
  await expect.poll(()=>saved().welcome).toBe('done')
  await host.close()
  await launch(context,page,true)
  await expect(page.getByRole('dialog',{name:'Welcome to Obsidian Tavern'})).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(page.getByRole('dialog',{name:'Welcome to Obsidian Tavern'})).toHaveCount(0)
  await expect.poll(()=>saved().welcome).toBe('done')
})

test('the Android app offers only online services, since the phone refuses plain HTTP',async({context,page})=>{
  // The Android entry marks the page before the UI loads; init scripts can run before <html> exists.
  await context.addInitScript(()=>{
    const mark=()=>{const root=document.documentElement;if(root)root.dataset.platform='android';return !!root}
    if(!mark())new MutationObserver((_,watch)=>{if(mark())watch.disconnect()}).observe(document,{childList:true})
  })
  await launch(context,page,true)
  const dialog=page.getByRole('dialog',{name:'Welcome to Obsidian Tavern'})
  await expect(dialog.getByRole('button',{name:/Connect an AI.*Use an online service with an API key\.$/})).toBeVisible()
  // The phone cannot open the SillyTavern folder; it can import a card.
  await expect(dialog.getByRole('button',{name:/SillyTavern data/})).toHaveCount(0)
  await expect(dialog.getByRole('button',{name:/^⇪?\s*Bring a character/})).toBeVisible()
  await dialog.getByRole('button',{name:/Connect an AI/}).click()
  const providers=page.getByRole('dialog',{name:'Choose your AI'})
  await expect(providers.getByRole('button',{name:/OpenRouter.*Good first choice/})).toBeVisible()
  await expect(providers.getByRole('heading',{name:'On this device'})).toHaveCount(0)
  await expect(providers.getByRole('button',{name:/^Ollama/})).toHaveCount(0)
  await providers.getByRole('button',{name:/^OpenRouter/}).click()
  await expect(page.getByRole('combobox',{name:'Provider'})).toHaveValue('openrouter')
  const choices=await page.getByRole('combobox',{name:'Provider'}).locator('option').evaluateAll(items=>items.map(item=>(item as HTMLOptionElement).value))
  expect(choices).toContain('openrouter')
  expect(choices).not.toContain('ollama')
})

test('on the phone the guide opens the import of a card',async({context,page})=>{
  await context.addInitScript(()=>{
    const mark=()=>{const root=document.documentElement;if(root)root.dataset.platform='android';return !!root}
    if(!mark())new MutationObserver((_,watch)=>{if(mark())watch.disconnect()}).observe(document,{childList:true})
  })
  await launch(context,page,true)
  await page.getByRole('dialog',{name:'Welcome to Obsidian Tavern'}).getByRole('button',{name:/Bring a character/}).click()
  await expect(page.getByLabel('Select card file')).toBeVisible()
  await page.getByRole('button',{name:'Back to library'}).click()
  await expect(page.getByRole('button',{name:'Import card'})).toBeVisible()
  await expect(page.getByRole('button',{name:'Import from SillyTavern'})).toHaveCount(0)
})

test('a fresh install starts Simple; Advanced in Settings brings every tool back, and existing installs stay Advanced',async({context,page})=>{
  await launch(context,page,true)
  await page.getByRole('dialog',{name:'Welcome to Obsidian Tavern'}).getByRole('button',{name:/See an example/}).click()
  const tools=page.getByRole('navigation',{name:'Tavern tools'})
  await expect(tools.getByRole('button',{name:'Characters'})).toBeVisible()
  await expect(tools.getByRole('button',{name:'Settings'})).toBeVisible()
  await expect(tools.getByRole('button',{name:'Preset editor'})).toBeVisible()
  await expect(tools.getByRole('button',{name:'Preset of this chat'})).toBeVisible()
  await expect(tools.getByRole('button',{name:/Generation parameters/i})).toHaveCount(0)
  await expect(page.getByRole('button',{name:'Quick Inspector'})).toHaveCount(0)
  await expect(page.locator('.promptBtn')).toHaveCount(0)
  expect(saved()).toMatchObject({interfaceMode:'simple'})
  await tools.getByRole('button',{name:'Settings'}).click()
  await openSettingsPart(page,'Interface mode')
  const mode=page.getByRole('group',{name:'Interface mode'})
  await expect(mode.getByRole('radio',{name:/Simple/})).toBeChecked()
  await expect(page.getByRole('group',{name:'Structured responses',includeHidden:true})).toHaveCount(0)
  // Simple Settings: no generation, model profile or session tools in the index or on the page.
  const index=page.getByRole('navigation',{name:'Settings sections'})
  await expect(index.getByRole('button',{name:'Connections'})).toBeVisible()
  for(const name of ['Generation','Model Profiles','Advanced'])await expect(index.getByRole('button',{name,exact:true})).toHaveCount(0)
  await expect(page.getByRole('button',{name:'Renew session',includeHidden:true})).toHaveCount(0)
  await mode.getByRole('radio',{name:/Advanced/}).check()
  for(const name of ['Generation','Model Profiles','Advanced'])await expect(index.getByRole('button',{name,exact:true})).toBeVisible()
  await openSettingsPart(page,'Advanced')
  await expect(page.getByRole('button',{name:'Renew session'})).toBeVisible()
  await openSettingsPart(page,'Appearance')
  await expect(page.getByRole('group',{name:'Structured responses'})).toBeVisible()
  await expect.poll(()=>saved()).toMatchObject({interfaceMode:'advanced'})
  await expect(page.getByRole('navigation',{name:'Workspace navigation'}).getByRole('link',{name:'Preset editor'})).toBeVisible()
  await page.getByRole('button',{name:'Back to chat'}).click()
  await expect(tools.getByRole('button',{name:'Preset of this chat'})).toBeVisible()
  await expect(page.getByRole('button',{name:'Quick Inspector'})).toBeVisible()
  // A root saved before the modes existed has no choice recorded and keeps every tool.
  // Leave the page first so no open request keeps the first server from closing.
  await page.goto('about:blank')
  await host.close()
  await launch(context,page,false)
  await expect(page.getByRole('navigation',{name:'Tavern tools'}).getByRole('button',{name:'Preset editor'})).toBeVisible()
  expect(saved().interfaceMode).toBeUndefined()
})

test('saving a profile in Simple mode keeps the hidden generation settings',async({context,page})=>{
  await launch(context,page,true)
  await page.getByRole('dialog',{name:'Welcome to Obsidian Tavern'}).getByRole('button',{name:/Connect an AI/}).click()
  await page.getByRole('dialog',{name:'Choose your AI'}).getByRole('button',{name:/^Ollama/}).click()
  await expect(page.getByRole('heading',{name:'Generation parameters'})).toBeHidden()
  await page.getByRole('button',{name:'Save connection'}).click()
  await expect(page.getByRole('heading',{name:'Ollama',level:2})).toBeVisible()
  const saved=JSON.parse(readFileSync(join(root,'connections.json'),'utf8')) as {profiles:{name:string;contextLimit:number;maxOutput:number;streaming:boolean}[]}
  expect(saved.profiles.find(item=>item.name==='Ollama')).toMatchObject({contextLimit:32000,maxOutput:8192,streaming:true})
})
