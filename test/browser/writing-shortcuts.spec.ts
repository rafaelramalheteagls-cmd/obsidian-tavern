import {expect,test} from '@playwright/test'
import {mkdtempSync,readFileSync,rmSync,writeFileSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {workspaceDefaults} from '../../packages/contracts/src/index.ts'
import {openLocal} from '../../apps/server/src/http.ts'
import {CharacterLibraryService} from '../../apps/server/src/characters.ts'
import {Narrative} from '../../apps/server/src/index.ts'
import {PersonaService} from '../../apps/server/src/personas.ts'
import {SqliteRepository} from '../../packages/database/src/index.ts'
import {restrictNetwork} from '../network.ts'

test.beforeAll(()=>restrictNetwork())
for(const [language,layout] of [['en','desktop'],['pt-BR','mobile']] as const)test.describe(language+' '+layout,()=>{
  const mobile=layout==='mobile',pt=language==='pt-BR',t=(en:string,other:string)=>pt?other:en
  test.use({viewport:mobile?{width:375,height:760}:{width:1280,height:900},isMobile:mobile,hasTouch:mobile,deviceScaleFactor:1,locale:language})
  test('marks, quick replies, a request for a new version and a persona per character',async({page,context})=>{
    page.setDefaultTimeout(6500)
    const root=mkdtempSync(join(tmpdir(),'writing-')),repo=new SqliteRepository(join(root,'stories.sqlite'),undefined,true),story=new Narrative(repo,Date.now)
    const people=PersonaService.open(repo,()=>false)!,library=new CharacterLibraryService(repo,()=>false)
    for(const name of ['Ana','Bia'])people.save({fields:{name,description:'',background:'',appearance:'',personality:'',privateNotes:'',avatar:null},tags:[]})
    people.setDefault({id:people.list().personas.find(item=>item.name==='Ana')!.id})
    const {character}=library.save({fields:{kind:'character',name:'Mira',description:'Keeps the lamp.',personality:'',scenario:'',firstMessage:'Hello.',alternateGreetings:[],exampleDialogue:'',systemPrompt:'',
      postHistoryInstructions:'',creatorNotes:'',privateNotes:'',creator:'',characterVersion:'',lorebook:null,extensions:{},avatar:null,cover:null},tags:[],collections:[]})
    const harbor=story.createSession('mock',{key:'harbor',title:'Harbor',presetFree:true,characterRevision:character.revision},{})
    story.execute('mock',{op:'import',key:'history',guard:story.view(harbor).guard,turns:['Good morning.','The harbor sleeps.'].map((text,index)=>
      ({role:index%2?'assistant' as const:'user' as const,texts:[text],selected:0,at:Date.UTC(2024,2,index+1,12)}))})
    const preferences=join(root,'workspace-preferences.json')
    writeFileSync(preferences,JSON.stringify({...workspaceDefaults,language,interfaceMode:'simple'}))
    const host=await openLocal(repo,undefined,true,root,undefined,[],{welcome:false}),errors:string[]=[],sent:{mode:string;text:string;guidance?:string}[]=[]
    page.on('pageerror',error=>errors.push(error.message))
    page.on('request',request=>{if(request.url().endsWith('/api/generate'))sent.push(request.postDataJSON())})
    const box=page.locator('.composer textarea'),bar=page.getByRole('toolbar',{name:t('Writing shortcuts','Atalhos de escrita')}),dialog=page.getByRole('dialog')
    const shot=(name:string)=>page.screenshot({path:'test-results/writing/'+name+'-'+layout+'.png',animations:'disabled'})
    const pressed=(name:string)=>bar.getByRole('button',{name,exact:true})
    try{
      await context.route('**/*',route=>new URL(route.request().url()).origin===host.origin?route.continue():route.abort())
      await page.addInitScript(locale=>localStorage.setItem('locale',locale),language)
      await page.goto(host.link)
      await expect(box).toBeEnabled()
      if(mobile)await expect(bar).toBeHidden()
      await box.click()
      await expect(bar).toBeVisible()
      await shot('marks')

      // Marks go around the selection, or around the cursor.
      await box.fill('look around')
      await box.evaluate((node:HTMLTextAreaElement)=>node.setSelectionRange(0,5))
      await pressed(t('Action or thought','Ação ou pensamento')).click()
      await expect(box).toHaveValue('*look* around')
      await expect(box).toBeFocused()
      await box.press('Control+z')
      await expect(box).toHaveValue('look around')
      await box.fill('')
      await pressed(t('Speech','Fala')).click()
      await expect.poll(()=>box.evaluate((node:HTMLTextAreaElement)=>[node.value,node.selectionStart])).toEqual(['""',1])
      await page.keyboard.type('Hi')
      await expect(box).toHaveValue('"Hi"')

      // Quick replies are saved, go after the text, and can go out at once.
      await bar.getByRole('button',{name:t('Edit quick replies','Editar respostas rápidas')}).click()
      await dialog.getByRole('button',{name:t('Start with examples','Começar com exemplos')}).click()
      await expect(dialog.getByRole('listitem')).toHaveCount(3)
      await dialog.getByRole('button',{name:t('Add another','Adicionar outra')}).click()
      const fourth=dialog.getByRole('listitem').nth(3)
      await fourth.getByLabel(t('Text','Texto'),{exact:true}).fill('I follow {{char}}.')
      await fourth.getByLabel(t('Send right away','Enviar na hora')).check()
      await shot('replies')
      expect(await dialog.evaluate(node=>node.scrollWidth<=node.clientWidth)).toBe(true)
      await dialog.getByRole('button',{name:t('Save','Salvar'),exact:true}).click()
      await expect(dialog).toHaveCount(0)
      await expect.poll(()=>(JSON.parse(readFileSync(preferences,'utf8')) as {quickReplies?:unknown[]}).quickReplies?.length).toBe(4)
      await pressed(t('Wait','Esperar')).click()
      await expect(box).toHaveValue(t('"Hi" *I wait in silence for Mira to go on.*','"Hi" *Espero em silêncio Mira continuar.*'))
      expect(sent).toHaveLength(0)
      await shot('bar')
      expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true)
      await box.fill('')
      await pressed('I follow Mira.').click()
      await expect(page.locator('.feed [data-message]').filter({hasText:'I follow Mira.'})).toHaveCount(1)
      await expect(box).toBeEnabled()
      expect(sent.map(({mode,text})=>[mode,text])).toEqual([['normal','I follow Mira.']])

      // A request goes with one new version.
      const pager=page.locator('.replyActions .pager')
      const ask=page.getByRole('button',{name:t('Regenerate with a request','Regenerar com um pedido')})
      await expect(ask).toBeEnabled()
      expect(await page.locator('.replyActions').evaluate(node=>node.scrollWidth<=node.clientWidth)).toBe(true)
      await shot('reply')
      await ask.click()
      await expect(dialog.getByRole('button',{name:t('Regenerate','Regenerar'),exact:true})).toBeDisabled()
      await dialog.getByLabel(t('Your request','Seu pedido')).fill('In the rain.')
      await dialog.getByRole('button',{name:t('Shorter.','Mais curta.')}).click()
      await shot('request')
      if(mobile){
        // With the keyboard open there is half the screen left, and the button is in it.
        await page.setViewportSize({width:375,height:400})
        await expect(dialog.getByRole('button',{name:t('Regenerate','Regenerar'),exact:true})).toBeInViewport({ratio:1})
        await expect(dialog.getByLabel(t('Your request','Seu pedido'))).toBeInViewport({ratio:1})
        await shot('request-keyboard')
        await page.setViewportSize({width:375,height:760})
      }
      await dialog.getByRole('button',{name:t('Regenerate','Regenerar'),exact:true}).click()
      await expect(pager).toContainText('2 / 2')
      expect(sent.at(-1)).toMatchObject({mode:'regenerate',text:'',guidance:t('In the rain. Shorter.','In the rain. Mais curta.')})
      await expect(page.locator('.feed')).not.toContainText('In the rain.')
      // The request is there to adjust, and a plain new version goes without it.
      await ask.click()
      await expect(dialog.getByLabel(t('Your request','Seu pedido'))).toHaveValue(/In the rain/)
      await dialog.getByRole('button',{name:t('Cancel','Cancelar')}).click()
      await page.locator('.replyActions').getByRole('button',{name:t('Regenerate','Regenerar'),exact:true}).click()
      await expect(pager).toContainText('3 / 3')
      expect(sent.at(-1)!.guidance).toBeUndefined()

      // The persona of a character.
      const picker=page.locator('.personaButton')
      await expect(picker).toBeEnabled()
      await picker.click()
      await dialog.getByRole('button',{name:'Bia',exact:true}).click()
      await expect(dialog).toHaveCount(0)
      await picker.click()
      const always=dialog.getByRole('checkbox')
      await expect(always).not.toBeChecked()
      await always.check()
      await expect(always).toBeChecked()
      await shot('persona')
      await page.keyboard.press('Escape')
      await page.getByRole('button',{name:t('New chat','Nova conversa'),exact:true}).filter({visible:true}).first().click()
      await expect(dialog.getByRole('button',{name:t('Chat with Mira','Conversar com Mira')})).toContainText(t('You are Bia','Você é Bia'))
      await shot('new')
      await dialog.getByRole('button',{name:t('Chat with Mira','Conversar com Mira')}).click()
      await expect(dialog).toHaveCount(0)
      await expect(picker).toHaveAccessibleName(/Bia/)
      expect(errors).toEqual([])
    }finally{await host.close();rmSync(root,{recursive:true,force:true})}
  })
})
