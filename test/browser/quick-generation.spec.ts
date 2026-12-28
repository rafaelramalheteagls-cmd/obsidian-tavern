import {expect,test as browserTest,type Page} from '@playwright/test'
import dns from 'node:dns/promises'
import {once} from 'node:events'
import {mkdtempSync,rmSync} from 'node:fs'
import http,{type RequestOptions,type ServerResponse} from 'node:http'
import https from 'node:https'
import {syncBuiltinESMExports} from 'node:module'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {randomUUID} from 'node:crypto'
import {defaults,modelDefaults,type Connection} from '../../packages/contracts/src/index.ts'
import {SqliteRepository} from '../../packages/database/src/index.ts'
import {openLocal} from '../../apps/server/src/http.ts'
import {Narrative} from '../../apps/server/src/index.ts'
import {ModelLibrary} from '../../apps/server/src/models.ts'
import {PresetLibrary} from '../../apps/server/src/presets.ts'
import {Profiles} from '../../apps/server/src/profiles.ts'
import {literalPreset} from '../fixtures/compilation.ts'
import {restrictNetwork} from '../network.ts'
import {openWorkspaceNavigation,openSettingsPart} from './navigation.ts'
import {desktopProfiles} from '../../apps/server/src/desktop-platform.ts'
import {DesktopDocuments} from '../../apps/server/src/desktop-documents.ts'

const hostname='generation.example.invalid'
const syntheticAddress='8.8.8.8'
const replyText='Mira rings the amber harbor bell.'
type Captured={body:Record<string,unknown>;response:ServerResponse}
type Fixture={
  profile:Connection;other:Connection;profiles:Profiles;story:Narrative;branch:string;pinned:string
  models:ModelLibrary;library:PresetLibrary;calls:Captured[];hold:()=>void
  writes:unknown[];activations:string[];providerActions:string[];outside:string[]
}

// Keep the production planner and permit. Substitute only the two test worker
// network primitives and send the serialized body to the numeric loopback peer.
function routeSyntheticTransport(port:number){
  const originalLookup=dns.lookup
  const originalRequest=https.request
  dns.lookup=((host:string,options:{all?:boolean;family?:number})=>{
    if(host!==hostname)return originalLookup(host,options)
    if(!options.all||options.family!==4)throw Error('unexpected synthetic lookup')
    return Promise.resolve([{address:syntheticAddress,family:4}])
  }) as typeof dns.lookup
  https.request=((options:RequestOptions,receive:(reply:http.IncomingMessage)=>void)=>{
    expect(options).toMatchObject({hostname:syntheticAddress,servername:hostname,port:443,method:'POST',
      path:'/v1/chat/completions',agent:false,rejectUnauthorized:true,headers:{host:hostname}})
    expect(options.headers).not.toHaveProperty('Authorization')
    return http.request({host:'127.0.0.1',port,path:options.path,method:options.method,signal:options.signal,
      headers:{'Content-Type':'application/json'},agent:false},receive)
  }) as typeof https.request
  syncBuiltinESMExports()
  return ()=>{
    dns.lookup=originalLookup
    https.request=originalRequest
    syncBuiltinESMExports()
  }
}
function gate(){
  let resolve!:()=>void
  const promise=new Promise<void>(done=>{resolve=done})
  return {promise,resolve}
}
function respond(response:ServerResponse,body:Record<string,unknown>){
  if(body.stream){
    response.writeHead(200,{'Content-Type':'text/event-stream'})
    response.end('data: '+JSON.stringify({model:body.model,choices:[{index:0,delta:{content:replyText},finish_reason:'stop'}]})+'\n\ndata: [DONE]\n\n')
  }else{
    response.writeHead(200,{'Content-Type':'application/json'})
    response.end(JSON.stringify({model:body.model,choices:[{index:0,message:{content:replyText},finish_reason:'stop'}]}))
  }
}
const test=browserTest.extend<{fixture:Fixture}>({
  fixture:async({page,context},use)=>{
    page.setDefaultTimeout(8000)
    const root=mkdtempSync(join(tmpdir(),'tavern-quick-generation-'))
    const repo=new SqliteRepository(join(root,'synthetic.sqlite'),undefined,true)
    const story=new Narrative(repo,Date.now)
    const branch=story.execute('synthetic',{op:'create',key:'main-chronicle',title:'Amber Pier'})
    const pinned=story.execute('synthetic',{op:'create',key:'pinned-chronicle',title:'Tide Archive'})
    const profiles=desktopProfiles(root)
    const profile:Connection={...defaults(randomUUID()),name:'Amber Fixture',model:'fixture-chat',base:'https://'+hostname+'/v1',
      auth:'keyless',timeoutMs:9200,contextLimit:16384,inputCeiling:10000,maxOutput:512,discovery:true,
      fields:['reasoning_content','thinking'],inline:'think',terminal:'finish-eof',
      supported:['temperature','top_p','top_k','frequency_penalty','min_p','reasoning_effort'],
      temperature:0.725,top_p:0.8125,frequency_penalty:0,presence_penalty:1.2,reasoning_effort:'low',custom:{min_p:0}}
    const other:Connection={...profile,id:randomUUID(),name:'Quiet Anchorage',supported:[],custom:{},maxOutput:600}
    profiles.save(profile);profiles.save(other);profiles.select(profile.id)
    const models=new ModelLibrary(new DesktopDocuments(root),story)
    const library=new PresetLibrary(repo)
    const calls:Captured[]=[]
    let held=false
    const upstream=http.createServer(async(req,response)=>{
      let payload=''
      for await(const chunk of req)payload+=chunk
      const body=JSON.parse(payload) as Record<string,unknown>
      calls.push({body,response})
      if(!held)respond(response,body)
    })
    upstream.listen(0,'127.0.0.1')
    await once(upstream,'listening')
    const address=upstream.address()
    if(!address||typeof address==='string')throw Error('missing fixture port')
    const restore=routeSyntheticTransport(address.port)
    const host=await openLocal(repo,undefined,true,root)
    const writes:unknown[]=[],activations:string[]=[],providerActions:string[]=[],outside:string[]=[]
    try{
      await context.route('**/*',route=>{
        const origin=new URL(route.request().url()).origin
        if(origin===host.origin)return route.continue()
        outside.push(origin)
        return route.abort()
      })
      await context.routeWebSocket('**/*',socket=>socket.close())
      page.on('request',req=>{
        const path=new URL(req.url()).pathname
        if(path==='/api/connections'&&req.method()==='POST')writes.push(req.postDataJSON())
        if(path==='/api/access'&&req.method()==='POST')activations.push(req.postDataJSON().consent)
        if(/^\/api\/(live\/(send|direct|models)|connections\/test|generate$)/.test(path))providerActions.push(path)
      })
      // A test that reloads at once would cancel the pairing, and its link works only once.
      const paired=page.waitForResponse(res=>new URL(res.url()).pathname==='/api/pair')
      await page.goto(host.link)
      await paired
      await use({profile,other,profiles,story,branch,pinned,models,library,calls,hold:()=>{held=true},
        writes,activations,providerActions,outside})
    }finally{
      await host.close()
      upstream.closeAllConnections()
      await new Promise<void>(done=>upstream.close(()=>done()))
      restore()
      rmSync(root,{recursive:true,force:true})
    }
  }
})
test.beforeAll(()=>restrictNetwork())
test.use({viewport:{width:1440,height:900},deviceScaleFactor:1})

const button=(page:Page,name:string)=>page.getByRole('button',{name,exact:true})
const toolbar=(page:Page)=>page.getByRole('navigation',{name:'Tavern tools'})
const trigger=(page:Page)=>page.locator('.quickGenerationTrigger')
const picker=(page:Page)=>page.locator('.quickProfileTrigger')
const composer=(page:Page)=>page.getByRole('textbox',{name:'Write a message…'})
const openParameters=async(page:Page,title='Generation parameters')=>{
  await trigger(page).click()
  const dialog=page.getByRole('dialog',{name:title})
  await expect(dialog).toBeVisible()
  return dialog
}
async function selectChronicle(page:Page,name:string,title=name){
  await openWorkspaceNavigation(page)
  await button(page,name).click()
  await expect(page.locator('header h1')).toHaveText(title)
}
async function authorizeFixture(page:Page,connected=true,limited=false){
  // The fixture profile starts with standing access; replace it with an explicit free-access grant.
  // A limited grant ended by a profile change stays paused; an unlimited one falls back to standing access.
  if(connected)await button(page,'Disconnect').click()
  await page.getByText('Optional limits',{exact:true}).click()
  await page.getByRole('combobox',{name:'Billing policy',exact:true}).selectOption('free')
  if(limited)await page.getByRole('checkbox',{name:'Limit requests'}).check()
  await button(page,'Connect').click()
  await expect(button(page,'Disconnect')).toBeVisible()
}
async function connect(page:Page,connected=true){
  await authorizeFixture(page,connected)
  await button(page,'Back to chat').click()
  await expect(toolbar(page).getByRole('button',{name:'Connected',exact:true})).toBeVisible()
}
async function accepted(page:Page){
  await expect(button(page,'Stop')).toHaveCount(0)
  await expect(page.locator('.feed').getByText(replyText,{exact:true})).toHaveCount(1)
  await expect(page.locator('.feed').getByText(replyText,{exact:true})).toBeVisible()
}
async function shot(page:Page,name:string){
  const width=page.viewportSize()!.width
  expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBe(width)
  expect(await page.evaluate(()=>location.hash.includes('pair='))).toBe(false)
  const dialog=page.getByRole('dialog')
  if(await dialog.isVisible()){
    const box=await dialog.boundingBox()
    expect(box?.x).toBeGreaterThanOrEqual(0)
    expect((box?.x??0)+(box?.width??0)).toBeLessThanOrEqual(width)
    await expect(dialog).not.toContainText(hostname)
    expect(await dialog.evaluate(el=>el.scrollWidth<=el.clientWidth+1)).toBe(true)
  }
  await page.screenshot({path:'test-results/obs-004/'+name+'.png',animations:'disabled'})
}

test('edits saved defaults explicitly, preserves the branch and verifies the new loopback payload',async({page,fixture:f})=>{
  test.setTimeout(75000)
  for(let i=0;i<7;i++){
    const id=f.story.execute('synthetic',{op:'begin',mode:'normal',guard:f.story.view(f.branch).guard,key:'turn-'+i,
      text:'The tidekeeper checks amber buoy '+i+'.'})
    f.story.finish('synthetic',id,('A bell echoes over the pier and fades into the fog. '.repeat(8)+'\n\n').repeat(2),'stop')
    f.story.execute('synthetic',{op:'accept',attempt:id,key:'accept-'+i})
  }
  const fork=f.story.execute('synthetic',{op:'fork',guard:f.story.view(f.branch).guard,target:f.story.view(f.branch).guard.head,key:'branch'})
  const alt=f.story.execute('synthetic',{op:'begin',mode:'regenerate',guard:f.story.view(fork).guard,key:'initial-alternative',text:''})
  f.story.finish('synthetic',alt,'An alternate lamp signal from the amber pier.','stop')
  f.story.execute('synthetic',{op:'accept',attempt:alt,key:'accepted-alternative'})
  await selectChronicle(page,'Amber Pier · Branch','Amber Pier')
  await button(page,'Previous reply').click()
  await expect(page.getByText('1 / 2')).toBeVisible()
  const before=f.story.view(fork)
  await toolbar(page).getByRole('button',{name:'Connected',exact:true}).click()
  await connect(page)
  await composer(page).fill('An unsent amber harbor draft.')
  const feed=page.locator('.feed')
  const top=await feed.evaluate(el=>{
    el.scrollTop=175
    el.dispatchEvent(new Event('scroll'))
    return el.scrollTop
  })
  expect(top).toBeGreaterThan(100)
  await trigger(page).focus()
  await page.keyboard.press('Enter')
  const dialog=page.getByRole('dialog',{name:'Generation parameters'})
  const temperature=dialog.getByRole('spinbutton',{name:'Temperature'})
  const topP=dialog.getByRole('spinbutton',{name:'Top P'})
  const context=dialog.getByRole('spinbutton',{name:'Context limit'})
  const output=dialog.getByRole('spinbutton',{name:'Response limit'})
  const save=dialog.getByRole('button',{name:'Save parameters'})
  await expect(dialog.getByRole('button',{name:'Cancel'})).toBeFocused()
  await expect(temperature).toHaveValue('0.725')
  await expect(save).toBeDisabled()
  await temperature.fill('0.7250')
  await expect(save).toBeDisabled()
  await temperature.fill('1.234567')
  await shot(page,'01-dirty-desktop-en')
  await page.keyboard.press('Escape')
  await expect(trigger(page)).toBeFocused()
  await openParameters(page)
  await expect(temperature).toHaveValue('0.725')
  await temperature.fill('1.987654')
  await dialog.getByRole('button',{name:'Restore saved values'}).click()
  await expect(temperature).toHaveValue('0.725')
  await expect(save).toBeDisabled()
  expect(f.writes).toEqual([])
  await expect(toolbar(page).getByRole('button',{name:'Connected',exact:true,includeHidden:true})).toHaveCount(1)
  await temperature.fill('')
  await save.click()
  expect(await temperature.evaluate((el:HTMLInputElement)=>el.validity.valueMissing)).toBe(true)
  await temperature.fill('2.001')
  await save.click()
  expect(await temperature.evaluate((el:HTMLInputElement)=>el.validity.rangeOverflow)).toBe(true)
  await temperature.fill('0')
  await output.fill('257.5')
  await save.click()
  expect(await output.evaluate((el:HTMLInputElement)=>el.validity.stepMismatch)).toBe(true)
  await context.fill('511')
  await output.fill('384')
  await save.click()
  expect(await context.evaluate((el:HTMLInputElement)=>el.validity.rangeUnderflow)).toBe(true)
  await context.fill('512')
  await save.click()
  await expect(dialog.getByRole('alert')).toContainText('more than 128 tokens')
  expect(f.writes).toEqual([])
  await context.fill('16333')
  await output.fill('513')
  await topP.fill('0.637891')
  await dialog.getByRole('checkbox',{name:'Streaming'}).uncheck()
  const received=gate(),release=gate()
  await page.route('**/api/connections',async route=>{
    if(route.request().method()!=='POST')return route.fallback()
    received.resolve()
    await release.promise
    await route.continue()
  })
  await save.click()
  await received.promise
  await expect(save).toBeDisabled()
  await page.keyboard.press('Escape')
  await expect(dialog).toBeVisible()
  await page.keyboard.press('Enter')
  expect(f.writes).toHaveLength(1)
  release.resolve()
  await expect(dialog).toHaveCount(0)
  await expect(trigger(page)).toBeFocused()
  // Saved parameters replace the explicit unlimited grant with standing access; no second Connect is needed.
  await expect(toolbar(page).getByRole('button',{name:'Connected',exact:true})).toBeVisible()
  await expect(composer(page)).toHaveValue('An unsent amber harbor draft.')
  await expect(page.getByText('1 / 2')).toBeVisible()
  expect(await feed.evaluate(el=>el.scrollTop)).toBe(top)
  expect(f.story.view(fork)).toEqual(before)
  const changed={...f.profile,temperature:0,top_p:0.637891,maxOutput:513,contextLimit:16333,streaming:false}
  expect(f.profiles.catalog().profiles.find(item=>item.id===f.profile.id)).toMatchObject(changed)
  expect(f.writes).toEqual([changed])
  expect(f.activations).toEqual(['confirmed-free'])
  expect(f.providerActions).toEqual([])
  await shot(page,'02-saved-reconnect-desktop-en')
  await openParameters(page)
  await expect(temperature).toHaveValue('0')
  await dialog.getByRole('button',{name:'Generation settings',exact:true}).click()
  await expect(page.locator('#settings-generation')).toBeFocused()
  await expect(page.getByRole('spinbutton',{name:'Temperature'})).toHaveValue('0')
  await expect(page.getByRole('spinbutton',{name:'Top P'})).toHaveValue('0.637891')
  await expect(page.getByRole('spinbutton',{name:'Context limit'})).toHaveValue('16333')
  await expect(page.getByRole('spinbutton',{name:'Response limit'})).toHaveValue('513')
  await expect(page.getByRole('checkbox',{name:'Streaming',exact:true})).not.toBeChecked()
  await button(page,'Back to chat').click()
  await expect(toolbar(page).getByRole('button',{name:'Connected',exact:true})).toBeVisible()
  f.hold()
  await button(page,'Send').click()
  await expect.poll(()=>f.calls.length).toBe(1)
  await expect(trigger(page)).toBeDisabled()
  const outgoing=f.calls[0]!
  expect(outgoing.body).toMatchObject({model:f.profile.model,stream:false,max_tokens:513,temperature:0,
    top_p:0.637891,frequency_penalty:0,min_p:0,reasoning_effort:'low'})
  for(const key of ['top_k','presence_penalty','contextLimit'])expect(outgoing.body).not.toHaveProperty(key)
  respond(outgoing.response,outgoing.body)
  await accepted(page)
  await expect(trigger(page)).toBeEnabled()
  // One explicit Connect only: saving parameters did not require reconnecting.
  expect(f.activations).toEqual(['confirmed-free'])
  expect(f.providerActions).toEqual(['/api/live/direct'])
  expect(f.outside).toEqual([])
})

test('keeps immutable model, session and preset precedence in the actual request',async({page,fixture:f})=>{
  const pinnedModel=f.models.save({id:randomUUID(),expected:null,
    fields:{...modelDefaults(),name:'Tide Model',scope:f.profile.id,model:f.profile.model,streaming:false,
      context:4096,maxOutput:384,supported:['temperature','top_k','min_p','frequency_penalty'],
      sampling:{min_p:0.3},overrides:{min_p:0.4}}})
  const modelProfile={id:pinnedModel.id,revision:pinnedModel.revision}
  const savedProfile={...f.profile,modelProfile}
  f.profiles.save(savedProfile)
  const preset={...literalPreset(),source:{temperature:1.8,top_p:0.9,top_k:44,min_p:0.9,openai_max_tokens:950}}
  f.library.save('Synthetic tide preset',preset)
  f.library.bindSession(f.pinned,f.pinned,{preset:preset.preset,revision:preset.id,order:'main',strategy:'native'})
  f.models.bind({branch:f.pinned,configuration:f.story.view(f.pinned).configuration!.id,
    model:{profile:modelProfile,temperature:1.425,output:700,usePreset:true}})
  const frozen=f.story.view(f.pinned).configuration
  const modelBefore=f.models.list()
  await page.reload()
  await selectChronicle(page,'Tide Archive')
  const dialog=await openParameters(page)
  await expect(dialog.getByText('Session temperature · 1.425')).toBeVisible()
  await expect(dialog.getByText('Preset defaults enabled for missing values.')).toBeVisible()
  await expect(dialog.getByText('This model profile disallows streaming.')).toBeVisible()
  await expect(dialog.getByRole('spinbutton',{name:'Top P'})).toBeDisabled()
  await expect(dialog.getByText('Unavailable for this model profile.')).toBeVisible()
  await shot(page,'03-model-and-unsupported-desktop-en')
  await dialog.getByRole('spinbutton',{name:'Temperature'}).fill('2')
  await dialog.getByRole('spinbutton',{name:'Context limit'}).fill('6144')
  await dialog.getByRole('spinbutton',{name:'Response limit'}).fill('620')
  await dialog.getByRole('button',{name:'Save parameters'}).click()
  await expect(dialog).toHaveCount(0)
  expect(f.writes).toEqual([{...savedProfile,contextLimit:6144,maxOutput:620,temperature:2}])
  expect(f.story.view(f.pinned).configuration).toEqual(frozen)
  expect(f.models.list()).toEqual(modelBefore)
  const budget=await page.evaluate(async()=>await (await fetch('/api/budget/'+localStorage.getItem('branch'))).json())
  expect(budget).toMatchObject({contextLimit:4096,output:384})
  await toolbar(page).getByRole('button',{name:'Connected',exact:true}).click()
  await connect(page)
  await composer(page).fill('Which bell marks the crossing?')
  await button(page,'Send').click()
  await accepted(page)
  expect(f.calls).toHaveLength(1)
  expect(f.calls[0]!.body).toMatchObject({stream:false,max_tokens:384,temperature:1.425,frequency_penalty:0,min_p:0,top_k:44})
  expect(f.calls[0]!.body).not.toHaveProperty('top_p')
  expect(f.calls[0]!.body).not.toHaveProperty('reasoning_effort')
  expect(f.story.view(f.pinned).configuration).toEqual(frozen)
  expect(f.models.list()).toEqual(modelBefore)
  expect(f.outside).toEqual([])
})

test('recovers refused or lost saves and ignores an old authorization response',async({page,fixture:f})=>{
  test.setTimeout(70000)
  await toolbar(page).getByRole('button',{name:'Connected',exact:true}).click()
  await authorizeFixture(page,true,true)
  const captured=gate(),release=gate()
  await page.route('**/api/access/status',async route=>{
    const old=await route.fetch()
    expect((await old.json()).scope?.profileId).toBe(f.profile.id)
    captured.resolve()
    await release.promise
    await route.fulfill({response:old})
  },{times:1})
  await button(page,'Back to chat').click()
  await captured.promise
  await composer(page).fill('Do not publish this draft.')
  const dialog=await openParameters(page)
  const output=dialog.getByRole('spinbutton',{name:'Response limit'})
  const save=dialog.getByRole('button',{name:'Save parameters'})
  await output.fill('641')
  let phase:'refuse'|'partial'|'lost'='refuse'
  await page.route('**/api/connections',async route=>{
    if(route.request().method()!=='POST')return route.fallback()
    if(phase==='refuse'){
      // A rejected profile POST clears access before validating the body.
      const response=await route.fetch({postData:'{}'})
      expect(response.status()).toBe(400)
      await route.fulfill({response})
    }else if(phase==='partial'){
      const response=await route.fetch()
      expect(response.ok()).toBe(true)
      await page.route('**/api/access/status',status=>status.abort(),{times:1})
      await route.fulfill({response})
    }else{
      expect((await route.fetch()).ok()).toBe(true)
      await route.abort()
    }
  })
  await save.click()
  await expect(dialog.getByRole('alert')).toContainText('local server refused the save')
  await expect(output).toHaveValue('641')
  expect(f.profiles.catalog().profiles.find(item=>item.id===f.profile.id)?.maxOutput).toBe(512)
  phase='partial'
  await save.click()
  await expect(dialog.getByRole('alert')).toContainText('Parameters saved. Connection status could not be verified.')
  await expect(save).toBeDisabled()
  expect(f.profiles.catalog().profiles.find(item=>item.id===f.profile.id)?.maxOutput).toBe(641)
  await shot(page,'04-recovery-desktop-en')
  await page.keyboard.press('Escape')
  await expect(dialog).toHaveCount(0)
  await expect(trigger(page)).toBeDisabled()
  await expect(composer(page)).toBeDisabled()
  const refresh=button(page,'Refresh connection status')
  await expect(refresh).toBeVisible()
  await refresh.click()
  await expect(toolbar(page).getByRole('button',{name:'Disconnected',exact:true})).toBeVisible()
  const oldStatus=page.waitForResponse('**/api/access/status')
  release.resolve()
  await (await oldStatus).finished()
  await page.evaluate(()=>new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(done))))
  await expect(toolbar(page).getByRole('button',{name:'Disconnected',exact:true})).toBeVisible()
  await expect(composer(page)).toHaveValue('Do not publish this draft.')
  await expect(button(page,'Send')).toBeDisabled()
  phase='lost'
  await openParameters(page)
  await output.fill('742')
  await save.click()
  await expect(dialog).toHaveCount(0)
  await expect(page.getByRole('status').filter({hasText:'Saved parameters verified after the response was lost.'})).toBeVisible()
  expect(f.profiles.catalog().profiles.find(item=>item.id===f.profile.id)?.maxOutput).toBe(742)
  expect(f.writes).toHaveLength(3)
  expect(f.activations).toEqual(['confirmed-free'])
  expect(f.providerActions).toEqual([])
  expect(f.calls).toEqual([])
  expect(f.outside).toEqual([])
})

test('guards stale drafts, reviews, demo and mobile keyboard workflows in both languages',async({page,fixture:f})=>{
  test.setTimeout(75000)
  const dialog=await openParameters(page)
  const output=dialog.getByRole('spinbutton',{name:'Response limit'})
  const save=dialog.getByRole('button',{name:'Save parameters'})
  await output.fill('704')
  f.profiles.save({...f.profile,top_p:0.201})
  await save.click()
  await expect(dialog.getByRole('alert')).toContainText('The saved connection changed.')
  await expect(output).toHaveValue('704')
  await expect(save).toBeDisabled()
  expect(f.writes).toEqual([])
  await page.keyboard.press('Escape')
  await openParameters(page)
  await expect(dialog.getByRole('spinbutton',{name:'Top P'})).toHaveValue('0.201')
  await output.fill('621')
  await page.evaluate(()=>{location.hash='settings'})
  await expect(dialog).toHaveCount(0)
  await expect(page.getByRole('heading',{name:'Settings',exact:true})).toBeVisible()
  await button(page,'Disconnect').click()
  await page.getByText('Optional limits',{exact:true}).click()
  await page.getByLabel('Use per-message review for diagnostics').check()
  await button(page,'Back to chat').click()
  await composer(page).fill('A review-only synthetic prompt.')
  await button(page,'Review prompt').click()
  const review=page.getByRole('dialog')
  await expect(review).toContainText('Waiting for authorization')
  await expect(trigger(page)).toBeDisabled()
  await expect(review.getByRole('button',{name:'Authorize & send once'})).toBeEnabled()
  await review.getByRole('button',{name:'Close',exact:true}).click()
  await expect(composer(page)).toHaveValue('A review-only synthetic prompt.')
  await expect(trigger(page)).toBeEnabled()
  await openParameters(page)
  await output.fill('722')
  f.profiles.select(f.other.id)
  await save.click()
  await expect(dialog.getByRole('alert')).toContainText('The saved connection changed.')
  expect(f.profiles.catalog().profiles.find(item=>item.id===f.other.id)?.maxOutput).toBe(600)
  await page.keyboard.press('Escape')
  await page.setViewportSize({width:390,height:844})
  await expect(trigger(page)).toBeInViewport()
  await openParameters(page)
  await expect(dialog.getByText(f.other.name)).toBeVisible()
  await expect(dialog.getByRole('spinbutton',{name:'Temperature'})).toBeDisabled()
  await expect(dialog.getByRole('spinbutton',{name:'Top P'})).toBeDisabled()
  await shot(page,'05-unsupported-mobile-en')
  await page.keyboard.press('Escape')
  await picker(page).click()
  await page.getByRole('dialog',{name:'Connection and model'}).getByRole('button',{name:/Offline demo/}).click()
  await openParameters(page)
  await expect(dialog).toContainText('Select a saved connection to edit provider generation parameters.')
  await expect(dialog.getByRole('spinbutton')).toHaveCount(0)
  await expect(save).toHaveCount(0)
  await page.keyboard.press('Escape')
  await toolbar(page).getByRole('button',{name:'Demo',exact:true}).click()
  await openSettingsPart(page,'Language')
  await page.getByLabel('Interface language',{exact:true}).selectOption('pt-BR')
  await button(page,'Taverna').click()
  const pt=page.getByRole('dialog',{name:'Parâmetros de geração'})
  await trigger(page).focus()
  await page.keyboard.press('Enter')
  await expect(pt).toContainText('Selecione uma conexão salva para editar os parâmetros de geração do provedor.')
  await expect(pt.getByRole('button',{name:'Cancelar'})).toBeFocused()
  await shot(page,'06-demo-mobile-pt')
  await page.keyboard.press('Escape')
  await expect(trigger(page)).toBeFocused()
  await picker(page).click()
  await page.getByRole('dialog',{name:'Conexão e modelo'}).getByRole('button',{name:/Amber Fixture/}).click()
  // It lists its models, so the picker stays open on them.
  await expect(page.getByRole('region',{name:'Modelos de Amber Fixture'})).toBeVisible()
  // It cannot be closed while the switch is being checked.
  await expect(page.getByRole('dialog',{name:'Conexão e modelo'}).getByRole('button',{name:'Fechar',exact:true}).first()).toBeEnabled()
  await page.keyboard.press('Escape')
  await openParameters(page,'Parâmetros de geração')
  await pt.getByRole('spinbutton',{name:'Temperatura'}).fill('1.375')
  await expect(pt.getByRole('button',{name:'Salvar parâmetros'})).toBeEnabled()
  await shot(page,'07-dirty-mobile-pt')
  await pt.getByRole('button',{name:'Restaurar valores salvos'}).click()
  await expect(pt.getByRole('button',{name:'Salvar parâmetros'})).toBeDisabled()
  await page.keyboard.press('Escape')
  await expect(trigger(page)).toBeFocused()
  await page.setViewportSize({width:1440,height:900})
  await openParameters(page,'Parâmetros de geração')
  await shot(page,'08-saved-desktop-pt')
  expect(f.writes).toEqual([])
  expect(f.activations).toEqual([])
  expect(f.providerActions).toEqual([])
  expect(f.calls).toEqual([])
  expect(f.outside).toEqual([])
})

test('keeps the draft recoverable when preflight and ambiguous-save reads fail',async({page,fixture:f})=>{
  const dialog=await openParameters(page)
  const output=dialog.getByRole('spinbutton',{name:'Response limit'})
  const save=dialog.getByRole('button',{name:'Save parameters'})
  const refresh=dialog.getByRole('button',{name:'Refresh connection status'})
  await output.fill('999')
  await page.route('**/api/connections',route=>route.abort(),{times:1})
  await save.click()
  await expect(dialog.getByRole('alert')).toContainText('Refresh the saved profile before attempting a save.')
  await expect(save).toBeDisabled()
  expect(f.writes).toEqual([])

  await page.route('**/api/connections',route=>route.abort(),{times:1})
  await refresh.click()
  await expect(dialog.getByRole('alert')).toContainText('Refresh the saved profile before attempting a save.')
  await expect(save).toBeDisabled()
  await refresh.click()
  await expect(dialog.getByRole('status').filter({hasText:'The saved profile is verified.'})).toBeVisible()
  await expect(output).toHaveValue('999')
  await expect(save).toBeEnabled()

  let sawPost=false
  await page.route('**/api/connections',async route=>{
    if(route.request().method()==='POST'){
      sawPost=true
      await route.abort()
    }else if(sawPost)await route.abort()
    else await route.fallback()
  })
  await save.click()
  await expect(dialog.getByRole('alert')).toContainText('The save could not be confirmed.')
  await expect(page.locator('.tavernToolStrip button[aria-label="Search library"]')).toBeDisabled()
  await expect(output).toHaveValue('999')
  await expect(save).toBeDisabled()
  await page.unroute('**/api/connections')
  await refresh.click()
  await expect(dialog.getByRole('alert')).toContainText('The requested changes could not be confirmed.')
  await expect(save).toBeEnabled()
  expect(f.writes).toEqual([{...f.profile,maxOutput:999}])
  expect(f.profiles.catalog().profiles.find(item=>item.id===f.profile.id)?.maxOutput).toBe(512)
  await page.keyboard.press('Escape')
  await expect(trigger(page)).toBeFocused()
  expect(f.activations).toEqual([])
  expect(f.providerActions).toEqual([])
  expect(f.calls).toEqual([])
  expect(f.outside).toEqual([])
})
