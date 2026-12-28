import {expect,test} from '@playwright/test'
import {mkdtempSync,rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {SqliteRepository} from '../../packages/database/src/index.ts'
import {openLocal} from '../../apps/server/src/http.ts'
import {Narrative} from '../../apps/server/src/index.ts'
import {restrictNetwork} from '../network.ts'
import {openSettingsPart} from './navigation.ts'

test.beforeAll(()=>restrictNetwork())
for(const [language,width,title] of [['en',1280,'The app needs to restart'],['pt-BR',411,'O app precisa reiniciar']] as const)
test('a failed database says what to do wherever the owner is · '+language,async({page,context})=>{
  await page.setViewportSize({width,height:850})
  const root=mkdtempSync(join(tmpdir(),'tavern-storage-')),repo=new SqliteRepository(join(root,'chat.sqlite'),undefined,true)
  new Narrative(repo,Date.now).execute('synthetic',{op:'create',key:'chat',title:'The quay'})
  const host=await openLocal(repo,undefined,true,root)
  let code='database-busy'
  try{
    await context.route('**/*',route=>new URL(route.request().url()).origin===host.origin?route.continue():route.abort())
    await page.goto(host.link)
    await expect(page.locator('.shell')).toBeVisible()
    // The app sets this from the language the owner chose.
    await page.evaluate(language=>{document.documentElement.lang=language},language)
    await expect(page.locator('html')).toHaveAttribute('lang',language)
    const fail=()=>page.evaluate(code=>window.dispatchEvent(new CustomEvent('tavernstorage',{detail:code})),code)
    const notice=page.locator('.storageNotice')
    await fail()
    await expect(notice).toContainText(language==='en'?'was not saved':'não foi salva')
    code='database-unsafe';await fail();code='database-busy';await fail()
    await expect(page.getByRole('alert').filter({hasText:title})).toBeVisible()
    // Reloading the page does not restart the Windows app, so it is not offered there.
    await expect(notice.getByRole('button')).toHaveCount(1)
    expect((await notice.boundingBox())!.width).toBeLessThanOrEqual(width)
    await page.screenshot({path:'test-results/storage-notice-'+language+'.png'})
    await notice.getByRole('button').click()
    await expect(notice).toHaveCount(0)
  }finally{await host.close();rmSync(root,{recursive:true,force:true})}
})
test('an answer of the app with such a code raises the notice',async({page,context})=>{
  const root=mkdtempSync(join(tmpdir(),'tavern-storage-')),repo=new SqliteRepository(join(root,'chat.sqlite'),undefined,true)
  const host=await openLocal(repo,undefined,true,root)
  try{
    await context.route('**/*',route=>new URL(route.request().url()).origin===host.origin?route.continue():route.abort())
    await context.route('**/api/backup/automatic',route=>route.fulfill({status:503,json:{code:'database-unsafe'}}))
    await page.goto(host.link)
    await page.getByRole('navigation',{name:'Tavern tools'}).getByRole('button',{name:'Settings',exact:true}).click()
    await openSettingsPart(page,'Backup')
    await expect(page.locator('.storageNotice')).toContainText('The app needs to restart')
  }finally{await host.close();rmSync(root,{recursive:true,force:true})}
})
