import {expect,test} from '@playwright/test'
import {mkdtempSync,rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import type {Gateway,ProviderEvent} from '../../packages/core/src/index.ts'
import {SqliteRepository} from '../../packages/database/src/index.ts'
import {Narrative} from '../../apps/server/src/index.ts'
import {PresetLibrary} from '../../apps/server/src/presets.ts'
import {openLocal} from '../../apps/server/src/http.ts'
import {gatewaySettings} from '../../apps/server/src/bound-planner.ts'
import {prepareGeneration} from '../../apps/server/src/prepare-generation.ts'
import {closing,fixtureRecord,fullNexus,ompPreset,opening,prose} from '../fixtures/omp.ts'
import {restrictNetwork} from '../network.ts'
import {revokeDisplay,showOriginal} from './navigation.ts'

test.beforeAll(()=>restrictNetwork())
test.use({viewport:{width:411,height:860},isMobile:true,hasTouch:true,deviceScaleFactor:1})

const card='<details class="world" style="border:1px solid #463553;color:rgb(1, 2, 3)"><summary><span><svg aria-hidden="true" viewBox="0 0 24 24" width="20" height="20" '+
  'style="fill:none;stroke:rgb(4, 5, 6)"><circle cx="12" cy="12" r="9"/></svg></span>World card</summary><div>$1</div></details>'
const rule=(id:string,findRegex:string,replaceString:string)=>({id,scriptName:id,findRegex,replaceString,trimStrings:[],placement:[2],
  disabled:false,markdownOnly:true,promptOnly:false,runOnEdit:false,substituteRegex:0,minDepth:null,maxDepth:null})
const rules=[rule('world','/<obs_world>\\s*Date: ([^\\n]*)[\\s\\S]*?<\\/obs_world>/g',card),
  rule('nexus','/<obs_nexus>[\\s\\S]*<\\/obs_nexus>/g','<details class="nexus"><summary>Nexus card</summary><progress value="3" max="9"></progress></details>'),
  rule('end','/<obs_world_end>[\\s\\S]*?<\\/obs_world_end>/g','<div>End card</div>')]

test('tracker replies take the look of an allowed preset, keep it while the chat moves on, and give it back',async({page,context})=>{
  test.setTimeout(60000)
  const root=mkdtempSync(join(tmpdir(),'preset-look-'))
  const repo=new SqliteRepository(join(root,'offline.sqlite'))
  const app=new Narrative(repo,()=>42),library=new PresetLibrary(repo)
  const base=ompPreset(),preset={...base,source:{...base.source,extensions:{regex_scripts:rules}}}
  library.save('Lantern look',preset)
  const reply=[opening,prose,fullNexus,closing].join('\n\n')
  let finish=()=>{}
  const gateway:Gateway={capabilities:{model:'look-offline',contextLimit:128000,maxOutput:8192,streaming:true,maxChoices:1},responseTokens:4096,
    async discoverModels(){throw Error('Discovery forbidden')},
    async *generate(request):AsyncGenerator<ProviderEvent>{
      await new Promise<void>(resolve=>{finish=resolve})
      yield {version:1,id:request.id,seq:1,type:'textDelta',choice:0,text:reply}
      yield {version:1,id:request.id,seq:2,type:'choiceEnd',choice:0,reason:'stop'}
      yield {version:1,id:request.id,seq:3,type:'completed'}
    }}
  const branch=app.execute('owner',{op:'create',key:'look',title:'The quay'})
  library.bindSession(branch,branch,{preset:preset.preset,revision:preset.id,order:preset.orders[0]!.id,strategy:'native'})
  function turn(key:string,text:string){
    const {command}=prepareGeneration(app,'owner',{key,guard:app.view(branch).guard,mode:'normal',text:'Look around.'},gatewaySettings(gateway))
    const id=app.execute('owner',command)
    app.finish('owner',id,text,'stop')
    app.execute('owner',{op:'accept',key:'accept-'+key,attempt:id})
  }
  for(let i=0;i<5;i++)turn('turn-'+i,reply)
  // No rule knows this letter, so half of the reply would be raw blocks.
  turn('letter',[opening,prose,fixtureRecord('obs_letter'),fullNexus,closing].join('\n\n'))
  turn('last',reply)
  const host=await openLocal(repo,gateway,true,root)
  try{
    const errors:string[]=[]
    page.on('pageerror',e=>errors.push(e.message))
    await context.route('**/*',route=>{
      if(new URL(route.request().url()).origin===host.origin)return route.continue()
      errors.push('external');return route.abort()
    })
    await context.routeWebSocket('**/*',ws=>ws.close())
    await page.goto(host.link)
    const click=(name:string)=>page.getByRole('button',{name,exact:true}).click()
    const replies=page.locator('.messageBody[data-display-steady]'),last=replies.nth(6)
    await expect(replies).toHaveCount(7)
    await expect(last.locator('.ompFields').first()).toBeVisible()
    await expect(page.locator('.presetLook')).toHaveCount(0)
    await click('Automatic Regex · Off')
    await click('Always allow for this preset')
    await expect(last.locator('.presetLook .island')).toHaveCount(3)
    await expect(last.locator('.ompFields')).toHaveCount(0)
    await expect(last).toContainText(prose)
    const world=last.locator('.island details.c0')
    await expect(world).toHaveCSS('color','rgb(1, 2, 3)')
    await expect(world.locator('svg')).toHaveCSS('stroke','rgb(4, 5, 6)')
    expect(await world.locator('circle').evaluate(el=>[el.namespaceURI,Math.round(el.getBoundingClientRect().width)])).toEqual(['http://www.w3.org/2000/svg',15])

    // Another turn: the open section stays open and the earlier reply never falls back to the native panels.
    await world.locator('summary').click()
    await last.evaluate(el=>{
      const seen=window as unknown as {fell:number;watch:MutationObserver}
      seen.fell=0
      seen.watch=new MutationObserver(()=>{if(!el.querySelector('.presetLook'))seen.fell++})
      seen.watch.observe(el,{childList:true,subtree:true})
    })
    await page.locator('.composer textarea').fill('And now?')
    await click('Send')
    await expect(page.getByRole('button',{name:'Stop',exact:true})).toBeVisible()
    await expect(last.locator('.presetLook')).toBeVisible()
    finish()
    await expect(replies.nth(7).locator('.presetLook .island')).toHaveCount(3)
    await expect(world).toHaveAttribute('open','')
    expect(await page.evaluate(()=>(window as unknown as {fell:number}).fell)).toBe(0)

    // Reading back: replies above are drawn before they are reached, and the text in view stays put.
    const feed=page.locator('.feed')
    for(let i=0;i<14;i++){
      const moved=await feed.evaluate(async el=>{
        el.scrollTop-=400
        const top=el.getBoundingClientRect().top
        const mark=[...el.querySelectorAll('p')].find(p=>p.getBoundingClientRect().top>top+100)!
        const before=mark.getBoundingClientRect().top
        await new Promise(resolve=>setTimeout(resolve,350))
        return mark.isConnected?Math.abs(mark.getBoundingClientRect().top-before):Infinity
      })
      expect(moved).toBeLessThanOrEqual(2)
    }
    await expect(replies.nth(4).locator('.presetLook')).toHaveCount(1)
    await expect(replies.nth(5).locator('.presetLook')).toHaveCount(0)
    await expect(replies.nth(5).locator('.ompFields').first()).toBeAttached()
    await expect(replies.nth(5)).not.toContainText('obs_letter')

    await replies.nth(4).scrollIntoViewIfNeeded()
    const toggle=replies.nth(4).locator('.localRegex').getByRole('button')
    await showOriginal(replies.nth(4))
    await expect(replies.nth(4).locator('.ompFields').first()).toBeVisible()
    await expect(toggle).toHaveText('Show transformed')
    await toggle.click()
    await expect(replies.nth(4).locator('.presetLook')).toBeVisible()

    // On a phone everything under a reply is one line, and the message box is another that grows with its text.
    const actions=page.locator('.replyActions'),box=page.locator('.composer'),height=async(target:typeof box)=>(await target.boundingBox())!.height
    expect(await height(actions)).toBeLessThan(56)
    const empty=await height(box)
    expect(empty).toBeLessThan(60)
    // The writing shortcuts leave a moment after the message field does.
    await expect.poll(()=>height(page.locator('main>footer')),{timeout:2000}).toBeLessThan(110)
    await actions.scrollIntoViewIfNeeded()
    await page.screenshot({path:'test-results/compact-chat-phone.png',animations:'disabled'})
    for(const name of ['Regenerate','New alternative','Continue'])await expect(actions.getByRole('button',{name,exact:true})).toBeVisible()
    await box.locator('textarea').fill('One line.\nAnother line.\nAnd a third one.')
    expect(await height(box)).toBeGreaterThan(empty+30)
    await page.screenshot({path:'test-results/compact-chat-phone-text.png',animations:'disabled'})
    expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true)
    await box.locator('textarea').fill('')
    await revokeDisplay(page,'Display always allowed · Revoke')
    await expect(page.locator('.presetLook')).toHaveCount(0)
    await expect(last.locator('.ompFields').first()).toBeAttached()
    expect(app.view(branch).history.at(-1)?.text).toBe(reply)
    expect(errors).toEqual([])
  }finally{
    finish()
    await host.close()
    rmSync(root,{recursive:true,force:true})
  }
})

test('edited and imported replies take the look too, and a long reply can be edited',async({page,context})=>{
  test.setTimeout(60000)
  const root=mkdtempSync(join(tmpdir(),'preset-look-edit-'))
  const repo=new SqliteRepository(join(root,'offline.sqlite'))
  const app=new Narrative(repo,()=>42),library=new PresetLibrary(repo)
  const base=ompPreset(),preset={...base,source:{...base.source,extensions:{regex_scripts:rules}}}
  library.save('Lantern look',preset)
  const long='The lamps ação burn along the quay. '.repeat(600).trim()
  const reply=[opening,prose,long,fullNexus,closing].join('\n\n')
  const branch=app.execute('owner',{op:'create',key:'edit',title:'The quay'})
  library.bindSession(branch,branch,{preset:preset.preset,revision:preset.id,order:preset.orders[0]!.id,strategy:'native'})
  app.execute('owner',{op:'import',key:'bring',guard:app.view(branch).guard,turns:[
    {role:'user',texts:['Look around.'],selected:0,at:1},{role:'assistant',texts:[reply],selected:0,at:2}]})
  const host=await openLocal(repo,undefined,true,root)
  try{
    const errors:string[]=[]
    page.on('pageerror',e=>errors.push(e.message))
    await context.route('**/*',route=>new URL(route.request().url()).origin===host.origin?route.continue():route.abort())
    await page.goto(host.link)
    const click=(name:string)=>page.getByRole('button',{name,exact:true}).click()
    const last=page.locator('.messageBody').last()
    // Before the permission: native panels, never raw blocks.
    await expect(last.locator('.ompFields').first()).toBeAttached()
    await expect(last).not.toContainText('obs_world')
    await click('Automatic Regex · Off')
    await click('Always allow for this preset')
    await expect(last.locator('.presetLook .island')).toHaveCount(3)

    await last.getByRole('button',{name:'Edit',exact:true}).click()
    const editor=page.getByRole('dialog').getByRole('textbox')
    await expect(editor).toHaveValue(reply)
    const next=reply.replace(prose,'An edited look at the quay.')
    await editor.fill(next)
    await click('Save edit')
    await expect(last).toContainText('An edited look at the quay.')
    await expect(last.locator('.presetLook .island')).toHaveCount(3)
    await expect(last).not.toContainText('obs_world')
    expect(app.view(branch).history.at(-1)).toMatchObject({kind:'edit',text:next})
    expect(errors).toEqual([])
  }finally{
    await host.close()
    rmSync(root,{recursive:true,force:true})
  }
})
