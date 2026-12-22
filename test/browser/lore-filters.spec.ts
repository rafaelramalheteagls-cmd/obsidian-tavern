import {test,expect} from '@playwright/test'
import {mkdtempSync,rmSync} from 'node:fs'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import {SqliteRepository} from '../../packages/database/src/index.ts'
import {CharacterLibraryService} from '../../apps/server/src/characters.ts'
import {openLocal} from '../../apps/server/src/http.ts'
import {LorebookStudio} from '../../apps/server/src/lorebooks.ts'
import {restrictNetwork} from '../network.ts'
import {openWorkspaceNavigation} from './navigation.ts'

test.beforeAll(()=>restrictNetwork())
const blank={kind:'character' as const,description:'',personality:'',scenario:'',firstMessage:'',alternateGreetings:[],exampleDialogue:'',
  systemPrompt:'',postHistoryInstructions:'',creatorNotes:'',privateNotes:'',creator:'',characterVersion:'',lorebook:null,extensions:{},avatar:null,cover:null}
for(const [language,layout] of [['en','desktop'],['pt-BR','mobile']] as const)test.describe(language+' '+layout,()=>{
  const mobile=layout==='mobile',t=(en:string,pt:string)=>language==='en'?en:pt
  test.use({viewport:mobile?{width:390,height:844}:{width:1440,height:900},isMobile:mobile,hasTouch:mobile,deviceScaleFactor:1,locale:language})
  test('chooses who an entry applies to and repairs an imported tag',async({page,context})=>{
    const root=mkdtempSync(join(tmpdir(),'lore-filters-'))
    const repo=new SqliteRepository(join(root,'stories.sqlite'),undefined,true),studio=new LorebookStudio(repo)
    const library=new CharacterLibraryService(repo,()=>false)
    for(const [name,tag] of [['Mira','Sea'],['Tomas','Guard']])library.save({fields:{...blank,name:name!},tags:[tag!],collections:[]})
    const book=studio.save({name:'Coast',entries:[{keys:['tide'],enabled:true,content:'Low tide.',comment:'Tide',position:'authors-note-start',
      filter:[{type:'character',name:'Ghost',state:'oneOf'},{type:'tag',name:'1345561466591',state:'required'}]}]})
    const host=await openLocal(repo,undefined,true,root),errors:string[]=[]
    page.on('pageerror',error=>errors.push(error.name))
    page.setDefaultTimeout(6500)
    const button=(name:string)=>page.getByRole('button',{name,exact:true})
    try{
      await context.route('**/*',route=>new URL(route.request().url()).origin===host.origin?route.continue():route.abort())
      await page.addInitScript(locale=>localStorage.setItem('locale',locale),language)
      await page.goto(host.link)
      await openWorkspaceNavigation(page)
      await page.getByRole('link',{name:t('Lorebooks','Livros de mundo (lorebooks)'),exact:true}).click()
      await button('Coast').click()
      await expect(page.locator('.loreEntries')).toContainText(t('Choose the tags again','Escolha as etiquetas de novo'))
      await button('Tide').click()
      await expect(page.locator('.loreEntries')).toContainText(t('Follows the author’s note','Acompanha a nota do autor'))
      await page.locator('.loreEntries details.loreAdvanced summary').first().click()
      const row=(index:number)=>page.getByRole('group',{name:t('Filter','Filtro')+' '+index,exact:true})
      const field=(index:number,name:string)=>row(index).getByRole('combobox',{name,exact:true})
      await expect(field(1,t('Name','Nome')).locator('option:checked')).toHaveText(t('Ghost (not in the library)','Ghost (não está na biblioteca)'))
      await field(1,t('Name','Nome')).selectOption('Mira')
      await field(2,t('Name','Nome')).selectOption('Sea')
      await button(t('Add filter','Adicionar filtro')).click()
      await field(3,t('Name','Nome')).selectOption('Tomas')
      await field(3,t('Rule','Regra')).selectOption({label:t('Excluded','Excluído')})
      await expect(field(3,t('Kind','Tipo')).locator('option[value=persona]')).toBeDisabled()
      expect(await page.locator('.loreStudio .lorePanel').last().evaluate(node=>node.scrollWidth<=node.clientWidth)).toBe(true)
      await row(1).evaluate(node=>node.scrollIntoView({block:'center'}))
      await page.screenshot({path:'test-results/lore-filters/'+layout+'-'+language+'.png',animations:'disabled'})
      await button(t('Remove Filter 3','Remover Filtro 3')).click()
      await button(t('Save revision','Salvar revisão')).click()
      await expect(page.getByRole('status').first()).toContainText(t('Revision saved.','Revisão salva.'))
      const saved=studio.read({book:book.summary.id})
      expect(saved.entries[0]?.filter).toEqual([{type:'character',name:'Mira',state:'oneOf'},{type:'tag',name:'Sea',state:'required'}])
      await expect(page.locator('.loreEntries')).toContainText(t('Saved entry: active rules','Entrada salva: regras ativas'))
      await button(t('Simulator','Simulador')).click()
      await page.getByRole('combobox',{name:t('Add saved revision','Adicionar revisão salva'),exact:true}).selectOption(saved.revision)
      await button(t('Run simulation','Simular')).click()
      await expect(page.locator('.loreSimulation')).toContainText(t('Not for this character or persona','Não vale para este personagem ou persona'))
      expect(errors).toEqual([])
    }finally{await host.close();rmSync(root,{recursive:true,force:true})}
  })
})
