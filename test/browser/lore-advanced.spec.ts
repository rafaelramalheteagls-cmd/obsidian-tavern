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
    test('edits advanced activation, tunes session runtime settings and previews recursion',async({page,context})=>{
      const root=mkdtempSync(join(tmpdir(),'lore-advanced-'))
      const repo=new SqliteRepository(join(root,'stories.sqlite'),undefined,true)
      const studio=new LorebookStudio(repo),app=new Narrative(repo,Date.now)
      const session=app.createSession('fixture',{key:'quay',title:'Port',presetFree:true})
      const book=studio.save({name:'Chain',entries:[
        {keys:['/\\bharbou?r\\b/i'],enabled:true,content:'The ledger is here.',order:20,comment:'Harbor'},
        {keys:['ledger'],enabled:true,content:'A clerk keeps it.',order:10,comment:'Ledger'}]})
      const pin={book:book.summary.id,revision:book.revision}
      studio.bind({kind:'session',id:session,expectedRevision:session,pins:[pin]})
      const host=await openLocal(repo,undefined,true,root)
      const errors:string[]=[]
      page.on('pageerror',error=>errors.push(error.name))
      const button=(name:string)=>page.getByRole('button',{name,exact:true})
      const field=(name:string)=>page.getByLabel(name,{exact:true})
      page.setDefaultTimeout(6500)
      try{
        await context.route('**/*',route=>new URL(route.request().url()).origin===host.origin?route.continue():route.abort())
        await context.routeWebSocket('**/*',ws=>ws.close())
        await page.addInitScript(locale=>localStorage.setItem('locale',locale),language)
        await page.goto(host.link)
        await openWorkspaceNavigation(page)
        await page.getByRole('link',{name:t('Lorebook Studio','Estúdio de livros de mundo (lorebooks)'),exact:true}).click()

        // Simulator: recursion is opt-in and reported per step.
        await button(t('Simulator','Simulador')).click()
        await page.getByRole('combobox',{name:t('Add saved revision','Adicionar revisão salva'),exact:true}).selectOption(book.revision)
        await page.getByRole('textbox',{name:t('Scan text','Texto para busca'),exact:true}).fill('The HARBOUR wakes.')
        const run=button(t('Run simulation','Simular'))
        await run.click()
        const panel=page.locator('.loreSimulation')
        await expect(panel.getByRole('status')).toContainText(t('Included 1 · Excluded 1','Incluídas 1 · Excluídas 1'))
        await field(t('Recursive scanning (3 steps)','Busca recursiva (3 passos)')).check()
        await run.click()
        await expect(panel.getByRole('status')).toContainText(t('Included 2 · Excluded 0','Incluídas 2 · Excluídas 0'))
        await expect(panel).toContainText(t('Recursion · step 1','Recursão · passo 1'))
        expect(await panel.evaluate(node=>node.scrollWidth<=node.clientWidth)).toBe(true)

        // Entry editor: advanced rules are collapsed by default and saved as SillyTavern fields.
        await button(t('Library','Biblioteca')).click()
        await button('Chain').click()
        await button('Harbor').click()
        const advanced=page.locator('.loreEntries details.loreAdvanced').first()
        await expect(advanced).not.toHaveAttribute('open')
        await advanced.locator('summary').click()
        await field(t('Sticky (messages)','Persistência (mensagens)')).fill('3')
        await field(t('Inclusion groups (comma-separated)','Grupos de inclusão (separados por vírgula)')).fill('dock')
        // Impersonate and quiet stay editable for export but are marked unavailable; alone they keep the entry inactive.
        const impersonate=page.getByRole('checkbox',{name:t('Impersonate (unavailable at runtime)','Interpretar usuário (indisponível no runtime)')})
        await impersonate.check()
        const notice=page.locator('.loreAdvanced [role=note]')
        await expect(notice).toContainText(t('this entry will not activate','esta entrada não será ativada'))
        await field(t('Continue','Continuar')).check()
        await expect(notice).toHaveCount(0)
        await impersonate.uncheck()
        await expect(page.locator('.loreEntries')).toContainText(t('Saved entry: active rules','Entrada salva: regras ativas'))
        expect(await page.locator('.loreStudio .lorePanel').last().evaluate(node=>node.scrollWidth<=node.clientWidth)).toBe(true)
        await page.screenshot({path:'test-results/lore-advanced/'+layout+'-'+language+'-entry.png',animations:'disabled'})
        await button(t('Save revision','Salvar revisão')).click()
        await expect(page.getByRole('status').first()).toContainText(t('Revision saved.','Revisão salva.'))
        const saved=studio.read({book:book.summary.id})
        expect(saved.entries[0]?.rules).toEqual({sticky:3,group:'dock',triggers:['continue']})

        // Session runtime settings: share of context, default depth and recursion.
        await button(t('Bindings','Vínculos')).click()
        await page.getByRole('combobox',{name:t('Binding target','Destino do vínculo'),exact:true}).selectOption('session:'+session)
        const settings=page.locator('.runtimeConsent details.loreAdvanced')
        await settings.locator('summary').click()
        await page.getByRole('combobox',{name:t('Budget type','Tipo de orçamento'),exact:true}).selectOption('percent')
        await field(t('Share of available context (%)','Parte do contexto disponível (%)')).fill('40')
        await field(t('Token cap (0 = none)','Limite de tokens (0 = nenhum)')).fill('900')
        await field(t('Default scan depth (messages)','Profundidade de busca padrão (mensagens)')).fill('4')
        await field(t('Recursive scanning','Busca recursiva')).check()
        await button(t('Save bindings','Salvar vínculos')).click()
        await expect(page.getByRole('status').first()).toContainText(t('Bindings saved.','Vínculos salvos.'))
        expect(studio.binding({kind:'session',id:session}).settings).toEqual({budget:{kind:'percent',percent:40,cap:900},
          scanDepth:4,recursion:{enabled:true,maxSteps:3}})
        await page.screenshot({path:'test-results/lore-advanced/'+layout+'-'+language+'-settings.png',animations:'disabled'})
        expect(errors).toEqual([])
      }finally{await host.close();rmSync(root,{recursive:true,force:true})}
    })
  })
}
