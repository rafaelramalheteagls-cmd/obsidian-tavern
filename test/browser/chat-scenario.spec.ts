import {expect,test} from '@playwright/test'
import {mkdtempSync,writeFileSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {workspaceDefaults} from '../../packages/contracts/src/index.ts'
import {SqliteRepository} from '../../packages/database/src/index.ts'
import {CharacterLibraryService} from '../../apps/server/src/characters.ts'
import {openLocal} from '../../apps/server/src/http.ts'
import {Narrative} from '../../apps/server/src/index.ts'
import {restrictNetwork} from '../network.ts'
import {closeDetails,openDetails} from './navigation.ts'

const blank={kind:'character' as const,description:'',personality:'',scenario:'',firstMessage:'',alternateGreetings:[],exampleDialogue:'',
  systemPrompt:'',postHistoryInstructions:'',creatorNotes:'',privateNotes:'',creator:'',characterVersion:'',lorebook:null,extensions:{},avatar:null,cover:null}

test.beforeAll(()=>restrictNetwork())
for(const [language,mobile] of [['en',false],['pt-BR',true]] as const)test.describe(language,()=>{
  const pt=language==='pt-BR',t=(en:string,other:string)=>pt?other:en
  test.use({viewport:mobile?{width:375,height:760}:{width:1200,height:900},isMobile:mobile,hasTouch:mobile,deviceScaleFactor:1,locale:language})
  test('one chat gets another scenario and the card stays the same',async({page})=>{
    page.setDefaultTimeout(6500)
    const root=mkdtempSync(join(tmpdir(),'chat-scenario-')),repo=new SqliteRepository(join(root,'ui.sqlite'),undefined,true)
    const library=new CharacterLibraryService(repo,()=>false),app=new Narrative(repo,Date.now)
    const mira=library.save({fields:{...blank,name:'Mira Vale',description:'A keeper.',scenario:'A quiet harbor.',firstMessage:'Mira waves.'},tags:[],collections:[]})
    const branch=app.createSession('mock',{key:'one',title:'Harbor',characterRevision:mira.revision.id,presetFree:true})
    writeFileSync(join(root,'workspace-preferences.json'),JSON.stringify({...workspaceDefaults,language,interfaceMode:'simple'}))
    const host=await openLocal(repo,undefined,true,root),errors:string[]=[]
    page.on('pageerror',error=>errors.push(error.message))
    const own=()=>{const state=repo.read();return state.sessionConfigurations[state.sessions[state.branches[branch]!.story]!.configuration]!.scenario}
    const card=page.getByRole('dialog',{name:'Mira Vale',exact:true}),dialog=page.getByRole('dialog',{name:t('Scenario of this chat','Cenário desta conversa'),exact:true})
    const field=dialog.getByLabel(t('Scenario','Cenário'),{exact:true}),save=dialog.getByRole('button',{name:t('Save','Salvar'),exact:true})
    // With the keyboard open, the text and the button are both on the screen.
    const typing=async()=>{
      await page.setViewportSize({width:375,height:400})
      await expect(save).toBeInViewport({ratio:1})
      await expect(field).toBeInViewport({ratio:1})
      await page.screenshot({path:'test-results/chat-scenario/keyboard.png',animations:'disabled'})
      await page.setViewportSize({width:375,height:760})
    }
    try{
      await page.route('**/*',route=>new URL(route.request().url()).origin===host.origin?route.continue():route.abort())
      await page.addInitScript(([locale,id])=>{localStorage.setItem('locale',locale!);localStorage.setItem('branch',id!)},[language,branch])
      await page.goto(host.link)
      // From the card in the chat. It starts with the text of the card.
      await page.locator('.feed').getByRole('button',{name:t('Card of ','Ficha de ')+'Mira Vale',exact:true}).first().click()
      await card.getByRole('button',{name:t('Change the scenario in this chat','Trocar o cenário nesta conversa')}).click()
      await expect(field).toHaveValue('A quiet harbor.')
      await expect(save).toBeDisabled()
      await field.fill('')
      await expect(save).toBeDisabled()
      await field.fill('A village under the snow.')
      await page.screenshot({path:'test-results/chat-scenario/'+language+'.png',animations:'disabled'})
      if(mobile)await typing()
      await save.click()
      await expect(dialog).toHaveCount(0)
      expect(own()).toBe('A village under the snow.')
      expect(repo.readLibrary().characterRevisions[mira.revision.id]!.fields.scenario).toBe('A quiet harbor.')

      // The card says which one is in use, and an unsaved text is not lost without a question.
      await page.locator('.feed').getByRole('button',{name:t('Card of ','Ficha de ')+'Mira Vale',exact:true}).first().click()
      await expect(card).toContainText('A village under the snow.')
      await expect(card).not.toContainText('A quiet harbor.')
      await page.screenshot({path:'test-results/chat-scenario/card-'+language+'.png',animations:'disabled'})
      await card.getByRole('button',{name:t('Close','Fechar'),exact:true}).click()
      await openDetails(page,pt)
      await expect(page.getByText(t('Only of this chat','Só desta conversa'),{exact:false}).last()).toBeVisible()
      await page.getByRole('button',{name:t('Change scenario','Trocar cenário'),exact:true}).last().click()
      await expect(field).toHaveValue('A village under the snow.')
      await field.fill('Something else.')
      if(mobile)await typing()
      page.once('dialog',question=>void question.dismiss())
      await dialog.getByRole('button',{name:t('Cancel','Cancelar'),exact:true}).click()
      await expect(field).toHaveValue('Something else.')
      await dialog.getByRole('button',{name:t('Use the scenario of the card again','Voltar ao cenário da ficha')}).click()
      await expect(dialog).toHaveCount(0)
      expect(own()).toBeUndefined()
      await closeDetails(page,pt)
      expect(errors).toEqual([])
    }finally{await host.close()}
  })
})
