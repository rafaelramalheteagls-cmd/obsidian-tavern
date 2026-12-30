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
    test('simulates saved revisions and guarded branch pins by keyboard',async({page,context})=>{
      const root=mkdtempSync(join(tmpdir(),'lore-preview-'))
      const repo=new SqliteRepository(join(root,'stories.sqlite'),undefined,true)
      const studio=new LorebookStudio(repo),app=new Narrative(repo,Date.now)
      const session=app.createSession('fixture',{key:'quay',title:'Port',presetFree:true})
      const key=t('beacon','farol')
      const book=studio.save({name:t('Harbor Almanac','Almanaque do porto'),entries:[
        {keys:[key],content:'Green light',order:90,position:'at-depth',depth:2},
        {keys:['tide'],content:'Low tide',order:70,position:'at-depth',depth:129}]})
      const pin={book:book.summary.id,revision:book.revision}
      const bound=studio.bind({kind:'session',id:session,expectedRevision:session,pins:[pin]})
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
        await page.getByRole('link',{name:t('Lorebooks','Livros de mundo (lorebooks)'),exact:true}).click()
        const simulator=button(t('Simulator','Simulador'))
        await expect(simulator).toBeEnabled()
        await simulator.press('Enter')
        await select(t('Add saved revision','Adicionar revisão salva')).selectOption(book.revision)
        const scan=page.getByRole('textbox',{name:t('Scan text','Texto para busca'),exact:true})
        await scan.fill(t('A beacon marks the harbor.','Um farol sinaliza o porto.'))
        const budget=page.getByRole('spinbutton',{name:t('Lore budget (tokens)','Orçamento de lore (tokens)'),exact:true})
        await budget.fill('0')
        const run=button(t('Run simulation','Simular'))
        await run.press('Enter')
        const panel=page.locator('.loreSimulation')
        await expect(panel).toContainText(t('Over budget','Acima do orçamento'))
        await budget.fill('64')
        await scan.focus()
        await page.keyboard.press('Tab')
        await expect(button(t('Expand the editor','Ampliar o editor'))).toBeFocused()
        await page.keyboard.press('Tab')
        await expect(button(t('Remove Harbor Almanac · Revision 1','Remover Almanaque do porto · Revisão 1'))).toBeFocused()
        await page.keyboard.press('Tab')
        await expect(run).toBeFocused()
        await page.keyboard.press('Enter')
        const status=panel.getByRole('status')
        await expect(status).toContainText(t('Included 1 · Excluded 1','Incluídas 1 · Excluídas 1'))
        await expect(status).toContainText(/\d+ \/ 64 /)
        await expect(status).toBeFocused()
        await expect(panel).toContainText(t('Primary match — yes','Correspondência primária — sim'))
        await expect(panel).toContainText(t('Unsupported rule — Placement','Regra incompatível — Posicionamento'))
        await expect(panel).toContainText(t('At depth 2','Na profundidade 2'))
        await expect(panel.locator('li')).toHaveCount(2)
        await panel.locator('summary').first().press('Enter')
        await expect(panel.locator('li').first().locator('details[open]')).toContainText(t('Scan depth 6','Profundidade de busca 6'))
        await panel.locator('summary').first().press('Enter')
        expect(await panel.evaluate(node=>node.scrollWidth<=node.clientWidth)).toBe(true)
        await panel.evaluate(node=>node.scrollIntoView({block:'start'}))
        const prefix='test-results/obs-013.3b1/'+layout+'-'+language
        await page.screenshot({path:prefix+'.png',animations:'disabled'})
        if(mobile){
          await status.evaluate(node=>node.scrollIntoView({block:'start'}))
          await page.screenshot({path:prefix+'-results.png',animations:'disabled'})
        }
        await select(t('Scan source','Fonte da busca')).selectOption(session)
        await expect(scan).toHaveCount(0)
        await run.press('Enter')
        await expect(status).toContainText(t('Included 0 · Excluded 2','Incluídas 0 · Excluídas 2'))
        studio.bind({kind:'session',id:session,expectedRevision:bound.revision,pins:[]})
        await run.press('Enter')
        await expect(panel.getByRole('alert')).toContainText(t('Selection changed','A seleção mudou'))
        await expect(panel.getByRole('alert')).toBeFocused()
        await expect(panel.locator('li')).toHaveCount(0)
        await button(t('Reload selections','Recarregar seleções')).press('Enter')
        await expect(scan).toBeEnabled()
        await expect(run).toBeDisabled()
        expect(errors).toEqual([])
      }finally{await host.close();rmSync(root,{recursive:true,force:true})}
    })
  })
}
