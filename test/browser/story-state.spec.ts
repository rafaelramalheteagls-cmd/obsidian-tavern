import {expect,test} from '@playwright/test'
import {mkdtempSync,rmSync,writeFileSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {workspaceDefaults} from '../../packages/contracts/src/index.ts'
import {SqliteRepository} from '../../packages/database/src/index.ts'
import {Narrative} from '../../apps/server/src/index.ts'
import {openLocal} from '../../apps/server/src/http.ts'
import {restrictNetwork} from '../network.ts'

test.beforeAll(()=>restrictNetwork())
for(const [language,mobile] of [['en',false],['pt-BR',true]] as const)test.describe(language,()=>{
  test.use({viewport:mobile?{width:390,height:844}:{width:1400,height:900},isMobile:mobile,hasTouch:mobile,deviceScaleFactor:1,locale:language})
  test('one chat asks to have the AI reminded of the state of the story, and the others stay as they were',async({page,context})=>{
    page.setDefaultTimeout(6500)
    const t=(en:string,pt:string)=>language==='pt-BR'?pt:en,root=mkdtempSync(join(tmpdir(),'story-state-'))
    const repo=new SqliteRepository(join(root,'stories.sqlite'),undefined,true),app=new Narrative(repo,Date.now)
    const other=app.createSession('fixture',{key:'other',title:'Mill',presetFree:true}),branch=app.createSession('fixture',{key:'state',title:'Quay',presetFree:true})
    writeFileSync(join(root,'workspace-preferences.json'),JSON.stringify({...workspaceDefaults,language}))
    const host=await openLocal(repo,undefined,true,root),errors:string[]=[]
    page.on('pageerror',error=>errors.push(error.message))
    const box=page.getByRole('checkbox',{name:t('Remind the AI of the state of the story','Lembrar a IA do estado da história')})
    const details=()=>page.getByRole('button',{name:t('Session details','Detalhes da sessão'),exact:true}).filter({visible:true}).first().click()
    const asks=(at:string)=>app.view(at).configuration?.worldState
    try{
      await context.route('**/*',route=>new URL(route.request().url()).origin===host.origin?route.continue():route.abort())
      await page.addInitScript(([locale])=>{localStorage.setItem('locale',locale!)},[language])
      await page.goto(host.link)
      await details()
      await expect(box).not.toBeChecked()
      const saved=()=>page.waitForResponse(row=>row.url().endsWith('/api/sessions/world-state')&&row.ok())
      let done=saved()
      await box.click();await done
      await expect(box).toBeChecked()
      expect(asks(branch)??asks(other)).toBe(true)
      expect([asks(branch),asks(other)].filter(Boolean)).toHaveLength(1)
      const panel=page.locator('.storyState')
      await panel.scrollIntoViewIfNeeded()
      expect(await panel.evaluate(node=>node.scrollWidth<=node.clientWidth+1)).toBe(true)
      await page.screenshot({path:'test-results/story-state/'+language+'.png'})
      await page.reload();await details()
      await expect(box).toBeChecked()
      done=saved()
      await box.click();await done
      await expect(box).not.toBeChecked()
      expect(errors).toEqual([])
    }finally{await host.close();rmSync(root,{recursive:true,force:true})}
  })
})
