import {expect,test,type Page} from '@playwright/test'
import {mkdtempSync,rmSync,writeFileSync} from 'node:fs'
import type {ServerResponse} from 'node:http'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {workspaceDefaults} from '../../packages/contracts/src/index.ts'
import {EngineManager} from '../../apps/server/src/engine.ts'
import {nodeRegexSandbox} from '../../apps/server/src/regex-sandbox.ts'
import {longChat} from '../fixtures/long-chat.ts'
import {restrictNetwork} from '../network.ts'

test.beforeAll(()=>restrictNetwork())
type Chat=Awaited<ReturnType<typeof longChat>>
/** A chat of 300 messages, opened with a synthetic AI connected. */
async function withChat(page:Page,language:'en'|'pt-BR',use:(chat:Chat,ids:string[])=>Promise<void>,prepare?:(chat:Chat)=>void){
  const root=mkdtempSync(join(tmpdir(),'tavern-long-chat-'))
  writeFileSync(join(root,'workspace-preferences.json'),JSON.stringify({...workspaceDefaults,language,interfaceMode:'simple'}))
  const chat=await longChat(root,150,true),errors:string[]=[]
  page.on('pageerror',error=>errors.push(error.message))
  try{
    prepare?.(chat)
    await page.goto(chat.host.link)
    await expect(page.locator('.composer textarea')).toBeVisible()
    await page.evaluate(async([profile,branch])=>{
      const {csrf}=await (await fetch('/api/session')).json()
      for(const [route,body] of [['connections',profile],['connections/select',profile.id]])
        await fetch('/api/'+route,{method:'POST',headers:{'Content-Type':'application/json','X-CSRF':csrf},body:JSON.stringify(body)})
      localStorage.setItem('branch',branch)
    },[{...chat.profile,contextLimit:128000},chat.branch] as const)
    await page.reload()
    await expect(page.locator('.feed [data-message]').first()).toBeVisible()
    await use(chat,chat.app.view(chat.branch).history.map(item=>item.id))
    expect(errors).toEqual([])
  }finally{
    await page.close();await chat.close();rmSync(root,{recursive:true,force:true})
  }
}
const drawn=(page:Page)=>page.locator('.feed [data-message]:not([data-message=opening])').evaluateAll(rows=>rows.map(row=>(row as HTMLElement).dataset.message!))
/** The first message in view, and where it is. */
const reading=(page:Page)=>page.locator('.feed').evaluate(feed=>{
  const top=feed.getBoundingClientRect().top
  const row=[...feed.querySelectorAll<HTMLElement>('[data-message]')].find(item=>item.getBoundingClientRect().bottom>top+1)!
  return {id:row.dataset.message!,top:row.getBoundingClientRect().top}
})
const frame=(page:Page)=>page.evaluate(()=>new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(done))))

for(const [form,language] of [['desktop','en'],['mobile','pt-BR']] as const)
test(`a long chat is drawn in parts, and scrolling goes through all of it on ${form} in ${language}`,async({page})=>{
  await page.setViewportSize(form==='mobile'?{width:390,height:844}:{width:1440,height:1000})
  const t=(en:string,pt:string)=>language==='en'?en:pt
  await withChat(page,language,async(_chat,ids)=>{
    const feed=page.locator('.feed'),last=page.locator(`[data-message="${ids.at(-1)}"]`)
    await expect(last).toBeInViewport()
    expect(await drawn(page)).toEqual(ids.slice(-40))
    // What is being read does not move when another part is drawn. The order never has a gap.
    const result=await feed.evaluate(async(el,ids)=>{
      const seen=new Set<string>(),wrong:string[]=[],middle=el.getBoundingClientRect()
      const rows=()=>[...el.querySelectorAll<HTMLElement>('[data-message]:not([data-message=opening])')]
      let shifts=0,most=0,ends=0
      for(const direction of [-1,1])for(let turn=0;turn<600;turn++){
        const before=rows().map(row=>row.dataset.message!),from=ids.indexOf(before[0]!)
        before.forEach((id,index)=>{seen.add(id);if(id!==ids[from+index])wrong.push('order at '+id)})
        most=Math.max(most,before.length)
        if(direction<0?el.scrollTop===0:before.at(-1)===ids.at(-1)&&el.scrollHeight-el.scrollTop-el.clientHeight<2){ends++;break}
        el.scrollTop+=direction*500
        const row=document.elementFromPoint(middle.left+middle.width/2,middle.top+middle.height/2)?.closest<HTMLElement>('[data-message]'),top=row?.getBoundingClientRect().top
        await new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(done)))
        if(rows()[0]?.dataset.message===before[0]&&rows().length===before.length)continue
        shifts++
        if(row&&(!row.isConnected||Math.abs(row.getBoundingClientRect().top-top!)>2))wrong.push('moved at '+row.dataset.message)
      }
      return {seen:seen.size,wrong,shifts,most,ends}
    },ids)
    expect(result).toMatchObject({seen:300,wrong:[],ends:2})
    expect(result.shifts).toBeGreaterThan(20)
    expect(result.most).toBeLessThanOrEqual(100)
    await expect(last).toBeInViewport()
    await expect(page.getByRole('button',{name:t('Go to the latest message','Ir para a última mensagem')})).toHaveCount(0)
  })
})

test('the keyboard and the search reach messages that are not drawn, and there is a way back',async({page})=>{
  await page.setViewportSize({width:390,height:844})
  await withChat(page,'en',async(_chat,ids)=>{
    const older=page.getByRole('button',{name:/^Show older messages · 260$/})
    await older.focus()
    // Reaching the button also scrolls to it, which draws more. It keeps the focus and works the same.
    await page.keyboard.press('Enter')
    const focused=()=>page.evaluate(()=>(document.activeElement as HTMLElement).dataset.message)
    await expect.poll(async()=>ids.indexOf(await focused()??'')).toBeGreaterThan(-1)
    expect(ids.indexOf((await focused())!)).toBeLessThan(260)
    await expect(page.locator(':focus')).toBeInViewport()

    await page.getByRole('button',{name:'Search library'}).filter({visible:true}).first().click()
    const finder=page.getByRole('dialog',{name:'Search library'})
    await finder.getByRole('textbox').fill('letter 10.')
    await finder.getByRole('button',{name:'Search the text of messages'}).click()
    await finder.locator('.finderRow').filter({hasText:'Letter 10.'}).first().click()
    await expect(finder).toHaveCount(0)
    const target=page.locator(`[data-message="${ids[10]}"]`)
    await expect(target).toBeInViewport()
    await expect(target).toBeFocused()
    await page.waitForTimeout(300)
    await expect(target).toBeInViewport()
    expect((await drawn(page)).length).toBeLessThanOrEqual(100)
    await expect(page.getByRole('button',{name:'Go to the latest message'})).toBeInViewport({ratio:1})
    // Editing works on the message itself, wherever it is.
    await target.getByRole('button',{name:'Edit',exact:true}).click()
    await expect(page.getByRole('dialog').getByRole('textbox')).toHaveValue(/^Letter 10\./)
    await page.getByRole('button',{name:'Cancel',exact:true}).click()

    await page.getByRole('button',{name:/^Show newer messages/}).focus()
    await page.keyboard.press('Enter')
    await expect.poll(async()=>ids.indexOf(await focused()??'')).toBeGreaterThan(29)
    await page.getByRole('button',{name:'Go to the latest message'}).click()
    await expect(page.locator(`[data-message="${ids.at(-1)}"]`)).toBeInViewport()
    await expect(page.locator(`[data-message="${ids.at(-1)}"]`)).toBeFocused()
    expect(await drawn(page)).toEqual(ids.slice(-40))
  })
})

test('a reply that arrives leaves the reader in place, and follows a reader at the end',async({page})=>{
  await page.setViewportSize({width:390,height:844})
  await withChat(page,'en',async(chat,ids)=>{
    let held:ServerResponse|undefined
    const piece=(content:string,finish?:string)=>held!.write('data: '+JSON.stringify({choices:[{index:0,delta:{content},...(finish?{finish_reason:finish}:{})}]})+'\n\n')
    chat.answers.reply=res=>{res.setHeader('Content-Type','text/event-stream');res.flushHeaders();held=res}
    const feed=page.locator('.feed'),writing=page.locator('.feed .row[aria-busy=true]')
    const ends=()=>feed.evaluate(el=>el.scrollHeight-el.scrollTop-el.clientHeight)
    const send=async(text:string)=>{
      held=undefined
      await page.locator('.composer textarea').fill(text)
      await page.keyboard.press('Control+Enter')
      await expect.poll(()=>!!held).toBe(true)
    }
    await send('First')
    piece('Slow rain. '.repeat(60))
    await expect(writing).toContainText('Slow rain.')
    expect(await ends()).toBeLessThan(3)
    // Reading further up while it goes on, far enough to draw another part.
    for(let i=0;i<36;i++){await feed.evaluate(el=>{el.scrollTop-=500});await frame(page)}
    expect((await drawn(page))[0]).not.toBe(ids[260])
    const place=await reading(page)
    piece('More rain. '.repeat(60))
    await expect(writing).toContainText('More rain.')
    expect(await reading(page)).toEqual(place)
    piece('Done.','stop');held!.end('data: [DONE]\n\n')
    await expect(writing).toHaveCount(0)
    await expect(page.locator('.composer textarea')).toBeEnabled()
    expect(await reading(page)).toEqual(place)
    // At the end again, the next reply is followed.
    await feed.evaluate(el=>{el.scrollTop=el.scrollHeight});await frame(page)
    await send('Second')
    piece('Clear sky. '.repeat(120))
    await expect(writing).toContainText('Clear sky.')
    expect(await ends()).toBeLessThan(3)
    piece('Done.','stop');held!.end('data: [DONE]\n\n')
    await expect(writing).toHaveCount(0)
    await expect(page.locator('.feed [data-message]').last()).toContainText('Clear sky.')
    expect(await ends()).toBeLessThan(3)
  })
})

test('display rules reach messages drawn later',async({page})=>{
  await page.setViewportSize({width:390,height:844})
  await withChat(page,'en',async(_chat,ids)=>{
    await page.getByRole('button',{name:'Automatic Regex · Off'}).click()
    await page.getByRole('button',{name:'Only regex, in this chat'}).click()
    const feed=page.locator('.feed')
    await expect(page.locator(`[data-message="${ids.at(-1)}"] .regexResult`)).toContainText('Card 299')
    const checked=new Set<number>()
    for(let i=0;i<60&&checked.size<3;i++){
      await feed.evaluate(el=>{el.scrollTop-=600});await frame(page)
      const {id}=await reading(page),at=ids.indexOf(id)
      if(at%2===0||at>250)continue
      await expect(page.locator(`[data-message="${id}"] .regexResult`)).toContainText('Card '+at)
      checked.add(at)
    }
    expect(checked.size).toBe(3)
  },({app,repo,branch})=>{
    const engine=new EngineManager(repo,Date.now,nodeRegexSandbox)
    const {base}=engine.saveRegex({base:engine.create({name:'Card'}).base,remove:[],rows:[{create:{name:'Card',pattern:'Letter',replacement:'**Card**',flags:'gu',
      enabled:true,min:null,max:null,edit:false,placement:[2]}}]})
    engine.bind({kind:'session',target:branch,expected:app.view(branch).configuration!.id,
      binding:{...base,order:engine.read(base).draft.orders[0]!.id,strategy:'native'}})
  })
})
