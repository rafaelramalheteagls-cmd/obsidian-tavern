import {expect,test} from '@playwright/test'
import {mkdtempSync,rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {SqliteRepository} from '../../packages/database/src/index.ts'
import {EngineManager} from '../../apps/server/src/engine.ts'
import {openLocal} from '../../apps/server/src/http.ts'
import {restrictNetwork} from '../network.ts'
import {openWorkspaceNavigation} from './navigation.ts'
import {nodeRegexSandbox} from '../../apps/server/src/regex-sandbox.ts'

test.beforeAll(()=>restrictNetwork())
for(const locale of ['en','pt-BR'])for(const mobile of [false,true])test.describe(locale+' '+(mobile?'mobile':'desktop'),()=>{
  test.use({viewport:mobile?{width:390,height:844}:{width:1440,height:900},locale,isMobile:mobile,hasTouch:mobile,deviceScaleFactor:1})
  test('simulates only saved rules with explicit consent and inert output',async({page,context,request})=>{
    test.setTimeout(60000)
    page.setDefaultTimeout(6000)
    const root=mkdtempSync(join(tmpdir(),'regex-simulation-'))
    const repo=new SqliteRepository(join(root,'offline.sqlite'),undefined,true)
    const host=await openLocal(repo,undefined,true,root)
    const engine=new EngineManager(repo,Date.now,nodeRegexSandbox)
    const t=(en:string,pt:string)=>locale==='en'?en:pt
    const button=(en:string,pt:string)=>page.getByRole('button',{name:t(en,pt),exact:true})
    const title=t('Harbor','Porto')
    const create={name:t('Beacon','Farol'),pattern:'lamp',flags:'gu',replacement:'star',
      enabled:true,min:null,max:null,edit:false,placement:[2]}
    const {base}=engine.saveRegex({base:engine.create({name:title}).base,remove:[],rows:[
      {create},{create:{...create,name:t('Color','Cor'),pattern:'star',replacement:'<b>★</b>'}},
      {create:{...create,name:t('Echo','Eco'),enabled:false}}]})
    const before=repo.readPresets()
    const path='/api/engine/regex/simulate'
    const area=page.locator('.regexStudio'),panel=area.locator('.simulation')
    const run=button('Run simulation once','Simular uma vez')
    const sample='lamp lamp {{user}}'
    const errors:string[]=[]
    page.on('pageerror',e=>errors.push(e.name))
    try{
      await context.route('**/*',route=>{
        if(new URL(route.request().url()).origin===host.origin)return route.continue()
        errors.push('external');return route.abort()
      })
      await context.routeWebSocket('**/*',ws=>ws.close())
      expect((await request.post(host.origin+path,{headers:{Origin:host.origin},data:{}})).status()).toBe(401)
      await page.goto(host.link)
      await openWorkspaceNavigation(page)
      if(locale==='pt-BR')await page.getByRole('combobox',{name:'Language',exact:true}).selectOption(locale)
      await page.getByRole('link',{name:t('Preset editor','Editor de presets'),exact:true}).click()
      expect(await page.evaluate(async ({path,base})=>{
        const csrf=(await (await fetch('/api/session')).json()).csrf
        const post=async(body:string,key:string)=>(await fetch(path,{method:'POST',body,
          headers:{'Content-Type':'application/json','X-CSRF':key}})).status
        const valid=JSON.stringify({base,consent:true,selection:'all',input:'lamp',depth:0,operation:'display',placement:2})
        return [await post('{}',''),await post(JSON.stringify({input:'a'.repeat(110000)}),csrf),
          await post('{"selection":"all",'+valid.slice(1),csrf)]
      },{path,base})).toEqual([403,413,400])
      let calls=0
      page.on('request',req=>{if(req.url()===host.origin+path)calls++})
      await button('Open preset · '+title,'Abrir preset · '+title).click()
      const studio=button('Regex Studio','Estúdio de regex')
      await studio.click()
      const input=area.getByLabel(t('Synthetic text','Somente texto'))
      await input.fill(sample)
      await area.getByLabel(t('Rule name','Nome da regra')).fill('Draft')
      await expect(run).toHaveCount(0)
      page.once('dialog',d=>d.accept())
      await button('Reset rules','Redefinir regras').click()
      await expect(run).toBeEnabled()
      expect(calls).toBe(0)
      await run.click()
      await expect(panel.locator('pre')).toHaveText('star star {{user}}')
      await panel.getByLabel(t('Rules to simulate','Regras a simular')).selectOption('all')
      await expect(panel.locator('pre')).toHaveCount(0)
      await run.click()
      await expect(panel.locator('pre')).toHaveText('<b>★</b> <b>★</b> {{user}}')
      await expect(panel.locator('b')).toHaveCount(0)
      await expect(panel.locator('li')).toHaveText([
        '#1 · '+create.name+' · '+t('Applied','Aplicada')+' · 2',
        '#2 · '+t('Color · Applied','Cor · Aplicada')+' · 2',
        '#3 · '+t('Echo · Disabled','Eco · Desativada')+' · 0'])
      expect(calls).toBe(2)
      await panel.evaluate(el=>el.scrollIntoView({block:'center'}))
      expect(await panel.evaluate(el=>el.scrollWidth<=el.clientWidth&&document.documentElement.scrollWidth<=innerWidth)).toBe(true)
      await page.screenshot({path:'test-results/obs-014.2b.2/'+(mobile?'mobile':'desktop')+'-'+locale+'.png',animations:'disabled'})
      await page.route('**'+path,route=>route.fulfill({json:{status:'timeout',text:sample,trace:[]}}),{times:1})
      await run.click()
      await expect(panel.getByRole('status')).toHaveText(t('Time limit reached','Tempo esgotado'))
      await expect(input).toHaveValue(sample)
      await expect(panel.locator('pre')).toHaveCount(0)
      for(const action of ['cancel','change','leave']){
        let release!:()=>void
        const gate=new Promise<void>(resolve=>{release=resolve})
        await page.route('**'+path,async route=>{
          await gate
          await route.fulfill({json:{status:'ok',text:'late',trace:[]}}).catch(()=>{})
        },{times:1})
        const sent=page.waitForRequest(host.origin+path)
        await run.click()
        await sent
        if(action==='cancel'){
          await button('Cancel simulation','Cancelar simulação').click()
          await expect(panel.getByRole('status')).toHaveText(t('Cancelled','Cancelada'))
        }else if(action==='change')await input.fill('changed')
        else await button('Preset Library','Biblioteca de presets').click()
        release()
        if(action==='leave'){
          await expect(panel).toHaveCount(0)
          await studio.click()
          await expect(input).toHaveValue('')
          await expect(run).toBeDisabled()
        }else await expect(run).toBeEnabled()
        await expect(panel.locator('pre')).toHaveCount(0)
      }
      expect(repo.readPresets()).toEqual(before)
      expect(engine.read(base).history).toHaveLength(2)
      expect(errors).toEqual([])
    }finally{
      await host.close()
      rmSync(root,{recursive:true,force:true})
    }
  })
})
