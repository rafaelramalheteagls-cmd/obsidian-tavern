import {expect,test} from '@playwright/test'
import {mkdtempSync,rmSync,writeFileSync} from 'node:fs'
import type {ServerResponse} from 'node:http'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {workspaceDefaults} from '../../packages/contracts/src/index.ts'
import {longChat} from '../fixtures/long-chat.ts'
import {restrictNetwork} from '../network.ts'

test.beforeAll(()=>restrictNetwork())

for(const [form,locale] of [['desktop','en'],['mobile','pt-BR']] as const)test(`automatic memory offer on ${form} in ${locale}`,async({page})=>{
  const t=(en:string,br:string)=>locale==='pt-BR'?br:en
  const viewport=form==='mobile'?{width:390,height:844}:{width:1440,height:1000}
  await page.setViewportSize(viewport)
  const root=mkdtempSync(join(tmpdir(),'tavern-automatic-memory-'))
  writeFileSync(join(root,'workspace-preferences.json'),JSON.stringify({...workspaceDefaults,language:locale}))
  const chat=await longChat(root,14,true),good=chat.answers.summary,held:ServerResponse[]=[]
  const button=(name:string)=>page.getByRole('button',{name,exact:true})
  const capture=async(state:string)=>{
    expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBe(viewport.width)
    await page.screenshot({path:`test-results/automatic-memory/${form}-${state}.png`,animations:'disabled'})
  }
  try{
    await page.goto(chat.host.link)
    await expect(page.locator('.composer textarea')).toBeVisible()
    await page.evaluate(async profile=>{
      const {csrf}=await (await fetch('/api/session')).json()
      for(const [route,body] of [['connections',profile],['connections/select',profile.id]])
        await fetch('/api/'+route,{method:'POST',headers:{'Content-Type':'application/json','X-CSRF':csrf},body:JSON.stringify(body)})
    },chat.profile)
    await page.reload()
    const offer=page.getByRole('region',{name:t('Automatic memory','Memória automática'),exact:true})
    const send=async(text:string,replies:number)=>{
      await page.locator('.composer textarea').fill(text)
      await page.locator('.composer textarea').press('Enter')
      await expect.poll(()=>chat.app.view(chat.branch).history.length).toBe(replies)
    }
    await expect(offer).toHaveCount(0)
    await send('What now?',30)
    await expect(offer).toBeVisible()
    await expect(offer).toContainText(t('Your messages stay in the chat','Suas mensagens continuam na conversa'))
    await capture('offer')
    // A phone keyboard takes half of the screen; the reply and the message box come first.
    await page.setViewportSize({width:viewport.width,height:475})
    await expect(offer).toBeHidden()
    await expect(page.locator('.composer textarea')).toBeInViewport()
    await page.setViewportSize(viewport)
    await expect(offer).toBeVisible()

    chat.answers.summary=res=>{held.push(res)}
    await button(t('Turn memory on','Ligar memória')).click()
    await expect(offer).toHaveCount(0)
    await expect(page.getByText(t('You can keep writing.','Você pode continuar escrevendo.'))).toBeVisible()
    await expect(page.locator('.composer textarea')).toBeEnabled()
    await capture('writing')
    chat.say(held[0]!,'No.')
    await expect(page.getByText(t('could not be summarized','Não foi possível resumir'))).toBeVisible()
    await capture('failed')
    chat.answers.summary=good
    await button(t('Try again','Tentar de novo')).click()
    await expect(page.getByText(t('could not be summarized','Não foi possível resumir'))).toHaveCount(0)
    await expect.poll(()=>Object.keys(chat.repo.read().memories).length).toBeGreaterThan(0)

    await button(t('Session details','Detalhes da sessão')).click()
    const toggle=page.getByRole('checkbox',{name:t('Summarize old messages','Resumir mensagens antigas')})
    await expect(toggle).toBeChecked()
    await expect(offer.getByRole('status')).toContainText(t('messages summarized','mensagens resumidas'))
    await offer.scrollIntoViewIfNeeded()
    await capture('details')
    await toggle.click()
    await expect(toggle).not.toBeChecked()
    expect(chat.app.view(chat.branch).configuration!.automaticMemory).toBe(false)
  }finally{
    await chat.close()
    rmSync(root,{recursive:true,force:true})
  }
})

for(const [form,locale,interfaceMode] of [['desktop','en','advanced'],['mobile','pt-BR','advanced'],['mobile','en','simple']] as const)
test(`memory screen on ${form} in ${locale}, ${interfaceMode} mode`,async({page})=>{
  const t=(en:string,br:string)=>locale==='pt-BR'?br:en
  const viewport=form==='mobile'?{width:390,height:844}:{width:1440,height:1000}
  await page.setViewportSize(viewport)
  const root=mkdtempSync(join(tmpdir(),'tavern-memory-screen-'))
  writeFileSync(join(root,'workspace-preferences.json'),JSON.stringify({...workspaceDefaults,language:locale,interfaceMode}))
  const chat=await longChat(root,14,true),held:ServerResponse[]=[]
  const capture=async(state:string)=>{
    const dialog=page.locator('dialog.memoryScreen')
    expect(await dialog.evaluate(node=>node.scrollWidth<=node.clientWidth)).toBe(true)
    await page.screenshot({path:`test-results/automatic-memory/screen-${form}-${interfaceMode}-${state}.png`,animations:'disabled'})
  }
  try{
    await page.goto(chat.host.link)
    await expect(page.locator('.composer textarea')).toBeVisible()
    await page.evaluate(async({profile,session,branch,configuration})=>{
      const {csrf}=await (await fetch('/api/session')).json()
      for(const [route,body] of [['connections',profile],['connections/select',profile.id],
        ['sessions/automatic-memory',{session,branch,expectedConfiguration:configuration,enabled:true}]])
        await fetch('/api/'+route,{method:'POST',headers:{'Content-Type':'application/json','X-CSRF':csrf},body:JSON.stringify(body)})
    },{profile:chat.profile,session:chat.app.view(chat.branch).story,branch:chat.branch,configuration:chat.app.view(chat.branch).configuration!.id})
    const ids=chat.app.view(chat.branch).history.map(row=>row.id)
    for(const [from,to,text] of [[0,2,'They met at the ferry.'],[2,6,'The key fell.'],[0,6,'Mira lost the copper key at the ferry.'],[6,12,'The keeper promised to wait until dawn.']] as const)
      expect(chat.app.summarize(chat.branch,{id:'s'+from+'-'+to,sources:ids.slice(from,to),text,origin:'model'})).toBe('published')
    await page.reload()
    const details=page.getByRole('button',{name:t('Session details','Detalhes da sessão'),exact:true})
    const see=page.getByRole('button',{name:t('See summaries','Ver resumos'),exact:true})
    await details.click()
    await see.click()
    const screen=page.getByRole('dialog',{name:t('Memory of this chat','Memória desta conversa')})
    const first=screen.getByRole('article').first(),press=(name:string)=>first.getByRole('button',{name,exact:true}).click()
    await expect(screen.getByRole('article')).toHaveCount(2)
    await expect(first).toContainText('Mira lost the copper key')
    await expect(first.getByRole('heading',{level:3})).toHaveText(t('Chapter · Messages 1–6','Capítulo · Mensagens 1–6'))
    await expect(first.getByText('The key fell.')).toBeHidden()
    await first.getByText(t('Joins 2 summaries','Reúne 2 resumos')).click()
    await expect(first.getByText('The key fell.')).toBeVisible()
    await capture('list')
    if(interfaceMode==='simple'){
      await expect(first.getByRole('button',{name:'Edit',exact:true})).toHaveCount(0)
      await expect(first.getByRole('combobox')).toHaveCount(0)
    }else{
      await press(t('Edit','Editar'))
      await first.getByRole('textbox').fill('Mira hid the copper key.')
      page.once('dialog',dialog=>void dialog.dismiss())
      await page.keyboard.press('Escape')
      await expect(first.getByRole('textbox')).toHaveValue('Mira hid the copper key.')
      await capture('edit')
      await press(t('Save summary','Salvar resumo'))
      await expect(first).toContainText(t('Reviewed by you','Revisado por você'))
      await expect(first).toContainText('Mira hid the copper key.')

      chat.answers.summary=res=>{held.push(res)}
      await press(t('Redo with AI','Refazer com a IA'))
      await expect(first).toContainText(t('Writing a new version','Escrevendo uma nova versão'))
      await expect.poll(()=>held.length).toBe(1)
      await press(t('Stop','Parar'))
      await press(t('Redo with AI','Refazer com a IA'))
      await expect.poll(()=>held.length).toBe(2)
      chat.say(held[1]!,'SUMMARY:\nMira buried the copper key.')
      await expect(first.getByRole('textbox')).toHaveValue('Mira buried the copper key.')
      await expect(first.getByText('Mira hid the copper key.')).toBeVisible()
      await capture('redo')
      page.once('dialog',dialog=>void dialog.accept())
      await press(t('Cancel','Cancelar'))
      await expect(first).toContainText('Mira hid the copper key.')

      const use=first.getByRole('combobox',{name:t('Send to the AI','Enviar à IA')})
      await use.selectOption('always')
      await expect(first).toContainText(t('Pinned','Fixado'))
      await use.selectOption('never')
      await expect(first).toContainText(t('without its messages','sem as mensagens dele'))
      await capture('off')
    }
    await screen.getByRole('article').nth(1).getByRole('button',{name:t('Open messages','Abrir mensagens')}).click()
    await expect(screen).toHaveCount(0)
    await expect(page.locator(`[data-message="${ids[6]}"]`)).toBeInViewport()
    await expect(page.locator(`[data-message="${ids[6]}"]`)).toBeFocused()
    await expect(page.locator('dialog')).toHaveCount(0)
    // The page takes input again.
    await page.locator('.composer textarea').click()
    await expect(page.locator('.composer textarea')).toBeFocused()
  }finally{
    await chat.close()
    rmSync(root,{recursive:true,force:true})
  }
})
