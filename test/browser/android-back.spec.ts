import {expect,test} from '@playwright/test'
import {mkdtempSync,rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {goBack} from '../../apps/android/src/back.ts'
import {Narrative} from '../../apps/server/src/index.ts'
import {openLocal} from '../../apps/server/src/http.ts'
import {SqliteRepository} from '../../packages/database/src/index.ts'
import {restrictNetwork} from '../network.ts'
import {openWorkspaceNavigation} from './navigation.ts'

test.beforeAll(()=>restrictNetwork())
test.use({viewport:{width:412,height:915},deviceScaleFactor:1})

// The Android app's own Back function runs in the page, as MainActivity runs it.
test('Android Back closes the topmost dialog, then the drawer, then leaves',async({page,context})=>{
  page.setDefaultTimeout(7000)
  const root=mkdtempSync(join(tmpdir(),'tavern-back-'))
  const repo=new SqliteRepository(join(root,'offline.sqlite'),undefined,true)
  const branch=new Narrative(repo,Date.now).execute('synthetic',{op:'create',key:'back',title:'Copper Ferry'})
  const host=await openLocal(repo,undefined,true,root)
  const back=()=>page.evaluate(goBack)
  const dialog=page.getByRole('dialog')
  const navigation=page.locator('#workspace-navigation')
  const search=page.getByRole('button',{name:/^Search library/})
  try{
    await context.route('**/*',r=>new URL(r.request().url()).origin===host.origin?r.continue():r.abort())
    await page.addInitScript(id=>localStorage.setItem('branch',id),branch)
    await page.goto(host.link)
    await expect(page.locator('.composer textarea')).toBeVisible()
    expect(await back()).toBe(false)

    await search.click()
    await expect(dialog).toBeVisible()
    expect(await back()).toBe(true)
    await expect(dialog).toHaveCount(0)

    await openWorkspaceNavigation(page)
    expect(await back()).toBe(true)
    await expect(navigation).toBeHidden()
    expect(await back()).toBe(false)

    // An unsaved draft still asks, and Back is answered before the question is.
    await openWorkspaceNavigation(page)
    await page.getByRole('link',{name:'Settings',exact:true}).click()
    await page.getByRole('button',{name:'Appearance',exact:true}).click()
    await page.getByRole('button',{name:'Appearance Studio',exact:true}).click()
    await dialog.getByRole('button',{name:'New profile',exact:true}).click()
    for(const discard of [false,true]){
      const asked=page.waitForEvent('dialog')
      expect(await back()).toBe(true)
      const question=await asked
      expect(question.message()).toContain('Discard')
      await (discard?question.accept():question.dismiss())
      await expect(dialog).toHaveCount(discard?0:1)
    }

    // Topmost means opened last, not last in the document; a dialog that refuses to cancel keeps the page.
    await page.evaluate(()=>{
      const add=(id:string)=>{const item=document.createElement('dialog');item.id=id;item.textContent=id;document.body.append(item);return item}
      const upper=add('upper'),lower=add('lower')
      lower.addEventListener('cancel',event=>event.preventDefault())
      lower.showModal();upper.showModal()
    })
    expect(await back()).toBe(true)
    await expect(page.locator('#upper')).toBeHidden()
    await expect(page.locator('#lower')).toBeVisible()
    expect(await back()).toBe(true)
    await page.evaluate(()=>new Promise(done=>setTimeout(done,50)))
    await expect(page.locator('#lower')).toBeVisible()
  }finally{
    await host.close()
    rmSync(root,{recursive:true,force:true})
  }
})
