import {expect,test} from '@playwright/test'
import {existsSync,mkdtempSync,rmSync,writeFileSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {workspaceDefaults} from '../../packages/contracts/src/index.ts'
import {openLocal} from '../../apps/server/src/http.ts'
import {SqliteRepository} from '../../packages/database/src/index.ts'
import {restrictNetwork} from '../network.ts'

test.beforeAll(()=>restrictNetwork())
for(const [language,layout] of [['en','desktop'],['pt-BR','mobile']] as const)test.describe(language+' '+layout,()=>{
  const mobile=layout==='mobile',pt=language==='pt-BR',t=(en:string,other:string)=>pt?other:en
  test.use({viewport:mobile?{width:375,height:760}:{width:1280,height:900},isMobile:mobile,hasTouch:mobile,deviceScaleFactor:1,locale:language})
  test('imports a card with a long version, says what does not fit and starts with the chosen greeting',async({page,context})=>{
    page.setDefaultTimeout(6500)
    const root=mkdtempSync(join(tmpdir(),'greeting-')),repo=new SqliteRepository(join(root,'stories.sqlite'),undefined,true)
    writeFileSync(join(root,'workspace-preferences.json'),JSON.stringify({...workspaceDefaults,language,interfaceMode:'simple'}))
    let host=await openLocal(repo,undefined,true,root,undefined,[],{welcome:false}),errors:string[]=[]
    page.on('pageerror',error=>errors.push(error.message))
    const card=(data:object)=>({name:'card.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify({spec:'chara_card_v2',spec_version:'2.0',data:{name:'Mira',
      description:'Keeps the lamp.',personality:'',scenario:'',first_mes:'Hello, {{user}}.',mes_example:'',creator_notes:'',system_prompt:'',post_history_instructions:'',
      alternate_greetings:['The lamp is out, {{user}}. {{char}} waits. '+'Rain falls on the quay. '.repeat(30),'You came back.'],tags:[],creator:'',character_version:'',extensions:{},...data}}))})
    try{
      await context.route('**/*',route=>new URL(route.request().url()).origin===host.origin?route.continue():route.abort())
      await page.addInitScript(locale=>{if(location.protocol==='http:')localStorage.setItem('locale',locale)},language)
      await page.goto(host.link)
      await expect(page.locator('main')).toBeVisible()
      await expect(page.getByRole('button',{name:t('New chat','Nova conversa'),exact:true}).filter({visible:true}).first()).toBeEnabled()
      await page.evaluate(()=>{location.hash='characters'})
      await page.getByRole('button',{name:t('Import card','Importar cartão')}).click()
      const file=page.locator('input[type=file]')
      await file.setInputFiles(card({name:'M'.repeat(140)}))
      await expect(page.getByRole('alert')).toContainText(t('“Name” has 140; the limit is 100.','“Nome” tem 140; o limite é 100.'))
      await file.setInputFiles(card({character_version:'A version line that tells the whole story of this card, its edits and its many friends. '.repeat(2)}))
      await page.getByRole('button',{name:t('Import as new character','Importar como novo personagem')}).or(page.getByRole('button',{name:t('Confirm import','Confirmar importação')})).first().click()
      await expect(page.getByText(t('Import complete','Importação concluída'))).toBeVisible()
      await page.evaluate(()=>{location.hash='chat'})
      await page.getByRole('button',{name:t('New chat','Nova conversa'),exact:true}).filter({visible:true}).first().click()
      const dialog=page.getByRole('dialog')
      await dialog.getByRole('button',{name:t('Choose the first message of Mira','Escolher a primeira mensagem de Mira')}).click()
      await expect(dialog.getByRole('listitem')).toHaveCount(3)
      await expect(dialog.getByRole('listitem').nth(1)).toContainText('The lamp is out, User. Mira waits.')
      await page.screenshot({path:'test-results/greeting/choice-'+layout+'.png',animations:'disabled'})
      expect(await dialog.evaluate(node=>node.scrollWidth<=node.clientWidth)).toBe(true)
      await dialog.getByRole('button',{name:t('Back','Voltar')}).click()
      await page.screenshot({path:'test-results/greeting/list-'+layout+'.png',animations:'disabled'})
      await dialog.getByRole('button',{name:t('Choose the first message of Mira','Escolher a primeira mensagem de Mira')}).click()
      await dialog.getByRole('button',{name:t('Start with message 3','Começar com a mensagem 3')}).click()
      await expect(dialog).toHaveCount(0)
      await expect(page.locator('.feed')).toContainText('You came back.')
      // The app gets a new address each time it opens; the text being written is still there.
      await page.locator('.composer textarea').fill('Half a thought')
      await expect.poll(()=>existsSync(join(root,'drafts.json'))).toBe(true)
      await page.goto('about:blank')
      const old=host.origin
      await host.close()
      host=await openLocal(new SqliteRepository(join(root,'stories.sqlite')),undefined,true,root,undefined,[],{welcome:false})
      expect(host.origin).not.toBe(old)
      await page.goto(host.link)
      await expect(page.locator('.feed')).toContainText('You came back.')
      await expect(page.locator('.composer textarea')).toHaveValue('Half a thought')
      expect(errors).toEqual([])
    }finally{await host.close();rmSync(root,{recursive:true,force:true})}
  })
})
