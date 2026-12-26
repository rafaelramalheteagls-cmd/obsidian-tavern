import {expect,test} from '@playwright/test'
import {mkdtempSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {openLocal} from '../../apps/server/src/http.ts'
import {SqliteRepository} from '../../packages/database/src/index.ts'
import {restrictNetwork} from '../network.ts'

let host:Awaited<ReturnType<typeof openLocal>>
test.beforeAll(()=>restrictNetwork())
test.beforeEach(async()=>{
  const root=mkdtempSync(join(tmpdir(),'tavern-delete-'))
  host=await openLocal(new SqliteRepository(join(root,'ui.sqlite'),undefined,true),undefined,true,root,undefined,[],{welcome:false})
})
test.afterEach(()=>host.close())

test('characters, personas, lorebooks and presets are deleted after a confirmation, and chats stay',async({page})=>{
  await page.route('**/*',route=>new URL(route.request().url()).origin===host.origin?route.continue():route.abort())
  const errors:string[]=[],asked:string[]=[]
  page.on('pageerror',error=>errors.push(error.message))
  let accept=false
  page.on('dialog',dialog=>{asked.push(dialog.message());void (accept?dialog.accept():dialog.dismiss())})
  await page.goto(host.link)
  await expect(page.getByPlaceholder('Write a message…')).toBeVisible()
  await page.evaluate(async()=>{
    const {csrf}=await (await fetch('/api/session')).json()
    const post=async(path:string,body:unknown)=>{
      const reply=await fetch('/api/'+path,{method:'POST',headers:{'Content-Type':'application/json','X-CSRF':csrf},body:JSON.stringify(body)})
      if(!reply.ok)throw Error(path+' '+await reply.text())
      return reply.json()
    }
    await post('personas',{fields:{name:'Night Owl',avatar:null,description:'',background:'',appearance:'',personality:'',privateNotes:''},tags:[]})
    await post('lorebooks/save',{name:'Old World',entries:[]})
    await post('engine/create',{name:'Old Style'})
  })
  const go=(route:string)=>page.evaluate(hash=>{location.hash=hash},'#'+route)
  await go('characters')
  await page.getByRole('button',{name:/^Add and chat with/}).first().click()
  await expect(page.locator('.feed').getByText('Wind snaps the sails')).toBeVisible()
  const chat=page.url()

  await go('characters')
  const card=page.getByRole('article',{name:'Captain Ilsa Varn'})
  const remove=page.getByRole('button',{name:'Delete Captain Ilsa Varn'})
  await remove.click()
  await expect.poll(()=>asked.length).toBe(1)
  expect(asked[0]).toContain('Delete “Captain Ilsa Varn”?')
  await expect(remove).toBeVisible()
  if(process.env.TAVERN_SHOT)await page.screenshot({path:process.env.TAVERN_SHOT})
  accept=true
  await remove.click()
  await expect(page.getByRole('status').filter({hasText:'Existing chats keep the copy they use.'})).toBeVisible()
  await expect(remove).toHaveCount(0)
  expect(await card.count()).toBeLessThanOrEqual(1)

  await go('personas')
  await page.getByRole('button',{name:'Delete Night Owl'}).click()
  await expect(page.getByText('Deleted.',{exact:true})).toBeVisible()
  await expect(page.getByRole('heading',{name:'Night Owl'})).toHaveCount(0)

  await go('lorebooks')
  await page.getByRole('button',{name:/Old World/}).first().click()
  await page.getByRole('button',{name:'Delete lorebook'}).click()
  await expect(page.getByText('Deleted.',{exact:true})).toBeVisible()
  await expect(page.getByText('Old World')).toHaveCount(0)

  await go('engine')
  await page.getByRole('button',{name:'Open preset · Old Style'}).click()
  await page.getByRole('button',{name:'Delete preset'}).click()
  await expect(page.getByText('Deleted.',{exact:true})).toBeVisible()
  await expect(page.getByText('Old Style')).toHaveCount(0)

  await page.goto(chat)
  await page.reload()
  await expect(page.locator('.feed').getByText('Wind snaps the sails')).toBeVisible()
  expect(errors).toEqual([])
})
