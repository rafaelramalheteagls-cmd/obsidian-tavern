import {expect,test} from '@playwright/test'
import {mkdtempSync,rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {SqliteRepository} from '../../packages/database/src/index.ts'
import {EngineManager} from '../../apps/server/src/engine.ts'
import {openLocal} from '../../apps/server/src/http.ts'
import {restrictNetwork} from '../network.ts'
import {openWorkspaceNavigation} from './navigation.ts'
import {Narrative} from '../../apps/server/src/index.ts'

test.beforeAll(()=>restrictNetwork())
for(const locale of ['en','pt-BR'])for(const mobile of [false,true])test.describe(locale+' '+(mobile?'mobile':'desktop'),()=>{
  test.use({viewport:mobile?{width:390,height:844}:{width:1440,height:900},locale,isMobile:mobile,hasTouch:mobile,deviceScaleFactor:1})
  test('shows only explicitly selected local display as literal text',async({page,context})=>{
    test.setTimeout(60000)
    page.setDefaultTimeout(6000)
    const root=mkdtempSync(join(tmpdir(),'local-display-'))
    const repo=new SqliteRepository(join(root,'offline.sqlite'),undefined,true)
    const host=await openLocal(repo,undefined,true,root)
    const engine=new EngineManager(repo)
    const t=(en:string,pt:string)=>locale==='en'?en:pt
    const app=new Narrative(repo,Date.now)
    const branch=app.createSession('owner',{key:'harbor',title:t('Harbor','Porto')})
    const create={name:'Light',pattern:'lamp',replacement:'<img src=x onerror=alert(1)>',flags:'gu',
      enabled:true,min:null,max:null,edit:false,placement:[2]}
    const {base}=engine.saveRegex({base:engine.create({name:'Light'}).base,rows:[{create}],remove:[]})
    engine.bind({kind:'session',target:branch,expected:app.view(branch).configuration!.id,
      binding:{...base,order:engine.read(base).draft.orders[0]!.id,strategy:'native'}})
    const attempt=app.execute('owner',{op:'begin',key:'send',mode:'normal',guard:app.view(branch).guard,text:t('Look around','Olhar ao redor')})
    app.finish('owner',attempt,'lamp','stop')
    app.execute('owner',{op:'accept',key:'accept',attempt})
    const path='/api/engine/regex/display'
    const row=page.locator('.messageBody').last()
    const button=(en:string,pt:string)=>row.getByRole('button',{name:t(en,pt),exact:true})
    const show=button('Show transformed','Mostrar transformado')
    let calls=0
    const errors:string[]=[]
    page.on('pageerror',e=>errors.push(e.name))
    page.on('request',req=>{if(req.url()===host.origin+path&&req.postDataJSON().action==='display')calls++})
    try{
      await context.route('**/*',route=>{
        if(new URL(route.request().url()).origin===host.origin)return route.continue()
        errors.push('external');return route.abort()
      })
      await context.routeWebSocket('**/*',ws=>ws.close())
      await page.goto(host.link)
      if(locale==='pt-BR'){
        await openWorkspaceNavigation(page)
        await page.getByRole('combobox',{name:'Language',exact:true}).selectOption(locale)
        await page.keyboard.press('Escape')
      }
      await button('Regex display','Exibição Regex').click()
      const consent=button('Allow local display','Permitir exibição local')
      await expect(consent).toBeVisible()
      const capture=async(stage:string)=>{
        await row.locator('.localRegex').evaluate(el=>el.scrollIntoView({block:'center'}))
        expect(await row.evaluate(el=>el.scrollWidth<=el.clientWidth&&document.documentElement.scrollWidth<=innerWidth)).toBe(true)
        await page.screenshot({path:'test-results/obs-014.3a.2/'+(mobile?'mobile':'desktop')+'-'+locale+'-'+stage+'.png',animations:'disabled'})
      }
      await capture('warning')
      await consent.click()
      await expect(show).toBeVisible()
      expect(calls).toBe(0)
      await show.click()
      const literal=row.locator('.regexLiteral')
      await expect(literal).toHaveText(create.replacement)
      await expect(literal.locator('*')).toHaveCount(0)
      await capture('result')
      await button('Show original','Mostrar original').click()
      await expect(row).toContainText('lamp')
      await show.click()
      await expect(literal).toHaveText(create.replacement)
      expect(calls).toBe(1)
      await button('Revoke consent','Revogar consentimento').click()
      await expect(consent).toBeVisible()
      await expect(literal).toHaveCount(0)
      await expect(row).toContainText('lamp')
      expect(app.view(branch).history.at(-1)?.text).toBe('lamp')
      expect(errors).toEqual([])
    }finally{
      await host.close()
      rmSync(root,{recursive:true,force:true})
    }
  })
})
