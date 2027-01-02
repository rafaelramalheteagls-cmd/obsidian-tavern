import {expect,test} from '@playwright/test'
import {mkdtempSync,rmSync,writeFileSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {workspaceDefaults} from '../../packages/contracts/src/index.ts'
import {longChat} from '../fixtures/long-chat.ts'
import {restrictNetwork} from '../network.ts'

test.beforeAll(()=>restrictNetwork())

for(const [form,locale] of [['desktop','en'],['mobile','pt-BR']] as const)test(`a small context limit is explained and raised from the chat on ${form} in ${locale}`,async({page})=>{
  test.setTimeout(60000)
  const t=(en:string,br:string)=>locale==='pt-BR'?br:en,number=(value:number)=>value.toLocaleString(locale)
  const viewport=form==='mobile'?{width:390,height:844}:{width:1440,height:1000}
  await page.setViewportSize(viewport)
  const root=mkdtempSync(join(tmpdir(),'tavern-tight-context-'))
  writeFileSync(join(root,'workspace-preferences.json'),JSON.stringify({...workspaceDefaults,language:locale}))
  const words=(count:number)=>'The keeper counts lanterns along the harbor wall. '.repeat(Math.ceil(count/50))
  const chat=await longChat(root,1,true,false,Array.from({length:5},()=>words(10800))),errors:string[]=[]
  page.on('pageerror',error=>errors.push(error.message))
  chat.answers.reply=res=>chat.say(res,'The tide turns. '+words(8000))
  const notice=page.getByRole('status').filter({hasText:t('very little of this chat','muito pouco desta conversa')})
  const send=async(text:string,messages:number)=>{
    await page.locator('.composer textarea').fill(text)
    await page.locator('.composer textarea').press('Enter')
    await expect.poll(()=>chat.app.view(chat.branch).history.length,{timeout:15000}).toBe(messages)
  }
  try{
    await page.goto(chat.host.link)
    await expect(page.locator('.composer textarea')).toBeVisible()
    await page.evaluate(async profile=>{
      const {csrf}=await (await fetch('/api/session')).json()
      for(const [route,body] of [['connections',profile],['connections/select',profile.id]])
        await fetch('/api/'+route,{method:'POST',headers:{'Content-Type':'application/json','X-CSRF':csrf},body:JSON.stringify(body)})
    },{...chat.profile,contextLimit:32000,maxOutput:8192})
    await page.reload()
    await send('What now?',4)
    await send('And then?',6)
    // The offer of the memory goes first. Once it is answered the limit is explained.
    await page.getByRole('button',{name:t('Not in this chat','Não nesta conversa'),exact:true}).click()
    await expect(notice).toBeVisible()
    await expect(notice).toContainText(number(32000))
    expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBe(viewport.width)
    await page.screenshot({path:`test-results/tight-context/${form}.png`,animations:'disabled'})
    if(form==='desktop'){
      await notice.getByRole('button',{name:t('Dismiss','Dispensar'),exact:true}).click()
      await expect(notice).toHaveCount(0)
      await page.reload()
      await send('Still here?',8)
      await expect(page.locator('.composer textarea')).toBeEnabled()
      await expect(notice).toHaveCount(0)
    }else{
      await notice.getByRole('button',{name:t('Raise the limit to ','Aumentar o limite para ')+number(64000),exact:true}).click()
      await expect(notice).toHaveCount(0)
      const saved=await page.evaluate(async()=>JSON.stringify(await (await fetch('/api/connections')).json()))
      expect(saved).toContain('"contextLimit":64000')
      await send('Still here?',8)
      await expect(notice).toHaveCount(0)
      // Every message of the chat goes out now.
      expect(chat.replies.at(-1)!.messages.some(message=>message.content.startsWith('Letter 0.'))).toBe(true)
    }
    expect(errors).toEqual([])
  }finally{await chat.close();rmSync(root,{recursive:true,force:true})}
})
