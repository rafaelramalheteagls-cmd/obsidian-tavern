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
import {worldStories} from '../fixtures/world-stories.ts'
import {restrictNetwork} from '../network.ts'
import {openSettingsPart,openWorkspaceNavigation} from './navigation.ts'

test.beforeAll(()=>restrictNetwork())
for(const [language,mobile] of [['en',false],['pt-BR',true]] as const)test.describe(language,()=>{
  test.use({viewport:mobile?{width:390,height:844}:{width:1400,height:900},isMobile:mobile,hasTouch:mobile,deviceScaleFactor:1,locale:language})
  test('the Inspector shows, by character, which facts a request has and through which part',async({page,context})=>{
    page.setDefaultTimeout(6500)
    const pt=language==='pt-BR',t=<T,>(en:T,other:T)=>pt?other:en,story=worldStories.find(item=>item.language===language)!
    const root=mkdtempSync(join(tmpdir(),'context-exposure-')),repo=new SqliteRepository(join(root,'stories.sqlite'),undefined,true),app=new Narrative(repo,Date.now)
    const card=new CharacterLibraryService(repo,()=>false).save({fields:{name:story.character,kind:'character',description:'Sells fruit.',personality:'',scenario:'',firstMessage:'',
      alternateGreetings:[],exampleDialogue:'',systemPrompt:'',postHistoryInstructions:'',creatorNotes:'',privateNotes:'',creator:'',characterVersion:'',lorebook:null,extensions:{},avatar:null,cover:null},tags:[],collections:[]})
    const branch=app.createSession('fixture',{key:'world',title:'Marias',characterRevision:card.revision.id,presetFree:true}),presets=new PresetLibrary(repo),preset=ompPreset()
    presets.save('Trackers',preset)
    presets.bindSession(branch,app.view(branch).configuration!.id,{preset:preset.preset,revision:preset.id,order:preset.orders[0]!.id,strategy:'native'})
    app.execute('fixture',{op:'import',key:'story',guard:app.view(branch).guard,turns:story.turns.slice(0,4).flatMap((turn,index)=>[
      {role:'user' as const,texts:['...'],selected:0,at:index*2},{role:'assistant' as const,texts:[turn.reply],selected:0,at:index*2+1}])})
    const {configuration,history}=app.view(branch),you=story.persona,secret=t('The old mill has a hidden door.','O moinho velho tem uma porta escondida.'),now=t('The hidden door of the old mill is locked.','A porta escondida do moinho velho está trancada.')
    new ChronicleService(app,()=>false,()=>false).saveAutomaticMemory({session:configuration!.session,branch,expectedConfiguration:configuration!.id,enabled:true})
    const door=(text:string,knows:string[],at:number)=>({set:{id:'door',kind:'secret' as const,title:t('hidden door','porta escondida'),text,knows,source:history[at]!.id}})
    app.summarize(branch,{id:'s1',sources:history.slice(0,2).map(row=>row.id),text:'...',origin:'model'},{id:'f1',changes:[door(secret,[story.character,you],1)]})
    app.summarize(branch,{id:'s2',sources:history.slice(2,4).map(row=>row.id),text:'...',origin:'model'},{id:'f2',changes:[door(now,[story.character],3),
      {set:{id:'coin',kind:'object',title:t('pierced coin','moeda furada'),text:t('A pierced coin lies under the table.','Há uma moeda furada sob a mesa.'),knows:['?'],source:history[3]!.id}}]})
    writeFileSync(join(root,'workspace-preferences.json'),JSON.stringify({...workspaceDefaults,language,interfaceMode:'advanced'}))
    const host=await openLocal(repo,undefined,true,root),errors:string[]=[]
    page.on('pageerror',error=>errors.push(error.message))
    const summary=page.getByText(t('What the AI is told, by character (experimental)','O que a IA recebe, por personagem (experimental)'),{exact:true})
    const inspect=()=>page.getByRole('button',{name:t('Inspect prompt','Inspecionar prompt'),exact:true}).click()
    try{
      await context.route('**/*',route=>new URL(route.request().url()).origin===host.origin?route.continue():route.abort())
      await page.addInitScript(locale=>localStorage.setItem('locale',locale),language)
      await page.goto(host.link)
      await openWorkspaceNavigation(page)
      await page.getByRole('button',{name:'Marias',exact:true}).click()
      await inspect()
      await expect(page.getByRole('dialog')).toBeVisible()
      await expect(summary).toHaveCount(0)
      await page.keyboard.press('Escape')
      await openWorkspaceNavigation(page)
      await page.getByRole('link',{name:t('Settings','Configurações'),exact:true}).click()
      await openSettingsPart(page,t('Workspace','Espaço de trabalho'))
      const box=page.getByRole('checkbox',{name:t('What the AI is told, in the Inspector (experimental)','O que a IA recebe, no Inspector (experimental)')})
      await expect(box).not.toBeChecked()
      const saved=page.waitForResponse(row=>row.url().endsWith('/api/workspace/preferences')&&row.request().method()==='POST'&&row.ok())
      await box.check();await saved
      await openWorkspaceNavigation(page)
      await page.getByRole('button',{name:'Marias',exact:true}).click()
      await inspect()
      await summary.click()
      const exposure=page.locator('.exposureView'),facts=exposure.getByRole('region',{name:t('Facts in this request','Fatos neste pedido')})
      await expect(facts.getByRole('status')).toHaveText(t('2 of 2 facts are in this request.','2 de 2 fatos estão neste pedido.'))
      const person=facts.getByLabel(t('Character','Personagem'))
      await expect(person).toHaveValue(story.character)
      await expect(facts).toContainText(t(`Recorded that ${story.character} knows (1)`,`Consta que ${story.character} sabe (1)`))
      await expect(facts).toContainText(t('Who knows it: not stated (1)','Quem sabe: não informado (1)'))
      await expect(facts).toContainText(t('List of facts, with who knows it · exact','Lista de fatos, com quem sabe · exata'))
      // The owner's persona knew the earlier version. The screen says what is recorded, and no more.
      await person.selectOption(you)
      await expect(facts).toContainText(t(`Not recorded that ${you} knows (1)`,`Não consta que ${you} saiba (1)`))
      await expect(facts).toContainText(t('Recorded as knowing an earlier version.','Consta que sabia uma versão anterior.')+' '+t('Recorded as knowing it: ','Consta que sabe: ')+story.character)
      await facts.getByText(t('Message 4','Mensagem 4'),{exact:true}).first().click()
      await expect(facts.locator('.exposureSource[open] p').first()).toHaveText(history[3]!.text,{useInnerText:false})
      await page.screenshot({path:'test-results/context-exposure/'+language+'-facts.png'})
      const old=exposure.getByRole('region',{name:t('Summaries that may be out of date','Resumos que podem estar desatualizados')})
      await expect(old).toContainText(t('Summary 1: ','Resumo 1: ')+secret)
      await old.scrollIntoViewIfNeeded()
      await page.screenshot({path:'test-results/context-exposure/'+language+'-summaries.png'})
      const parts=exposure.getByRole('region',{name:t('What fills this request','O que ocupa este pedido')})
      await expect(parts.getByRole('row',{name:/^Preset /})).toContainText(t('unknown','desconhecida'))
      await expect(parts.getByRole('row',{name:t(/^Summaries and chapters /,/^Resumos e capítulos /)})).toContainText(t('messages 1–4','mensagens 1–4'))
      await parts.scrollIntoViewIfNeeded()
      expect(await exposure.evaluate(node=>node.scrollWidth<=node.clientWidth+1)).toBe(true)
      await page.screenshot({path:'test-results/context-exposure/'+language+'-parts.png'})
      expect(errors).toEqual([])
    }finally{await host.close();rmSync(root,{recursive:true,force:true})}
  })
})
