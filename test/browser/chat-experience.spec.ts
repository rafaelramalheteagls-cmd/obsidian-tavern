import {expect,test as base,type Page} from '@playwright/test'
import {mkdtempSync,rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import type {Completion,Gateway,ProviderEvent} from '../../packages/core/src/index.ts'
import {SqliteRepository} from '../../packages/database/src/index.ts'
import {Narrative} from '../../apps/server/src/index.ts'
import {openLocal} from '../../apps/server/src/http.ts'
import {PresetLibrary} from '../../apps/server/src/presets.ts'
import {closing,fixtureRecord,fullNexus,ompPreset,opening} from '../fixtures/omp.ts'
import {restrictNetwork} from '../network.ts'
import {openWorkspaceNavigation,openSettingsPart} from './navigation.ts'

const tick=String.fromCharCode(96)
const fence=tick.repeat(3)
const narration=[
  '# A signal at dusk','*Rain falls across the quay.* Mira raises **the blue lantern**.',
  '','“Wait for the last bell.”','','> Follow the light across the river.','',
  '- Copper bell','- Blue lantern','4. Wait here','7. Cross together','',
  'Keep '+tick+'wind_east'+tick+' close.',fence+'txt','  check east gate',fence,'',
  'العربية **النهر** · café 🙂'
].join('\n')
const hostile=[
  '<img src="https://fixture.invalid/beacon.png" onerror="window.markdownRan=true">',
  '<script>window.markdownRan=true</script>',
  '[**refused**](javascript:alert(1))',
  '![remote](https://fixture.invalid/beacon.png)',
  '<iframe src="https://fixture.invalid/frame"></iframe>',
  '![inline](data:image/svg+xml,unsafe)',
  fence+'unclosed-language','**literal after unfinished fence**'
].join('\n')
function gate(){
  let resolve!:()=>void
  const promise=new Promise<void>(done=>{resolve=done})
  return {promise,resolve}
}
type Reply={first:string;last?:string;hold?:Promise<void>}
type Fixture={story:Narrative;branch:string;long:string;omp:string;
  calls:Completion[];replies:Reply[];outside:string[];writes:string[]}
const test=base.extend<{f:Fixture}>({
  f:async({page,context},use)=>{
    page.setDefaultTimeout(8000)
    const root=mkdtempSync(join(tmpdir(),'tavern-chat-experience-'))
    const repo=new SqliteRepository(join(root,'synthetic.sqlite'),undefined,true)
    const story=new Narrative(repo,Date.now)
    const branch=story.execute('synthetic',{op:'create',key:'lantern',title:'Lantern Dispatch'})
    const long=story.execute('synthetic',{op:'create',key:'long',title:'Copper Log'})
    const omp=story.execute('synthetic',{op:'create',key:'omp',title:'After the Bell'})
    const preset=ompPreset()
    const library=new PresetLibrary(repo)
    library.save('Synthetic OMP',preset)
    library.bindSession(omp,omp,{preset:preset.preset,revision:preset.id,order:preset.orders[0]!.id,strategy:'native'})
    const calls:Completion[]=[],replies:Reply[]=[],writes:string[]=[],outside:string[]=[]
    const gateway:Gateway={capabilities:{model:'chat-experience-offline',contextLimit:32000,maxOutput:4096,streaming:true,maxChoices:1},
      responseTokens:2048,async discoverModels(){throw Error('Unexpected discovery')},
      async *generate(request,signal):AsyncGenerator<ProviderEvent>{
        calls.push(request)
        const reply=replies.shift()
        if(!reply)throw Error('Unexpected synthetic generation')
        yield {version:1,id:request.id,seq:1,type:'textDelta',choice:0,text:reply.first}
        if(reply.hold)await Promise.race([reply.hold,new Promise<void>(done=>{
          if(signal.aborted)done()
          else signal.addEventListener('abort',()=>done(),{once:true})
        })])
        if(signal.aborted){yield {version:1,id:request.id,seq:2,type:'cancelled'};return}
        if(reply.last)yield {version:1,id:request.id,seq:2,type:'textDelta',choice:0,text:reply.last}
        yield {version:1,id:request.id,seq:3,type:'choiceEnd',choice:0,reason:'stop'}
        yield {version:1,id:request.id,seq:4,type:'completed'}
      }}
    const host=await openLocal(repo,gateway,true,root)
    try{
      await context.route('**/*',route=>{
        const origin=new URL(route.request().url()).origin
        if(origin===host.origin)return route.continue()
        outside.push(origin)
        return route.abort()
      })
      await context.routeWebSocket('**/*',socket=>socket.close())
      page.on('request',request=>{
        const target=new URL(request.url())
        if(target.origin!==host.origin)outside.push(target.origin)
        if(request.method()==='POST'&&['/api/generate','/api/action','/api/cancel'].includes(target.pathname))writes.push(target.pathname)
      })
      await page.addInitScript(()=>{
        const values:string[]=[]
        Object.defineProperty(window,'fixtureClipboard',{value:values})
        Object.defineProperty(navigator,'clipboard',{value:{
          writeText(value:string){values.push(value);return Promise.resolve()}
        }})
      })
      await page.goto(host.link)
      await use({story,branch,long,omp,calls,replies,outside,writes})
    }finally{
      await host.close()
      rmSync(root,{recursive:true,force:true})
    }
  }
})
test.beforeAll(()=>restrictNetwork())
test.use({viewport:{width:1440,height:900},deviceScaleFactor:1})

const button=(page:Page,name:string)=>page.getByRole('button',{name,exact:true})
const input=(page:Page)=>page.locator('.composer textarea')
const messages=(page:Page)=>page.locator('.feed article:has(.messageBody)')
const latest=(page:Page)=>messages(page).last()
const menu=(page:Page)=>latest(page).getByRole('button',{name:/^(More message actions|Mais ações da mensagem)$/})
const feed=(page:Page)=>page.locator('.feed')
async function choose(page:Page,title:string){
  await openWorkspaceNavigation(page)
  await button(page,title).click()
  await expect(page.locator('header h1')).toHaveText(title)
}
async function shot(page:Page,name:string){
  expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBe(page.viewportSize()!.width)
  expect(await page.evaluate(()=>location.hash.includes('pair='))).toBe(false)
  await page.screenshot({path:'test-results/obs-006/'+name+'.png',animations:'disabled'})
}
async function settled(page:Page){
  await expect(button(page,'Stop')).toHaveCount(0)
  await expect(page.locator('article[aria-busy=true]')).toHaveCount(0)
}
async function position(page:Page,value:number){
  return feed(page).evaluate((el,top)=>{
    el.scrollTop=top
    el.dispatchEvent(new Event('scroll'))
    return el.scrollTop
  },value)
}
function seed(story:Narrative,branch:string){
  for(let index=0;index<9;index++){
    const id=story.execute('synthetic',{op:'begin',guard:story.view(branch).guard,key:'turn-'+index,mode:'normal',
      text:'Where is marker '+index+'?'})
    const body=index===8?'A **copper mark** holds.':('The light moves beyond the copper pier in the rain. '.repeat(9)+'\n\n').repeat(3)
    story.finish('synthetic',id,body,'stop')
    story.execute('synthetic',{op:'accept',attempt:id,key:'publish-'+index})
  }
}

test('renders inert narrative markup and copies and opens the exact accepted source',async({page,f})=>{
  await choose(page,'Lantern Dispatch')
  const composer=input(page)
  const before=await composer.evaluate(el=>el.clientHeight)
  await composer.fill('First line')
  await composer.press('Shift+Enter')
  expect(await composer.inputValue()).toContain('\n')
  const draft='**Watch the lantern.**\nAcross the water.\nThe dusk is cold.\nThe bell answers.'
  await composer.fill(draft)
  await expect.poll(()=>composer.evaluate(el=>el.clientHeight)).toBeGreaterThan(before)
  await composer.dispatchEvent('compositionstart',{data:'あ'})
  await composer.dispatchEvent('keydown',{key:'Enter',isComposing:true})
  await composer.dispatchEvent('keydown',{key:'Enter'})
  expect(f.writes).toEqual([])
  expect(await composer.inputValue()).toBe(draft)
  await composer.dispatchEvent('compositionend',{data:'あ'})
  await shot(page,'01-composer-desktop-en')

  const hold=gate()
  const first=narration.slice(0,narration.indexOf('the blue lantern')+4)
  const accepted=narration+'\n\n'+hostile
  f.replies.push({first,last:accepted.slice(first.length),hold:hold.promise})
  await composer.press('Enter')
  await expect(page.locator('.writing')).toContainText('**the')
  await expect(page.locator('.writing strong')).toHaveCount(0)
  await expect(page.locator('.feed article').filter({hasText:'Across the water.'}).last()).toContainText('Watch the lantern.')
  await shot(page,'02-streaming-desktop-en')
  hold.resolve()
  await settled(page)
  const row=latest(page),prose=row.locator('.narrativeText')
  await expect(prose.getByRole('heading',{name:'A signal at dusk'})).toBeVisible()
  await expect(prose.locator('em')).toHaveText('Rain falls across the quay.')
  await expect(prose.locator('strong')).toHaveText(['the blue lantern','النهر'])
  await expect(prose.locator('.narrativeDialogue')).toHaveText('“Wait for the last bell.”')
  await expect(prose.locator('blockquote')).toHaveText('Follow the light across the river.')
  await expect(prose.locator('ul li')).toHaveText(['Copper bell','Blue lantern'])
  await expect(prose.locator('ol li').last()).toHaveAttribute('value','7')
  await expect(prose.locator('pre code')).toHaveText('check east gate')
  await expect(prose.locator('p[dir=auto]').filter({hasText:'العربية'})).toHaveCSS('direction','rtl')
  await expect(prose).toContainText('[**refused**](javascript:alert(1))')
  await expect(prose).toContainText('<img src="https://fixture.invalid/beacon.png"')
  await expect(prose).toContainText('**literal after unfinished fence**')
  await expect(prose.locator('script,style,iframe,img,a,svg,[href],[src],[onerror]')).toHaveCount(0)
  expect(await page.evaluate(()=>Reflect.get(window,'markdownRan'))).toBeUndefined()
  await prose.getByRole('heading',{name:'A signal at dusk'}).scrollIntoViewIfNeeded()
  await shot(page,'03-narrative-desktop-en')
  await page.setViewportSize({width:390,height:844})
  await prose.getByRole('heading',{name:'A signal at dusk'}).scrollIntoViewIfNeeded()
  await shot(page,'11-narrative-mobile-en')
  await page.setViewportSize({width:1440,height:900})

  await row.getByRole('button',{name:'Copy response'}).click()
  expect(await page.evaluate(()=>Reflect.get(window,'fixtureClipboard'))).toEqual([accepted])
  await menu(page).focus()
  await page.keyboard.press('Enter')
  await expect(menu(page)).toHaveAttribute('aria-expanded','true')
  await page.keyboard.press('Tab')
  await expect(button(page,'Raw Response')).toBeFocused()
  await shot(page,'04-actions-desktop-en')
  await page.keyboard.press('Escape')
  await expect(menu(page)).toBeFocused()
  await expect(button(page,'Raw Response')).toHaveCount(0)
  await menu(page).press('Enter')
  await button(page,'Raw Response').click()
  const raw=page.getByRole('dialog',{name:'Raw Response'})
  expect(await raw.locator('pre').textContent()).toBe(accepted)
  await raw.getByRole('button',{name:'Close'}).click()
  await expect(menu(page)).toBeFocused()
  expect(f.story.view(f.branch).history.map(message=>message.text)).toEqual([draft,accepted])
  expect(f.calls).toHaveLength(1)
  expect(f.outside).toEqual([])
})

test('preserves reading intent, branch history and drafts through Continue, navigation and swipes',async({page,f})=>{
  test.setTimeout(65000)
  seed(f.story,f.long)
  await choose(page,'Copper Log')
  const original=f.story.view(f.long).history
  await expect(latest(page).locator('strong')).toHaveText('copper mark')
  expect(await position(page,180)).toBe(180)
  await page.setViewportSize({width:390,height:844})
  await expect.poll(()=>feed(page).evaluate(el=>el.scrollTop)).toBe(180)
  await page.setViewportSize({width:1440,height:900})
  await expect.poll(()=>feed(page).evaluate(el=>el.scrollTop)).toBe(180)
  const hold=gate()
  f.replies.push({first:' An **unfinished',hold:hold.promise})
  // Use the actual control without a pointer scroll down to the latest turn.
  await button(page,'Continue').evaluate(el=>(el as HTMLButtonElement).click())
  await expect(page.locator('.continuation')).toHaveText('An **unfinished')
  await expect(latest(page).locator('strong')).toHaveText('copper mark')
  expect(await latest(page).locator('.prose').textContent()).toBe('A copper mark holds. An **unfinished')
  await expect.poll(()=>feed(page).evaluate(el=>el.scrollTop)).toBe(180)
  await menu(page).evaluate(el=>(el as HTMLButtonElement).click())
  await expect(button(page,'Branch here')).toBeDisabled()
  await expect(button(page,'Raw Response')).toBeDisabled()
  await menu(page).evaluate(el=>(el as HTMLButtonElement).click())
  await button(page,'Studio').click()
  await expect(page.locator('.shell')).toHaveAttribute('data-mode','studio')
  await button(page,'Tavern').click()
  await expect.poll(()=>feed(page).evaluate(el=>el.scrollTop)).toBe(180)
  await expect(page.locator('.continuation')).toHaveText('An **unfinished')
  const cancel=page.waitForResponse('**/api/cancel')
  await button(page,'Stop').click()
  expect((await cancel).ok()).toBe(true)
  hold.resolve()
  await settled(page)
  // Stop keeps what was written as a new version. The one before is whole, one press away.
  expect(f.story.view(f.long).history.at(-1)!.text).toBe('A **copper mark** holds. An **unfinished')
  await expect(page.locator('.continuation')).toHaveCount(0)
  await expect(page.getByText('Stopped. What was already written is kept.')).toBeVisible()
  await button(page,'Previous reply').click()
  await expect(latest(page).locator('strong')).toHaveText('copper mark')
  expect(f.story.view(f.long).history).toEqual(original)

  await position(page,1000000)
  const success=gate()
  f.replies.push({first:' The _ferry_',last:' moves through the fog.',hold:success.promise})
  await button(page,'Continue').click()
  await expect(page.locator('.continuation')).toContainText('The _ferry_')
  await expect.poll(()=>feed(page).evaluate(el=>el.scrollHeight-el.clientHeight-el.scrollTop)).toBeLessThanOrEqual(1)
  await shot(page,'05-continue-desktop-en')
  success.resolve()
  await settled(page)
  await expect(latest(page).locator('.prose em')).toHaveText('ferry')
  expect(f.story.view(f.long).history.at(-1)!.text).toBe('A **copper mark** holds. The _ferry_ moves through the fog.')

  f.replies.push({first:'A second **signal** crosses the river.'})
  await button(page,'Regenerate').click()
  await settled(page)
  await expect(latest(page).locator('strong')).toHaveText('signal')
  await input(page).fill('An unsent note with *emphasis*.')
  const generated=f.calls.length
  await button(page,'Previous reply').click()
  await expect(latest(page).locator('strong')).toHaveText('copper mark')
  await expect(input(page)).toHaveValue('An unsent note with *emphasis*.')
  await button(page,'Next reply').click()
  await expect(latest(page).locator('strong')).toHaveText('signal')
  expect(f.calls).toHaveLength(generated)

  await input(page).clear()
  const selected=f.story.view(f.long).history
  f.replies.push({first:'I sketch the **signal** in my notebook.'})
  await button(page,'Draft as Rowan').click()
  await settled(page)
  await expect(input(page)).toHaveValue('I sketch the **signal** in my notebook.')
  expect(f.story.view(f.long).history).toEqual(selected)

  const old=messages(page).nth(3)
  await old.getByRole('button',{name:'More message actions'}).click()
  await old.getByRole('button',{name:'Branch here'}).click()
  await expect(messages(page)).toHaveCount(4)
  expect(f.story.view(f.long).history).toEqual(selected)
  expect(await page.evaluate(()=>localStorage.getItem('branch'))).not.toBe(f.long)
  const earlier=messages(page).nth(1)
  await earlier.getByRole('button',{name:'More message actions'}).click()
  await earlier.getByRole('button',{name:'Roll back here'}).click()
  await expect(messages(page)).toHaveCount(2)
  expect(f.story.view(f.long).history).toEqual(selected)
  expect(f.outside).toEqual([])
})

test('styles attested OMP prose and preserves structured values, raw mode and localized mobile controls',async({page,f})=>{
  test.setTimeout(65000)
  await choose(page,'After the Bell')
  const head=opening.replace('Twilight','**Twilight**')
  const notice=fixtureRecord('obs_notice').replace('Raise the West Lantern','**Raise the West Lantern**')
  const storyText='*Rain traces the rafters.* Mira holds up **the lantern**.'
  const exact=[head,storyText,notice,fullNexus,closing].join('\n\n')
  const hold=gate()
  const cut=head.indexOf('</obs_world>')
  f.replies.push({first:head.slice(0,cut),last:exact.slice(cut),hold:hold.promise})
  await input(page).fill('What happens after the last bell?')
  await button(page,'Send').click()
  await expect(page.locator('.ompPending')).toContainText('Receiving structured block')
  await expect(page.locator('article[aria-busy=true] .narrativeText')).toHaveCount(0)
  hold.resolve()
  await settled(page)
  const native=latest(page).locator('.ompResponse')
  await expect(native.locator('.narrativeText strong')).toHaveText('the lantern')
  await expect(native.locator('.narrativeText em')).toHaveText('Rain traces the rafters.')
  await expect(native.locator('.ompWorld').first()).toContainText('**Twilight**')
  await expect(native.locator('.ompWorld strong,.ompObject strong,.ompNexus strong')).toHaveCount(0)
  await expect(native.locator('.ompObject')).toContainText('**Raise the West Lantern**')
  await expect(native.locator('.ompNexus')).toHaveCount(1)
  await native.locator('.narrativeText').scrollIntoViewIfNeeded()
  await shot(page,'06-omp-desktop-en')

  await openWorkspaceNavigation(page)
  await button(page,'API Connections').click()
  await button(page,'Appearance').click()
  await page.getByLabel('Render native panels').uncheck()
  await button(page,'Back to chat').click()
  await expect(latest(page).getByLabel('Raw response',{exact:true})).toBeVisible()
  expect(await latest(page).getByLabel('Raw response',{exact:true}).textContent()).toBe(exact)
  await expect(latest(page).locator('.narrativeText')).toHaveCount(0)

  await openWorkspaceNavigation(page)
  await button(page,'API Connections').click()
  await button(page,'Appearance').click()
  await page.getByLabel('Render native panels').check()
  await openSettingsPart(page,'Language')
  await page.getByLabel('Interface language',{exact:true}).selectOption('pt-BR')
  await button(page,'Taverna').click()
  await native.locator('.narrativeText').scrollIntoViewIfNeeded()
  await shot(page,'07-omp-desktop-pt')

  await page.setViewportSize({width:390,height:844})
  await native.locator('.narrativeText').scrollIntoViewIfNeeded()
  await shot(page,'08-omp-mobile-pt')
  await menu(page).focus()
  await page.keyboard.press('Enter')
  await expect(menu(page)).toBeFocused()
  await page.keyboard.press('Tab')
  await expect(button(page,'Ouvir')).toBeFocused()
  await page.keyboard.press('Tab')
  await expect(button(page,'Resposta bruta')).toBeFocused()
  expect((await button(page,'Resposta bruta').boundingBox())?.height).toBeGreaterThanOrEqual(44)
  await shot(page,'09-actions-mobile-pt')
  await page.keyboard.press('Enter')
  const raw=page.getByRole('dialog',{name:'Resposta bruta'})
  expect(await raw.locator('pre').textContent()).toBe(exact)
  await raw.getByRole('button',{name:'Fechar'}).click()
  await expect(menu(page)).toBeFocused()
  await input(page).fill('O sino toca.\nUma nota permanece.\nOutra linha para revisão.')
  await shot(page,'10-composer-mobile-pt')
  expect(f.story.view(f.omp).history.at(-1)?.text).toBe(exact)
  expect(f.calls).toHaveLength(1)
  expect(f.outside).toEqual([])
})

const studio=(page:Page)=>page.locator('dialog.inkStudio')
const control=(page:Page,name:string)=>studio(page).getByRole('button',{name,exact:true})
const preferencePath='/api/workspace/preferences'
const persisted=(page:Page)=>page.evaluate(()=>JSON.parse(localStorage.getItem('tavern.workspace.v1')!))
async function openStudio(page:Page,pt=false){
  await expect(page.locator('.shell')).toBeVisible()
  await openWorkspaceNavigation(page)
  await page.getByRole('link',{name:pt?'Configurações':'Settings',exact:true}).click()
  await button(page,pt?'Aparência':'Appearance').click()
  await button(page,pt?'Estúdio de aparência':'Appearance Studio').press('Enter')
  await expect(studio(page).locator('select').first()).toBeFocused()
}
async function studioShot(page:Page,name:string){
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth&&!location.hash.includes('pair='))).toBe(true)
  expect(await page.locator('.inkLayout,.inkScroll,.inkContent,.sampleScroll,.inkFooter,.settings,.feed').evaluateAll(nodes=>
    nodes.every(node=>node.scrollWidth<=node.clientWidth+1))).toBe(true)
  await page.screenshot({path:'test-results/obs-009/'+name+'.png',animations:'disabled'})
}
async function applyTheme(page:Page,name:string){
  await control(page,name).click()
  await control(page,'Apply profile').click()
  await expect(studio(page)).toContainText('Profile applied.')
}
/** Everything the page saves, except the unsent text of the message field. */
function observeWrites(page:Page){
  const writes:string[]=[]
  page.on('request',request=>{
    const path=new URL(request.url()).pathname
    if(request.method()!=='GET'&&path!=='/api/drafts')writes.push(path)
  })
  return writes
}
test('appearance studio protects built-ins, saves separate profiles and exchanges only validated visuals',async({page,f})=>{
  await choose(page,'Lantern Dispatch')
  const writes=observeWrites(page)
  const before=await persisted(page)
  await openStudio(page)
  await expect(control(page,'Delete profile')).toHaveCount(0)
  await studioShot(page,'01-classic-desktop-en')
  await control(page,'New profile').click()
  const name=studio(page).getByLabel('Profile name')
  await expect(name).toBeFocused()
  await name.fill('Unsaved')
  await control(page,'Cancel').click()
  await control(page,'Midnight').click()
  await control(page,'Duplicate').click()
  await name.fill('Harbor ink')
  const hex=studio(page).getByLabel('Dialogue',{exact:true})
  await hex.fill('#invalid')
  await expect(control(page,'Save profile')).toBeDisabled()
  await hex.fill('#090F1D')
  await expect(studio(page).getByRole('alert')).toContainText('Low contrast')
  await studioShot(page,'02-contrast-desktop-en')
  await hex.fill('#FFD072')
  await expect(studio(page).locator('.narrativeDialogue').first()).toHaveCSS('color','rgb(255, 208, 114)')
  await studioShot(page,'03-colors-desktop-en')
  expect(writes).toEqual([])
  await control(page,'Save profile').click()
  await expect(studio(page)).toContainText('Saved. Apply')
  const saved=await persisted(page)
  expect(saved.appearance.active).toBe('classic')
  expect(saved.appearance.profiles[0].palette.dialogue).toBe('#FFD072')
  await control(page,'Apply profile').click()
  await expect(studio(page)).toContainText('Profile applied.')
  const id=saved.appearance.profiles[0].id
  expect((await persisted(page)).appearance.active).toBe(id)
  await control(page,'Edit or rename').click()
  await name.fill('Port ink')
  await hex.fill('#FFFFFF')
  await control(page,'Reset draft to Classic').click()
  await expect(hex).toHaveValue('#f4dfc9')
  await hex.fill('#B7EEFF')
  await control(page,'Save profile').click()
  await expect(studio(page)).toContainText('Saved. Apply')
  expect((await persisted(page)).appearance.applied.dialogue).toBe('#FFD072')
  const download=page.waitForEvent('download')
  await control(page,'Export JSON').click()
  const stream=await (await download).createReadStream()
  const buffer=Buffer.from(await stream.toArray().then(chunks=>Buffer.concat(chunks)))
  const exported=JSON.parse(buffer.toString())
  expect(Object.keys(exported).sort()).toEqual(['name','palette','reading','version'])
  expect(exported.name).toBe('Port ink')
  await studioShot(page,'04-export-desktop-en')
  const imported=(buffer:Buffer)=>studio(page).locator('input[type=file]').setInputFiles({name:'sample.json',mimeType:'application/json',buffer})
  for(const data of [Buffer.from('{"__proto__":{}}'),Buffer.alloc(4097),Buffer.from(JSON.stringify({...exported,id:'classic'}))]){
    await imported(data)
    await expect(studio(page).getByRole('alert')).toContainText('Invalid appearance file')
  }
  await imported(buffer)
  await expect(control(page,'Confirm import')).toBeDisabled()
  await expect(studio(page)).toContainText('Name in use')
  await name.fill('Imported ink')
  await studioShot(page,'05-import-desktop-en')
  expect(writes).toHaveLength(3)
  await control(page,'Confirm import').click()
  await expect(studio(page)).toContainText('Saved. Apply')
  const importedId=(await persisted(page)).appearance.profiles[1].id
  expect(importedId).not.toBe(id)
  await page.reload()
  await openStudio(page)
  await expect(studio(page).getByLabel('Appearance profile')).toHaveValue(id)
  page.once('dialog',dialog=>dialog.dismiss())
  await control(page,'Delete profile').click()
  expect(writes).toHaveLength(4)
  page.once('dialog',dialog=>dialog.accept())
  await control(page,'Delete profile').click()
  await expect(studio(page)).toContainText('Profile deleted')
  const {appearance,...after}=await persisted(page)
  expect(appearance.active).toBe('classic')
  expect(appearance.profiles.map((p:{id:string})=>p.id)).toEqual([importedId])
  expect(after).toEqual(before)
  expect(writes).toEqual(Array(5).fill(preferencePath))
  expect(f.outside).toEqual([])
  expect(f.calls).toEqual([])
})

test('appearance studio retains failed drafts and reconciles delayed, lost and stale acknowledgements',async({page,f})=>{
  await openStudio(page)
  const writes=observeWrites(page)
  await control(page,'Duplicate').click()
  const dialog=studio(page)
  const name=dialog.getByLabel('Profile name')
  await name.fill('Copper ink')
  const save=control(page,'Save profile')
  let mode='fail'
  const hold=gate()
  await page.route('**'+preferencePath,async route=>{
    if(route.request().method()!=='POST')return route.continue()
    if(mode==='fail')return route.abort()
    if(mode==='lost'){
      await route.fetch()
      return route.abort()
    }
    if(mode==='stale')return route.fulfill({json:{}})
    await hold.promise
    return route.continue()
  })
  await save.click()
  await expect(dialog.getByRole('alert')).toContainText('Save unconfirmed')
  await expect(name).toHaveValue('Copper ink')
  await studioShot(page,'06-failure-desktop-en')
  mode='lost'
  await save.click()
  await expect(dialog.getByRole('alert')).toContainText('Save unconfirmed')
  expect((await persisted(page)).appearance).toBeUndefined()
  await save.click()
  await expect(dialog).toContainText('Saved. Apply')
  expect(writes).toEqual([preferencePath,preferencePath])
  mode='stale'
  await control(page,'Apply profile').click()
  await expect(dialog.getByRole('alert')).toContainText('Save unconfirmed')
  expect((await persisted(page)).appearance.active).toBe('classic')
  mode='delay'
  await control(page,'Apply profile').click()
  await expect(control(page,'Apply profile')).toBeDisabled()
  await page.keyboard.press('Escape')
  await expect(dialog).toBeVisible()
  expect((await persisted(page)).appearance.active).toBe('classic')
  hold.resolve()
  await expect(dialog).toContainText('Profile applied.')
  await page.keyboard.press('Escape')
  await expect(button(page,'Appearance Studio')).toBeFocused()
  await page.reload()
  await openStudio(page)
  await expect(dialog.locator('.inkTitle')).toContainText('Copper ink')
  expect(writes).toEqual(Array(4).fill(preferencePath))
  expect(f.outside).toEqual([])
  expect(f.calls).toEqual([])
})

test('appearance studio applies light and dark themes across chat, OMP and search in both layouts',async({page,f})=>{
  await choose(page,'After the Bell')
  const prose='Mira waits. “Cross now,” she says. «Rápido!»'
  const exact=[opening.replace('Twilight','"Twilight"'),prose,fullNexus,closing].join('\n\n')
  f.replies.push({first:exact})
  await input(page).fill('Which boat?')
  await button(page,'Send').click()
  await settled(page)
  const row=latest(page)
  await expect(row.locator('.narrativeDialogue')).toHaveText(['“Cross now,”','«Rápido!»'])
  const writes=observeWrites(page)
  await input(page).fill('Unsent question')
  await position(page,120)
  await openStudio(page)
  await applyTheme(page,'Midnight')
  await studioShot(page,'07-midnight-desktop-en')
  await applyTheme(page,'Arcane')
  await studioShot(page,'08-arcane-desktop-en')
  await applyTheme(page,'Parchment')
  await studioShot(page,'09-parchment-desktop-en')
  await page.keyboard.press('Escape')
  await button(page,'Tavern').click()
  await expect(input(page)).toHaveValue('Unsent question')
  await expect.poll(()=>feed(page).evaluate(el=>el.scrollTop)).toBe(120)
  await expect(feed(page)).toHaveCSS('background-color','rgb(247, 239, 220)')
  await expect(row.locator('.narrativeDialogue').first()).toHaveCSS('color','rgb(141, 50, 23)')
  await expect(row.locator('.ompWorld').first()).toContainText('"Twilight"')
  await expect(row.locator('.ompWorld .narrativeDialogue,.ompNexus .narrativeDialogue')).toHaveCount(0)
  await expect(row.locator('.ompWorld .ompFields dd').first()).toHaveCSS('color','rgb(48, 39, 30)')
  await row.locator('.narrativeText').scrollIntoViewIfNeeded()
  await studioShot(page,'10-omp-desktop-en')
  await button(page,'Search library').click()
  await expect(page.locator('.finderStatus')).toHaveText(/^Results · \d+/)
  await studioShot(page,'11-search-desktop-en')
  await page.keyboard.press('Escape')
  await page.setViewportSize({width:390,height:844})
  await openStudio(page)
  await studioShot(page,'12-parchment-mobile-en')
  await page.keyboard.press('Escape')
  await openSettingsPart(page,'Language')
  await page.getByLabel('Interface language',{exact:true}).selectOption('pt-BR')
  await openSettingsPart(page,'Aparência')
  await button(page,'Estúdio de aparência').click()
  await control(page,'Duplicar').click()
  await studio(page).getByLabel('Nome do perfil').fill('Farol')
  await studio(page).getByLabel('Diálogo',{exact:true}).fill('#6526A1')
  await studioShot(page,'13-colors-mobile-pt')
  await page.setViewportSize({width:1440,height:900})
  await studio(page).getByText('Avançado · Interface').click()
  await studioShot(page,'14-advanced-desktop-pt')
  await control(page,'Cancelar').click()
  await page.keyboard.press('Escape')
  await button(page,'Taverna').click()
  await page.setViewportSize({width:390,height:844})
  await row.locator('.narrativeText').evaluate(el=>el.scrollIntoView({block:'center'}))
  await studioShot(page,'15-omp-mobile-pt')
  expect(writes).toEqual(Array(4).fill(preferencePath))
  expect(f.calls).toHaveLength(1)
  expect(f.outside).toEqual([])
})

test('appearance studio custom dialogue styles preserve raw copy, partial Continue and swipe isolation',async({page,f})=>{
  await choose(page,'Lantern Dispatch')
  await openStudio(page)
  await control(page,'Duplicate').click()
  for(const [label,value] of [['Dialogue','#59EAAA'],['Narration','#C1CAFF'],['Player text','#F7C890'],
    ['Italic','#EF90F2'],['Bold','#FFFFFF'],['Speaker','#79D6FE']] as const)
    await studio(page).getByLabel(label,{exact:true}).fill(value)
  await control(page,'Save profile').click()
  await expect(studio(page)).toContainText('Saved. Apply')
  await control(page,'Apply profile').click()
  await expect(studio(page)).toContainText('Profile applied.')
  await page.keyboard.press('Escape')
  await button(page,'Tavern').click()
  const hold=gate()
  const first='Mira lifts the **bell**. "Stay here," she says. “Listen'
  const last=' closely.” *The fog settles.*'
  f.replies.push({first,last,hold:hold.promise})
  await input(page).fill('Can I cross?')
  await button(page,'Send').click()
  await expect(page.locator('.writing')).toContainText('“Listen')
  await expect(page.locator('.writing .narrativeDialogue')).toHaveCount(0)
  hold.resolve()
  await settled(page)
  const row=latest(page)
  const spoken=row.locator('.narrativeDialogue')
  await expect(spoken).toHaveText(['"Stay here,"','“Listen closely.”'])
  await expect(spoken.first()).toHaveCSS('color','rgb(89, 234, 170)')
  await expect(row.locator('.narrativeText p')).toHaveCSS('color','rgb(193, 202, 255)')
  await expect(row.locator('em')).toHaveCSS('color','rgb(239, 144, 242)')
  await expect(row.locator('strong')).toHaveCSS('color','rgb(255, 255, 255)')
  await expect(row.locator('.messageHeader h3')).toHaveCSS('color','rgb(121, 214, 254)')
  await expect(messages(page).first().locator('.narrativeText')).toHaveCSS('color','rgb(247, 200, 144)')
  await row.getByRole('button',{name:'Copy response'}).click()
  expect(await page.evaluate(()=>Reflect.get(window,'fixtureClipboard'))).toEqual([first+last])
  await studioShot(page,'16-dialogue-desktop-en')
  const more=gate()
  f.replies.push({first:' «Wait',last:'!»',hold:more.promise})
  await button(page,'Continue').click()
  await expect(row.locator('.continuation')).toContainText('«Wait')
  await expect(spoken).toHaveCount(2)
  more.resolve()
  await settled(page)
  await expect(spoken).toHaveText(['"Stay here,"','“Listen closely.”','«Wait!»'])
  expect(f.story.view(f.branch).history.at(-1)?.text).toBe(first+last+' «Wait!»')
  f.replies.push({first:'The boat leaves. “Goodbye!”'})
  await button(page,'Regenerate').click()
  await settled(page)
  await expect(spoken).toHaveText(['“Goodbye!”'])
  await button(page,'Previous reply').click()
  await expect(spoken).toHaveCount(3)
  await button(page,'Next reply').click()
  await expect(spoken).toHaveText(['“Goodbye!”'])
  expect(f.calls).toHaveLength(3)
  expect(f.outside).toEqual([])
})

test('appearance studio serializes preferences and refuses to overwrite a changed remote snapshot',async({page,f})=>{
  await openStudio(page)
  await page.keyboard.press('Escape')
  const writes=observeWrites(page)
  const hold=gate()
  let delay=true
  await page.route('**'+preferencePath,async route=>{
    if(delay&&route.request().method()==='POST'){
      delay=false
      await hold.promise
    }
    return route.continue()
  })
  const started=page.waitForRequest(r=>r.url().endsWith(preferencePath)&&r.method()==='POST')
  await button(page,'Reset appearance').click()
  await started
  await page.getByLabel('Narrative font size',{exact:true}).selectOption('large')
  await page.getByLabel('Expand Nexus by default').check()
  await button(page,'Appearance Studio').click()
  await control(page,'New profile').click()
  await studio(page).getByLabel('Profile name').fill('Watch')
  await control(page,'Save profile').click()
  expect(writes).toEqual([preferencePath])
  hold.resolve()
  await expect(studio(page)).toContainText('Saved. Apply')
  expect(writes).toEqual(Array(4).fill(preferencePath))
  await page.reload()
  await openStudio(page)
  const current=await persisted(page)
  expect(current.narrativeSize).toBe('large')
  expect(current.ompNexusOpen).toBe(true)
  expect(current.appearance.profiles[0].reading.narrativeSize).toBe('large')
  await control(page,'Duplicate').click()
  await page.route('**'+preferencePath,route=>route.fulfill({json:{...current,autoRepairNexus:true}}),{times:1})
  await control(page,'Save profile').click()
  await expect(studio(page).getByRole('alert')).toContainText('Save unconfirmed')
  await expect(studio(page).getByLabel('Profile name')).toHaveValue('Obsidian Classic copy')
  expect(writes).toHaveLength(4)
  expect(await persisted(page)).toEqual(current)
  expect(f.calls).toEqual([])
  expect(f.outside).toEqual([])
})

async function writingShot(page:Page,name:string){
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth&&!location.hash.includes('pair='))).toBe(true)
  expect(await page.locator('.writingModal,.writingBody,.writingLine,.composer,.composerRow').evaluateAll(nodes=>
    nodes.every(node=>node.scrollWidth<=node.clientWidth+1))).toBe(true)
  await page.screenshot({path:'test-results/obs-010.1/'+name+'.png',animations:'disabled'})
}
const assistant=(page:Page)=>button(page,'Writing Assistant')
const spelling=(page:Page)=>page.locator('dialog.writingModal')
const checkWords=(page:Page)=>button(page,'Check spelling').click()

test('local spelling checks only on demand, keeps IME and scroll, previews, applies and undoes without requests to the API',async({page,f,context})=>{
  seed(f.story,f.long)
  await choose(page,'Copper Log')
  const writes=observeWrites(page)
  const assets:string[]=[]
  context.on('request',request=>{
    const url=new URL(request.url())
    if(url.pathname.startsWith('/spelling/'))assets.push(url.pathname+url.search)
  })
  const draft='🙂 **The knigt** held a lantren.\n{{lantren}}'
  const composer=input(page)
  await composer.fill(draft)
  await composer.dispatchEvent('compositionstart',{data:'あ'})
  await expect(assistant(page)).toBeDisabled()
  await composer.dispatchEvent('compositionend',{data:'あ'})
  await composer.evaluate(el=>(el as HTMLTextAreaElement).setSelectionRange(4,7))
  const top=await position(page,180)
  await assistant(page).press('Enter')
  const modal=spelling(page)
  await expect(modal.getByLabel('Spelling language')).toHaveValue('en-US')
  expect(assets).toEqual([])
  await button(page,'Check spelling').press('Enter')
  await expect(modal.locator('.writingIssue')).toHaveCount(2)
  expect(assets.sort()).toEqual(['/spelling/en-US.aff','/spelling/en-US.dic'])
  const choice=modal.getByLabel('Suggestion for knigt')
  expect(await choice.locator('option').count()).toBeGreaterThan(1)
  await choice.selectOption({index:1})
  await button(page,'Accept').first().click()
  await expect(modal.locator('pre').last()).toContainText(await choice.inputValue())
  await button(page,'Reject').first().click()
  await button(page,'Accept all pending').click()
  await expect(modal.locator('pre').last()).toHaveText(draft.replace('lantren','lantern'))
  await button(page,'Reset choices').click()
  await button(page,'Accept all pending').click()
  await writingShot(page,'01-review-desktop-en')
  await button(page,'Apply to draft').click()
  await expect(composer).toHaveValue(draft.replace('knigt','knight').replace('lantren','lantern'))
  await expect(composer).toBeFocused()
  await expect.poll(()=>feed(page).evaluate(el=>el.scrollTop)).toBe(top)
  await button(page,'Undo spelling').click()
  await expect(composer).toHaveValue(draft)
  expect(await composer.evaluate(el=>(el as HTMLTextAreaElement).selectionStart)).toBe(4)
  await page.setViewportSize({width:390,height:844})
  await assistant(page).click()
  await checkWords(page)
  await button(page,'Ignore once').first().click()
  await expect(modal.locator('.writingIssue')).toHaveCount(1)
  await writingShot(page,'02-ignore-mobile-en')
  await page.keyboard.press('Escape')
  await expect(composer).toHaveValue(draft)
  await expect(composer).toBeFocused()
  expect(writes).toEqual([])
  expect(f.calls).toEqual([])
  expect(f.outside).toEqual([])
})

test('local spelling uses VERO on Parchment in Portuguese with mobile review and clears undo on new input',async({page,f})=>{
  await choose(page,'Lantern Dispatch')
  await openStudio(page)
  await applyTheme(page,'Parchment')
  await page.keyboard.press('Escape')
  await openSettingsPart(page,'Language')
  await page.getByLabel('Interface language',{exact:true}).selectOption('pt-BR')
  await button(page,'Taverna').click()
  const draft='O viajnte ouviu o coracao da floresta.'
  await input(page).fill(draft)
  await button(page,'Assistente de escrita').click()
  const modal=spelling(page)
  await expect(modal.getByLabel('Idioma da verificação')).toHaveValue('pt-BR')
  await button(page,'Verificar ortografia').click()
  await expect(modal.locator('.writingIssue')).toHaveCount(2)
  await button(page,'Aceitar todas as pendentes').click()
  const after='O viajante ouviu o coração da floresta.'
  await expect(modal.locator('pre').last()).toHaveText(after)
  await writingShot(page,'03-review-desktop-pt')
  await page.setViewportSize({width:390,height:844})
  await writingShot(page,'04-review-mobile-pt')
  await button(page,'Aplicar ao rascunho').click()
  await expect(input(page)).toHaveValue(after)
  await expect(button(page,'Desfazer correção')).toBeVisible()
  await writingShot(page,'05-undo-mobile-pt')
  await input(page).fill('Novo texto')
  await input(page).fill(after)
  await expect(button(page,'Desfazer correção')).toHaveCount(0)
  expect(f.calls).toEqual([])
  expect(f.outside).toEqual([])
})

test('local spelling scopes protected names by locale and tab and invalidates undo across branches',async({page,f})=>{
  await choose(page,'Lantern Dispatch')
  const writes=observeWrites(page)
  const draft='Aeltharyn held a lantren.'
  await input(page).fill(draft)
  await assistant(page).click()
  await checkWords(page)
  const modal=spelling(page)
  await modal.getByRole('group',{name:/Aeltharyn/}).getByText('Protect word').click()
  await checkWords(page)
  await expect(modal.locator('.writingIssue')).toHaveCount(1)
  await modal.getByLabel('Spelling language').selectOption('en-GB')
  await expect(modal.locator('.writingIssue')).toHaveCount(0)
  await checkWords(page)
  await expect(modal.locator('.writingIssue')).toHaveCount(2)
  await modal.getByLabel('Spelling language').selectOption('en-US')
  await modal.locator('summary').click()
  await button(page,'Remove Aeltharyn').click()
  await modal.getByLabel('Protect a word').fill('two words')
  await expect(modal.getByRole('button',{name:'Add',exact:true})).toBeDisabled()
  await modal.getByLabel('Protect a word').fill('Aeltharyn')
  await modal.getByRole('button',{name:'Add',exact:true}).click()
  await checkWords(page)
  await button(page,'Accept all pending').click()
  await button(page,'Apply to draft').click()
  await expect(button(page,'Undo spelling')).toBeVisible()
  expect(writes).toEqual([])
  expect(await page.evaluate(()=>JSON.stringify([localStorage,sessionStorage]))).not.toContain('Aeltharyn')
  await choose(page,'Copper Log')
  await input(page).fill(draft.replace('lantren','lantern'))
  await expect(button(page,'Undo spelling')).toHaveCount(0)
  await page.reload()
  await expect(input(page)).toHaveValue(draft.replace('lantren','lantern'))
  await input(page).fill(draft)
  await assistant(page).click()
  await expect(modal.locator('summary')).toContainText('0/100')
  expect(f.calls).toEqual([])
  expect(f.outside).toEqual([])
})

test('local spelling disposes stale workers on stop, close and navigation and reports missing assets without retry',async({page,f,context})=>{
  await choose(page,'Lantern Dispatch')
  const writes=observeWrites(page)
  const composer=input(page)
  const draft='The lantren.'
  await composer.fill(draft)
  const held=gate()
  let count=0
  await context.route('**/spelling/en-US.dic',async route=>{
    const call=++count
    if(call===1)return route.fulfill({status:503,body:'offline'})
    await held.promise
    await route.continue().catch(()=>{})
  })
  const modal=spelling(page)
  try{
    await assistant(page).click()
    await checkWords(page)
    await expect(modal.getByRole('alert')).toContainText('Local check failed')
    await writingShot(page,'06-unavailable-desktop-en')
    expect(count).toBe(1)
    await checkWords(page)
    await expect.poll(()=>count).toBe(2)
    await button(page,'Stop check').click()
    await expect(modal.locator('.writingIssue')).toHaveCount(0)
    await checkWords(page)
    await expect.poll(()=>count).toBe(3)
    await button(page,'Cancel').click()
    await expect(composer).toHaveValue(draft)
    await assistant(page).click()
    await checkWords(page)
    await expect.poll(()=>count).toBe(4)
    await page.evaluate(()=>{location.hash='home'})
    await expect(modal).toHaveCount(0)
  }finally{held.resolve()}
  await button(page,'Tavern').click()
  await expect(composer).toHaveValue(draft)
  await assistant(page).click()
  await modal.getByLabel('Spelling language').selectOption('en-GB')
  await checkWords(page)
  await expect(modal.locator('.writingIssue')).toHaveCount(1)
  await expect(modal.getByRole('alert')).toHaveCount(0)
  expect(count).toBe(4)
  expect(writes).toEqual([])
  expect(f.calls).toEqual([])
  expect(f.outside).toEqual([])
})

test('local spelling enforces the real deadline and the composer limit and discards results after draft changes',async({page,f,context})=>{
  await choose(page,'Lantern Dispatch')
  const writes=observeWrites(page)
  const modal=spelling(page)
  const composer=input(page)
  const held=gate()
  let loads=0
  await context.route('**/spelling/en-US.dic',async route=>{
    if(++loads===1)await held.promise
    await route.continue().catch(()=>{})
  })
  const draft='knigt '+('the '.repeat(1998))+'  '
  expect(draft.length).toBe(8000)
  await composer.fill(draft)
  await assistant(page).click()
  const closed=page.waitForEvent('worker',{timeout:8000}).then(worker=>worker.waitForEvent('close',{timeout:15000}))
  try{
    await checkWords(page)
    await expect(modal.getByRole('alert')).toContainText('timed out',{timeout:15000})
    await closed
    expect(loads).toBe(1)
  }finally{held.resolve()}
  await checkWords(page)
  await button(page,'Accept all pending').click()
  await expect(modal.getByRole('alert')).toContainText('8,000')
  await expect(button(page,'Apply to draft')).toBeDisabled()
  await button(page,'Cancel').click()
  expect(await composer.inputValue()).toBe(draft)
  await composer.fill('lantren')
  await assistant(page).click()
  await checkWords(page)
  // Simulate a controlled input update from outside the modal.
  await composer.evaluate(el=>{
    Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype,'value')!.set!.call(el,'newer draft')
    el.dispatchEvent(new InputEvent('input',{bubbles:true}))
  })
  await expect(modal).toHaveCount(0)
  await expect(composer).toHaveValue('newer draft')
  await expect(button(page,'Undo spelling')).toHaveCount(0)
  expect(writes).toEqual([])
  expect(f.calls).toEqual([])
  expect(f.outside).toEqual([])
})

async function panelSettings(page:Page,pt=false){
  await button(page,pt?'Detalhes da sessão':'Session details').click()
  const settings=page.locator('.chatPanels')
  if(!await settings.locator('summary').evaluate(el=>el.parentElement!.hasAttribute('open')))
    await settings.locator('summary').click()
  return settings.getByRole('checkbox')
}
const closePanels=(page:Page,pt=false)=>button(page,pt?'Fechar detalhes da sessão':'Close session details').click()

test('chat panels follow only the accepted revision through streaming, stop, swipe, edit and branch changes',async({page,f})=>{
  await choose(page,'Lantern Dispatch')
  const panel=page.locator('.feed .island')
  const checks=await panelSettings(page)
  await expect(checks.first()).not.toBeChecked()
  await checks.first().check()
  await checks.nth(1).check()
  await closePanels(page)
  const hold=gate()
  const first='<div>First signal</div>'
  f.replies.push({first,hold:hold.promise})
  await input(page).fill('Look')
  await button(page,'Send').click()
  await expect(page.locator('.writing')).toContainText(first)
  await expect(panel).toHaveCount(0)
  hold.resolve()
  await expect(panel.locator('div')).toHaveText('First signal')
  expect(f.story.view(f.branch).history.at(-1)?.text).toBe(first)
  f.replies.push({first:'<div>Discard</div>',hold:gate().promise})
  await button(page,'Regenerate').click()
  await expect(page.locator('.writing')).toContainText('Discard')
  await expect(panel).toHaveCount(0)
  await button(page,'Stop').click()
  await expect(latest(page)).toContainText('<div>Discard</div>')
  // A reply cut in the middle is text, never a panel.
  await expect(panel).toHaveCount(0)
  await button(page,'Previous reply').click()
  await expect(panel.locator('div')).toHaveText('First signal')
  f.replies.push({first:'<div>Second signal</div>'})
  await button(page,'Regenerate').click()
  await expect(panel.locator('div')).toHaveText('Second signal')
  await button(page,'Previous reply').click()
  await expect(latest(page)).toContainText('<div>Discard</div>')
  await button(page,'Previous reply').click()
  await expect(panel.locator('div')).toHaveText('First signal')
  await button(page,'Next reply').click()
  await button(page,'Next reply').click()
  await expect(panel.locator('div')).toHaveText('Second signal')
  await menu(page).click()
  await button(page,'Branch here').click()
  await expect.poll(()=>page.evaluate(()=>localStorage.getItem('branch'))).not.toBe(f.branch)
  await expect(panel).toHaveCount(0)
  await panelSettings(page)
  await expect(checks.first()).not.toBeChecked()
  await checks.first().check()
  await checks.nth(1).check()
  await closePanels(page)
  await expect(panel).toHaveCount(1)
  await menu(page).click()
  await button(page,'Edit').last().click()
  await expect(panel).toHaveCount(0)
  await page.getByRole('dialog').getByRole('textbox').fill('<div>Edited</div>')
  await button(page,'Save edit').click()
  await expect(latest(page)).toContainText('<div>Edited</div>')
  await expect(panel).toHaveCount(0)
  expect(f.outside).toEqual([])
})

for(const pt of [false,true])for(const mobile of [false,true])test('chat panel consent and fallback '+(pt?'pt-BR':'en')+(mobile?' mobile':' desktop'),async({page,f})=>{
  if(mobile)await page.setViewportSize({width:390,height:844})
  await choose(page,'Lantern Dispatch')
  if(pt){
    await openWorkspaceNavigation(page)
    await page.getByRole('combobox',{name:'Language',exact:true}).selectOption('pt-BR')
    await page.keyboard.press('Escape')
  }
  const source=(pt?'A névoa se dissipa.':'The fog lifts.')+'\n\n<div style="background:#163344;color:#a9efdb;padding:16px;border-radius:10px"><strong>'+
    (pt?'Porto Norte':'North Harbor')+'</strong><p>'+(pt?'Maré alta · 21h':'High tide · 9 PM')+'</p></div>'
  f.replies.push({first:source})
  await input(page).fill(pt?'Verificar a maré':'Check the tide')
  await button(page,pt?'Enviar':'Send').click()
  await expect(latest(page)).toContainText('<div style=')
  const island=page.locator('.feed .island')
  await expect(island).toHaveCount(0)
  if(process.env.CHAT_PANEL_MANUAL==='1')await page.pause()
  const checks=await panelSettings(page,pt)
  await checks.first().check()
  await expect(checks.nth(1)).not.toBeChecked()
  await checks.nth(1).check()
  await expect(checks.nth(2)).not.toBeChecked()
  await closePanels(page,pt)
  await expect(island).toHaveCount(0)
  await panelSettings(page,pt)
  await checks.nth(2).check()
  await closePanels(page,pt)
  await expect(island.locator('div')).toHaveCSS('background-color','rgb(22, 51, 68)')
  await expect(island).toBeInViewport()
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true)
  const name=(mobile?'mobile':'desktop')+'-'+(pt?'pt-BR':'en')
  await page.screenshot({path:'test-results/obs-014.3c/'+name+'.png',animations:'disabled'})
  await panelSettings(page,pt)
  await checks.nth(2).uncheck()
  await expect(island).toHaveCount(0)
  await checks.nth(2).check()
  await expect(island).toHaveCount(1)
  await checks.nth(1).uncheck()
  await expect(island).toHaveCount(0)
  await checks.nth(1).check()
  await checks.nth(2).check()
  await expect(island).toHaveCount(1)
  await checks.first().uncheck()
  await expect(island).toHaveCount(0)
  expect(f.story.view(f.branch).history.at(-1)?.text).toBe(source)
  expect(f.outside).toEqual([])
})

test('panels appear even when their worker is slow to start',async({page,f})=>{
  let loads=0
  await page.route(/\/assets\/worker-[^/]*\.js$/,async route=>{
    loads++
    await new Promise(done=>setTimeout(done,600))
    await route.continue()
  })
  await choose(page,'Lantern Dispatch')
  f.replies.push({first:'<div style="color:#a9efdb">North Harbor</div>'})
  await input(page).fill('Look')
  await button(page,'Send').click()
  await expect(latest(page)).toContainText('<div style=')
  const checks=await panelSettings(page),island=page.locator('.feed .island')
  await checks.first().check()
  await checks.nth(1).check()
  await checks.nth(2).check()
  await expect(island.locator('div')).toHaveCSS('color','rgb(169, 239, 219)')
  expect(loads).toBeGreaterThan(0)
})
test('long chat bounds mounted panels and retains composer focus while scrolling',async({page,f})=>{
  for(let i=0;i<32;i++){
    const id=f.story.execute('synthetic',{op:'begin',guard:f.story.view(f.long).guard,key:'panel-'+i,mode:'normal',text:'Look'})
    f.story.finish('synthetic',id,i===31?'<script>unsafe()</script>':'<div>Signal '+i+'</div>','stop')
    f.story.execute('synthetic',{op:'accept',attempt:id,key:'publish-panel-'+i})
  }
  await choose(page,'Copper Log')
  const checks=await panelSettings(page)
  await checks.first().check()
  await checks.nth(1).check()
  await closePanels(page)
  const islands=feed(page).locator('.island')
  await expect(islands.locator('div').filter({hasText:'Signal 30'})).toBeVisible()
  await expect(latest(page)).toContainText('<script>unsafe()</script>')
  await expect(feed(page).locator('script')).toHaveCount(0)
  await input(page).focus()
  // The top of what is drawn brings an earlier part of the chat, without moving what is read.
  // Measured right before and after each part is drawn: a panel that appears later moves what is below it.
  const older=page.getByRole('button',{name:/^Show older messages/})
  await expect(older).toHaveCount(1)
  const moves=await feed(page).evaluate(async el=>{
    const inner=el.querySelector('.inner')!,moves:number[]=[]
    let row:Element|undefined,top=0
    const before=()=>{
      const edge=el.getBoundingClientRect().top
      row=[...el.querySelectorAll('[data-message]')].find(item=>item.getBoundingClientRect().bottom>edge)
      top=row?.getBoundingClientRect().top??0
    }
    window.addEventListener('scroll',before,true)
    const drawn=new MutationObserver(()=>{moves.push(row!.isConnected?Math.abs(row!.getBoundingClientRect().top-top):NaN)})
    drawn.observe(inner,{childList:true})
    for(let turn=0;turn<40&&el.querySelector('.chatEdge');turn++){
      el.scrollTop=el.scrollTop?0:1
      await new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(done)))
    }
    window.removeEventListener('scroll',before,true);drawn.disconnect()
    return moves
  })
  expect(moves.length).toBeGreaterThan(2)
  for(const moved of moves)expect(moved).toBeLessThan(3)
  await expect(older).toHaveCount(0)
  await position(page,0)
  await expect(islands.locator('div').filter({hasText:'Signal 0'})).toBeVisible()
  expect(await islands.count()).toBeLessThanOrEqual(12)
  await expect(islands.locator('div').filter({hasText:'Signal 30'})).toHaveCount(0)
  await expect(input(page)).toBeFocused()
  await choose(page,'Lantern Dispatch')
  await expect((await panelSettings(page)).first()).not.toBeChecked()
})


test('authorized panels defer to attested OMP',async({page,f})=>{
  await choose(page,'After the Bell')
  const checks=await panelSettings(page)
  await checks.first().check()
  await checks.nth(1).check()
  await closePanels(page)
  f.replies.push({first:[opening,'<div>Signal</div>',fullNexus,closing].join('\n\n')})
  await input(page).fill('Look')
  await button(page,'Send').click()
  await expect(latest(page).locator('.ompResponse')).toBeVisible()
  await expect(feed(page).locator('.island')).toHaveCount(0)
})

test('chat keeps text after worker failure and withdraws on another tab’s branch update',async({page,f})=>{
  await choose(page,'Lantern Dispatch')
  const source='<div>New signal</div>'
  f.replies.push({first:source})
  await input(page).fill('Look')
  await button(page,'Send').click()
  await expect(latest(page)).toContainText(source)
  const checks=await panelSettings(page)
  await checks.first().check()
  const island=feed(page).locator('.island')
  const started=gate(),release=gate(),failed=gate()
  await page.route('**/assets/worker-*.js',async route=>{
    if(!failedOnce){
      failedOnce=true
      await route.abort()
      failed.resolve()
      return
    }
    started.resolve()
    await release.promise
    await route.abort()
  })
  let failedOnce=false
  await checks.nth(1).check()
  await failed.promise
  await expect(latest(page)).toContainText(source)
  await checks.nth(1).uncheck()
  await checks.nth(1).check()
  await started.promise
  await checks.nth(1).uncheck()
  release.resolve()
  await page.unrouteAll({behavior:'wait'})
  await expect(island).toHaveCount(0)
  await expect(latest(page)).toContainText(source)
  await checks.nth(1).check()
  await expect(island.locator('div')).toHaveText('New signal')
  await page.evaluate(branch=>{
    const bus=new BroadcastChannel('local-regex-display')
    bus.postMessage({branch})
    bus.close()
  },f.branch)
  await expect(island).toHaveCount(0)
  await expect(checks.first()).toBeDisabled()
  await expect(latest(page)).toContainText(source)
})

test('each conversation keeps its own unsent draft',async({page,f})=>{
  void f
  await choose(page,'Lantern Dispatch')
  const draft='Half a thought about the tide.'
  await input(page).fill(draft)
  // Reopening the conversation already on screen keeps the draft and asks nothing.
  let asked=0
  const count=()=>{asked++}
  page.on('dialog',count)
  await openWorkspaceNavigation(page)
  await button(page,'Lantern Dispatch').click()
  await expect(page.locator('header h1')).toHaveText('Lantern Dispatch')
  await expect(input(page)).toHaveValue(draft)
  expect(asked).toBe(0)
  page.off('dialog',count)
  // Another conversation has its own text, and asks nothing either.
  page.on('dialog',count)
  await choose(page,'Copper Log')
  await expect(input(page)).toHaveValue('')
  await input(page).fill('Another tide.')
  await choose(page,'Lantern Dispatch')
  await expect(input(page)).toHaveValue(draft)
  await page.reload()
  await expect(input(page)).toHaveValue(draft)
  await choose(page,'Copper Log')
  await expect(input(page)).toHaveValue('Another tide.')
  // Once sent, it is gone for good.
  await input(page).press('Enter')
  await expect(messages(page).filter({hasText:'Another tide.'})).toHaveCount(1)
  await expect(input(page)).toBeEnabled()
  await page.reload()
  await expect(messages(page).filter({hasText:'Another tide.'})).toHaveCount(1)
  await expect(input(page)).toHaveValue('')
  expect(asked).toBe(0)
})
