import {expect,test,type Page} from '@playwright/test'
import {mkdtempSync,writeFileSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {workspaceDefaults} from '../../packages/contracts/src/index.ts'
import {UnconnectedGateway} from '../../packages/provider-gateway/src/index.ts'
import {openLocal} from '../../apps/server/src/http.ts'
import {SqliteRepository} from '../../packages/database/src/index.ts'
import {restrictNetwork} from '../network.ts'
import {openWorkspaceNavigation} from './navigation.ts'

// The app as installed: nothing answers until an AI is connected.
test.beforeAll(()=>restrictNetwork())
for(const [viewport,language] of [[{width:1280,height:900},'en'],[{width:375,height:760},'pt-BR']] as const)
test('without an AI: example story, empty page and a clear way to connect · '+language,async({page})=>{
  const t=(en:string,pt:string)=>language==='en'?en:pt
  const shot=async(name:string)=>{if(process.env.TAVERN_SHOT)await page.screenshot({path:process.env.TAVERN_SHOT+viewport.width+'-'+name+'.png'})}
  await page.setViewportSize(viewport)
  const root=mkdtempSync(join(tmpdir(),'tavern-first-chat-'))
  writeFileSync(join(root,'workspace-preferences.json'),JSON.stringify({...workspaceDefaults,language,welcome:'pending',interfaceMode:'simple'}))
  const repo=new SqliteRepository(join(root,'ui.sqlite'),undefined,true)
  const host=await openLocal(repo,new UnconnectedGateway(),true,root)
  const errors:string[]=[],sent:string[]=[]
  page.on('pageerror',error=>errors.push(error.message))
  page.on('dialog',dialog=>void dialog.accept())
  page.on('request',request=>{if(/generate|live\//.test(request.url()))sent.push(request.url())})
  const composer=page.locator('footer textarea')
  const connect=(scope:Page|ReturnType<Page['locator']>=page)=>scope.getByRole('button',{name:t('Connect an AI','Conectar uma IA'),exact:true})
  try{
    await page.route('**/*',route=>new URL(route.request().url()).origin===host.origin?route.continue():route.abort())
    await page.goto(host.link)

    // Skipping the guide leaves an empty page, not a made-up chat.
    const guide=page.getByRole('dialog')
    await expect(guide).toBeVisible()
    await shot('welcome')
    await guide.getByRole('button',{name:t("I'll explore on my own",'Vou explorar sozinho')}).click()
    await expect(page.getByRole('heading',{name:t('No chats yet','Nenhuma conversa ainda')})).toBeVisible()
    await shot('empty')
    expect(Object.keys(repo.read().sessions)).toHaveLength(0)

    // Every other page works without a chat.
    for(const route of ['characters','personas','chronicles','home','lorebooks','engine','settings']){
      await page.evaluate(value=>{location.hash=value},route)
      await expect(page.locator('.workspaceCenter main h1')).toBeVisible()
      // Every page shares one header: the title comes first and the Tavern/Studio switch shows where you are.
      const title=(await page.locator('.workspaceCenter main h1').first().boundingBox())!
      const mode=(await page.locator('.workspaceCenter main header .shellSwitchButton').first().boundingBox())!
      expect(title.x,route).toBeLessThan(mode.x)
      expect(Math.abs(title.y+title.height/2-mode.y-mode.height/2),route).toBeLessThan(8)
    }
    await page.evaluate(()=>{location.hash='chat'})

    // New chat asks who to talk to. An empty library offers the starters, and one press opens the chat.
    await page.getByRole('button',{name:t('Choose a character','Escolher um personagem')}).click()
    const choose=page.getByRole('dialog',{name:t('New chat','Nova conversa')})
    await expect(choose.getByRole('listitem')).toHaveCount(4)
    // It opens on its question, with no option highlighted.
    await expect(choose.getByText(t('Your library is empty.','Sua biblioteca está vazia.'))).toBeFocused()
    await shot('new-chat')
    await choose.getByRole('button',{name:t('Chat with','Conversar com')+' Juniper Hale'}).click()
    await expect(page.locator('.tavernHeader h1')).toHaveText('Juniper Hale')
    await expect(page.locator('.feed')).toContainText('Juniper')
    await expect(page.locator('.feed')).not.toContainText('Mira')
    // With a library, it lists the owner's characters, and the name is optional.
    const create=page.getByRole('button',{name:t('New chat','Nova conversa'),exact:true})
    await openWorkspaceNavigation(page)
    await create.first().click()
    await expect(choose.getByRole('listitem')).toHaveCount(1)
    await choose.getByText(t('Options','Opções'),{exact:true}).click()
    await choose.getByRole('textbox').fill('Rainy day')
    await shot('new-chat-library')
    await choose.getByRole('button',{name:t('Chat with','Conversar com')+' Juniper Hale'}).click()
    await expect(page.locator('.tavernHeader h1')).toHaveText('Rainy day')
    // A new session in a campaign needs a character too.
    await page.evaluate(()=>{location.hash='chronicles'})
    await page.getByRole('button',{name:t('Open campaign','Abrir campanha')}).first().click()
    await page.getByRole('button',{name:t('New session','Nova sessão')}).click()
    const cast=page.getByRole('combobox',{name:t('Character revision','Revisão do personagem')})
    await expect(cast).toHaveValue('')
    await page.getByLabel(t('Session title','Título da sessão')).fill('Second visit')
    await page.getByRole('button',{name:t('Save session','Salvar sessão')}).click()
    expect(Object.values(repo.read().sessions).some(item=>item.title==='Second visit')).toBe(false)
    await cast.selectOption({index:1})
    await page.getByRole('button',{name:t('Save session','Salvar sessão')}).click()
    await expect(page.locator('.sessionCard').filter({hasText:'Second visit'})).toContainText('Juniper Hale')
    for(const title of ['Second visit','Rainy day','Juniper Hale'])
      await page.locator('.sessionCard').getByRole('button',{name:t('Delete session','Excluir sessão')+' '+title,exact:true}).click()
    await expect(page.locator('.sessionCard')).toHaveCount(0)
    await page.evaluate(()=>{location.hash='chat'})

    // The example has two versions of the last reply and a branch with another path.
    await page.getByRole('button',{name:t('See the example','Ver o exemplo')}).click()
    await expect(page.locator('.tavernHeader h1')).toHaveText(t('Example: the sealed crate','Exemplo: o caixote lacrado'))
    await expect(page.locator('.pager')).toContainText('1 / 2')
    await expect(page.getByText(t('This example was written in advance.','Este exemplo já veio escrito.'))).toBeVisible()
    await shot('example')
    await page.getByRole('button',{name:t('Next reply','Próxima resposta')}).click()
    await expect(page.locator('.pager')).toContainText('2 / 2')
    await expect(page.locator('.feed')).toContainText(t('Knock back.','Bata de volta.'))
    await openWorkspaceNavigation(page)
    await page.locator('.chatRow button').filter({hasText:t('Edit','Edição')}).click()
    await expect(page.locator('.feed')).toContainText(t('We go around.','Vamos dar a volta.'))

    // Nothing pretends to answer: the text stays, and the next step is one press away.
    for(const name of [t('Regenerate','Regenerar'),t('New alternative','Nova alternativa'),t('Continue','Continuar')])
      await expect(page.locator('.alternatives').getByRole('button',{name,exact:true})).toBeDisabled()
    await composer.fill(t('Who is on that ship?','Quem está naquela nave?'))
    await composer.press('Enter')
    await expect(connect()).toBeFocused()
    await expect(page.locator('.modePill')).toHaveCount(0)
    await expect(composer).toHaveValue(t('Who is on that ship?','Quem está naquela nave?'))
    await shot('connect')
    await connect().click()
    const services=page.getByRole('dialog',{name:t('Choose your AI','Escolha sua IA')})
    await expect(services).toBeVisible()
    await services.getByRole('button',{name:t('Close','Fechar'),exact:true}).last().click()
    await expect(services).toHaveCount(0)
    await connect().click()
    await services.getByRole('button',{name:/^OpenRouter/}).click()
    await expect(page.getByRole('combobox',{name:t('Provider','Provedor')})).toHaveValue('openrouter')
    await page.evaluate(()=>{location.hash='chat'})
    await expect(composer).toHaveValue(t('Who is on that ship?','Quem está naquela nave?'))

    // Deleting the only chat brings the empty page back, also after a reload.
    await openWorkspaceNavigation(page)
    await page.getByRole('button',{name:t('Options of','Opções de')}).first().click()
    await page.getByRole('button',{name:t('Delete chat','Excluir conversa')}).click()
    await expect(page.getByRole('heading',{name:t('No chats yet','Nenhuma conversa ainda')})).toBeVisible()
    await page.reload()
    await expect(page.getByRole('heading',{name:t('No chats yet','Nenhuma conversa ainda')})).toBeVisible()
    expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true)
    expect(sent).toEqual([])
    expect(errors).toEqual([])
  }finally{await host.close()}
})
