import {expect,test} from '@playwright/test'
import {randomUUID} from 'node:crypto'
import {once} from 'node:events'
import {mkdtempSync,rmSync} from 'node:fs'
import {createServer} from 'node:http'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {defaults,workspacePreferences} from '../../packages/contracts/src/index.ts'
import {SqliteRepository} from '../../packages/database/src/index.ts'
import {LoopbackGateway} from '../../packages/provider-gateway/src/index.ts'
import {openLocal} from '../../apps/server/src/http.ts'
import {restrictNetwork} from '../network.ts'
import {openWorkspaceNavigation} from './navigation.ts'
import {desktopProfiles} from '../../apps/server/src/desktop-platform.ts'

test.beforeAll(()=>restrictNetwork())
test.use({viewport:{width:1440,height:900},deviceScaleFactor:1})

for(const pt of [false,true])test('advanced draft tools and acknowledged dictionary · '+(pt?'PT-BR':'EN'),async({page,context})=>{
  const t=(en:string,br:string)=>pt?br:en
  const calls:string[]=[]
  let reply:unknown={corrections:[]}
  const server=createServer(async(req,res)=>{
    let body=''
    for await(const chunk of req)body+=chunk
    calls.push(body)
    res.setHeader('Content-Type','application/json')
    res.end(JSON.stringify({choices:[{index:0,finish_reason:'stop',message:{content:JSON.stringify(reply)}}]}))
  })
  server.listen(0,'127.0.0.1')
  await once(server,'listening')
  const address=server.address()
  if(!address||typeof address==='string')throw Error('mock')
  const root=mkdtempSync(join(tmpdir(),'tavern-advanced-writing-'))
  const base='http://127.0.0.1:'+address.port+'/v1'
  const local=new LoopbackGateway({base,approvedPort:address.port,syntheticKey:'synthetic-'+randomUUID()})
  const id=randomUUID()
  desktopProfiles(root).save({...defaults(id),name:'Lantern Desk',model:'mock-chat',base,auth:'keyless'})
  const repo=new SqliteRepository(join(root,'story.sqlite'),undefined,true)
  const host=await openLocal(repo,local,true,root)
  const modal=page.locator('dialog.writingModal')
  const composer=page.locator('.composer textarea')
  const button=(en:string,br:string)=>page.getByRole('button',{name:t(en,br),exact:true})
  const open=()=>button('Writing Assistant','Assistente de escrita').click()
  let encoded=''
  let exactBody=''
  const name='Aeltharyn'
  const original=t('She do not know','Ela não sabem')
  const corrected=t('She does not know','Ela não sabe')
  const line=t(original+' '+name+'!',original+' o caminho, '+name+'!')
  const protectedLine=line.replace(name,'[[TAVERN_1]]')
  const draft=line+'\n{{synthetic macro}}'
  const outside:string[]=[]
  const preferences='**/api/workspace/preferences'
  async function capture(name:string){
    for(const viewport of [{width:1440,height:900},{width:390,height:844}]){
      await page.setViewportSize(viewport)
      if(name.endsWith('-result'))await modal.evaluate(el=>{el.scrollTop=el.scrollHeight})
      if(name==='learning-review')await modal.locator('.grammarReview button').scrollIntoViewIfNeeded()
      expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth&&!location.hash.includes('pair='))).toBe(true)
      expect(await modal.evaluateAll(nodes=>nodes.every(node=>node.scrollWidth<=node.clientWidth+1))).toBe(true)
      await page.screenshot({path:`test-results/obs-010.3/${t('en','pt-br')}-${viewport.width}-${name}.png`,animations:'disabled'})
    }
    await page.setViewportSize({width:pt?390:1440,height:pt?844:900})
  }
  async function stage(mode:string,br:string){
    await button(mode,br).click()
    await modal.getByLabel(t('Writing connection','Conexão de escrita')).selectOption(id)
    await modal.getByLabel(t('Billing','Cobrança')).selectOption('free')
    await button('Review request','Revisar solicitação').click()
    const payload=modal.locator('.grammarReview > pre')
    await expect(payload).toContainText(protectedLine)
    await expect(payload).not.toContainText(name)
    await expect(payload).not.toContainText('synthetic macro')
    encoded=(await payload.textContent())!
    const exact=modal.locator('.grammarReview details')
    await exact.locator('summary').click()
    await expect(exact.locator('pre')).toBeVisible()
    exactBody=(await exact.locator('pre').textContent())!
    await exact.locator('summary').click()
  }
  async function send(n:number){
    await button('I confirm free use · Send once','Confirmo uso gratuito · Enviar uma vez').click()
    await expect.poll(()=>calls.length).toBe(n)
    expect(calls[n-1]).toBe(exactBody)
    expect(JSON.parse(calls[n-1]!).messages[1].content).toBe(encoded)
  }
  async function saveName(){
    await modal.getByLabel(t('Protect a word','Proteger palavra')).fill(name)
    await button('Save to workspace','Salvar no espaço de trabalho').click()
  }
  try{
    await context.route('**/*',route=>{
      if(new URL(route.request().url()).origin===host.origin)return route.continue()
      outside.push('external')
      return route.abort()
    })
    await context.routeWebSocket('**/*',ws=>ws.close())
    await page.goto(host.link)
    await expect(composer).toBeVisible()
    if(pt){
      await openWorkspaceNavigation(page)
      await page.getByRole('button',{name:'API Connections',exact:true}).click()
      await page.getByRole('button',{name:'Appearance',exact:true}).click()
      await page.getByRole('button',{name:'Appearance Studio',exact:true}).click()
      await page.locator('dialog.inkStudio').getByRole('button',{name:'Parchment',exact:true}).click()
      await page.getByRole('button',{name:'Apply profile',exact:true}).click()
      await expect(page.locator('dialog.inkStudio')).toContainText('Profile applied.')
      await page.keyboard.press('Escape')
      await page.getByRole('button',{name:'Language',exact:true}).click()
      await page.getByLabel('Interface language',{exact:true}).selectOption('pt-BR')
      await button('Tavern','Taverna').click()
    }
    const before=repo.read()
    await composer.fill(draft)
    await open()
    await expect(button('Local spelling','Ortografia local')).toHaveAttribute('aria-pressed','true')
    await expect(button('Translation','Tradução')).toBeVisible()
    await capture('modes')
    await modal.locator('summary').click()
    await page.route(preferences,route=>route.request().method()==='POST'?route.abort():route.fallback())
    await saveName()
    await expect(modal.getByRole('alert')).toContainText(t('Could not confirm','Não foi possível confirmar'))
    await expect(composer).toHaveValue(draft)
    await expect(modal.getByLabel(t('Protect a word','Proteger palavra'))).toHaveValue(name)
    await capture('dictionary-error')
    await page.unroute(preferences)
    await saveName()
    await expect(button('Remove saved word '+name,'Remover palavra salva '+name)).toBeVisible()
    await capture('dictionary')
    await modal.locator('summary').click()
    const recorded=await page.evaluate(async()=>{
      const response=await fetch('/api/workspace/preferences')
      const settings=await response.json()
      const dictionary=settings.writingDictionary
      delete settings.writingDictionary
      const {csrf}=await (await fetch('/api/session')).json()
      const legacy=await fetch('/api/workspace/preferences',{method:'POST',
        headers:{'Content-Type':'application/json','X-CSRF':csrf},body:JSON.stringify(settings)})
      if(!legacy.ok)throw Error('legacy preferences')
      return {dictionary,settings:await legacy.json()}
    })
    const saved=workspacePreferences.parse(recorded.settings)
    expect(saved.writingDictionary).toEqual(recorded.dictionary)
    if(pt)expect(saved.appearance?.active).toBe('parchment')
    expect(await page.evaluate(()=>JSON.stringify([localStorage,sessionStorage]))).not.toContain(name)

    await stage('Learning','Aprendizado')
    expect(JSON.parse(encoded).explanationLanguage).toBe('en')
    const explanation=modal.getByLabel(t('Explanation language','Idioma das explicações'))
    await explanation.selectOption('pt-BR')
    await expect(modal.locator('.grammarReview')).toHaveCount(0)
    expect(calls).toHaveLength(0)
    await stage('Learning','Aprendizado')
    expect(JSON.parse(encoded).explanationLanguage).toBe('pt-BR')
    await capture('learning-review')
    const reason='O sujeito pede outra forma verbal.'
    reply={corrections:[{block:1,original,replacement:corrected,explanation:reason}]}
    await send(1)
    await expect(modal.getByText(reason,{exact:true})).toBeVisible()
    await button('Accept','Aceitar').click()
    await capture('learning-result')
    await button('Apply to draft','Aplicar ao rascunho').click()
    await expect(composer).toHaveValue(draft.replace(original,corrected))
    await expect(composer).toBeFocused()
    await capture('applied')
    await button('Undo writing edit','Desfazer edição de escrita').click()
    await expect(composer).toHaveValue(draft)
    await capture('undone')

    await open()
    await stage('Natural writing','Escrita natural')
    const natural=t("She doesn't know [[TAVERN_1]]!",'Ela desconhece o caminho, [[TAVERN_1]]!')
    reply={proposals:[{block:1,original:protectedLine,replacement:natural}]}
    await send(2)
    await button('Accept block','Aceitar trecho').click()
    await expect(modal.locator('pre').last()).toContainText(natural.replace('[[TAVERN_1]]',name))
    await capture('natural-result')
    await stage('Translation','Tradução')
    const projection=JSON.parse(encoded)
    expect([projection.sourceLanguage,projection.targetLanguage]).toEqual(pt?['pt-BR','en']:['en','pt-BR'])
    reply={proposals:[{block:1,original:protectedLine,replacement:t('Ela não conhece [[TAVERN_1]]!','She does not know the way, [[TAVERN_1]]!')}]}
    await send(3)
    await button('Accept block','Aceitar trecho').click()
    await expect(modal.locator('pre').last()).toContainText(t('Ela não conhece '+name,'She does not know the way, '+name))
    await capture('translation-result')
    await button('New review','Nova revisão').click()
    await stage('Translation','Tradução')
    reply={proposals:[{block:1,original:protectedLine,replacement:'Removed the marker.'}]}
    await send(4)
    await expect(modal.getByRole('alert')).toContainText(t('Invalid or incomplete','Correções inválidas ou incompletas'))
    await expect(composer).toHaveValue(draft)
    await capture('invalid-response')

    await page.reload()
    await expect(composer).toHaveValue(draft)
    await composer.fill(draft)
    await open()
    await modal.locator('summary').click()
    await expect(button('Remove saved word '+name,'Remover palavra salva '+name)).toBeVisible()
    await button('Remove saved word '+name,'Remover palavra salva '+name).click()
    await expect(button('Remove saved word '+name,'Remover palavra salva '+name)).toHaveCount(0)
    expect(repo.read()).toEqual(before)
    expect(calls).toHaveLength(4)
    expect(outside).toEqual([])
  }finally{
    await host.close()
    await new Promise<void>(resolve=>server.close(()=>resolve()))
    rmSync(root,{recursive:true,force:true})
  }
})
