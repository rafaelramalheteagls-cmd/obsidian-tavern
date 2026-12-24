import {expect,test,type Browser} from '@playwright/test'
import {mkdtempSync,writeFileSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {openLocal} from '../../apps/server/src/http.ts'
import {SqliteRepository} from '../../packages/database/src/index.ts'
import {restrictNetwork} from '../network.ts'
import {openSettingsPart} from './navigation.ts'

const hosts:Awaited<ReturnType<typeof openLocal>>[]=[]
test.beforeAll(()=>restrictNetwork())
test.afterEach(async()=>{for(const host of hosts.splice(0))await host.close()})

async function launch(browser:Browser,welcome:boolean){
  const root=mkdtempSync(join(tmpdir(),'tavern-backup-'))
  const host=await openLocal(new SqliteRepository(join(root,'ui.sqlite'),undefined,true),undefined,true,root,undefined,[],{welcome})
  hosts.push(host)
  const context=await browser.newContext({acceptDownloads:true})
  await context.route('**/*',route=>new URL(route.request().url()).origin===host.origin?route.continue():route.abort())
  const page=await context.newPage()
  await page.goto(host.link)
  return {page,root}
}

test('a backup saved on one install restores on a fresh one, from the welcome guide',async({browser})=>{
  const {page:first}=await launch(browser,false)
  await expect(first.getByPlaceholder('Write a message…')).toBeVisible()
  await first.goto(first.url().split('#')[0]+'#characters')
  await first.getByRole('button',{name:/Add and chat/}).first().click()
  await expect(first.getByRole('textbox',{name:/message/i}).first()).toBeVisible()
  await first.goto(first.url().split('#')[0]+'#settings')
  await openSettingsPart(first,'Backup')
  const panel=first.locator('#settings-backup')
  const [download]=await Promise.all([first.waitForEvent('download'),panel.getByRole('button',{name:'Save a backup'}).click()])
  expect(download.suggestedFilename()).toMatch(/^obsidian-tavern-backup-.*\.zip$/)
  await expect(panel.getByRole('status')).toContainText('Backup sent to your Downloads folder')
  const file=join(mkdtempSync(join(tmpdir(),'tavern-backup-file-')),'backup.zip')
  await download.saveAs(file)

  const {page:second,root}=await launch(browser,true)
  await second.getByRole('dialog').getByRole('button',{name:'Restore a backup'}).click()
  const restore=second.locator('#settings-backup')
  await expect(restore).toBeInViewport()
  const wrong=join(root,'wrong.zip')
  writeFileSync(wrong,'not a backup')
  await restore.getByLabel('Backup file').setInputFiles(wrong)
  await expect(restore.getByRole('alert')).toHaveText('This file is not an Obsidian Tavern backup.')
  await restore.getByLabel('Backup file').setInputFiles(file)
  const review=restore.getByRole('group',{name:'Restore this backup'})
  await expect(review).toContainText('chats: 2 · characters: 1')
  if(process.env.TAVERN_SHOT)await restore.screenshot({path:process.env.TAVERN_SHOT})
  await second.evaluate(()=>{document.title='before the restore'})
  await review.getByRole('button',{name:'Replace everything and restore'}).click()
  // The page reloads by itself onto the restored library.
  await expect(second).toHaveTitle('Obsidian Tavern')
  await expect(second).toHaveURL(/#home$/)
  await second.goto(second.url().split('#')[0]+'#characters')
  await expect(second.getByRole('heading',{name:/Ilsa/}).first()).toBeVisible()
  const picture=second.locator('img[src*="/api/character-assets/"]').first()
  await expect.poll(()=>picture.evaluate(node=>(node as HTMLImageElement).naturalWidth)).toBeGreaterThan(0)
  await expect(second.getByRole('dialog')).toHaveCount(0)
})
