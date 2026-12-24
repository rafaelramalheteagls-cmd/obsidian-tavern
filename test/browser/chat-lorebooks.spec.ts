import {test,expect} from '@playwright/test'
import {mkdtempSync,rmSync,writeFileSync} from 'node:fs'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import {workspaceDefaults} from '../../packages/contracts/src/index.ts'
import {SqliteRepository} from '../../packages/database/src/index.ts'
import {openLocal} from '../../apps/server/src/http.ts'
import {Narrative} from '../../apps/server/src/index.ts'
import {LorebookStudio} from '../../apps/server/src/lorebooks.ts'
import {restrictNetwork} from '../network.ts'
import {closeDetails,openDetails} from './navigation.ts'

test.beforeAll(()=>restrictNetwork())
for(const [language,layout] of [['en','desktop'],['pt-BR','mobile']] as const)test.describe(language+' '+layout,()=>{
  const mobile=layout==='mobile',pt=language==='pt-BR',t=(en:string,other:string)=>pt?other:en
  test.use({viewport:mobile?{width:390,height:844}:{width:1000,height:900},isMobile:mobile,hasTouch:mobile,deviceScaleFactor:1,locale:language})
  test('a lorebook is turned on inside the chat with one press',async({page,context})=>{
    page.setDefaultTimeout(6500)
    const root=mkdtempSync(join(tmpdir(),'chat-lore-')),repo=new SqliteRepository(join(root,'stories.sqlite'),undefined,true)
    const studio=new LorebookStudio(repo),session=new Narrative(repo,Date.now).createSession('fixture',{key:'quay',title:'Port',presetFree:true})
    writeFileSync(join(root,'workspace-preferences.json'),JSON.stringify({...workspaceDefaults,language,interfaceMode:'simple'}))
    const host=await openLocal(repo,undefined,true,root),errors:string[]=[]
    page.on('pageerror',error=>errors.push(error.message))
    const save=(name:string)=>studio.save({name,entries:[{keys:['beacon'],enabled:true,constant:false,content:'Green light on the quay.',order:90,position:'before-character'}]})
    const panel=page.getByRole('region',{name:t('Lorebooks in this chat','Lorebooks desta conversa')})
    const book=(name:string)=>panel.getByRole('checkbox',{name,exact:true})
    try{
      await context.route('**/*',route=>new URL(route.request().url()).origin===host.origin?route.continue():route.abort())
      await page.addInitScript(locale=>localStorage.setItem('locale',locale),language)
      await page.goto(host.link)
      await openDetails(page,pt)
      await expect(page.getByRole('heading',{name:t('Characters in this chat','Personagens desta conversa')})).toBeVisible()
      await closeDetails(page,pt)
      await expect(panel).toHaveCount(0)
      save('Harbor Almanac');save('Área do cais')
      await openDetails(page,pt)
      await expect(book('Harbor Almanac')).not.toBeChecked()
      expect(await book('Harbor Almanac').evaluate(node=>node.closest('label')!.getBoundingClientRect().height)).toBeGreaterThanOrEqual(44)
      await book('Harbor Almanac').click()
      await expect(panel.getByRole('status')).toHaveText(t('1 lorebook on','1 lorebook ligado'))
      expect(studio.binding({kind:'session',id:session})).toMatchObject({runtime:true,pins:[{}]})
      await book('Área do cais').click()
      await expect(panel.getByRole('status')).toHaveText(t('2 lorebooks on','2 lorebooks ligados'))
      await book('Harbor Almanac').click()
      await expect(panel.getByRole('status')).toHaveText(t('1 lorebook on','1 lorebook ligado'))
      await expect(book('Área do cais')).toBeChecked()
      expect(await panel.evaluate(node=>node.scrollWidth<=node.clientWidth)).toBe(true)
      await panel.scrollIntoViewIfNeeded()
      await page.screenshot({path:'test-results/chat-lorebooks/'+layout+'-'+language+'.png',animations:'disabled'})

      // The next message is written with it. Closing the details gives the focus back to their button first.
      await closeDetails(page,pt)
      await expect(page.locator('[aria-controls=workspace-details]:focus,.toolButton:focus')).toHaveCount(1)
      const input=page.getByRole('textbox',{name:t('Write a message…','Escreva uma mensagem…')})
      await input.fill('The beacon')
      await input.press('Enter')
      await expect.poll(()=>Object.values(repo.read().attempts).filter(item=>item.status==='accepted'&&item.lorePlan?.runtime.pins.length===1).length,{timeout:15000}).toBe(1)

      // More books than fit at a glance can be searched, without accents.
      for(let index=0;index<8;index++)save('Map '+index)
      await openDetails(page,pt)
      await expect(panel.getByRole('checkbox')).toHaveCount(10)
      await panel.getByRole('searchbox',{name:t('Search lorebooks','Buscar lorebooks')}).fill('area')
      await expect(panel.getByRole('checkbox')).toHaveCount(1)
      await panel.getByRole('button',{name:t('Create, import or edit','Criar, importar ou editar')}).click()
      await expect(page.getByRole('heading',{name:t('Lorebooks','Livros de mundo (lorebooks)'),exact:true})).toBeVisible()
      expect(errors).toEqual([])
    }finally{await host.close();rmSync(root,{recursive:true,force:true})}
  })
})
