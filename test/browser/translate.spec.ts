import {expect,test} from '@playwright/test'
import {mkdtempSync,rmSync,writeFileSync} from 'node:fs'
import type {ServerResponse} from 'node:http'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {workspaceDefaults} from '../../packages/contracts/src/index.ts'
import {CharacterLibraryService} from '../../apps/server/src/characters.ts'
import {PresetLibrary} from '../../apps/server/src/presets.ts'
import {gatewaySettings} from '../../apps/server/src/bound-planner.ts'
import {prepareGeneration} from '../../apps/server/src/prepare-generation.ts'
import {captureGateway} from '../fixtures/compilation.ts'
import {longChat} from '../fixtures/long-chat.ts'
import {allInterfaces,closing,fullNexus,opening} from '../fixtures/omp.ts'
import {reviewOmpPreset} from '../fixtures/omp-reference.ts'
import {restrictNetwork} from '../network.ts'

test.beforeAll(()=>restrictNetwork())
for(const [form,locale] of [['desktop','en'],['mobile','pt-BR']] as const)
test(`translate a message on ${form} in ${locale}`,async({page})=>{
  const t=(en:string,br:string)=>locale==='pt-BR'?br:en
  await page.setViewportSize(form==='mobile'?{width:390,height:844}:{width:1440,height:1000})
  const root=mkdtempSync(join(tmpdir(),'tavern-translate-'))
  writeFileSync(join(root,'workspace-preferences.json'),JSON.stringify({...workspaceDefaults,language:locale,interfaceMode:'simple'}))
  const chat=await longChat(root,3,true),held:ServerResponse[]=[],good=chat.answers.translation
  try{
    await page.goto(chat.host.link)
    await expect(page.locator('.composer textarea')).toBeVisible()
    await page.evaluate(async profile=>{
      const {csrf}=await (await fetch('/api/session')).json()
      for(const [route,body] of [['connections',profile],['connections/select',profile.id]])
        await fetch('/api/'+route,{method:'POST',headers:{'Content-Type':'application/json','X-CSRF':csrf},body:JSON.stringify(body)})
    },chat.profile)
    await page.reload()
    const id=chat.app.view(chat.branch).history.at(-1)!.id,row=page.locator(`[data-message="${id}"]`)
    const button=(en:string,br:string)=>row.getByRole('button',{name:t(en,br),exact:true})
    const translate=button('Translate','Traduzir'),original=button('Show original','Mostrar original')

    // Stopping leaves the original on screen.
    chat.answers.translation=res=>{held.push(res)}
    await translate.click()
    await expect(row).toContainText(t('Translating…','Traduzindo…'))
    await expect(page.getByRole('button',{name:t('Translate','Traduzir'),exact:true}).first()).toBeDisabled()
    await button('Stop translating','Parar tradução').click()
    await expect(translate).toBeEnabled()
    chat.answers.translation=res=>chat.say(res,'I would rather not.')
    await expect(async()=>{
      await translate.click()
      await expect(row.getByRole('alert')).toContainText(t('did not return a usable translation','não devolveu uma tradução utilizável'),{timeout:1000})
    }).toPass()
    await expect(row).toContainText('Letter 5.')

    chat.answers.translation=good
    await translate.click()
    await expect(row.locator('em')).toHaveText('Mira')
    await expect(row).not.toContainText('Letter 5.')
    await expect(row).toContainText(t('The AI still reads the original.','A IA continua lendo o original.'))
    await expect(row.getByRole('alert')).toHaveCount(0)
    expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true)
    await page.screenshot({path:`test-results/translate/${form}.png`,animations:'disabled'})
    // Going back and forth costs nothing more.
    const calls=chat.translations.length
    await original.click()
    await expect(row).toContainText('Letter 5.')
    await translate.click()
    await expect(row).toContainText('escondeu')
    expect(chat.translations).toHaveLength(calls)
    // Editing starts from the original.
    await button('Edit','Editar').click()
    await expect(page.getByRole('dialog').getByRole('textbox')).toHaveValue(/^Letter 5\./)
  }finally{
    await chat.close()
    rmSync(root,{recursive:true,force:true})
  }
})

test('the opening greeting is translated, and trackers of a reply stay as they are',async({page})=>{
  await page.setViewportSize({width:1440,height:1000})
  const root=mkdtempSync(join(tmpdir(),'tavern-translate-'))
  writeFileSync(join(root,'workspace-preferences.json'),JSON.stringify({...workspaceDefaults,language:'en',interfaceMode:'simple'}))
  const chat=await longChat(root,3,true),{app,repo}=chat
  try{
    const card=new CharacterLibraryService(repo,()=>false).save({fields:{name:'Iona',kind:'character',description:'Harbor keeper.',personality:'',scenario:'',
      exampleDialogue:'',firstMessage:'Iona lifts the lamp.',alternateGreetings:[],systemPrompt:'',postHistoryInstructions:'',creatorNotes:'',privateNotes:'',
      creator:'',characterVersion:'',lorebook:null,extensions:{},avatar:null,cover:null},tags:[],collections:[]})
    const branch=app.createSession('synthetic',{key:'omp',title:'Quay',characterRevision:card.revision.id,presetFree:true})
    const library=new PresetLibrary(repo),{preset}=reviewOmpPreset()
    library.save('Lantern structures',preset)
    library.bindSession(branch,app.view(branch).configuration!.id,{preset:preset.preset,revision:preset.id,order:preset.orders[0]!.id,strategy:'native'})
    const {command}=prepareGeneration(app,'synthetic',{key:'seed',guard:app.view(branch).guard,mode:'normal',text:'What now?'},gatewaySettings(captureGateway([],128000)))
    const attempt=app.execute('synthetic',command)
    app.finish('synthetic',attempt,[opening,'The bell rings.',allInterfaces,'The ferry leaves.',fullNexus,closing].join('\n\n'),'stop')
    app.execute('synthetic',{op:'accept',key:'accept',attempt})

    await page.goto(chat.host.link)
    await expect(page.locator('.composer textarea')).toBeVisible()
    await page.evaluate(async([profile,branch])=>{
      const {csrf}=await (await fetch('/api/session')).json()
      for(const [route,body] of [['connections',profile],['connections/select',profile.id]])
        await fetch('/api/'+route,{method:'POST',headers:{'Content-Type':'application/json','X-CSRF':csrf},body:JSON.stringify(body)})
      localStorage.setItem('branch',branch)
    },[chat.profile,branch] as const)
    await page.reload()

    const greeting=page.locator('[data-message="opening"]')
    await expect(greeting).toContainText('Iona lifts the lamp.')
    await greeting.getByRole('button',{name:'Translate',exact:true}).click()
    await expect(greeting).toContainText('escondeu')
    expect(chat.translations[0]!.messages[1]!.content).toContain('Iona lifts the lamp.')
    await greeting.getByRole('button',{name:'Show original'}).click()
    await expect(greeting).toContainText('Iona lifts the lamp.')

    const row=page.locator(`[data-message="${app.view(branch).history.at(-1)!.id}"]`),panels=row.locator('.ompResponse [data-schema]')
    await expect(row).toContainText('The bell rings.')
    const before=await panels.allTextContents()
    expect(before.length).toBeGreaterThan(10)
    chat.answers.translation=res=>chat.say(res,'TRANSLATION:\n[[1]]\nO sino toca.\n\n[[2]]\nA balsa parte.')
    await row.getByRole('button',{name:'Translate',exact:true}).click()
    await expect(row.locator('.narrativeText')).toHaveText(['O sino toca.','A balsa parte.'])
    expect(await panels.allTextContents()).toEqual(before)
    expect(chat.translations[1]!.messages[1]!.content).not.toContain('obs_')
  }finally{
    await chat.close()
    rmSync(root,{recursive:true,force:true})
  }
})
