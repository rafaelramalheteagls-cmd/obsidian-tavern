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
