import {expect,test} from '@playwright/test'
import {once} from 'node:events'
import {mkdtempSync,rmSync} from 'node:fs'
import {createServer} from 'node:http'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {MemoryRepository} from '../../packages/database/src/index.ts'
import {openLocal} from '../../apps/server/src/http.ts'
import {restrictNetwork} from '../network.ts'
import {openWorkspaceNavigation,openSettingsPart} from './navigation.ts'

test.beforeAll(()=>restrictNetwork())
test.use({viewport:{width:1280,height:900}})

test('provider presets fill editable defaults, offer native Anthropic and Gemini and save without contacting providers',async({page,context})=>{
  const root=mkdtempSync(join(tmpdir(),'tavern-ui-providers-'))
  const host=await openLocal(new MemoryRepository(),undefined,true,root)
  const foreign:string[]=[]
  await context.route('**/*',route=>{
    const origin=new URL(route.request().url()).origin
    if(origin===host.origin)return route.continue()
    foreign.push(origin)
    return route.abort()
  })
  await context.routeWebSocket('**/*',socket=>socket.close())
  const button=(name:string)=>page.getByRole('button',{name,exact:true})
  try{
    await page.goto(host.link)
    await openWorkspaceNavigation(page)
    await button('API Connections').click()
    await button('New profile').click()
    const form=page.getByRole('region',{name:'Connection setup'})
    const provider=form.getByLabel('Provider',{exact:true}),base=form.getByLabel('API base URL'),name=form.getByLabel('Display name')
    const protocol=form.locator('#provider-protocol'),apiKey=page.getByLabel('API Key',{exact:true})
    // A new profile starts as a custom endpoint with nothing filled in.
    await expect(provider).toHaveValue('custom')
    await expect(base).toHaveValue('')

    await provider.selectOption('groq')
    await expect(base).toHaveValue('https://api.groq.com/openai/v1')
    await expect(name).toHaveValue('Groq')
    await expect(protocol).toContainText('OpenAI-compatible Chat Completions')
    await expect(form.getByLabel('Protocol',{exact:true})).toHaveCount(0)
    await expect(apiKey).toBeVisible()

    // A name that is still the previous suggestion follows the new pick; Anthropic defaults to its native API.
    await provider.selectOption('anthropic')
    await expect(base).toHaveValue('https://api.anthropic.com/v1')
    await expect(name).toHaveValue('Anthropic')
    const choice=form.getByLabel('Protocol',{exact:true})
    await expect(choice).toHaveValue('anthropic-messages')
    await expect(protocol).toContainText('Native Anthropic Messages API')
    await expect(protocol).toContainText('prompt caching')
    await expect(page.getByLabel(/^Prompt caching/)).toBeChecked()
    await choice.selectOption('openai-compatible')
    await expect(page.getByLabel(/^Prompt caching/)).toHaveCount(0)
    await expect(protocol).toContainText('OpenAI-compatible Chat Completions')
    await expect(protocol).toContainText('compatibility endpoint rejects them')
    await choice.selectOption('anthropic-messages')

    // A name the owner typed is kept; Gemini defaults to its native API, and the endpoint follows the protocol.
    await name.fill('My Claude')
    await provider.selectOption('gemini')
    await expect(name).toHaveValue('My Claude')
    await expect(choice).toHaveValue('gemini-generate-content')
    await expect(choice.locator('option[value="anthropic-messages"]')).toHaveCount(0)
    await expect(base).toHaveValue('https://generativelanguage.googleapis.com/v1beta')
    await expect(protocol).toContainText('Native Gemini API')
    await expect(protocol).toContainText('thinking level')
    await expect(form.locator('input[name="promptCache"]')).toHaveCount(0)
    await choice.selectOption('openai-compatible')
    await expect(base).toHaveValue('https://generativelanguage.googleapis.com/v1beta/openai')
    await expect(protocol).toContainText('OpenAI-compatible endpoint')
    await choice.selectOption('gemini-generate-content')
    await expect(base).toHaveValue('https://generativelanguage.googleapis.com/v1beta')
    await choice.selectOption('openai-compatible')

    // Endpoints stay editable; an unknown URL is shown as a custom endpoint.
    await base.fill('https://llm.example.com/v1')
    await expect(provider).toHaveValue('custom')
    await expect(protocol).not.toContainText('Native')

    await provider.selectOption('anthropic')
    await expect(name).toHaveValue('My Claude')
    await form.getByLabel('Manual model ID').fill('claude-opus-5')
    await button('Save connection').click()
    await expect(page.getByRole('status').filter({hasText:'Profile saved locally.'})).toBeVisible()

    // Local URLs are always keyless: no key field, a fixed authentication choice and a local hint.
    await button('New profile').click()
    const local=page.getByRole('region',{name:'Connection setup'})
    await local.getByLabel('API base URL').fill('http://localhost:9000/v1')
    await expect(local.getByLabel('Authentication')).toHaveValue('keyless')
    await expect(local.getByLabel('Authentication')).toBeDisabled()
    await expect(page.getByText('Local backends on this device are used without an API key.')).toBeVisible()
    await expect(page.getByText('synthetic connection')).toHaveCount(0)
    await local.getByLabel('Provider',{exact:true}).selectOption('ollama')
    await expect(local.getByLabel('API base URL')).toHaveValue('http://127.0.0.1:11434/v1')
    await expect(local.getByLabel('Display name')).toHaveValue('Ollama')
    await expect(local.locator('#provider-protocol')).toContainText('Runs on this device')
    await expect(apiKey).toHaveCount(0)
    await local.getByLabel('Manual model ID').fill('llama3.2')
    await button('Save connection').click()
    await expect(page.getByRole('status').filter({hasText:'Profile saved locally.'})).toBeVisible()

    // Saved profiles reopen with their provider and protocol.
    const profiles=page.getByRole('region',{name:'Provider profiles'})
    await profiles.getByRole('button',{name:'My Claude'}).click()
    await expect(page.getByRole('region',{name:'Connection setup'}).getByLabel('Provider',{exact:true})).toHaveValue('anthropic')
    await expect(page.getByRole('region',{name:'Connection setup'}).getByLabel('Protocol',{exact:true})).toHaveValue('anthropic-messages')
    // Turning prompt caching off is saved with the profile.
    await openSettingsPart(page,'Generation')
    await page.getByLabel(/^Prompt caching/).uncheck()
    await button('Save connection').click()
    await expect(page.getByRole('status').filter({hasText:'Profile saved locally.'})).toBeVisible()
    await openSettingsPart(page,'Connections')
    await profiles.getByRole('button',{name:'Ollama'}).click()
    await profiles.getByRole('button',{name:'My Claude'}).click()
    await expect(page.getByLabel(/^Prompt caching/)).not.toBeChecked()
    await profiles.getByRole('button',{name:'Ollama'}).click()
    await expect(page.getByRole('region',{name:'Connection setup'}).getByLabel('Provider',{exact:true})).toHaveValue('ollama')

    await button('Language').click()
    await page.getByLabel('Interface language',{exact:true}).selectOption('pt-BR')
    await openSettingsPart(page,'Conexões')
    const pt=page.getByRole('region',{name:'Configuração da conexão'})
    await expect(pt.getByLabel('Provedor',{exact:true})).toHaveValue('ollama')
    await expect(pt.locator('#provider-protocol')).toContainText('Roda neste aparelho')
    await expect(page.getByText('Back-ends locais neste aparelho são usados sem chave de API.')).toBeVisible()
    await pt.getByLabel('Provedor',{exact:true}).selectOption('anthropic')
    await expect(pt.getByLabel('Protocolo',{exact:true})).toHaveValue('anthropic-messages')
    await expect(pt.locator('#provider-protocol')).toContainText('API nativa Anthropic Messages')
    await expect(pt.locator('#provider-protocol')).toContainText('cache de prompt')
    expect(foreign).toEqual([])
  }finally{await host.close()}
})

test('a backend with one model offers it as the suggestion, and one click saves it',async({page,context})=>{
  const root=mkdtempSync(join(tmpdir(),'tavern-ui-model-suggest-'))
  const requests:string[]=[]
  const provider=createServer((req,res)=>{
    requests.push(req.method+' '+req.url)
    res.setHeader('Content-Type','application/json')
    res.end(JSON.stringify({data:[{id:'vendor/only-model'}]}))
  })
  provider.listen(0,'127.0.0.1')
  await once(provider,'listening')
  const address=provider.address()
  if(!address||typeof address==='string')throw Error('Mock address unavailable')
  const host=await openLocal(new MemoryRepository(),undefined,true,root)
  await context.route('**/*',route=>new URL(route.request().url()).origin===host.origin?route.continue():route.abort())
  const button=(name:string)=>page.getByRole('button',{name,exact:true})
  try{
    await page.goto(host.link)
    await openWorkspaceNavigation(page)
    await button('API Connections').click()
    await button('New profile').click()
    const form=page.getByRole('region',{name:'Connection setup'})
    await form.getByLabel('Display name').fill('One model')
    await form.getByLabel('API base URL').fill('http://127.0.0.1:'+address.port+'/v1')
    await button('Save connection').click()
    await expect(page.getByRole('status')).toContainText('Connection works · Models found · 1 · use the suggested model or choose one in Model.')
    await expect(page.getByText('Suggested for roleplay: vendor/only-model')).toBeVisible()
    const use=button('Use suggested model')
    await expect(use).toBeFocused()
    await use.click()
    await expect(page.getByRole('status')).toContainText('Profile saved locally.')
    await expect(use).toHaveCount(0)
    const catalog=await page.evaluate(async()=>(await fetch('/api/connections')).json()) as {profiles:{name:string;model:string}[]}
    expect(catalog.profiles.find(item=>item.name==='One model')?.model).toBe('vendor/only-model')
    // The suggestion is only a choice: listing the models was the only request to the provider.
    expect(requests).toEqual(['GET /v1/models'])
  }finally{await host.close();provider.close()}
})

test('saving a connection loads its model list and picking a model saves it, without typing an ID',async({page,context})=>{
  const root=mkdtempSync(join(tmpdir(),'tavern-ui-model-pick-'))
  const requests:string[]=[]
  const provider=createServer((req,res)=>{
    requests.push(req.method+' '+req.url)
    res.setHeader('Content-Type','application/json')
    res.end(JSON.stringify({data:[{id:'vendor/first-model'},{id:'vendor/second-model'}]}))
  })
  provider.listen(0,'127.0.0.1')
  await once(provider,'listening')
  const address=provider.address()
  if(!address||typeof address==='string')throw Error('Mock address unavailable')
  const host=await openLocal(new MemoryRepository(),undefined,true,root)
  await context.route('**/*',route=>new URL(route.request().url()).origin===host.origin?route.continue():route.abort())
  const button=(name:string)=>page.getByRole('button',{name,exact:true})
  // A frame can come before the list is drawn on a busy computer. The focus must not depend on it.
  await page.addInitScript(()=>{window.requestAnimationFrame=run=>{queueMicrotask(()=>run(performance.now()));return 0}})
  try{
    await page.goto(host.link)
    await openWorkspaceNavigation(page)
    await button('API Connections').click()
    await button('New profile').click()
    const form=page.getByRole('region',{name:'Connection setup'})
    await form.getByLabel('Display name').fill('Local lab')
    await form.getByLabel('API base URL').fill('http://127.0.0.1:'+address.port+'/v1')
    // Nothing is contacted before the owner saves.
    expect(requests).toEqual([])
    await button('Save connection').click()
    await expect(page.getByRole('status')).toContainText('Connection works · Models found · 2 · choose one in Model.')
    expect(requests).toEqual(['GET /v1/models'])
    const pick=page.getByLabel('Model selection')
    await expect(pick).toBeFocused()
    await pick.selectOption('vendor/second-model')
    await expect(page.getByRole('status')).toContainText('Profile saved locally.')
    await expect(form.getByLabel('Manual model ID')).toHaveValue('vendor/second-model')
    const catalog=await page.evaluate(async()=>(await fetch('/api/connections')).json()) as {selected:string;profiles:{id:string;name:string;model:string}[]}
    const saved=catalog.profiles.find(item=>item.name==='Local lab')
    expect(saved?.model).toBe('vendor/second-model')
    expect(catalog.selected).toBe(saved?.id)
    // Picking does not fetch the list again.
    expect(requests).toEqual(['GET /v1/models'])
    // An unsaved edit is not dropped silently when another profile is opened.
    await form.getByLabel('Display name').fill('Local lab (edited)')
    page.once('dialog',dialog=>{expect(dialog.message()).toBe('Discard unsaved changes to this profile?');void dialog.dismiss()})
    await button('Offline demo').click()
    await expect(form.getByLabel('Display name')).toHaveValue('Local lab (edited)')
    page.once('dialog',dialog=>void dialog.accept())
    await button('Offline demo').click()
    await expect(page.getByRole('heading',{name:'Offline demo',level:2})).toBeVisible()
  }finally{
    await host.close()
    provider.closeAllConnections();provider.close()
  }
})

test('a list with prices shows them and sorts free models first, without touching the profile',async({page,context})=>{
  const root=mkdtempSync(join(tmpdir(),'tavern-ui-model-price-'))
  const requests:string[]=[]
  const provider=createServer((req,res)=>{
    requests.push(req.method+' '+req.url)
    res.setHeader('Content-Type','application/json')
    res.end(JSON.stringify({data:[{id:'openrouter/auto',pricing:{prompt:'-1',completion:'-1'}},
      {id:'lab/large',pricing:{prompt:'0.000003',completion:'0.000015'}},{id:'lab/small',pricing:{prompt:'0.0000001',completion:'0.0000004'}},
      {id:'lab/gift:free',pricing:{prompt:'0',completion:'0'}}]}))
  })
  provider.listen(0,'127.0.0.1')
  await once(provider,'listening')
  const address=provider.address()
  if(!address||typeof address==='string')throw Error('Mock address unavailable')
  const host=await openLocal(new MemoryRepository(),undefined,true,root)
  await context.route('**/*',route=>new URL(route.request().url()).origin===host.origin?route.continue():route.abort())
  const button=(name:string)=>page.getByRole('button',{name,exact:true})
  const names=()=>page.getByLabel('Model selection').locator('option:not([disabled])').allTextContents()
  try{
    await page.goto(host.link)
    await openWorkspaceNavigation(page)
    await button('API Connections').click()
    await button('New profile').click()
    const form=page.getByRole('region',{name:'Connection setup'})
    await form.getByLabel('Display name').fill('Priced lab')
    await form.getByLabel('API base URL').fill('http://127.0.0.1:'+address.port+'/v1')
    await button('Save connection').click()
    await expect(page.getByRole('status')).toContainText('Models found · 4')
    expect(await names()).toEqual(['openrouter/auto','lab/large · ≈ US$ 6.30','lab/small · ≈ US$ 0.20','lab/gift:free · free'])
    await form.getByLabel('Sort models by').selectOption('price')
    const cheapest=['lab/gift:free · free','lab/small · ≈ US$ 0.20','lab/large · ≈ US$ 6.30','openrouter/auto']
    expect(await names()).toEqual(cheapest)
    // Sorting is not an edit: the actions of a saved profile stay available, and the choice is kept.
    await expect(button('Fetch models')).toBeEnabled()
    await page.getByLabel('Model selection').selectOption('lab/gift:free')
    await expect(page.getByRole('status')).toContainText('Profile saved locally.')
    await expect(form.getByLabel('Manual model ID')).toHaveValue('lab/gift:free')
    expect(await names()).toEqual(cheapest)
    expect(requests).toEqual(['GET /v1/models'])
    for(const width of [1280,375]){
      await page.setViewportSize({width,height:800})
      await form.getByLabel('Sort models by').scrollIntoViewIfNeeded()
      expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBe(width)
      if(process.env.TAVERN_SHOT)await page.screenshot({path:process.env.TAVERN_SHOT+width+'-prices.png'})
    }
    await page.reload()
    expect(await page.evaluate(()=>localStorage.getItem('modelOrder'))).toBe('price')
  }finally{
    await host.close()
    provider.closeAllConnections();provider.close()
    rmSync(root,{recursive:true,force:true})
  }
})
