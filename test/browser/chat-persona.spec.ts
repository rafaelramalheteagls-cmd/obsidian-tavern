import {test,expect} from '@playwright/test'
import {mkdtempSync,rmSync,writeFileSync} from 'node:fs'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import {workspaceDefaults} from '../../packages/contracts/src/index.ts'
import {SqliteRepository} from '../../packages/database/src/index.ts'
import {openLocal} from '../../apps/server/src/http.ts'
import {Narrative} from '../../apps/server/src/index.ts'
import {PersonaService} from '../../apps/server/src/personas.ts'
import {restrictNetwork} from '../network.ts'
import {closeDetails,openDetails} from './navigation.ts'

test.beforeAll(()=>restrictNetwork())
for(const [language,layout] of [['en','desktop'],['pt-BR','mobile']] as const)test.describe(language+' '+layout,()=>{
  const mobile=layout==='mobile',pt=language==='pt-BR',t=(en:string,other:string)=>pt?other:en
  test.use({viewport:mobile?{width:390,height:844}:{width:1000,height:900},isMobile:mobile,hasTouch:mobile,deviceScaleFactor:1,locale:language})
  test('the persona changes in the chat with two presses',async({page,context})=>{
    page.setDefaultTimeout(6500)
    const root=mkdtempSync(join(tmpdir(),'chat-persona-')),repo=new SqliteRepository(join(root,'stories.sqlite'),undefined,true)
    new Narrative(repo,Date.now).createSession('fixture',{key:'quay',title:'Port',presetFree:true})
    const people=new PersonaService(repo,()=>false)
    const fields=(name:string,description:string)=>({name,avatar:null,description,background:'',appearance:'',personality:'',privateNotes:''})
    const ana=people.save({fields:fields('Ana Prado','A pilot.'),tags:[]})
    people.save({fields:fields('Bia Lume','Keeps the lighthouse and writes down every ship that goes by.'),tags:[]})
    writeFileSync(join(root,'workspace-preferences.json'),JSON.stringify({...workspaceDefaults,language,interfaceMode:'simple'}))
    const host=await openLocal(repo,undefined,true,root),errors:string[]=[]
    page.on('pageerror',error=>errors.push(error.message))
    const button=page.locator('.personaButton'),dialog=page.getByRole('dialog',{name:t('Who are you in this chat?','Quem é você nesta conversa?')})
    const row=(name:string)=>dialog.getByRole('button',{name,exact:true}),mine=t('Your persona','Sua persona')+': '
    const input=page.getByRole('textbox',{name:t('Write a message…','Escreva uma mensagem…')})
    const replies=()=>Object.values(repo.read().attempts).filter(item=>item.status==='accepted').length
    try{
      await context.route('**/*',route=>new URL(route.request().url()).origin===host.origin?route.continue():route.abort())
      await page.addInitScript(locale=>localStorage.setItem('locale',locale),language)
      await page.goto(host.link)
      await expect(button).toHaveAccessibleName(mine+t('No persona','Sem persona'))
      const size=await button.boundingBox()
      expect(Math.min(size!.width,size!.height)).toBeGreaterThanOrEqual(mobile?44:42)
      await button.click()
      await row('Ana Prado').click()
      await expect(dialog).toHaveCount(0)
      await expect(button).toHaveAccessibleName(mine+'Ana Prado')
      await input.fill('First');await input.press('Control+Enter')
      await expect.poll(replies,{timeout:15000}).toBe(1)
      await expect(button).toBeEnabled()

      await button.click()
      await expect(row('Ana Prado')).toHaveAttribute('aria-pressed','true')
      expect(await dialog.evaluate(node=>node.scrollWidth<=node.clientWidth)).toBe(true)
      await page.screenshot({path:'test-results/chat-persona/'+layout+'-'+language+'.png',animations:'disabled'})
      await row('Bia Lume').click()
      await expect(button).toHaveAccessibleName(mine+'Bia Lume')
      await input.fill('Second');await input.press('Control+Enter')
      await expect.poll(replies,{timeout:15000}).toBe(2)
      // The first message was sent as Ana and stays hers.
      await expect(page.locator('.feed .messageBody h3').filter({hasText:'Ana Prado'})).toHaveCount(1)
      await expect(page.locator('.feed .messageBody h3').filter({hasText:'Bia Lume'})).toHaveCount(1)
      await page.screenshot({path:'test-results/chat-persona/chat-'+layout+'-'+language+'.png',animations:'disabled'})

      // From the details too; an edited persona offers its new version.
      await openDetails(page,pt)
      await page.getByRole('button',{name:t('Change persona','Trocar persona')}).click()
      await row('Ana Prado').click()
      await expect(dialog).toHaveCount(0)
      people.save({id:ana.persona.id,expectedRevision:ana.persona.revision,fields:fields('Ana Prado','A pilot who retired.'),tags:[]})
      await closeDetails(page,pt)
      await button.click()
      await expect(row('Ana Prado')).toContainText(t('edited since','editada depois'))
      await row('Ana Prado').click()
      await expect(dialog).toHaveCount(0)
      const latest=repo.readPersonas!().personas[ana.persona.id]!.revision
      expect(Object.values(repo.read().sessions).map(item=>repo.read().sessionConfigurations[item.configuration]!.persona?.revision)).toContain(latest)

      await button.click()
      await dialog.getByRole('button',{name:t('No persona','Sem persona')}).click()
      await expect(button).toHaveAccessibleName(mine+t('No persona','Sem persona'))
      await button.click()
      await dialog.getByRole('button',{name:t('Create or edit personas','Criar ou editar personas')}).click()
      await expect(page.getByRole('heading',{name:t('Persona library','Biblioteca de personas')})).toBeVisible()
      expect(errors).toEqual([])
    }finally{await host.close();rmSync(root,{recursive:true,force:true})}
  })
  test('a second name tells personas with the same name apart',async({page,context})=>{
    page.setDefaultTimeout(6500)
    const root=mkdtempSync(join(tmpdir(),'persona-label-')),repo=new SqliteRepository(join(root,'stories.sqlite'),undefined,true)
    const branch=new Narrative(repo,Date.now).createSession('fixture',{key:'quay',title:'Port',presetFree:true})
    const people=new PersonaService(repo,()=>false)
    for(const description of ['A pilot.','A pilot who drinks blood.'])
      people.save({fields:{name:'Ana Prado',avatar:null,description,background:'',appearance:'',personality:'',privateNotes:''},tags:[]})
    writeFileSync(join(root,'workspace-preferences.json'),JSON.stringify({...workspaceDefaults,language,interfaceMode:'simple',appearance:{active:'midnight',profiles:[]}}))
    const host=await openLocal(repo,undefined,true,root),errors:string[]=[]
    page.on('pageerror',error=>errors.push(error.message))
    const card=page.locator('.personaCard').filter({hasText:'drinks blood'}),label=t('Vampire','Vampira')
    try{
      await context.route('**/*',route=>new URL(route.request().url()).origin===host.origin?route.continue():route.abort())
      await page.addInitScript(locale=>localStorage.setItem('locale',locale),language)
      await page.goto(host.link)
      const button=page.locator('.personaButton')
      await expect(button).toBeEnabled()
      await button.click()
      await page.getByRole('button',{name:t('Create or edit personas','Criar ou editar personas')}).click()
      await card.getByRole('button',{name:t('Open editor','Abrir editor')}).click()
      await page.getByRole('textbox',{name:t('Second name','Segundo nome')}).fill(label)
      await page.screenshot({path:'test-results/chat-persona/label-editor-'+layout+'-'+language+'.png',animations:'disabled'})
      await page.getByRole('button',{name:t('Save persona','Salvar persona')}).click()
      await expect(page.getByText(t('Persona saved','Persona salva'))).toBeVisible()
      await page.getByRole('button',{name:t('Back to personas','Voltar às personas')}).click()
      await expect(card.locator('.personaLabel')).toHaveText(label)
      await expect(page.getByRole('combobox',{name:t('Global default persona','Persona padrão global')}).locator('option')).toContainText([t('No persona','Sem persona'),'Ana Prado','Ana Prado · '+label])
      await page.evaluate(()=>{location.hash='#chat'})
      await expect(button).toBeEnabled()
      await button.click()
      const dialog=page.getByRole('dialog')
      await expect(dialog.getByRole('button',{name:'Ana Prado',exact:true})).toBeVisible()
      await page.screenshot({path:'test-results/chat-persona/label-list-'+layout+'-'+language+'.png',animations:'disabled'})
      await dialog.getByRole('button',{name:'Ana Prado · '+label,exact:true}).click()
      await expect(button).toHaveAccessibleName(t('Your persona','Sua persona')+': Ana Prado · '+label)
      // A color theme repaints the page, but the persona stays a round badge and the message field has no box of its own.
      const clear='rgba(0, 0, 0, 0)'
      expect(await button.locator('.newChatFace').evaluate(node=>getComputedStyle(node).backgroundColor)).not.toBe(clear)
      expect(await page.locator('.composer textarea').evaluate(node=>getComputedStyle(node).backgroundColor)).toBe(clear)
      await page.screenshot({path:'test-results/chat-persona/theme-'+layout+'-'+language+'.png',animations:'disabled'})
      expect(new Narrative(repo,Date.now).view(branch).persona?.revision.fields.description).toBe('A pilot who drinks blood.')
      expect(errors).toEqual([])
    }finally{await host.close();rmSync(root,{recursive:true,force:true})}
  })
})
