import {expect,test,type Page} from '@playwright/test'
import {mkdtempSync,rmSync,writeFileSync} from 'node:fs'
import type {ServerResponse} from 'node:http'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {workspaceDefaults} from '../../packages/contracts/src/index.ts'
import {longChat} from '../fixtures/long-chat.ts'
import {restrictNetwork} from '../network.ts'

test.beforeAll(()=>restrictNetwork())
/** An answer that used up its length on reasoning. */
const onlyReasoning=(res:ServerResponse)=>{
  res.setHeader('Content-Type','text/event-stream')
  res.end('data: '+JSON.stringify({choices:[{index:0,delta:{reasoning_content:'Let me think.'},finish_reason:'length'}]})+'\n\ndata: [DONE]\n\n')
}
const saved=(page:Page)=>page.evaluate(async()=>{
  const data=await (await fetch('/api/connections')).json()
  const {credentialRef:_reference,provisioned:_present,...profile}=data.profiles.find((item:{id:string})=>item.id===data.selected)
  return profile
})

for(const [viewport,locale] of [[{width:1280,height:900},'en'],[{width:390,height:844},'pt-BR']] as const)for(const place of ['chat','memory'] as const)
test(`a model that only reasons in the ${place} gets a way out in ${locale}`,async({page})=>{
  const t=(en:string,br:string)=>locale==='pt-BR'?br:en
  await page.setViewportSize(viewport)
  const root=mkdtempSync(join(tmpdir(),'tavern-low-reasoning-'))
  writeFileSync(join(root,'workspace-preferences.json'),JSON.stringify({...workspaceDefaults,language:locale}))
  const chat=await longChat(root,place==='chat'?2:14,true),{reply,summary}=chat.answers
  const composer=page.locator('.composer textarea'),lower=page.getByRole('button',{name:t('Use low reasoning','Usar pouco raciocínio'),exact:true})
  const connect=async(profile:object)=>{
    await page.evaluate(async profile=>{
      const {csrf}=await (await fetch('/api/session')).json()
      for(const [route,body] of [['connections',profile],['connections/select',(profile as {id:string}).id]])
        await fetch('/api/'+route,{method:'POST',headers:{'Content-Type':'application/json','X-CSRF':csrf},body:JSON.stringify(body)})
    },profile)
    await page.reload()
  }
  const capture=async(state:string)=>{
    expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true)
    await page.screenshot({path:`test-results/low-reasoning/${place}-${locale}-${state}.png`,animations:'disabled'})
  }
  try{
    await page.goto(chat.host.link)
    await expect(composer).toBeVisible()
    await connect(chat.profile)
    const before=await saved(page)
    if(place==='chat'){
      chat.answers.reply=onlyReasoning
      await composer.fill('What now?');await composer.press('Enter')
      const notice=page.getByRole('alert').filter({hasText:t('The model only reasoned and wrote no reply','O modelo só raciocinou e não escreveu a resposta')})
      await expect(notice).toBeVisible()
      await capture('notice')
      // Nothing changes and nothing is sent until the owner asks for it.
      expect(await saved(page)).toEqual(before)
      expect(chat.replies).toHaveLength(1)
      await lower.click()
      await expect(page.getByText(t('Low reasoning is on for this connection. Ask for the reply again.','Pouco raciocínio ligado nesta conexão. Peça a resposta de novo.'))).toBeVisible()
      await expect(notice).toHaveCount(0)
      expect(await saved(page)).toEqual({...before,supported:['reasoning_effort'],reasoning_effort:'low'})
      expect(chat.replies).toHaveLength(1)
      // It was not enough: the button would change nothing more, so there is only advice.
      const again=()=>page.getByRole('button',{name:t('Get the reply to the last message','Pedir a resposta da última mensagem'),exact:true}).click()
      await again()
      await expect(notice).toContainText(t('raise the Response limit','aumente o Limite da resposta'))
      await expect(lower).toHaveCount(0)
      chat.answers.reply=reply
      await again()
      await expect(page.locator('.feed')).toContainText('The keeper nods.')
      await expect(notice).toHaveCount(0)
      expect(chat.replies.map(body=>(body as {reasoning_effort?:string}).reasoning_effort)).toEqual([undefined,'low','low'])
    }else{
      const send=async(text:string,messages:number)=>{
        await composer.fill(text);await composer.press('Enter')
        await expect.poll(()=>chat.app.view(chat.branch).history.length).toBe(messages)
      }
      await send('What now?',30)
      chat.answers.summary=onlyReasoning
      await page.getByRole('button',{name:t('Turn memory on','Ligar memória'),exact:true}).click()
      const notice=page.getByRole('status').filter({hasText:t('the model only reasoned and wrote nothing','o modelo só raciocinou e não escreveu nada')})
      await expect(notice).toBeVisible({timeout:15000})
      await capture('notice')
      await lower.click()
      await expect(page.getByText(t('Tavern tries the summary again after the next reply.','O Tavern tenta o resumo de novo depois da próxima resposta.'))).toBeVisible()
      await expect(notice).toHaveCount(0)
      expect(await saved(page)).toEqual({...before,supported:['reasoning_effort'],reasoning_effort:'low'})
      chat.answers.summary=summary
      const spent=chat.summaries.length
      await send('And then?',32)
      await expect.poll(()=>Object.keys(chat.repo.read().memories).length).toBeGreaterThan(0)
      expect(chat.summaries.slice(spent).every(body=>(body as {reasoning_effort?:string}).reasoning_effort==='low')).toBe(true)
    }
  }finally{
    await chat.close()
    rmSync(root,{recursive:true,force:true})
  }
})
