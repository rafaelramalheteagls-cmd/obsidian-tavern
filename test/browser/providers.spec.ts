import {expect,test} from '@playwright/test'
import {mkdtempSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {MemoryRepository} from '../../packages/database/src/index.ts'
import {openLocal} from '../../apps/server/src/http.ts'
import {restrictNetwork} from '../network.ts'
import {openWorkspaceNavigation} from './navigation.ts'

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
    await expect(page.getByText('Local backends on this computer are used without an API key.')).toBeVisible()
    await expect(page.getByText('synthetic connection')).toHaveCount(0)
    await local.getByLabel('Provider',{exact:true}).selectOption('ollama')
    await expect(local.getByLabel('API base URL')).toHaveValue('http://127.0.0.1:11434/v1')
    await expect(local.getByLabel('Display name')).toHaveValue('Ollama')
    await expect(local.locator('#provider-protocol')).toContainText('Runs on this computer')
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
    await page.getByLabel(/^Prompt caching/).uncheck()
    await button('Save connection').click()
    await expect(page.getByRole('status').filter({hasText:'Profile saved locally.'})).toBeVisible()
    await profiles.getByRole('button',{name:'Ollama'}).click()
    await profiles.getByRole('button',{name:'My Claude'}).click()
    await expect(page.getByLabel(/^Prompt caching/)).not.toBeChecked()
    await profiles.getByRole('button',{name:'Ollama'}).click()
    await expect(page.getByRole('region',{name:'Connection setup'}).getByLabel('Provider',{exact:true})).toHaveValue('ollama')

    await button('Language').click()
    await page.getByLabel('Interface language',{exact:true}).selectOption('pt-BR')
    const pt=page.getByRole('region',{name:'Configuração da conexão'})
    await expect(pt.getByLabel('Provedor',{exact:true})).toHaveValue('ollama')
    await expect(pt.locator('#provider-protocol')).toContainText('Roda neste computador')
    await expect(page.getByText('Back-ends locais neste computador são usados sem chave de API.')).toBeVisible()
    await pt.getByLabel('Provedor',{exact:true}).selectOption('anthropic')
    await expect(pt.getByLabel('Protocolo',{exact:true})).toHaveValue('anthropic-messages')
    await expect(pt.locator('#provider-protocol')).toContainText('API nativa Anthropic Messages')
    await expect(pt.locator('#provider-protocol')).toContainText('cache de prompt')
    expect(foreign).toEqual([])
  }finally{await host.close()}
})
