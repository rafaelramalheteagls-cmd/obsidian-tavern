import {expect,test} from '@playwright/test'
import {mkdtempSync,rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {SqliteRepository} from '../../packages/database/src/index.ts'
import {EngineManager} from '../../apps/server/src/engine.ts'
import {openLocal} from '../../apps/server/src/http.ts'
import {restrictNetwork} from '../network.ts'
import {closeDetails,openDetails,openWorkspaceNavigation,revokeDisplay,showOriginal} from './navigation.ts'
import {Narrative} from '../../apps/server/src/index.ts'
import {CharacterLibraryService} from '../../apps/server/src/characters.ts'
import {nodeRegexSandbox} from '../../apps/server/src/regex-sandbox.ts'

async function harbor(t:(en:string,pt:string)=>string,replacement='**Light**\n<img src=x onerror=alert(1)>',characterRevision?:(repo:SqliteRepository)=>string){
    const root=mkdtempSync(join(tmpdir(),'local-display-'))
    const repo=new SqliteRepository(join(root,'offline.sqlite'),undefined,true)
    const host=await openLocal(repo,undefined,true,root)
    const engine=new EngineManager(repo,Date.now,nodeRegexSandbox)
    const app=new Narrative(repo,Date.now)
    const branch=app.createSession('owner',{key:'harbor',title:t('Harbor','Porto'),...(characterRevision?{characterRevision:characterRevision(repo)}:{})})
    const create={name:'Light',pattern:'lamp',replacement,flags:'gu',
      enabled:true,min:null,max:null,edit:false,placement:[2]}
    const {base}=engine.saveRegex({base:engine.create({name:'Light'}).base,rows:[{create}],remove:[]})
    engine.bind({kind:'session',target:branch,expected:app.view(branch).configuration!.id,
      binding:{...base,order:engine.read(base).draft.orders[0]!.id,strategy:'native'}})
    return {root,host,app,branch}
}

test.beforeAll(()=>restrictNetwork())
for(const locale of ['en','pt-BR'])for(const mobile of [false,true])test.describe(locale+' '+(mobile?'mobile':'desktop'),()=>{
  test.use({viewport:mobile?{width:390,height:844}:{width:1440,height:900},locale,isMobile:mobile,hasTouch:mobile,deviceScaleFactor:1})
  test('automatic local display keeps markup inert and allows original and revoke',async({page,context})=>{
    test.setTimeout(60000)
    page.setDefaultTimeout(6000)
    const t=(en:string,pt:string)=>locale==='en'?en:pt
    const {root,host,app,branch}=await harbor(t)
    const attempt=app.execute('owner',{op:'begin',key:'send',mode:'normal',guard:app.view(branch).guard,text:t('Look around','Olhar ao redor')})
    app.finish('owner',attempt,'lamp','stop')
    app.execute('owner',{op:'accept',key:'accept',attempt})
    const path='/api/engine/regex/display'
    const row=page.locator('.messageBody').last()
    const button=(en:string,pt:string)=>page.getByRole('button',{name:t(en,pt),exact:true})
    const show=button('Show transformed','Mostrar transformado')
    let calls=0
    const errors:string[]=[]
    page.on('pageerror',e=>errors.push(e.name))
    page.on('request',req=>{if(req.url()===host.origin+path&&req.postDataJSON().action==='display')calls++})
    try{
      await context.route('**/*',route=>{
        if(new URL(route.request().url()).origin===host.origin)return route.continue()
        errors.push('external');return route.abort()
      })
      await context.routeWebSocket('**/*',ws=>ws.close())
      await page.goto(host.link)
      if(locale==='pt-BR'){
        await openWorkspaceNavigation(page)
        await page.getByRole('combobox',{name:'Language',exact:true}).selectOption(locale)
        await page.keyboard.press('Escape')
      }
      const off=button('Automatic Regex · Off','Regex automática · Desativada')
      await off.click()
      const consent=button('Only regex, in this chat','Só a regex, nesta conversa')
      await expect(consent).toBeVisible()
      const capture=async(stage:string)=>{
        expect(await row.evaluate(el=>el.scrollWidth<=el.clientWidth&&document.documentElement.scrollWidth<=innerWidth)).toBe(true)
        await page.screenshot({path:'test-results/obs-014.3a.3/'+(mobile?'mobile':'desktop')+'-'+locale+'-'+stage+'.png',animations:'disabled'})
      }
      await capture('warning')
      expect(calls).toBe(0)
      await consent.click()
      const literal=row.locator('.regexResult')
      await expect(literal).toHaveText('Light <img src=x onerror=alert(1)>')
      await expect(literal.locator('strong')).toHaveText('Light')
      await expect(literal.locator('img,script,a')).toHaveCount(0)
      await capture('result')
      await showOriginal(row,locale==='pt-BR')
      await expect(row).toContainText('lamp')
      await show.click()
      await expect(literal).toContainText('Light')
      expect(calls).toBe(2)
      await revokeDisplay(page,t('Automatic Regex · Revoke consent','Regex automática · Revogar consentimento'),locale==='pt-BR')
      await expect(off).toBeVisible()
      await expect(literal).toHaveCount(0)
      await expect(row).toContainText('lamp')
      expect(app.view(branch).history.at(-1)?.text).toBe('lamp')
      expect(errors).toEqual([])
    }finally{
      await host.close()
      rmSync(root,{recursive:true,force:true})
    }
  })
})

test('one grant covers new completed turns, limits visible work and fences a late response across tabs',async({page,context})=>{
  test.setTimeout(45000)
  const {root,host,app,branch}=await harbor(en=>en)
  const path='**/api/engine/regex/display'
  try{
    await context.route('**/*',route=>new URL(route.request().url()).origin===host.origin?route.continue():route.abort())
    await context.routeWebSocket('**/*',ws=>ws.close())
    await page.goto(host.link)
    const off=page.getByRole('button',{name:'Automatic Regex · Off'})
    const revoke=page.getByRole('button',{name:'Automatic Regex · Revoke consent'})
    await off.click()
    await page.getByRole('button',{name:'Only regex, in this chat'}).click()
    await openDetails(page)
    await expect(revoke).toBeVisible()
    await closeDetails(page)
    await expect(page.locator('[data-display-id]')).toHaveCount(0)
    for(let i=0;i<16;i++){
      const attempt=app.execute('owner',{op:'begin',key:'turn-'+i,mode:'normal',guard:app.view(branch).guard,text:'Look'})
      app.finish('owner',attempt,'lamp','stop')
      app.execute('owner',{op:'accept',key:'accept-'+i,attempt})
    }
    const calls:string[]=[]
    let running=0,peak=0
    await page.route(path,async route=>{
      const command=route.request().postDataJSON()
      if(command.action!=='display')return route.fallback()
      calls.push(command.message)
      peak=Math.max(++running,peak)
      const response=await route.fetch()
      running--
      await route.fulfill({response})
    })
    await page.reload()
    await expect(page.locator('.messageBody').last().locator('.regexResult')).toBeVisible()
    expect(calls.length).toBeLessThanOrEqual(12)
    expect(new Set(calls).size).toBe(calls.length)
    expect(peak).toBe(1)
    const first=app.view(branch).history[0]!.id
    expect(calls).not.toContain(first)
    await page.locator('.messageBody').nth(1).evaluate(row=>row.scrollIntoView({block:'center'}))
    await expect.poll(()=>calls.includes(first)).toBe(true)
    await expect(page.locator('.messageBody').nth(1).locator('.regexResult')).toBeVisible()

    const other=await context.newPage()
    let release!:()=>void
    const gate=new Promise<void>(resolve=>{release=resolve})
    let received!:()=>void
    const held=new Promise<void>(resolve=>{received=resolve})
    let dispatched=0
    await other.route(path,async route=>{
      if(route.request().postDataJSON().action!=='display')return route.fallback()
      const response=await route.fetch()
      if((await response.json()).status!=='ok')return route.fulfill({response})
      dispatched++
      received()
      await gate
      await route.fulfill({response}).catch(()=>{})
    })
    await other.goto(host.origin)
    await held
    await openDetails(page)
    await revoke.click()
    await closeDetails(page)
    await expect(off).toBeVisible()
    await expect(other.getByRole('button',{name:'Automatic Regex · Off'})).toBeVisible()
    release()
    await other.unrouteAll({behavior:'wait'})
    await expect(other.locator('.regexResult')).toHaveCount(0)
    await expect(page.locator('.regexResult')).toHaveCount(0)
    expect(dispatched).toBe(1)
  }finally{
    await host.close()
    rmSync(root,{recursive:true,force:true})
  }
})

test('delayed grant and revoke replies cannot replace newer decisions or extend pairing expiry',async({page,context})=>{
  test.setTimeout(30000)
  const {root,host,app,branch}=await harbor(en=>en)
  const attempt=app.execute('owner',{op:'begin',key:'turn',mode:'normal',guard:app.view(branch).guard,text:'Look'})
  app.finish('owner',attempt,'lamp','stop')
  app.execute('owner',{op:'accept',key:'accept',attempt})
  try{
    await context.route('**/*',route=>new URL(route.request().url()).origin===host.origin?route.continue():route.abort())
    await context.routeWebSocket('**/*',ws=>ws.close())
    const other=await context.newPage()
    await page.goto(host.link)
    const off=page.getByRole('button',{name:'Automatic Regex · Off'})
    const revoke=other.getByRole('button',{name:'Automatic Regex · Revoke consent'})
    const path='**/api/engine/regex/display'
    let releaseGrant!:()=>void,releaseRevoke!:()=>void
    const grantGate=new Promise<void>(resolve=>{releaseGrant=resolve})
    const revokeGate=new Promise<void>(resolve=>{releaseRevoke=resolve})
    let granted=false,revoked=false
    await page.route(path,async route=>{
      if(route.request().postDataJSON().action!=='grant')return route.fallback()
      const response=await route.fetch()
      granted=true
      await grantGate
      await route.fulfill({response})
    })
    await other.route(path,async route=>{
      if(route.request().postDataJSON().action!=='revoke')return route.fallback()
      const response=await route.fetch()
      revoked=true
      await revokeGate
      await route.fulfill({response})
    })
    await off.click()
    await page.getByRole('button',{name:'Only regex, in this chat'}).click()
    await expect.poll(()=>granted).toBe(true)
    await other.goto(host.origin)
    await expect(other.locator('.regexResult')).toBeVisible()
    await openDetails(other)
    await revoke.click()
    await closeDetails(other)
    await expect.poll(()=>revoked).toBe(true)
    await expect(other.locator('.regexResult')).toHaveCount(0)
    releaseGrant()
    await expect(off).toBeVisible()
    releaseRevoke()
    await expect(other.getByRole('button',{name:'Automatic Regex · Off'})).toBeVisible()
    await expect(page.locator('.regexResult')).toHaveCount(0)
    await other.close()
    await page.unroute(path)
    await page.clock.install()
    await off.click()
    await page.getByRole('button',{name:'Only regex, in this chat'}).click()
    await expect(page.locator('.regexResult')).toBeVisible()
    await page.clock.fastForward(12*3600000)
    await expect(page.locator('.regexResult')).toHaveCount(0)
    await expect(page.getByRole('button',{name:/Regex unavailable/})).toBeVisible()
  }finally{
    await host.close()
    rmSync(root,{recursive:true,force:true})
  }
})

test('chat panel approval never substitutes for Regex or combined consent',async({page,context})=>{
  const {root,host,app,branch}=await harbor(en=>en,'<div>Beacon</div>')
  try{
    const attempt=app.execute('owner',{op:'begin',key:'turn',mode:'normal',guard:app.view(branch).guard,text:'Look'})
    app.finish('owner',attempt,'lamp','stop')
    app.execute('owner',{op:'accept',key:'save',attempt})
    await context.route('**/*',route=>new URL(route.request().url()).origin===host.origin?route.continue():route.abort())
    await context.routeWebSocket('**/*',ws=>ws.close())
    await page.goto(host.link)
    const click=(name:string)=>page.getByRole('button',{name,exact:true}).click()
    const island=page.locator('.feed .island')
    await click('Automatic Regex · Off')
    await click('Only regex, in this chat')
    await expect(page.locator('.regexResult')).toHaveText('<div>Beacon</div>')
    await click('Session details')
    await page.locator('.chatPanels summary').click()
    await page.getByLabel('Enable panels').check()
    await page.getByLabel('Allow passive HTML').check()
    await expect(island).toHaveCount(0)
    await page.getByLabel('Also render this Regex output').check()
    await click('Close session details')
    await expect(island.locator('div')).toHaveText('Beacon')
    await showOriginal(page.locator('.messageBody').last())
    await expect(island).toHaveCount(0)
    await click('Show transformed')
    await expect(island.locator('div')).toHaveText('Beacon')
    await revokeDisplay(page,'Automatic Regex · Revoke consent')
    await expect(island).toHaveCount(0)
    await click('Automatic Regex · Off')
    await click('Only regex, in this chat')
    await expect(page.locator('.regexResult')).toHaveText('<div>Beacon</div>')
    await expect(island).toHaveCount(0)
    expect(app.view(branch).history.at(-1)?.text).toBe('lamp')
  }finally{
    await host.close()
    rmSync(root,{recursive:true,force:true})
  }
})

test('a preset allowed always shows its regex, HTML and CSS after a restart, until revoked',async({page,context})=>{
  const {root,host,app,branch}=await harbor(en=>en,'<style>.b{color:rgb(1, 2, 3)}</style><div class="b">Beacon</div>')
  let again:Awaited<ReturnType<typeof openLocal>>|undefined
  try{
    const attempt=app.execute('owner',{op:'begin',key:'turn',mode:'normal',guard:app.view(branch).guard,text:'Look'})
    app.finish('owner',attempt,'lamp','stop')
    app.execute('owner',{op:'accept',key:'save',attempt})
    const origins=[host.origin]
    await context.route('**/*',route=>origins.includes(new URL(route.request().url()).origin)?route.continue():route.abort())
    await context.routeWebSocket('**/*',ws=>ws.close())
    await page.goto(host.link)
    const click=(name:string)=>page.getByRole('button',{name,exact:true}).click()
    const island=page.locator('.feed .island div')
    await click('Automatic Regex · Off')
    await click('Always allow for this preset')
    await expect(island).toHaveText('Beacon')
    await expect(island).toHaveCSS('color','rgb(1, 2, 3)')
    await host.close()
    again=await openLocal(new SqliteRepository(join(root,'offline.sqlite'),undefined,true),undefined,true,root)
    origins.push(again.origin)
    await page.goto(again.link)
    await expect(island).toHaveText('Beacon')
    await click('Session details')
    await page.locator('.chatPanels summary').click()
    await expect(page.locator('.chatPanels')).toContainText('Always allowed.')
    await expect(page.locator('.chatPanels').getByRole('checkbox')).toHaveCount(0)
    await click('Stop allowing')
    await expect(page.getByLabel('Enable panels')).not.toBeChecked()
    await click('Close session details')
    await expect(island).toHaveCount(0)
    await expect(page.locator('.messageBody').last()).toContainText('lamp')
  }finally{
    await again?.close()
    await host.close().catch(()=>{})
    rmSync(root,{recursive:true,force:true})
  }
})

test('a character with its own regex rules asks for them, in English and Portuguese',async({page,context})=>{
  const {root,host,app,branch}=await harbor(en=>en,'Beacon',repo=>new CharacterLibraryService(repo,()=>false).save({fields:{
    kind:'character',name:'Vera',description:'Tends the quay.',personality:'',scenario:'',firstMessage:'',alternateGreetings:[],exampleDialogue:'',
    systemPrompt:'',postHistoryInstructions:'',creatorNotes:'',privateNotes:'',creator:'',characterVersion:'',lorebook:null,avatar:null,cover:null,
    extensions:{regex_scripts:[{id:'one',scriptName:'Card',findRegex:'/Beacon/g',replaceString:'Lighthouse',placement:[2],markdownOnly:true}]}
  },tags:[],collections:[]}).revision.id)
  try{
    const attempt=app.execute('owner',{op:'begin',key:'turn',mode:'normal',guard:app.view(branch).guard,text:'Look'})
    app.finish('owner',attempt,'lamp','stop')
    app.execute('owner',{op:'accept',key:'save',attempt})
    await context.route('**/*',route=>new URL(route.request().url()).origin===host.origin?route.continue():route.abort())
    await context.routeWebSocket('**/*',ws=>ws.close())
    await page.goto(host.link)
    const click=(name:string)=>page.getByRole('button',{name,exact:true}).click()
    const result=page.locator('.regexResult')
    await click('Automatic Regex · Off')
    await click('Only regex, in this chat')
    await expect(result).toHaveText('Beacon')
    await click('This character has rules too')
    await click('Always allow for this preset and character')
    await expect(result).toHaveText('Lighthouse')
    await revokeDisplay(page,'Display always allowed · Revoke')
    await expect(result).toHaveCount(0)
    await openWorkspaceNavigation(page)
    await page.getByRole('combobox',{name:'Language',exact:true}).selectOption('pt-BR')
    await page.keyboard.press('Escape')
    await click('Regex automática · Desativada')
    await click('Permitir sempre para este preset e personagem')
    await expect(result).toHaveText('Lighthouse')
    await openDetails(page,true)
    await expect(page.getByRole('button',{name:'Visual sempre permitido · Revogar'})).toBeVisible()
  }finally{
    await host.close()
    rmSync(root,{recursive:true,force:true})
  }
})
