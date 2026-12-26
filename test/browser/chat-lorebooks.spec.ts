import {test,expect} from '@playwright/test'
import {mkdtempSync,rmSync,writeFileSync} from 'node:fs'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import {workspaceDefaults} from '../../packages/contracts/src/index.ts'
import {SqliteRepository} from '../../packages/database/src/index.ts'
import {openLocal} from '../../apps/server/src/http.ts'
import {Narrative} from '../../apps/server/src/index.ts'
import {CharacterLibraryService} from '../../apps/server/src/characters.ts'
import {LorebookStudio} from '../../apps/server/src/lorebooks.ts'
import {restrictNetwork} from '../network.ts'
import {closeDetails,openDetails,openWorkspaceNavigation} from './navigation.ts'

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
      await input.press('Control+Enter')
      await expect.poll(()=>Object.values(repo.read().attempts).filter(item=>item.status==='accepted'&&item.lorePlan?.runtime.pins.length===1).length,{timeout:15000}).toBe(1)

      // More books than fit at a glance can be searched, without accents.
      for(let index=0;index<8;index++)save('Map '+index)
      await openDetails(page,pt)
      await expect(panel.getByRole('checkbox')).toHaveCount(10)
      await panel.getByRole('searchbox',{name:t('Search lorebooks','Buscar lorebooks')}).fill('area')
      await expect(panel.getByRole('checkbox')).toHaveCount(1)
      await panel.getByRole('button',{name:t('Create, import or edit','Criar, importar ou editar')}).click()
      await expect(page.getByRole('heading',{name:t('Lorebooks','Livros de mundo (lorebooks)'),exact:true})).toBeVisible()
      // An edit reaches this chat, and the next message goes out without reloading anything.
      await page.getByRole('button',{name:'Área do cais',exact:true}).click()
      await page.getByRole('textbox',{name:t('Description','Descrição'),exact:true}).fill('Edited')
      await page.getByRole('button',{name:t('Save revision','Salvar revisão'),exact:true}).click()
      await expect(page.getByText(t('1 chat now uses this version.','1 conversa já usa esta versão.'))).toBeVisible()
      await expect(page.getByRole('button',{name:t('Library','Biblioteca'),exact:true})).toBeEnabled()
      await page.evaluate(()=>{location.hash='#chat'})
      await input.fill('Again')
      await input.press('Control+Enter')
      const area=studio.catalog().books.find(item=>item.name==='Área do cais')!
      expect(area.number).toBe(2)
      await expect.poll(()=>Object.values(repo.read().attempts).filter(item=>item.status==='accepted'&&item.lorePlan?.runtime.pins[0]?.revision===area.revision).length,{timeout:15000}).toBe(1)
      expect(errors).toEqual([])
    }finally{await host.close();rmSync(root,{recursive:true,force:true})}
  })

  test('a character brings its lorebooks to new chats, unless the owner leaves them out',async({page,context})=>{
    page.setDefaultTimeout(6500)
    const root=mkdtempSync(join(tmpdir(),'character-lore-')),repo=new SqliteRepository(join(root,'stories.sqlite'),undefined,true)
    const studio=new LorebookStudio(repo)
    new CharacterLibraryService(repo,()=>true).save({fields:{name:'Vera',kind:'character',description:'Keeps the light.',personality:'',scenario:'',firstMessage:'Welcome.',
      alternateGreetings:[],exampleDialogue:'',systemPrompt:'',postHistoryInstructions:'',creatorNotes:'',privateNotes:'',creator:'',characterVersion:'',
      lorebook:null,extensions:{},avatar:null,cover:null},tags:[],collections:[]})
    studio.save({name:'Harbor Almanac',entries:[{keys:['beacon'],enabled:true,constant:false,content:'Green light.',order:90,position:'before-character'}]})
    writeFileSync(join(root,'workspace-preferences.json'),JSON.stringify({...workspaceDefaults,language,interfaceMode:'simple'}))
    const host=await openLocal(repo,undefined,true,root),errors:string[]=[]
    page.on('pageerror',error=>errors.push(error.message))
    const button=(en:string,other:string)=>page.getByRole('button',{name:t(en,other),exact:true}).filter({visible:true}).first()
    const latest=()=>Object.values(repo.read().sessions).at(-1)!
    try{
      await context.route('**/*',route=>new URL(route.request().url()).origin===host.origin?route.continue():route.abort())
      await page.addInitScript(locale=>localStorage.setItem('locale',locale),language)
      await page.goto(host.link)
      await openWorkspaceNavigation(page)
      await page.getByRole('link',{name:t('Characters','Personagens'),exact:true}).click()
      await button('Open editor','Abrir editor').click()
      const field=page.getByRole('textbox',{name:t('Name','Nome'),exact:true})
      await field.fill('Vera Lume')
      await button('Lorebook','Lorebook').click()
      const panel=page.getByRole('region',{name:t('Lorebooks for new chats','Lorebooks das conversas novas')})
      await panel.getByRole('checkbox',{name:'Harbor Almanac'}).click()
      await expect(panel.getByRole('status')).toHaveText(t('1 lorebook on','1 lorebook ligado'))
      expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true)
      await page.screenshot({path:'test-results/chat-lorebooks/editor-'+layout+'-'+language+'.png',animations:'disabled'})
      // The unsaved name is still there and saves over the revision the choice made.
      await button('Identity','Identidade').click()
      await expect(field).toHaveValue('Vera Lume')
      await button('Save character','Salvar personagem').click()
      await expect(page.getByText(t('Character saved','Personagem salvo'))).toBeVisible()

      const dialog=page.getByRole('dialog',{name:t('New chat','Nova conversa')})
      const open=async()=>{
        await page.goto(host.origin)
        await button('New chat','Nova conversa').click()
        await expect(dialog.getByRole('button',{name:t('Chat with','Conversar com')+' Vera Lume'})).toBeVisible()
      }
      await open()
      await expect(dialog.getByText('Lorebooks · Harbor Almanac')).toBeVisible()
      await page.screenshot({path:'test-results/chat-lorebooks/new-'+layout+'-'+language+'.png',animations:'disabled'})
      await dialog.getByRole('button',{name:t('Chat with','Conversar com')+' Vera Lume'}).click()
      await expect(dialog).toHaveCount(0)
      await openDetails(page,pt)
      await expect(page.getByRole('region',{name:t('Lorebooks in this chat','Lorebooks desta conversa')}).getByRole('checkbox',{name:'Harbor Almanac'})).toBeChecked()
      expect(studio.binding({kind:'session',id:latest().id})).toMatchObject({runtime:true})
      await closeDetails(page,pt)

      await open()
      await dialog.getByText(t('Options','Opções'),{exact:true}).click()
      await dialog.getByRole('checkbox',{name:t("Start with the character's lorebooks",'Começar com os lorebooks do personagem')}).uncheck()
      await expect(dialog.getByText('Lorebooks · Harbor Almanac')).toHaveCount(0)
      await dialog.getByRole('button',{name:t('Chat with','Conversar com')+' Vera Lume'}).click()
      await expect(dialog).toHaveCount(0)
      const on=Object.values(repo.read().sessions).map(({id})=>!!studio.binding({kind:'session',id}).runtime)
      expect(on.filter(Boolean)).toHaveLength(1)
      expect(on.length).toBeGreaterThan(1)
      expect(errors).toEqual([])
    }finally{await host.close();rmSync(root,{recursive:true,force:true})}
  })
})
