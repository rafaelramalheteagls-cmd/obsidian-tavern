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
import {allInterfaces,closing,fullNexus,ompPreset,opening,prose} from '../fixtures/omp.ts'
import {reviewOmpPreset} from '../fixtures/omp-reference.ts'
import {restrictNetwork} from '../network.ts'
import {showOriginal,openSettingsPart} from './navigation.ts'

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
    const translate=button('Translate','Traduzir'),original=button('Hide translation','Ocultar tradução')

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
    // The language of the translation can differ from the one of the interface.
    await page.getByRole('button',{name:t('Cancel','Cancelar'),exact:true}).click()
    const prefs=page.waitForResponse(response=>response.url().endsWith('/workspace/preferences')&&response.request().method()==='POST')
    await page.goto(new URL('#settings',page.url()).href)
    await openSettingsPart(page,t('Language','Idioma'))
    await page.getByLabel(t('Translate messages into','Traduzir mensagens para')).selectOption(locale==='en'?'pt-BR':'en')
    await prefs
    await page.goto(new URL('#chat',page.url()).href)
    await translate.click()
    await expect(row).toContainText(t('Translated into Portuguese by AI.','Traduzido para o inglês por IA.'))
    expect(chat.translations).toHaveLength(calls+1)
    expect(chat.translations.at(-1)!.messages[0]!.content).toContain(locale==='en'?'into Brazilian Portuguese':'into English')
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
    await greeting.getByRole('button',{name:'Hide translation'}).click()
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

test('a translated reply keeps the look of an allowed preset',async({page})=>{
  await page.setViewportSize({width:411,height:860})
  const root=mkdtempSync(join(tmpdir(),'tavern-translate-'))
  writeFileSync(join(root,'workspace-preferences.json'),JSON.stringify({...workspaceDefaults,language:'en',translateTo:'pt-BR'}))
  const chat=await longChat(root,3,true),{app,repo}=chat
  const rule=(id:string,findRegex:string,replaceString:string)=>({id,scriptName:id,findRegex,replaceString,trimStrings:[],placement:[2],
    disabled:false,markdownOnly:true,promptOnly:false,runOnEdit:false,substituteRegex:0,minDepth:null,maxDepth:null})
  try{
    const branch=app.createSession('synthetic',{key:'look',title:'Quay',presetFree:true})
    const library=new PresetLibrary(repo),base=ompPreset(),preset={...base,source:{...base.source,extensions:{regex_scripts:[
      rule('world','/<obs_world>\\s*Date: ([^\\n]*)[\\s\\S]*?<\\/obs_world>/g','<details><summary>World card</summary><div>$1</div></details>'),
      rule('nexus','/<obs_nexus>[\\s\\S]*<\\/obs_nexus>/g','<details><summary>Nexus card</summary></details>'),
      rule('end','/<obs_world_end>[\\s\\S]*?<\\/obs_world_end>/g','<div>End card</div>')]}}}
    library.save('Lantern look',preset)
    library.bindSession(branch,app.view(branch).configuration!.id,{preset:preset.preset,revision:preset.id,order:preset.orders[0]!.id,strategy:'native'})
    const {command}=prepareGeneration(app,'synthetic',{key:'seed',guard:app.view(branch).guard,mode:'normal',text:'What now?'},gatewaySettings(captureGateway([],128000)))
    const attempt=app.execute('synthetic',command)
    app.finish('synthetic',attempt,[opening,prose,fullNexus,closing].join('\n\n'),'stop')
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
    await page.getByRole('button',{name:'Automatic Regex · Off',exact:true}).click()
    await page.getByRole('button',{name:'Always allow for this preset',exact:true}).click()
    const row=page.locator(`[data-message="${app.view(branch).history.at(-1)!.id}"]`),islands=row.locator('.presetLook .island')
    await expect(islands).toHaveCount(3)
    await expect(row).toContainText(prose)
    await row.evaluate(el=>{
      const seen=window as unknown as {fell:number}
      seen.fell=0
      new MutationObserver(()=>{if(!el.querySelector('.presetLook'))seen.fell++}).observe(el,{childList:true,subtree:true})
    })
    await row.getByRole('button',{name:'Translate',exact:true}).click()
    await expect(row.locator('.presetLook')).toContainText('escondeu')
    await expect(row).not.toContainText(prose)
    await expect(islands).toHaveCount(3)
    await expect(row.locator('.ompFields')).toHaveCount(0)
    await row.getByRole('button',{name:'Hide translation',exact:true}).click()
    await expect(row.locator('.presetLook')).toContainText(prose)
    await expect(islands).toHaveCount(3)
    expect(await page.evaluate(()=>(window as unknown as {fell:number}).fell)).toBe(0)
    // Without the look, the native panels hold the translation.
    await row.getByRole('button',{name:'Translate',exact:true}).click()
    await showOriginal(row)
    await expect(row.locator('.ompFields').first()).toBeVisible()
    await expect(row).toContainText('escondeu')
    expect(chat.translations).toHaveLength(1)
  }finally{
    await chat.close()
    rmSync(root,{recursive:true,force:true})
  }
})
