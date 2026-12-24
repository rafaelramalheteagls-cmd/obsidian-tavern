import {expect,test} from '@playwright/test'
import {mkdtempSync,readdirSync,rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {DesktopBackupFolder} from '../../apps/server/src/desktop-backup-folder.ts'
import {openLocal} from '../../apps/server/src/http.ts'
import {Narrative} from '../../apps/server/src/index.ts'
import {SqliteRepository} from '../../packages/database/src/index.ts'
import {restrictNetwork} from '../network.ts'
import {openSettingsPart} from './navigation.ts'

test.beforeAll(()=>restrictNetwork())
for(const [width,height] of [[1280,900],[411,805]] as const)
test('automatic copies: copy now, change the folder, restore and undo · '+width,async({page,context})=>{
  await page.setViewportSize({width,height})
  const root=mkdtempSync(join(tmpdir(),'tavern-copies-')),usual=join(root,'copies'),other=join(root,'other place')
  const repo=new SqliteRepository(join(root,'ui.sqlite'),undefined,true),app=new Narrative(repo,Date.now)
  app.execute('synthetic',{op:'create',key:'first',title:'The quay'})
  const host=await openLocal(repo,undefined,true,root,undefined,[],{backups:new DesktopBackupFolder(usual)})
  const titles=()=>Object.values(repo.read().sessions).map(item=>item.title).toSorted()
  const panel=page.locator('#settings-backup'),copies=panel.getByRole('group',{name:'Automatic copies'}),rows=copies.getByRole('listitem')
  const settings=async()=>{
    await page.goto(page.url().split('#')[0]+'#settings')
    await openSettingsPart(page,'Backup')
  }
  try{
    await context.route('**/*',route=>new URL(route.request().url()).origin===host.origin?route.continue():route.abort())
    await page.goto(host.link)
    await expect(page.getByPlaceholder('Write a message…')).toBeVisible()
    await settings()
    await expect(copies.getByLabel('Folder')).toHaveValue(usual)
    await expect(copies.getByLabel('Copy everything once a day')).toBeChecked()
    await expect(copies).toContainText('No copies yet.')
    await copies.getByRole('button',{name:'Copy now'}).click()
    await expect(copies.getByRole('status')).toHaveText('The copies are up to date.')
    await expect(rows).toHaveCount(1)
    await expect(rows).toContainText('chats: 1')
    expect(readdirSync(usual)).toHaveLength(1)

    // A folder it cannot use is refused and nothing changes; a local one is created.
    await copies.getByLabel('Folder').fill('\\\\server\\share')
    await copies.getByRole('button',{name:'Use this folder'}).click()
    await expect(panel.getByRole('alert')).toContainText('This folder cannot be used.')
    await copies.getByRole('button',{name:'Cancel'}).click()
    await expect(copies.getByLabel('Folder')).toHaveValue(usual)
    await copies.getByLabel('Folder').fill(other)
    await copies.getByRole('button',{name:'Use this folder'}).click()
    await expect(copies.getByRole('status')).toHaveText('Saved.')
    await copies.getByRole('button',{name:'Copy now'}).click()
    await expect(rows).toHaveCount(1)
    expect(readdirSync(other)).toHaveLength(1)

    app.execute('synthetic',{op:'create',key:'second',title:'Written later'})
    await rows.getByRole('button',{name:/^Restore the copy from/}).click()
    const review=copies.getByRole('group',{name:'Restore this backup'})
    await expect(review).toContainText('A copy of what is here now is made first')
    await review.scrollIntoViewIfNeeded()
    expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true)
    await page.screenshot({path:'test-results/copies-'+width+'.png',animations:'disabled'})
    await page.evaluate(()=>{document.title='before the restore'})
    await review.getByRole('button',{name:'Replace everything and restore'}).click()
    await expect(page).toHaveTitle('Obsidian Tavern')
    await expect(page).toHaveURL(/#home$/)
    expect(titles()).toEqual(['The quay'])

    await settings()
    await expect(rows).toHaveCount(2)
    const undo=rows.filter({hasText:'Made before a restore'})
    await expect(undo).toContainText('chats: 2')
    await copies.getByRole('heading',{name:'Automatic copies'}).scrollIntoViewIfNeeded()
    await page.screenshot({path:'test-results/copies-list-'+width+'.png',animations:'disabled'})
    await undo.getByRole('button',{name:/^Restore the copy from/}).click()
    await page.evaluate(()=>{document.title='before the restore'})
    await review.getByRole('button',{name:'Replace everything and restore'}).click()
    await expect(page).toHaveTitle('Obsidian Tavern')
    expect(titles()).toEqual(['The quay','Written later'])

    await settings()
    await copies.getByLabel('Copy everything once a day').uncheck()
    await expect(copies.getByRole('status')).toHaveText('Saved.')
    await page.reload()
    await settings()
    await expect(copies.getByLabel('Copy everything once a day')).not.toBeChecked()
  }finally{
    await host.close()
    rmSync(root,{recursive:true,force:true})
  }
})

test('Home says when no copy worked for a week, and leads to the reason',async({page,context})=>{
  const root=mkdtempSync(join(tmpdir(),'tavern-copies-'))
  const host=await openLocal(new SqliteRepository(join(root,'ui.sqlite'),undefined,true),undefined,true,root,undefined,[],{backups:new DesktopBackupFolder(join(root,'copies'))})
  try{
    await context.route('**/*',route=>new URL(route.request().url()).origin===host.origin?route.continue():route.abort())
    await context.route('**/api/backup/automatic',route=>route.fulfill({json:{enabled:true,folder:'D:\\Copies',usualFolder:'D:\\Copies',copies:[],problem:{code:'folder',long:true}}}))
    await page.goto(host.link)
    await expect(page.getByRole('navigation',{name:'Tavern tools'})).toBeVisible()
    await page.goto(page.url().split('#')[0]+'#home')
    await page.getByRole('status').filter({hasText:'No automatic copy of your chats was made for a week.'}).getByRole('button',{name:'See why'}).click()
    await expect(page.locator('#settings-backup').getByRole('alert')).toHaveText('The last copy failed: the folder cannot be used.')
  }finally{
    await host.close()
    rmSync(root,{recursive:true,force:true})
  }
})

for(const language of ['en','pt-BR'] as const)
test('the phone picks the folder on the system screen · '+language,async({page,context})=>{
  await page.setViewportSize({width:411,height:805})
  const t=(en:string,pt:string)=>language==='en'?en:pt
  const root=mkdtempSync(join(tmpdir(),'tavern-copies-')),inside=join(root,'inside'),picked=join(root,'picked')
  class PhoneFolder extends DesktopBackupFolder{
    readonly inside=true
    name(folder:string){return folder===picked?'Documents/Tavern':''}
  }
  const repo=new SqliteRepository(join(root,'ui.sqlite'),undefined,true)
  new Narrative(repo,Date.now).execute('synthetic',{op:'create',key:'first',title:'The quay'})
  const host=await openLocal(repo,undefined,true,root,undefined,[],{backups:new PhoneFolder(inside)})
  try{
    await context.route('**/*',route=>new URL(route.request().url()).origin===host.origin?route.continue():route.abort())
    // The first time the owner leaves the screen without choosing.
    await page.addInitScript(folder=>{let asked=0;globalThis.tavernPickFolder=async()=>asked++?folder:null},picked)
    await page.goto(host.link)
    await page.goto(page.url().split('#')[0]+'#settings')
    if(language==='pt-BR'){
      await openSettingsPart(page,'Language')
      await page.getByLabel('Interface language',{exact:true}).selectOption('pt-BR')
    }
    await openSettingsPart(page,'Backup')
    const copies=page.getByRole('group',{name:t('Automatic copies','Cópias automáticas')})
    await expect(copies).toContainText(t('Folder: inside the app','Pasta: dentro do app'))
    await copies.getByRole('button',{name:t('Copy now','Copiar agora')}).click()
    await expect(copies.getByRole('listitem')).toHaveCount(1)
    const choose=copies.getByRole('button',{name:t('Choose a folder…','Escolher uma pasta…')})
    await choose.scrollIntoViewIfNeeded()
    await page.screenshot({path:'test-results/copies-phone-'+language+'.png',animations:'disabled'})
    await choose.click()
    await expect(copies).toContainText(t('Folder: inside the app','Pasta: dentro do app'))
    await choose.click()
    await expect(copies).toContainText(t('Folder: Documents/Tavern','Pasta: Documents/Tavern'))
    await expect(copies.getByRole('listitem')).toHaveCount(1)
    expect([readdirSync(inside).length,readdirSync(picked).length]).toEqual([0,1])
    expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true)
    await copies.getByRole('button',{name:t('Keep inside the app','Guardar dentro do app')}).click()
    await expect(copies).toContainText(t('Folder: inside the app','Pasta: dentro do app'))
  }finally{
    await host.close()
    rmSync(root,{recursive:true,force:true})
  }
})
