import {test,expect} from '@playwright/test'
import {mkdtempSync,rmSync} from 'node:fs'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import {SqliteRepository} from '../../packages/database/src/index.ts'
import {openLocal} from '../../apps/server/src/http.ts'
import {Narrative} from '../../apps/server/src/index.ts'
import {LorebookStudio} from '../../apps/server/src/lorebooks.ts'
import {restrictNetwork} from '../network.ts'
import {openWorkspaceNavigation} from './navigation.ts'

test.beforeAll(()=>restrictNetwork())
for(const language of ['en','pt-BR'])for(const layout of ['desktop','mobile']){
  test.describe(language+' '+layout,()=>{
    const mobile=layout==='mobile',t=(en:string,pt:string)=>language==='en'?en:pt
    test.use({viewport:mobile?{width:390,height:844}:{width:1440,height:900},isMobile:mobile,hasTouch:mobile,deviceScaleFactor:1,locale:language})
    test('consents to pinned revisions and inspects compiled lore',async({page,context})=>{
      const root=mkdtempSync(join(tmpdir(),'lore-preview-'))
      const repo=new SqliteRepository(join(root,'stories.sqlite'),undefined,true)
      const studio=new LorebookStudio(repo),app=new Narrative(repo,Date.now)
      const session=app.createSession('fixture',{key:'quay',title:'Port',presetFree:true})
      const key=t('beacon','farol')
      const book=studio.save({name:t('Harbor Almanac','Almanaque do porto'),entries:[
        {keys:[key],enabled:true,constant:true,content:'Green light',order:90,position:'before-character'},
        {keys:['tide'],enabled:true,content:'Low tide',order:70,position:'authors-note-start'}]})
      const pin={book:book.summary.id,revision:book.revision}
      studio.bind({kind:'session',id:session,expectedRevision:session,pins:[pin]})
      const host=await openLocal(repo,undefined,true,root)
      const errors:string[]=[]
      page.on('pageerror',error=>errors.push(error.name))
      const button=(name:string)=>page.getByRole('button',{name,exact:true})
      const select=(name:string)=>page.getByRole('combobox',{name,exact:true})
      page.setDefaultTimeout(6500)
      try{
        await context.route('**/*',route=>new URL(route.request().url()).origin===host.origin?route.continue():route.abort())
        await context.routeWebSocket('**/*',ws=>ws.close())
        await page.addInitScript(locale=>localStorage.setItem('locale',locale),language)
        await page.goto(host.link)
        await openWorkspaceNavigation(page)
        await page.getByRole('link',{name:t('Lorebook Studio','Estúdio de livros de mundo (lorebooks)'),exact:true}).click()
        await button(t('Bindings','Vínculos')).click()
        await select(t('Binding target','Destino do vínculo')).selectOption('session:'+session)
        const enable=button(t('Enable runtime lore','Ativar lore na geração'))
        const disable=button(t('Disable runtime lore','Desativar lore na geração'))
        await expect(page.locator('.lorePins')).toContainText(book.revision)
        await enable.press('Enter')
        await expect(disable).toBeEnabled()
        await disable.press('Enter')
        await expect(enable).toBeEnabled()
        await enable.press('Enter')
        await expect(disable).toBeEnabled()
        const prefix='test-results/obs-013.3b2/'+layout+'-'+language
        const consent=page.locator('.runtimeConsent')
        await consent.evaluate(node=>node.scrollIntoView({block:'center'}))
        await page.screenshot({path:prefix+'-consent.png',animations:'disabled'})
        await page.goto(host.origin)
        await button(t('Inspect prompt','Inspecionar prompt')).click()
        const report=page.locator('#inspect-overview .runtimeReport')
        await expect(report).toContainText(t('Included','Incluída'))
        await expect(report).toContainText(t('Placement unavailable','Posição indisponível'))
        await report.locator('summary').first().press('Enter')
        await expect(report).toContainText(book.revision)
        await report.evaluate(node=>node.scrollIntoView({block:'center'}))
        expect(await report.evaluate(node=>node.scrollWidth<=node.clientWidth)).toBe(true)
        await page.screenshot({path:prefix+'-inspection.png',animations:'disabled'})
        await button(t('Close','Fechar')).click()
        const input=page.getByRole('textbox',{name:t('Write a message…','Escreva uma mensagem…')})
        await input.fill(key)
        await input.press('Enter')
        await expect(button(t('New alternative','Nova alternativa'))).toBeVisible({timeout:15000})
        await button(t('Inspect prompt','Inspecionar prompt')).click()
        await expect(report).toContainText(t('Included','Incluída'))
        await expect(page.locator('#inspect-history .runtimeReport')).toContainText(book.revision)
        expect(Object.values(repo.read().attempts).some(item=>item.status==='accepted'&&item.lorePlan?.runtime.pins[0]?.revision===book.revision)).toBe(true)
        expect(errors).toEqual([])
      }finally{await host.close();rmSync(root,{recursive:true,force:true})}
    })
  })
}
