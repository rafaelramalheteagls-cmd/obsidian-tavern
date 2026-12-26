import {expect,test} from '@playwright/test'
import {mkdtempSync,writeFileSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {workspaceDefaults} from '../../packages/contracts/src/index.ts'
import {openLocal} from '../../apps/server/src/http.ts'
import {Narrative} from '../../apps/server/src/index.ts'
import {SqliteRepository} from '../../packages/database/src/index.ts'
import {restrictNetwork} from '../network.ts'
import {openWorkspaceNavigation} from './navigation.ts'

test.beforeAll(()=>restrictNetwork())
for(const [viewport,language] of [[{width:1280,height:900},'en'],[{width:375,height:760},'pt-BR']] as const)
test('deletes chats from the list and from campaigns after a confirmation · '+language,async({page})=>{
  const t=(en:string,pt:string)=>language==='en'?en:pt
  await page.setViewportSize(viewport)
  const root=mkdtempSync(join(tmpdir(),'tavern-chat-delete-'))
  const repo=new SqliteRepository(join(root,'ui.sqlite'),undefined,true),story=new Narrative(repo,Date.now)
  for(const title of ['Old harbor','Quiet library','Last lantern'])story.createSession('mock',{key:title.replace(' ','-'),title,presetFree:true})
  const target=story.view('op-Old-harbor').guard
  story.execute('mock',{op:'fork',key:'fork',guard:target,target:target.head})
  writeFileSync(join(root,'workspace-preferences.json'),JSON.stringify({...workspaceDefaults,language}))
  const host=await openLocal(repo,undefined,true,root,undefined,[],{welcome:false})
  const errors:string[]=[],asked:string[]=[]
  let accept=false
  page.on('pageerror',error=>errors.push(error.message))
  page.on('dialog',dialog=>{asked.push(dialog.message());void (accept?dialog.accept():dialog.dismiss())})
  try{
    await page.route('**/*',route=>new URL(route.request().url()).origin===host.origin?route.continue():route.abort())
    await page.goto(host.link)
    await expect(page.locator('footer textarea')).toBeVisible()
    const list=page.locator('.chronicleNav nav'),row=(title:string)=>list.locator('.chatRow').filter({hasText:title})
    const remove=(title:string)=>list.getByRole('button',{name:t('Delete chat','Excluir conversa')+' '+title})
    const options=(title:string)=>list.getByRole('button',{name:t('Options of','Opções de')+' '+title,exact:true}).click()
    await openWorkspaceNavigation(page)
    await row('Quiet library').getByRole('button').first().click()
    await expect(page.locator('.tavernHeader h1')).toHaveText('Quiet library')
    await page.locator('footer textarea').fill('An unsent draft')

    // Backing out changes nothing. The question says what goes: a chat takes its branches along.
    await openWorkspaceNavigation(page)
    await expect(row('Old harbor')).toHaveCount(2)
    await options('Old harbor')
    await expect(remove('Old harbor')).toHaveCount(1)
    if(process.env.TAVERN_SHOT)await page.screenshot({path:process.env.TAVERN_SHOT+viewport.width+'-chat-list.png'})
    await remove('Old harbor').click()
    expect(asked.at(-1)).toContain('“Old harbor”')
    expect(asked.at(-1)).toContain(t('its 2 branches','as 2 ramificações'))
    await expect(row('Old harbor')).toHaveCount(2)

    // Another chat: the one on screen and its draft stay.
    accept=true
    await options('Old harbor')
    await remove('Old harbor').click()
    await expect(row('Old harbor')).toHaveCount(0)
    await expect(page.locator('.tavernHeader h1')).toHaveText('Quiet library')
    await expect(page.locator('footer textarea')).toHaveValue('An unsent draft')

    // The chat on screen: the app opens the next one, without its draft.
    await openWorkspaceNavigation(page)
    await options('Quiet library')
    await remove('Quiet library').click()
    await expect(page.locator('.tavernHeader h1')).toHaveText('Last lantern')
    await expect(page.locator('footer textarea')).toHaveValue('')
    await expect(page.getByRole('status').filter({hasText:t('Chat deleted.','Conversa excluída.')})).toBeVisible()

    // The last one, from its campaign: nothing takes its place.
    await page.evaluate(()=>{location.hash='chronicles'})
    await page.getByRole('button',{name:t('Open campaign','Abrir campanha')}).first().click()
    const session=page.locator('.sessionCard').filter({hasText:'Last lantern'})
    await expect(session).toBeVisible()
    if(process.env.TAVERN_SHOT)await page.screenshot({path:process.env.TAVERN_SHOT+viewport.width+'-session-delete.png'})
    await session.getByRole('button',{name:t('Delete session','Excluir sessão')+' Last lantern'}).click()
    await expect(session).toHaveCount(0)
    await expect(page.getByText(t('Chat deleted.','Conversa excluída.'))).toBeVisible()
    await expect(page.locator('.sessionCard')).toHaveCount(0)
    await page.evaluate(()=>{location.hash='chat'})
    await expect(page.getByRole('heading',{name:t('No chats yet','Nenhuma conversa ainda')})).toBeVisible()
    expect(Object.keys(repo.read().sessions)).toHaveLength(0)
    expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true)
    expect(errors).toEqual([])
  }finally{await host.close()}
})
