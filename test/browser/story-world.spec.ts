import {expect,test} from '@playwright/test'
import {mkdtempSync,rmSync,writeFileSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {workspaceDefaults} from '../../packages/contracts/src/index.ts'
import {SqliteRepository} from '../../packages/database/src/index.ts'
import {CharacterLibraryService} from '../../apps/server/src/characters.ts'
import {Narrative} from '../../apps/server/src/index.ts'
import {PresetLibrary} from '../../apps/server/src/presets.ts'
import {openLocal} from '../../apps/server/src/http.ts'
import {ompPreset} from '../fixtures/omp.ts'
import {worldStories} from '../fixtures/world-stories.ts'
import {restrictNetwork} from '../network.ts'
import {openSettingsPart,openWorkspaceNavigation} from './navigation.ts'

test.beforeAll(()=>restrictNetwork())
for(const [language,mobile] of [['en',false],['pt-BR',true]] as const)test.describe(language,()=>{
  test.use({viewport:mobile?{width:390,height:844}:{width:1400,height:900},isMobile:mobile,hasTouch:mobile,deviceScaleFactor:1,locale:language})
  test('the Inspector shows the world of a chat once it is turned on',async({page,context})=>{
    page.setDefaultTimeout(6500)
    const pt=language==='pt-BR',t=(en:string,other:string)=>pt?other:en,story=worldStories.find(item=>item.language===language)!
    const root=mkdtempSync(join(tmpdir(),'story-world-')),repo=new SqliteRepository(join(root,'stories.sqlite'),undefined,true),app=new Narrative(repo,Date.now)
    const card=new CharacterLibraryService(repo,()=>false).save({fields:{name:story.character,kind:'character',description:'Sells fruit.',personality:'',scenario:'',firstMessage:'',
      alternateGreetings:[],exampleDialogue:'',systemPrompt:'',postHistoryInstructions:'',creatorNotes:'',privateNotes:'',creator:'',characterVersion:'',lorebook:null,extensions:{},avatar:null,cover:null},tags:[],collections:[]})
    const branch=app.createSession('fixture',{key:'world',title:'Marias',characterRevision:card.revision.id,presetFree:true}),presets=new PresetLibrary(repo),preset=ompPreset()
    presets.save('Trackers',preset)
    presets.bindSession(branch,app.view(branch).configuration!.id,{preset:preset.preset,revision:preset.id,order:preset.orders[0]!.id,strategy:'native'})
    app.execute('fixture',{op:'import',key:'story',guard:app.view(branch).guard,turns:story.turns.slice(0,3).flatMap((turn,index)=>[
      {role:'user' as const,texts:['...'],selected:0,at:index*2},{role:'assistant' as const,texts:[turn.reply],selected:0,at:index*2+1}])})
    writeFileSync(join(root,'workspace-preferences.json'),JSON.stringify({...workspaceDefaults,language,interfaceMode:'advanced'}))
    const host=await openLocal(repo,undefined,true,root),errors:string[]=[]
    page.on('pageerror',error=>errors.push(error.message))
    const summary=page.getByText(t('Story world (experimental)','Mundo da história (experimental)'),{exact:true})
    const inspect=()=>page.getByRole('button',{name:t('Inspect prompt','Inspecionar prompt'),exact:true}).click()
    try{
      await context.route('**/*',route=>new URL(route.request().url()).origin===host.origin?route.continue():route.abort())
      await page.addInitScript(locale=>localStorage.setItem('locale',locale),language)
      await page.goto(host.link)
      await openWorkspaceNavigation(page)
      await page.getByRole('link',{name:t('Settings','Configurações'),exact:true}).click()
      await openSettingsPart(page,t('Workspace','Espaço de trabalho'))
      const box=page.getByRole('checkbox',{name:t('Story world in the Inspector (experimental)','Mundo da história no Inspector (experimental)')})
      await expect(box).not.toBeChecked()
      const saved=page.waitForResponse(row=>row.url().endsWith('/api/workspace/preferences')&&row.request().method()==='POST'&&row.ok())
      await box.check();await saved
      await openWorkspaceNavigation(page)
      await page.getByRole('button',{name:'Marias',exact:true}).click()
      await inspect()
      await summary.click()
      const world=page.locator('.worldView')
      await expect(world.getByRole('status')).toContainText(t('Trackers read in 3 of 3 replies','Trackers lidos em 3 de 3 respostas'))
      await expect(world).toContainText(t('Place: Mill','Lugar: Moinho'))
      await expect(world).toContainText('Maria Lima → Rui')
      await expect(world).toContainText(t('may be the same as Maria Lima, Maria Souza','pode ser a mesma pessoa que Maria Lima, Maria Souza'))
      await world.getByLabel(t('After message (empty: the last)','Depois da mensagem (vazio: a última)')).fill('6')
      await world.getByLabel(t('Compare with an earlier point or another branch','Comparar com um ponto anterior ou outra ramificação')).check()
      await world.getByLabel(t('After its message (empty: the last)','Depois da mensagem dela (vazio: a última)')).fill('2')
      await world.getByRole('button',{name:t('Show','Mostrar'),exact:true}).click()
      await expect(world).toContainText(t('Place: Old market → Mill','Lugar: Mercado velho → Moinho'))
      expect(await world.evaluate(node=>node.scrollWidth<=node.clientWidth+1)).toBe(true)
      await page.screenshot({path:'test-results/story-world/'+language+'-top.png'})
      await world.getByText(t('Relationships','Relacionamentos'),{exact:true}).scrollIntoViewIfNeeded()
      await page.screenshot({path:'test-results/story-world/'+language+'.png'})
      expect(errors).toEqual([])
    }finally{await host.close();rmSync(root,{recursive:true,force:true})}
  })
})
