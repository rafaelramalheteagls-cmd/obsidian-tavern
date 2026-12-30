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
import {ompPreset,type FieldRows} from '../fixtures/omp.ts'
import {reply,withRecords,type Pair} from '../fixtures/world-stories.ts'
import {restrictNetwork} from '../network.ts'

test.beforeAll(()=>restrictNetwork())
for(const [language,mobile] of [['en',false],['pt-BR',true]] as const)test.describe(language,()=>{
  test.use({viewport:mobile?{width:390,height:844}:{width:1400,height:900},isMobile:mobile,hasTouch:mobile,deviceScaleFactor:1,locale:language})
  test('the player sees what the app remembers of the story, and goes to the message that said it',async({page,context})=>{
    page.setDefaultTimeout(6500)
    const t=(en:string,pt:string)=>language==='pt-BR'?pt:en,root=mkdtempSync(join(tmpdir(),'story-list-'))
    const repo=new SqliteRepository(join(root,'stories.sqlite'),undefined,true),app=new Narrative(repo,Date.now)
    const card=new CharacterLibraryService(repo,()=>false).save({fields:{name:'Nell',kind:'character',description:'Keeps the quay.',personality:'',scenario:'',firstMessage:'',
      alternateGreetings:[],exampleDialogue:'',systemPrompt:'',postHistoryInstructions:'',creatorNotes:'',privateNotes:'',creator:'',characterVersion:'',lorebook:null,extensions:{},avatar:null,cover:null},tags:[],collections:[]})
    const branch=app.createSession('fixture',{key:'list',title:'Quay',characterRevision:card.revision.id,presetFree:true}),presets=new PresetLibrary(repo),preset=ompPreset()
    presets.save('Trackers',preset)
    presets.bindSession(branch,app.view(branch).configuration!.id,{preset:preset.preset,revision:preset.id,order:preset.orders[0]!.id,strategy:'native'})
    const lantern=t('Copper lantern','Lanterna de cobre'),rope=t('Long rope','Corda longa'),debt=t('Pay the ferryman','Pagar o barqueiro')
    const item=(owner:string,name:string)=>['obs_inventory',[['Owner',owner],['Item',name],['Quantity','1'],['Condition',t('Good','Boa')],['Notes',t('Stolen from the mill','Roubada do moinho')]]] as readonly [string,FieldRows]
    const quest=['obs_quest',[['Title',debt],['State',t('Active','Ativa')],['Objective','Unknown'],['Progress','Unknown'],['Reward','Unknown']]] as readonly [string,FieldRows]
    const scene={at:t('Quay','Cais'),present:'Nell, Otto'},pair=(bond:string):Pair[]=>[['Nell','Otto',50,50,'0','0',bond]]
    const rain=t('It rains over the quay. ','Chove sobre o cais. ').repeat(60)
    const replies=[withRecords(reply(scene,t('Nell shows the lantern and the rope.','Nell mostra a lanterna e a corda.'),pair(t('Stranger','Estranho'))),item('Nell',lantern),item('Nell',rope),quest),
      withRecords(reply(scene,t('The gulls are loud today.','As gaivotas gritam hoje.'),pair(t('Friend','Amigo'))),item('Otto',lantern),item('Otto',rope),item('Ivo',rope)),reply(scene,rain),reply(scene,rain)]
    app.execute('fixture',{op:'import',key:'story',guard:app.view(branch).guard,turns:replies.flatMap((text,index)=>[
      {role:'user' as const,texts:['...'],selected:0,at:index*2},{role:'assistant' as const,texts:[text],selected:0,at:index*2+1}])})
    writeFileSync(join(root,'workspace-preferences.json'),JSON.stringify({...workspaceDefaults,language}))
    const host=await openLocal(repo,undefined,true,root),errors:string[]=[]
    page.on('pageerror',error=>errors.push(error.message))
    const open=page.getByRole('button',{name:t('See what the app remembers','Ver o que o app lembra')}),list=page.getByRole('dialog',{name:t('What the app remembers of the story','O que o app lembra da história')})
    const details=()=>page.getByRole('button',{name:t('Session details','Detalhes da sessão'),exact:true}).filter({visible:true}).first().click()
    const row=(name:string)=>list.getByRole('listitem').filter({hasText:name})
    try{
      await context.route('**/*',route=>new URL(route.request().url()).origin===host.origin?route.continue():route.abort())
      await page.addInitScript(([locale])=>{localStorage.setItem('locale',locale!)},[language])
      await page.goto(host.link);await details()
      // The switch is off, and the list is there all the same.
      await open.click()
      await expect(list.getByRole('heading',{level:3})).toHaveText([t('Things','Itens'),t('Quests','Missões'),t('Relationships','Relacionamentos')])
      await expect(row(lantern)).toContainText(t('probably with Otto','provavelmente com Otto'));await expect(row(lantern)).toContainText(t('Probable','Provável'))
      await expect(row(rope)).toContainText(t('Nell or Otto?','Nell ou Otto?'));await expect(row(rope)).toContainText(t('In conflict','Em conflito'));await expect(row(debt)).not.toContainText(t('Probable','Provável'))
      await expect(row('Nell → Otto')).toContainText(t('probably Friend','provavelmente Amigo'))
      await expect(list).not.toContainText(t('Stolen','Roubada'))
      expect(await list.evaluate(node=>node.scrollWidth<=node.clientWidth+1)).toBe(true)
      await page.screenshot({path:'test-results/story-list/'+language+'.png'})
      // A line opens by keyboard as well.
      await row(lantern).locator('summary').focus();await page.keyboard.press('Enter')
      await expect(row(lantern)).toContainText(t('only the tracker says so','só o tracker diz isso'))
      expect(await list.evaluate(node=>node.scrollWidth<=node.clientWidth+1)).toBe(true)
      await page.screenshot({path:'test-results/story-list/'+language+'-open.png'})
      await page.keyboard.press('Escape');await expect(list).toBeHidden();await expect(open).toBeFocused()
      await open.click();await row(lantern).locator('summary').click()
      await row(lantern).getByRole('button',{name:t('Message 4','Mensagem 4')}).click()
      await expect(list).toBeHidden();await expect(page.getByText(t('The gulls are loud today.','As gaivotas gritam hoje.'))).toBeInViewport()
      // Correcting is never asked for. It takes a tap or two, and Undo takes it back.
      if(!await open.isVisible())await details()
      await open.click();await row(lantern).locator('summary').click()
      const press=(name:string,of:string)=>row(lantern).getByRole('button',{name:name+': '+of}).first().click(),owner=lantern+', '+t('Owner','Dono')
      const right=t('It is right','Está certo'),undo=t('Undo','Desfazer'),correct=t('Correct','Corrigir'),said=t('You said that this is right.','Você disse que está certo.')
      await press(right,owner+' Otto')
      await expect(row(lantern)).toContainText(said);await expect(row(lantern).locator('summary')).toContainText('Otto');await expect(row(lantern).locator('summary')).not.toContainText(t('probably','provavelmente'))
      await expect(list.locator('.storyNote')).toContainText(t('the AI is not reminded','a IA não é lembrada'));await expect(row(lantern).locator('summary')).toBeFocused()
      await press(undo,owner);await expect(row(lantern)).toContainText(t('probably with Otto','provavelmente com Otto'))
      await press(correct,owner)
      const input=list.getByRole('textbox')
      await expect(input).toBeFocused();await expect(input).toHaveValue('Nell')
      // Escape leaves only the field, not the list.
      await page.keyboard.press('Escape');await expect(input).toHaveCount(0);await expect(list).toBeVisible();await expect(row(lantern).locator('summary')).toBeFocused()
      await press(correct,owner);await input.fill('Ivo')
      expect(await list.evaluate(node=>node.scrollWidth<=node.clientWidth+1)).toBe(true)
      await page.screenshot({path:'test-results/story-list/'+language+'-fix.png'})
      await page.keyboard.press('Enter');await expect(row(lantern)).toContainText(t('You corrected this.','Você corrigiu isto.'))
      await row(lantern).scrollIntoViewIfNeeded();await page.screenshot({path:'test-results/story-list/'+language+'-fixed.png'})
      await press(correct,owner);await press(t('No longer true','Não vale mais'),owner)
      await expect(row(lantern).locator('summary')).toContainText(t('unknown','desconhecido'));await press(undo,owner);await press(undo,owner)
      await expect(row(lantern)).toContainText(t('probably with Otto','provavelmente com Otto'))
      // Something nobody said, about a thing of the list and a new one.
      await row(lantern).getByRole('button',{name:t('Add something to ','Acrescentar algo a ')+lantern}).click()
      const holder=t('With whom it is','Com quem está'),save=list.getByRole('button',{name:t('Save','Salvar'),exact:true}),added=t('You added this.','Você acrescentou isto.')
      await expect(list.getByRole('textbox',{name:holder})).toBeFocused();await expect(save).toBeDisabled()
      await list.getByRole('textbox',{name:holder}).fill('Mira');await page.keyboard.press('Enter')
      await expect(row(lantern)).toContainText('Mira');await expect(row(lantern)).toContainText(added)
      const add=list.getByRole('button',{name:t('Add to the story','Acrescentar à história'),exact:true}),name=list.getByLabel(t('Name','Nome'),{exact:true})
      await add.click();await expect(name).toBeFocused();await name.fill(lantern.toUpperCase());await list.getByRole('textbox',{name:holder}).fill('Mira')
      await expect(list).toContainText(t('It is in the list already.','Isto já está na lista.'));await expect(save).toBeDisabled()
      const key=t('Rusty key','Chave enferrujada')
      await name.fill(key);await list.getByText(t('More','Mais'),{exact:true}).click();await list.getByRole('textbox',{name:t('Condition','Condição')}).fill(t('Bent','Torta'))
      await add.or(name).scrollIntoViewIfNeeded();expect(await list.evaluate(node=>node.scrollWidth<=node.clientWidth+1)).toBe(true)
      await page.screenshot({path:'test-results/story-list/'+language+'-add.png'})
      await save.click();await expect(row(key).locator('summary').first()).toContainText('Mira');await expect(add).toBeFocused()
      await row(key).locator('summary').first().click();await row(key).scrollIntoViewIfNeeded();await page.screenshot({path:'test-results/story-list/'+language+'-added.png'})
      // A relationship has two names. Escape leaves only the form.
      await add.click();await list.getByRole('combobox').selectOption('pair');await expect(list.getByLabel(t('For whom','Por quem'))).toBeVisible()
      await page.keyboard.press('Escape');await expect(name).toHaveCount(0);await expect(list).toBeVisible();await expect(add).toBeFocused()
      expect(app.view(branch).configuration?.worldState).toBeUndefined();expect(errors).toEqual([])
    }finally{await host.close();rmSync(root,{recursive:true,force:true})}
  })
})
