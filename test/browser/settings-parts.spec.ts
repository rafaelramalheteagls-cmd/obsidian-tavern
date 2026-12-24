import {expect,test} from '@playwright/test'
import {randomUUID} from 'node:crypto'
import {mkdtempSync,rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {goBack} from '../../apps/android/src/back.ts'
import {defaults} from '../../packages/contracts/src/index.ts'
import {SqliteRepository} from '../../packages/database/src/index.ts'
import {desktopProfiles} from '../../apps/server/src/desktop-platform.ts'
import {openLocal} from '../../apps/server/src/http.ts'
import {Narrative} from '../../apps/server/src/index.ts'
import {restrictNetwork} from '../network.ts'
import {openSettingsPart} from './navigation.ts'

test.beforeAll(()=>restrictNetwork())
for(const [width,height] of [[1280,900],[411,805]] as const)
test('Settings shows one part at a time and keeps what was typed · '+width,async({page,context})=>{
  await page.setViewportSize({width,height})
  const phone=width<760
  const root=mkdtempSync(join(tmpdir(),'tavern-settings-'))
  const repo=new SqliteRepository(join(root,'chat.sqlite'),undefined,true)
  new Narrative(repo,Date.now).execute('synthetic',{op:'create',key:'chat',title:'The quay'})
  const profiles=desktopProfiles(root),id=randomUUID()
  profiles.save({...defaults(id),name:'Tide house',base:'http://127.0.0.1:41000/v1',auth:'keyless',model:'tide'})
  profiles.select(id)
  const host=await openLocal(repo,undefined,true,root)
  const parts=page.getByRole('navigation',{name:'Settings sections'})
  const heading=(name:string)=>page.locator('.settings').getByRole('heading',{name,exact:true})
  const fits=()=>page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)
  const shot=(name:string)=>page.screenshot({path:'test-results/settings-'+name+'-'+width+'.png',animations:'disabled'})
  try{
    await context.route('**/*',route=>new URL(route.request().url()).origin===host.origin?route.continue():route.abort())
    await page.goto(host.link)
    await page.getByRole('navigation',{name:'Tavern tools'}).getByRole('button',{name:'Settings',exact:true}).click()
    await expect(parts.getByRole('button')).toHaveText(['Connections','Generation','Model Profiles','Appearance','Workspace','Interface mode','Language','Backup','Advanced'])
    // A phone starts at the list; a wider screen has the list on top and the connections below.
    if(phone)await expect(page.locator('.settings')).toBeHidden()
    else await expect(heading('Connection setup')).toBeVisible()
    expect(await fits()).toBe(true)
    await shot('list')
    const titles={Appearance:'Appearance',Workspace:'Workspace','Interface mode':'Interface mode',Language:'Language',Backup:'Backup',
      Connections:'Connection setup',Generation:'Generation parameters',Advanced:'Response handling'}
    for(const [part,title] of Object.entries(titles)){
      await openSettingsPart(page,part)
      await expect(heading(title)).toBeVisible()
      for(const other of Object.values(titles))if(other!==title)await expect(heading(other)).toBeHidden()
      await expect(page.getByRole('form',{name:'Connection status'})).toHaveCount(part==='Connections'?1:0)
      await expect(parts).toBeVisible({visible:!phone})
      expect(await fits()).toBe(true)
      if(part==='Appearance'||part==='Generation'||part==='Connections')await shot(part.toLowerCase())
    }
    if(phone){
      // Back goes to the list, where the part just left has the focus, and only then leaves.
      expect(await page.evaluate(goBack)).toBe(true)
      await expect(parts.getByRole('button',{name:'Advanced',exact:true})).toBeFocused()
      await expect(page.locator('.settings')).toBeHidden()
      expect(await page.evaluate(goBack)).toBe(false)
    }
    // Moving between parts keeps an unsaved edit, and Save works from each of them.
    await openSettingsPart(page,'Generation')
    await page.getByLabel('Response limit').fill('700')
    await openSettingsPart(page,'Language')
    await openSettingsPart(page,'Connections')
    await page.getByLabel('Display name').fill('Tide house two')
    await openSettingsPart(page,'Generation')
    await expect(page.getByLabel('Response limit')).toHaveValue('700')
    await page.getByRole('button',{name:'Save connection',exact:true}).click()
    await expect(page.getByRole('status').filter({hasText:'Profile saved locally.'})).toBeVisible()
    expect(profiles.catalog().profiles[0]).toMatchObject({name:'Tide house two',maxOutput:700})
    // A value that cannot be saved brings its own part on screen instead of refusing in silence.
    await page.getByLabel('Response limit').fill('0')
    await openSettingsPart(page,'Connections')
    await page.getByRole('button',{name:'Save connection',exact:true}).click()
    await expect(page.getByLabel('Response limit')).toBeFocused()
    expect(profiles.catalog().profiles[0]).toMatchObject({maxOutput:700})
    // The connection button goes straight to the connections, without the list.
    await page.getByRole('button',{name:'Back to chat'}).click()
    await page.getByRole('navigation',{name:'Tavern tools'}).getByRole('button',{name:'Connected',exact:true}).click()
    await expect(heading('Connection setup')).toBeVisible()
    if(phone)expect(await page.evaluate(goBack)).toBe(false)
  }finally{
    await host.close()
    rmSync(root,{recursive:true,force:true})
  }
})
