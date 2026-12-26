import {expect,test} from '@playwright/test'
import {mkdtempSync,writeFileSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {workspaceDefaults} from '../../packages/contracts/src/index.ts'
import {SqliteRepository} from '../../packages/database/src/index.ts'
import {openLocal} from '../../apps/server/src/http.ts'
import {Narrative} from '../../apps/server/src/index.ts'
import {restrictNetwork} from '../network.ts'

test.beforeAll(()=>restrictNetwork())
for(const phone of [false,true])test.describe(phone?'phone':'computer',()=>{
  test.use({viewport:phone?{width:375,height:760}:{width:1200,height:900},isMobile:phone,hasTouch:phone,locale:'en'})
  test('Enter '+(phone?'adds a line and the button sends':'sends and Shift+Enter adds a line'),async({page})=>{
    page.setDefaultTimeout(6500)
    const root=mkdtempSync(join(tmpdir(),'phone-enter-')),repo=new SqliteRepository(join(root,'ui.sqlite'),undefined,true)
    const branch=new Narrative(repo,Date.now).createSession('mock',{key:'one',title:'Harbor',presetFree:true})
    writeFileSync(join(root,'workspace-preferences.json'),JSON.stringify({...workspaceDefaults,language:'en'}))
    const host=await openLocal(repo,undefined,true,root)
    const input=page.locator('.composer textarea'),sent=()=>Object.values(repo.read().revisions).filter(item=>item.role==='user').map(item=>item.text)
    try{
      await page.route('**/*',route=>new URL(route.request().url()).origin===host.origin?route.continue():route.abort())
      await page.addInitScript(id=>{localStorage.setItem('locale','en');localStorage.setItem('branch',id)},branch)
      await page.goto(host.link)
      await expect(input).toBeEnabled()
      await expect(input).toHaveAccessibleDescription(phone?'Enter for a new line · the arrow sends':/^Enter to (send|review) · Shift \+ Enter for a new line$/)
      await input.click()
      await page.keyboard.type('One')
      await page.keyboard.press(phone?'Enter':'Shift+Enter')
      await page.keyboard.type('Two')
      await expect(input).toHaveValue('One\nTwo')
      expect(sent()).toEqual([])
      if(phone)await page.getByRole('button',{name:'Send',exact:true}).click()
      else await input.press('Enter')
      await expect.poll(sent).toEqual(['One\nTwo'])
      await expect(input).toHaveValue('')
      if(phone){
        // A physical keyboard still has a way to send.
        await expect(input).toBeEnabled({timeout:15000})
        await input.fill('Three')
        await input.press('Control+Enter')
        await expect.poll(sent).toEqual(['One\nTwo','Three'])
      }
    }finally{await host.close()}
  })
})
