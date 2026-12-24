import {test,expect} from '@playwright/test'
import {mkdtempSync,rmSync} from 'node:fs'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import {SqliteRepository} from '../../packages/database/src/index.ts'
import {openLocal} from '../../apps/server/src/http.ts'
import {LorebookStudio} from '../../apps/server/src/lorebooks.ts'
import {v2Fixture} from '../fixtures/card-fixtures.ts'
import {restrictNetwork} from '../network.ts'
import {openWorkspaceNavigation,openSettingsPart} from './navigation.ts'

// Synthetic standalone 1.19.1 shape with template defaults; the last entry carries an active unsupported rule.
const template={keysecondary:[],comment:'',constant:false,vectorized:false,selective:true,selectiveLogic:0,addMemo:true,
  order:100,position:0,disable:false,probability:100,useProbability:true,depth:4,outletName:'',group:'',
  scanDepth:null,caseSensitive:null,matchWholeWords:null,useGroupScoring:null,automationId:'',role:null,
  sticky:null,cooldown:null,delay:null,triggers:[]}
const words=['harbor','lantern','ferry','tide','gull']
const standalone={name:'Synthetic Coast',entries:Object.fromEntries(words.map((word,uid)=>[uid,{...template,uid,key:[word],
  content:'Synthetic '+word+' note.',order:100-uid,...(uid===4?{vectorized:true}:{})}]))}

test.beforeAll(()=>restrictNetwork())
for(const language of ['en','pt-BR'])for(const layout of ['desktop','mobile']){
  test.describe(language+' '+layout,()=>{
    const mobile=layout==='mobile',t=(en:string,pt:string)=>language==='en'?en:pt
    test.use({viewport:mobile?{width:390,height:844}:{width:1440,height:900},isMobile:mobile,hasTouch:mobile,deviceScaleFactor:1,locale:language})
    test('import attaches the embedded book by default and the simulator names blocking fields',async({page,context})=>{
      test.setTimeout(45000)
      page.setDefaultTimeout(6500)
      const root=mkdtempSync(join(tmpdir(),'lore-compat-'))
      const repo=new SqliteRepository(join(root,'stories.sqlite'),undefined,true)
      const studio=new LorebookStudio(repo)
      const staged=studio.stage('fixture',{dialect:'sillytavern-1.19.1',text:JSON.stringify(standalone)})
      const book=studio.confirm('fixture',{ticket:staged.ticket,accept:true})
      const host=await openLocal(repo,undefined,true,root)
      const errors:string[]=[]
      page.on('pageerror',error=>errors.push(error.name))
      const button=(name:string)=>page.getByRole('button',{name,exact:true})
      const prefix='test-results/obs-014.4a.1/'+layout+'-'+language
      const fits=async()=>expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBe(page.viewportSize()!.width)
      try{
        await context.route('**/*',route=>new URL(route.request().url()).origin===host.origin?route.continue():route.abort())
        await context.routeWebSocket('**/*',ws=>ws.close())
        await page.goto(host.link)
        await openWorkspaceNavigation(page)
        if(language!=='en'){
          await button('API Connections').click()
          await openSettingsPart(page,'Language')
          await page.getByLabel('Interface language',{exact:true}).selectOption(language)
          await openWorkspaceNavigation(page)
        }
        await page.getByRole('link',{name:t('Characters','Personagens'),exact:true}).click()
        await button(t('Import card','Importar cartão')).click()
        await page.getByLabel(t('Select card file','Selecionar arquivo do cartão'),{exact:true})
          .setInputFiles({name:'synthetic-v2.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(v2Fixture()))})
        const association=page.locator('.loreAssociation')
        const attach=association.getByRole('checkbox')
        await expect(attach).toBeChecked()
        await expect(association).toContainText(t('Create the lorebook and attach it to this character','Criar o lorebook e vinculá-lo a este personagem'))
        await association.scrollIntoViewIfNeeded()
        await fits()
        await page.screenshot({path:prefix+'-import.png',animations:'disabled'})
        await button(t('Confirm import','Confirmar importação')).click()
        await expect(page.getByRole('heading',{name:t('Import complete','Importação concluída')})).toBeVisible()
        const library=repo.readLibrary(),character=Object.values(library.characters)[0]!
        const pins=library.characterRevisions[character.revision]!.lorebooks
        expect(pins).toHaveLength(1)
        expect(studio.catalog().books).toHaveLength(2)

        await openWorkspaceNavigation(page)
        await page.getByRole('link',{name:t('Lorebooks','Livros de mundo (lorebooks)'),exact:true}).click()
        const simulator=button(t('Simulator','Simulador'))
        await expect(simulator).toBeEnabled()
        await simulator.press('Enter')
        await page.getByRole('combobox',{name:t('Add saved revision','Adicionar revisão salva'),exact:true}).selectOption(book.revision)
        await page.getByRole('textbox',{name:t('Scan text','Texto para busca'),exact:true}).fill(words.join(' '))
        await page.getByRole('spinbutton',{name:t('Lore budget (tokens)','Orçamento de lore (tokens)'),exact:true}).fill('4096')
        await button(t('Run simulation','Simular')).press('Enter')
        const panel=page.locator('.loreSimulation')
        await expect(panel.getByRole('status')).toContainText(t('Included 4 · Excluded 1','Incluídas 4 · Excluídas 1'))
        await expect(panel).toContainText(t('Blocking fields','Campos bloqueantes')+': unmapped/vectorized')
        await expect(panel.locator('li strong').filter({hasText:t('Included','Incluída')})).toHaveCount(4)
        if(mobile)await panel.locator('li').last().evaluate(node=>node.scrollIntoView({block:'end'}))
        else await panel.getByRole('status').evaluate(node=>node.scrollIntoView({block:'start'}))
        await fits()
        await page.screenshot({path:prefix+'-simulator.png',animations:'disabled'})
        expect(errors).toEqual([])
      }finally{await host.close();rmSync(root,{recursive:true,force:true})}
    })
  })
}
