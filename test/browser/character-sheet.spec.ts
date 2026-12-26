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
  test.use({viewport:mobile?{width:390,height:844}:{width:1200,height:900},isMobile:mobile,hasTouch:mobile,deviceScaleFactor:1,locale:language})
  test('the card of a character opens from its picture and follows an edit when asked',async({page})=>{
    page.setDefaultTimeout(6500)
    const root=mkdtempSync(join(tmpdir(),'character-sheet-')),repo=new SqliteRepository(join(root,'ui.sqlite'),undefined,true)
    const library=new CharacterLibraryService(repo,()=>false),app=new Narrative(repo,Date.now)
    const fields={...blank,name:'Mira Vale',description:'{{char}} keeps the lighthouse and trusts {{user}}. <b>Quiet</b>\n'+'She counts ships. '.repeat(60),
      personality:'Calm.',firstMessage:'Mira waves.',creator:'Quay'}
    const mira=library.save({fields,tags:['sea'],collections:[]})
    const rowan=library.save({fields:{...blank,name:'Rowan',description:'A sailor.',firstMessage:'Rowan nods.'},tags:[],collections:[]})
    const branch=app.createSession('mock',{key:'one',title:'Harbor',characterRevision:mira.revision.id,presetFree:true})
    const group=app.createSession('mock',{key:'two',title:'Two',characterRevision:mira.revision.id,presetFree:true,
      group:[{revision:mira.revision.id},{revision:rowan.revision.id,muted:true}]})
    writeFileSync(join(root,'workspace-preferences.json'),JSON.stringify({...workspaceDefaults,language,interfaceMode:'simple'}))
    const host=await openLocal(repo,undefined,true,root),errors:string[]=[]
    page.on('pageerror',error=>errors.push(error.message))
    const open=(name:string)=>page.locator('.feed').getByRole('button',{name:t('Card of ','Ficha de ')+name,exact:true})
    const sheet=(name:string)=>page.getByRole('dialog',{name,exact:true})
    const config=(id:string)=>{const state=repo.read();return state.sessionConfigurations[state.sessions[state.branches[id]!.story]!.configuration]!}
    const newer=t('Use the new version in this chat','Usar a versão nova nesta conversa')
    try{
      await page.route('**/*',route=>new URL(route.request().url()).origin===host.origin?route.continue():route.abort())
      await page.addInitScript(([locale,id])=>{localStorage.setItem('locale',locale!);if(!localStorage.getItem('branch'))localStorage.setItem('branch',id!)},[language,branch])
      await page.goto(host.link)
      await open('Mira Vale').first().click()
      const card=sheet('Mira Vale')
      // Names replace the macros, and markup in a card is only text.
      await expect(card).toContainText('Mira Vale keeps the lighthouse and trusts ')
      await expect(card).toContainText('<b>Quiet</b>')
      await expect(card).not.toContainText('{{')
      await expect(card).toContainText('Calm.')
      await expect(card.getByText('Mira waves.')).toBeHidden()
      // A long card scrolls inside; its buttons stay on the screen.
      await expect(card.getByRole('button',{name:t('Edit character','Editar personagem')})).toBeInViewport({ratio:1})
      await card.getByText(t('First message','Primeira mensagem'),{exact:true}).click()
      await expect(card.getByText('Mira waves.')).toBeVisible()
      await expect(card.getByRole('button',{name:newer})).toHaveCount(0)
      expect(await card.evaluate(node=>node.scrollWidth<=node.clientWidth)).toBe(true)
      await page.screenshot({path:'test-results/character-sheet/'+language+'.png',animations:'disabled'})
      await card.getByRole('button',{name:t('Close','Fechar'),exact:true}).click()
      await expect(card).toHaveCount(0)

      // An edit opens the usual editor. The chat keeps its version until the owner takes the new one.
      await page.locator('.scene').getByRole('button',{name:'Mira Vale'}).click()
      await card.getByRole('button',{name:t('Edit character','Editar personagem')}).click()
      await expect(page.getByLabel(t('Name','Nome'),{exact:true})).toHaveValue('Mira Vale')
      const edited=library.save({id:mira.character.id,expectedRevision:mira.revision.id,fields:{...fields,personality:'Bold now.'},tags:['sea'],collections:[]})
      await page.evaluate(()=>{location.hash='chat'})
      await open('Mira Vale').first().click()
      await expect(card).toContainText('Calm.')
      await page.screenshot({path:'test-results/character-sheet/newer-'+language+'.png',animations:'disabled'})
      await card.getByRole('button',{name:newer}).click()
      await expect(card).toHaveCount(0)
      expect(config(branch).characterRevision).toBe(edited.revision.id)
      expect(config(branch).group).toBeUndefined()
      await openDetails(page,pt)
      await page.getByRole('button',{name:t('See card','Ver ficha'),exact:true}).last().click()
      await expect(card).toContainText('Bold now.')
      await expect(card.getByRole('button',{name:newer})).toHaveCount(0)
      await card.getByRole('button',{name:t('Close','Fechar'),exact:true}).click()
      await closeDetails(page,pt)

      // In a group only that member changes, and who is out of the round stays out.
      await page.evaluate(id=>localStorage.setItem('branch',id),group)
      await page.reload()
      await open('Mira Vale').first().click()
      await card.getByRole('button',{name:newer}).click()
      await expect(card).toHaveCount(0)
      expect(config(group).group).toEqual([{revision:edited.revision.id},{revision:rowan.revision.id,muted:true}])
      expect(errors).toEqual([])
    }finally{await host.close()}
  })
})
