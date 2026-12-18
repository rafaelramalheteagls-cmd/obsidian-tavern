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

test('provider presets fill editable defaults, label native protocols and save without contacting providers',async({page,context})=>{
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
    await expect(apiKey).toBeVisible()

    // Native APIs are named but never offered as working; the name the owner already has is kept.
    await provider.selectOption('anthropic')
    await expect(base).toHaveValue('https://api.anthropic.com/v1')
    await expect(name).toHaveValue('Groq')
    await expect(protocol).toContainText('Native Anthropic Messages API: not available yet')
    await provider.selectOption('gemini')
    await expect(protocol).toContainText('Native Gemini API: not available yet')

    // Endpoints stay editable; an unknown URL is shown as a custom endpoint.
    await base.fill('https://llm.example.com/v1')
    await expect(provider).toHaveValue('custom')
    await expect(protocol).not.toContainText('Native')

    await provider.selectOption('ollama')
    await expect(base).toHaveValue('http://127.0.0.1:11434/v1')
    await expect(protocol).toContainText('Runs on this computer')
    await expect(apiKey).toHaveCount(0)
    await expect(form.getByLabel('Authentication')).toHaveValue('keyless')
    await form.getByLabel('Manual model ID').fill('llama3.2')
    await button('Save connection').click()
    await expect(page.getByRole('status').filter({hasText:'Profile saved locally.'})).toBeVisible()
    // The saved profile is recognized from its URL when reopened, with no stored provider field.
    await button('New profile').click()
    await expect(page.getByRole('region',{name:'Connection setup'}).getByLabel('Provider',{exact:true})).toHaveValue('custom')
    await page.getByRole('region',{name:'Provider profiles'}).getByRole('button',{name:'Groq'}).click()
    await expect(page.getByRole('region',{name:'Connection setup'}).getByLabel('Provider',{exact:true})).toHaveValue('ollama')

    await button('Language').click()
    await page.getByLabel('Interface language',{exact:true}).selectOption('pt-BR')
    const pt=page.getByRole('region',{name:'Configuração da conexão'})
    await expect(pt.getByLabel('Provedor',{exact:true})).toHaveValue('ollama')
    await expect(pt.locator('#provider-protocol')).toContainText('Roda neste computador')
    await pt.getByLabel('Provedor',{exact:true}).selectOption('anthropic')
    await expect(pt.locator('#provider-protocol')).toContainText('API nativa Anthropic Messages: ainda indisponível')
    expect(foreign).toEqual([])
  }finally{await host.close()}
})
