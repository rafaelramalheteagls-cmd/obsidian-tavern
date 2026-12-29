import {expect,test} from '@playwright/test'
import {mkdtempSync,rmSync,writeFileSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {workspaceDefaults} from '../../packages/contracts/src/index.ts'
import {SqliteRepository} from '../../packages/database/src/index.ts'
import {ChronicleService} from '../../apps/server/src/chronicles.ts'
import {CharacterLibraryService} from '../../apps/server/src/characters.ts'
import {Narrative} from '../../apps/server/src/index.ts'
import {PresetLibrary} from '../../apps/server/src/presets.ts'
import {openLocal} from '../../apps/server/src/http.ts'
import {ompPreset} from '../fixtures/omp.ts'
import {withRecords,worldStories} from '../fixtures/world-stories.ts'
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
    const lantern=t('Copper lantern','Lanterna de cobre'),mill=t('Mill','Moinho'),pier=t('Pier','Cais')
    const stated=[['obs_inventory',[['Owner','Rui'],['Item',lantern],['Quantity','1'],['Condition',t('Dented','Amassada')],['Notes','Unknown']]],
      ['obs_npc',[['Name','Ivo'],['Location',mill]]],['obs_npc',[['Name','Ivo'],['Location',pier]]]] as const
    app.execute('fixture',{op:'import',key:'story',guard:app.view(branch).guard,turns:story.turns.slice(0,3).map((turn,index)=>index===1?{...turn,reply:withRecords(turn.reply,...stated)}:turn).flatMap((turn,index)=>[
      {role:'user' as const,texts:['...'],selected:0,at:index*2},{role:'assistant' as const,texts:[turn.reply],selected:0,at:index*2+1}])})
    const {configuration,history}=app.view(branch),you=story.persona,secret=t('The old mill has a hidden door.','O moinho velho tem uma porta escondida.'),now=t('The hidden door of the old mill is locked.','A porta escondida do moinho velho está trancada.')
    new ChronicleService(app,()=>false,()=>false).saveAutomaticMemory({session:configuration!.session,branch,expectedConfiguration:configuration!.id,enabled:true})
    const door=(text:string,knows:string[],at:number)=>({set:{id:'door',kind:'secret' as const,title:t('hidden door','porta escondida'),text,knows,source:history[at]!.id}})
    app.summarize(branch,{id:'s1',sources:history.slice(0,2).map(row=>row.id),text:'...',origin:'model'},{id:'f1',changes:[door(secret,[story.character,you],1)]})
    app.summarize(branch,{id:'s2',sources:history.slice(2,4).map(row=>row.id),text:'...',origin:'model'},{id:'f2',changes:[door(now,[story.character],3),
      {set:{id:'coin',kind:'object',title:t('pierced coin','moeda furada'),text:t('A pierced coin lies under the table.','Há uma moeda furada sob a mesa.'),knows:['?'],source:history[3]!.id}},
      {set:{id:'debt',kind:'promise',title:t('debt to Rui','dívida com Rui'),text:t('Six coins are owed to Rui.','Há seis moedas devidas a Rui.'),knows:'*',source:history[3]!.id}}]})
    app.summarize(branch,{id:'s3',sources:history.slice(4,6).map(row=>row.id),text:'...',origin:'model'},{id:'f3',changes:[{end:'debt'}]})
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
      const trackers=world.getByRole('region',{name:t('Stated by the trackers','Declarado pelos trackers')})
      await trackers.getByText(t('Items (1)','Itens (1)'),{exact:true}).click()
      await trackers.locator('summary').filter({hasText:lantern}).click()
      // The last reply no longer lists it.
      await expect(trackers).toContainText(t('quantity: 1 · Inventory · message 4','quantidade: 1 · Inventário · mensagem 4'))
      await trackers.getByText(t('People (1)','Pessoas (1)'),{exact:true}).click()
      await trackers.locator('summary').filter({hasText:'Ivo'}).click()
      await expect(trackers).toContainText(mill+' / '+pier)
      await expect(trackers).toContainText(t('One reply said both','Uma resposta disse os dois'))
      expect(await trackers.evaluate(node=>node.scrollWidth<=node.clientWidth+1)).toBe(true)
      await trackers.scrollIntoViewIfNeeded()
      await page.screenshot({path:'test-results/story-world/'+language+'-trackers.png'})
      const changed=world.getByRole('region',{name:t('What changed','O que mudou')})
      await changed.getByText(t('Over (1)','Terminaram (1)'),{exact:true}).click()
      await changed.locator('summary').filter({hasText:t('Six coins are owed to Rui.','Há seis moedas devidas a Rui.')}).click()
      await expect(changed).toContainText(t('Over · somewhere in messages 5 to 6','Terminou · entre as mensagens 5 e 6'))
      await changed.getByText(t('Changed (1)','Mudaram (1)'),{exact:true}).click()
      await changed.locator('summary').filter({hasText:now}).click()
      await expect(changed).toContainText(secret+' · '+t('message 2','mensagem 2'))
      expect(await changed.evaluate(node=>node.scrollWidth<=node.clientWidth+1)).toBe(true)
      await changed.scrollIntoViewIfNeeded()
      await page.screenshot({path:'test-results/story-world/'+language+'-changed.png'})
      const known=world.getByRole('region',{name:t('Who knows what','Quem sabe o quê')})
      await known.getByText(new RegExp('^'+story.character+' .1 ')).click()
      await expect(known).toContainText(now+' · '+t('since message 2','desde a mensagem 2'))
      await known.getByText(new RegExp('^'+you+' .0 ')).click()
      await expect(known).toContainText(t('Knew an earlier version: ','Sabia uma versão anterior: ')+secret)
      await known.getByText(t('Who knows it: not stated (1)','Quem sabe: não informado (1)')).click()
      await expect(known).toContainText(t('A pierced coin','Há uma moeda furada'))
      await known.scrollIntoViewIfNeeded()
      await page.screenshot({path:'test-results/story-world/'+language+'-knowledge.png'})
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
