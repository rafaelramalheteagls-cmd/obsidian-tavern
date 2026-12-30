import {test,expect} from '@playwright/test'
import {mkdtempSync,rmSync,writeFileSync} from 'node:fs'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import {workspaceDefaults} from '../../packages/contracts/src/index.ts'
import {SqliteRepository} from '../../packages/database/src/index.ts'
import {openLocal} from '../../apps/server/src/http.ts'
import {Narrative} from '../../apps/server/src/index.ts'
import {restrictNetwork} from '../network.ts'

test.beforeAll(()=>restrictNetwork())
for(const [language,layout] of [['en','desktop'],['pt-BR','mobile']] as const)test.describe(language+' '+layout,()=>{
  const mobile=layout==='mobile',pt=language==='pt-BR',t=(en:string,other:string)=>pt?other:en
  test.use({viewport:mobile?{width:390,height:844}:{width:1000,height:900},isMobile:mobile,hasTouch:mobile,deviceScaleFactor:1,locale:language})
  test('a corrected message is sent again and the chat goes on',async({page,context})=>{
    page.setDefaultTimeout(6500)
    const root=mkdtempSync(join(tmpdir(),'edit-send-')),repo=new SqliteRepository(join(root,'stories.sqlite'),undefined,true)
    new Narrative(repo,Date.now).createSession('fixture',{key:'quay',title:'Port',presetFree:true})
    writeFileSync(join(root,'workspace-preferences.json'),JSON.stringify({...workspaceDefaults,language,interfaceMode:'simple'}))
    const host=await openLocal(repo,undefined,true,root),errors:string[]=[]
    page.on('pageerror',error=>errors.push(error.message))
    const input=page.getByRole('textbox',{name:t('Write a message…','Escreva uma mensagem…')}),dialog=page.getByRole('dialog')
    const replies=()=>Object.values(repo.read().attempts).filter(item=>item.status==='accepted').length
    const messages=page.locator('.feed .messageBody'),ask=page.getByRole('button',{name:t('Get the reply to the last message','Pedir a resposta da última mensagem')})
    const say=async(text:string,count:number)=>{await input.fill(text);await input.press('Control+Enter');await expect.poll(replies,{timeout:15000}).toBe(count);await expect(input).toBeEnabled()}
    const edit=async(message:string,text:string)=>{
      const row=messages.filter({hasText:message}),button=row.getByRole('button',{name:t('Edit','Editar'),exact:true})
      if(!await button.isVisible())await row.getByRole('button',{name:t('More message actions','Mais ações da mensagem')}).click()
      await button.click()
      await dialog.getByRole('textbox').fill(text)
    }
    try{
      await context.route('**/*',route=>new URL(route.request().url()).origin===host.origin?route.continue():route.abort())
      await page.addInitScript(locale=>localStorage.setItem('locale',locale),language)
      await page.goto(host.link)
      await say('Good morning.',1)
      await say('I opne the door.',2)
      const branches=Object.keys(repo.read().branches).length
      await edit('I opne the door.','I open the door.')
      await expect(dialog.locator('.editNote')).toContainText(t('only this message','só esta mensagem'))
      await page.screenshot({path:'test-results/edit-send/edit-'+layout+'-'+language+'.png',animations:'disabled'})
      await dialog.getByRole('button',{name:t('Send in a new branch','Enviar em ramificação nova')}).click()
      await expect.poll(replies,{timeout:15000}).toBe(3)
      await expect(dialog).toHaveCount(0)
      await expect(messages.filter({hasText:'I open the door.'})).toHaveCount(1)
      await expect(messages.filter({hasText:'I opne the door.'})).toHaveCount(0)
      await expect(messages.filter({hasText:'Good morning.'})).toHaveCount(1)
      await expect(ask).toHaveCount(0)
      await say('I walk in.',4)

      // Saved, the message changes and its reply stays. Taken back to it, the chat offers the reply, also after it is opened again.
      await edit('I walk in.','I run in.')
      await dialog.getByRole('button',{name:t('Save edit','Salvar edição')}).click()
      await expect(messages.filter({hasText:'I run in.'})).toHaveCount(1)
      await expect(ask).toHaveCount(0)
      await messages.filter({hasText:'I run in.'}).getByRole('button',{name:t('More message actions','Mais ações da mensagem')}).click()
      await messages.filter({hasText:'I run in.'}).getByRole('button',{name:t('Roll back here','Voltar até aqui')}).click()
      await expect(ask).toBeVisible()
      await expect(messages.last()).toContainText('I run in.')
      expect(replies()).toBe(4)
      await page.reload();await expect(ask).toBeVisible()
      await page.screenshot({path:'test-results/edit-send/ask-'+layout+'-'+language+'.png',animations:'disabled'})
      await ask.click()
      await expect.poll(replies,{timeout:15000}).toBe(5)
      await expect(ask).toHaveCount(0)

      // A reply of the AI is only saved.
      await edit('I run in.','I run in.');await dialog.getByRole('button',{name:t('Cancel','Cancelar')}).click()
      const last=messages.last()
      if(!await last.getByRole('button',{name:t('Edit','Editar'),exact:true}).isVisible())await last.getByRole('button',{name:t('More message actions','Mais ações da mensagem')}).click()
      await last.getByRole('button',{name:t('Edit','Editar'),exact:true}).click()
      await expect(dialog.getByRole('button',{name:t('Save edit','Salvar edição')})).toBeVisible()
      await expect(dialog.getByRole('button',{name:t('Save and send','Salvar e enviar')})).toHaveCount(0)
      expect(Object.keys(repo.read().branches).length).toBe(branches+2)
      expect(errors).toEqual([])
    }finally{await host.close();rmSync(root,{recursive:true,force:true})}
  })
  test('an older message is corrected where it is, and can go back',async({page,context})=>{
    page.setDefaultTimeout(6500)
    const root=mkdtempSync(join(tmpdir(),'edit-here-')),repo=new SqliteRepository(join(root,'stories.sqlite'),undefined,true)
    const app=new Narrative(repo,Date.now),branch=app.createSession('fixture',{key:'quay',title:'Port',presetFree:true})
    app.execute('fixture',{op:'import',key:'history',guard:app.view(branch).guard,turns:['The gate is opne.','The guard nods.','I go in.','The hall is dark.']
      .map((text,index)=>({role:index%2?'assistant' as const:'user' as const,texts:[text],selected:0,at:index}))})
    writeFileSync(join(root,'workspace-preferences.json'),JSON.stringify({...workspaceDefaults,language,interfaceMode:'simple'}))
    const host=await openLocal(repo,undefined,true,root),errors:string[]=[]
    page.on('pageerror',error=>errors.push(error.message))
    const dialog=page.getByRole('dialog'),messages=page.locator('.feed .messageBody'),back=dialog.getByRole('button',{name:t('Back to the original text','Voltar ao texto original')})
    const edit=async(message:string)=>{
      const row=messages.filter({hasText:message}),button=row.getByRole('button',{name:t('Edit','Editar'),exact:true})
      if(!await button.isVisible())await row.getByRole('button',{name:t('More message actions','Mais ações da mensagem')}).click()
      await button.click()
    }
    const save=()=>dialog.getByRole('button',{name:t('Save edit','Salvar edição')}).click()
    try{
      await context.route('**/*',route=>new URL(route.request().url()).origin===host.origin?route.continue():route.abort())
      await page.addInitScript(locale=>localStorage.setItem('locale',locale),language)
      await page.goto(host.link)
      await expect(messages.filter({hasText:'The hall is dark.'})).toHaveCount(1)
      const count=await messages.count(),branches=Object.keys(repo.read().branches).length
      await edit('The gate is opne.')
      await expect(back).toHaveCount(0)
      await dialog.getByRole('textbox').fill('The gate is open.')
      await save()
      await expect(dialog).toHaveCount(0)
      for(const text of ['The gate is open.','The guard nods.','I go in.','The hall is dark.'])await expect(messages.filter({hasText:text})).toHaveCount(1)
      await expect(messages).toHaveCount(count)
      expect(Object.keys(repo.read().branches)).toHaveLength(branches)
      await page.reload()
      await edit('The gate is open.')
      await expect(back).toBeVisible()
      await page.screenshot({path:'test-results/edit-send/here-'+layout+'-'+language+'.png',animations:'disabled'})
      await back.click()
      await expect(dialog.getByRole('textbox')).toHaveValue('The gate is opne.')
      await save()
      await expect(messages.filter({hasText:'The gate is opne.'})).toHaveCount(1)
      expect(repo.read().branches[branch]!.edited).toBeUndefined()
      // A reply of the AI in the middle offers the new branch as well.
      await edit('The guard nods.')
      await dialog.getByRole('textbox').fill('The guard frowns.')
      await dialog.getByRole('button',{name:t('Save in a new branch','Salvar em ramificação nova')}).click()
      await expect(messages.filter({hasText:'The guard frowns.'})).toHaveCount(1)
      await expect(messages.filter({hasText:'I go in.'})).toHaveCount(0)
      expect(Object.keys(repo.read().branches)).toHaveLength(branches+1)
      expect(errors).toEqual([])
    }finally{await host.close();rmSync(root,{recursive:true,force:true})}
  })
})
