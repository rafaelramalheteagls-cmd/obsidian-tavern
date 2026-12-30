import {test,expect} from '@playwright/test'
import {mkdtempSync,rmSync,writeFileSync} from 'node:fs'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import {workspaceDefaults} from '../../packages/contracts/src/index.ts'
import {SqliteRepository} from '../../packages/database/src/index.ts'
import {openLocal} from '../../apps/server/src/http.ts'
import {Narrative} from '../../apps/server/src/index.ts'
import {goBack} from '../../apps/android/src/back.ts'
import {restrictNetwork} from '../network.ts'

test.beforeAll(()=>restrictNetwork())
for(const [language,layout] of [['en','desktop'],['pt-BR','mobile']] as const)test.describe(language+' '+layout,()=>{
  const mobile=layout==='mobile',pt=language==='pt-BR',t=(en:string,other:string)=>pt?other:en
  test.use({viewport:mobile?{width:390,height:844}:{width:1366,height:850},isMobile:mobile,hasTouch:mobile,deviceScaleFactor:1,locale:language})
  test('a long text is edited in a large window',async({page,context})=>{
    page.setDefaultTimeout(6500)
    const root=mkdtempSync(join(tmpdir(),'expand-editor-')),repo=new SqliteRepository(join(root,'stories.sqlite'),undefined,true)
    const app=new Narrative(repo,Date.now),branch=app.createSession('fixture',{key:'quay',title:'Port',presetFree:true})
    app.execute('fixture',{op:'import',key:'history',guard:app.view(branch).guard,turns:['The gate is opne.','The guard nods.']
      .map((text,index)=>({role:index%2?'assistant' as const:'user' as const,texts:[text],selected:0,at:index}))})
    writeFileSync(join(root,'workspace-preferences.json'),JSON.stringify({...workspaceDefaults,language,interfaceMode:'simple'}))
    const host=await openLocal(repo,undefined,true,root),errors:string[]=[]
    page.on('pageerror',error=>errors.push(error.message))
    const expand=page.getByRole('button',{name:t('Expand the editor','Ampliar o editor')}),shot=(name:string)=>page.screenshot({path:'test-results/expand-editor/'+name+'-'+layout+'.png',animations:'disabled'})
    try{
      await context.route('**/*',route=>new URL(route.request().url()).origin===host.origin?route.continue():route.abort())
      await page.addInitScript(locale=>localStorage.setItem('locale',locale),language)
      await page.goto(host.link)
      await expect(page.locator('.feed').getByText('The guard nods.')).toBeVisible()

      // The card of a character: every long field has it.
      await page.evaluate(()=>{location.hash='#characters'})
      await page.getByRole('button',{name:t('New character','Novo personagem'),exact:true}).first().click()
      await page.getByRole('button',{name:t('Definition','Definição'),exact:true}).click()
      const description=t('Description','Descrição'),field=page.getByRole('textbox',{name:description,exact:true}),large=page.getByRole('dialog',{name:description})
      await expect(expand).toHaveCount(await page.locator('.characterEditor textarea').count())
      const long=Array.from({length:60},(_,line)=>'Line '+line+' of the narrator.').join('\n')
      await field.fill(long)
      await field.evaluate((node:HTMLTextAreaElement)=>node.setSelectionRange(5,6))
      await shot('field')
      await expand.first().click()
      const text=large.getByRole('textbox')
      await expect(text).toBeFocused()
      await expect(text).toHaveValue(long)
      const box=(await text.boundingBox())!,view=page.viewportSize()!
      expect(box.width).toBeGreaterThan(Math.min(1000,view.width-80))
      expect(box.height).toBeGreaterThan(view.height*.7)
      expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBe(view.width)
      // The cursor came along, and what is written shows in the field at once.
      await page.keyboard.type('00')
      await shot('large')
      await large.getByRole('button',{name:t('Done','Pronto')}).click()
      await expect(large).toHaveCount(0)
      await expect(field).toHaveValue(long.replace('Line 0','Line 00'))
      await expect(expand.first()).toBeFocused()
      // Escape on a computer and Back on a phone keep the text as well.
      await expand.first().click()
      await text.fill('Short.')
      if(mobile)await page.evaluate(goBack);else await page.keyboard.press('Escape')
      await expect(large).toHaveCount(0)
      await expect(field).toHaveValue('Short.')
    }finally{await host.close();rmSync(root,{recursive:true,force:true})}
    expect(errors).toEqual([])
  })
  test('a window over the window of a message leaves that one open',async({page,context})=>{
    page.setDefaultTimeout(6500)
    const root=mkdtempSync(join(tmpdir(),'expand-message-')),repo=new SqliteRepository(join(root,'stories.sqlite'),undefined,true)
    const app=new Narrative(repo,Date.now),branch=app.createSession('fixture',{key:'quay',title:'Port',presetFree:true})
    app.execute('fixture',{op:'import',key:'history',guard:app.view(branch).guard,turns:['The gate is opne.','The guard nods.']
      .map((text,index)=>({role:index%2?'assistant' as const:'user' as const,texts:[text],selected:0,at:index}))})
    writeFileSync(join(root,'workspace-preferences.json'),JSON.stringify({...workspaceDefaults,language,interfaceMode:'simple'}))
    const host=await openLocal(repo,undefined,true,root)
    try{
      await context.route('**/*',route=>new URL(route.request().url()).origin===host.origin?route.continue():route.abort())
      await page.addInitScript(locale=>localStorage.setItem('locale',locale),language)
      await page.goto(host.link)
      const row=page.locator('.feed .messageBody').filter({hasText:'The gate is opne.'}),edit=row.getByRole('button',{name:t('Edit','Editar'),exact:true})
      if(!await edit.isVisible())await row.getByRole('button',{name:t('More message actions','Mais ações da mensagem')}).click()
      await edit.click()
      await page.getByRole('button',{name:t('Expand the editor','Ampliar o editor')}).click()
      await page.screenshot({path:'test-results/expand-editor/message-'+layout+'.png',animations:'disabled'})
      await page.locator('.expandedEditor textarea').fill('The gate is open.')
      if(mobile)await page.evaluate(goBack);else await page.keyboard.press('Escape')
      await expect(page.locator('.expandedEditor')).toHaveCount(0)
      await expect(page.getByRole('dialog').getByRole('textbox')).toHaveValue('The gate is open.')
      await page.screenshot({path:'test-results/expand-editor/message-small-'+layout+'.png',animations:'disabled'})
      await page.getByRole('dialog').getByRole('button',{name:t('Save edit','Salvar edição')}).click()
      await expect(page.locator('.feed .messageBody').filter({hasText:'The gate is open.'})).toHaveCount(1)
    }finally{await host.close();rmSync(root,{recursive:true,force:true})}
  })
})
