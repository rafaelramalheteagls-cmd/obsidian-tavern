import {expect,test} from '@playwright/test'
import {mkdtempSync,rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {SqliteRepository} from '../../packages/database/src/index.ts'
import {EngineManager} from '../../apps/server/src/engine.ts'
import {openLocal} from '../../apps/server/src/http.ts'
import {restrictNetwork} from '../network.ts'
import {engineFixture} from '../fixtures/engine-reference.ts'
import {openWorkspaceNavigation} from './navigation.ts'
import {nodeRegexSandbox} from '../../apps/server/src/regex-sandbox.ts'

test.beforeAll(()=>restrictNetwork())
for(const locale of ['en','pt-BR'])for(const mobile of [false,true])test.describe(locale+' '+(mobile?'mobile':'desktop'),()=>{
  test.use({viewport:mobile?{width:390,height:844}:{width:1440,height:900},locale,isMobile:mobile,hasTouch:mobile,deviceScaleFactor:1})
  test('saves inert rules, reloads, handles conflicts and protects history',async({page,context,request})=>{
    test.setTimeout(60000)
    page.setDefaultTimeout(6000)
    const root=mkdtempSync(join(tmpdir(),'regex-persistence-'))
    const repo=new SqliteRepository(join(root,'offline.sqlite'),undefined,true)
    const host=await openLocal(repo,undefined,true,root)
    const engine=new EngineManager(repo,Date.now,nodeRegexSandbox)
    const t=(en:string,pt:string)=>locale==='en'?en:pt
    const button=(en:string,pt:string)=>page.getByRole('button',{name:t(en,pt),exact:true})
    const title=t('Harbor','Porto')
    const initial=engine.create({name:title})
    const open=button('Open preset · '+title,'Abrir preset · '+title)
    const studio=button('Regex Studio','Estúdio de regex')
    const area=page.locator('.regexStudio')
    const field=(en:string,pt:string)=>area.getByRole('textbox',{name:t(en,pt),exact:true})
    const name=field('Rule name','Nome da regra'),pattern=field('Pattern','Padrão')
    const save=button('Save rules','Salvar regras')
    const list=area.getByRole('listbox')
    const shot=async(stage:string)=>{
      await area.evaluate(el=>el.scrollIntoView({block:'start'}))
      expect(await area.evaluate(el=>el.scrollWidth<=el.clientWidth&&document.documentElement.scrollWidth<=innerWidth)).toBe(true)
      await page.screenshot({path:'test-results/obs-014.2b.1/'+stage+'-'+(mobile?'mobile':'desktop')+'-'+locale+'.png',animations:'disabled'})
    }
    const errors:string[]=[]
    page.on('pageerror',e=>errors.push(e.name))
    try{
      await context.route('**/*',route=>{
        if(new URL(route.request().url()).origin===host.origin)return route.continue()
        errors.push('external');return route.abort()
      })
      await context.routeWebSocket('**/*',ws=>ws.close())
      const unauth=await request.post(host.origin+'/api/engine/regex',{headers:{Origin:host.origin},data:{base:initial.base,rows:[],remove:[]}})
      expect(unauth.status()).toBe(401)
      await page.goto(host.link)
      await openWorkspaceNavigation(page)
      if(locale==='pt-BR')await page.getByRole('combobox',{name:'Language',exact:true}).selectOption(locale)
      await page.getByRole('link',{name:t('Obsidian Engine','Motor Obsidian'),exact:true}).click()
      expect(await page.evaluate(async base=>(await fetch('/api/engine/regex',{method:'POST',
        headers:{'Content-Type':'application/json'},body:JSON.stringify({base,rows:[],remove:[]})})).status,initial.base)).toBe(403)
      await open.click()
      const revisions=page.getByLabel(t('Selected revision','Revisão selecionada'),{exact:true})
      await expect(revisions).toHaveValue(initial.base.revision)
      await studio.click()
      await button('Add rule','Adicionar regra').click()
      const first=t('Beacon','Farol'),second=t('Tide','Maré')
      await name.fill(first)
      await button('Expand editors','Expandir editores').click()
      expect(await pattern.evaluate(el=>el.clientHeight)).toBeGreaterThan(200)
      await pattern.fill('lantern')
      await field('Replacement','Substituição').fill('<b>$1</b>')
      const flags=area.getByRole('textbox',{name:t('Flags','Opções')})
      await flags.fill('gg')
      await save.click()
      await expect(area.getByRole('alert')).toContainText(t('Cannot save','Não foi possível salvar'))
      expect(engine.read(initial.base).history).toHaveLength(1)
      await flags.fill('gu')
      await button('Duplicate rule','Duplicar regra').click()
      await expect(name).toBeFocused()
      await name.fill(second)
      await pattern.fill('wave')
      await button('Move up','Subir').click()
      await expect(list.locator('option').first()).toContainText(second)
      await expect(area).toContainText(t('Unsaved changes','Alterações não salvas'))
      await shot('draft')
      await save.click()
      await expect(area.getByRole('heading')).toContainText('2')
      await expect(name).toHaveValue(second)
      await expect(save).toBeDisabled()
      await page.reload()
      await open.click()
      await expect(revisions.locator('option')).toHaveCount(2)
      await studio.click()
      await expect(name).toHaveValue(second)
      await expect(field('Replacement','Substituição')).toHaveValue('<b>$1</b>')
      await shot('saved')
      await name.fill('Edited')
      await save.click()
      await expect(area.getByRole('heading')).toContainText('3')
      await expect(name).toHaveValue('Edited')
      const del=button('Delete rule','Excluir regra')
      page.once('dialog',d=>d.dismiss())
      await del.click()
      await expect(list.locator('option')).toHaveCount(2)
      page.once('dialog',d=>d.accept())
      await del.click()
      await expect(name).toHaveValue(first)
      await save.click()
      await expect(area.getByRole('heading')).toContainText('4')
      await expect(list.locator('option')).toHaveCount(1)
      const current=engine.read(initial.base).history[0]!
      const base={...initial.base,revision:current.id}
      const id=engine.inspectRegex(base).rules[0]!.id
      await name.fill('Draft')
      engine.saveRegex({base,rows:[{id,changes:{name:'Concurrent'}}],remove:[]})
      await save.click()
      await expect(area.getByRole('alert')).toContainText(t('Revision changed','A revisão mudou'))
      await expect(name).toHaveValue('Draft')
      await expect(save).toBeDisabled()
      page.once('dialog',d=>d.accept())
      await button('Reload latest','Recarregar versão atual').click()
      await expect(name).toHaveValue('Concurrent')
      await button('Preset Library','Biblioteca de presets').click()
      await revisions.selectOption(current.id)
      await expect(page.getByText(t('Historical','Histórica'),{exact:false}).first()).toBeVisible()
      await studio.click()
      await expect(name).toHaveValue(first)
      await expect(pattern).toBeDisabled()
      await expect(del).toBeDisabled()
      await expect(save).toHaveCount(0)
      expect(errors).toEqual([])
    }finally{
      await host.close()
      rmSync(root,{recursive:true,force:true})
    }
  })
})

test('keeps imported metadata and edits through successive unsaved duplicates',async({page,context})=>{
  const root=mkdtempSync(join(tmpdir(),'regex-lineage-'))
  const repo=new SqliteRepository(join(root,'offline.sqlite'),undefined,true)
  const host=await openLocal(repo,undefined,true,root)
  const engine=new EngineManager(repo,Date.now,nodeRegexSandbox)
  const original={id:'source',scriptName:'Imported beacon',findRegex:'plain',replaceString:'original',
    placement:[1],markdownOnly:true,promptOnly:false,substituteRegex:0,runOnEdit:false,
    future:{values:['β',false,null],nested:{text:'\r\n preserved '}}}
  const fixture=JSON.parse(engineFixture.toString())
  fixture.extensions.regex_scripts=[original]
  const {ticket}=engine.stage('owner',Buffer.from(JSON.stringify(fixture)))
  const {base}=engine.confirm('owner',{ticket,name:'Harbor'})
  const prior=repo.readPresets().presetRevisions[base.revision]
  const area=page.getByRole('region',{name:'Regex rules'})
  const field=(name:string)=>area.getByRole('textbox',{name,exact:true})
  const duplicate=area.getByRole('button',{name:'Duplicate rule'})
  const list=area.getByRole('listbox')
  const remove=area.getByRole('button',{name:'Delete rule'})
  try{
    await context.route('**/*',route=>new URL(route.request().url()).origin===host.origin?route.continue():route.abort())
    await context.routeWebSocket('**/*',ws=>ws.close())
    await page.goto(host.link)
    await openWorkspaceNavigation(page)
    await page.getByRole('link',{name:'Obsidian Engine',exact:true}).click()
    await page.getByRole('button',{name:'Open preset · Harbor',exact:true}).click()
    await page.getByRole('button',{name:'Regex Studio',exact:true}).click()
    await field('Pattern').fill('beacon')
    await duplicate.click()
    await area.getByLabel('Flags').fill('iu')
    await field('Replacement').fill('<b>$1</b>')
    await area.getByLabel('Enabled intent').selectOption('true')
    await area.getByLabel('Minimum depth').fill('0')
    await duplicate.click()
    await area.getByLabel('Run on edit').selectOption('null')
    await area.getByRole('checkbox',{name:'Assistant',exact:true}).check()
    await area.getByLabel('Maximum depth').fill('5')
    await duplicate.click()
    await field('Rule name').fill('Saved beacon')
    for(let i=0;i<3;i++){
      await list.selectOption({index:0})
      page.once('dialog',dialog=>dialog.accept())
      await remove.click()
    }
    await expect(list.getByRole('option')).toHaveCount(1)
    await area.getByRole('button',{name:'Save rules'}).click()
    await expect(area.getByRole('heading')).toContainText('Revision 2')
    const saved=repo.readPresets().presetRevisions[engine.read(base).head]!
    const [copy]=engine.inspectRegex({...base,revision:saved.id}).rules
    expect(copy).toMatchObject({name:'Saved beacon',authored:true})
    expect(copy!.id).not.toBe(original.id)
    const {runOnEdit:_,...expected}=original
    expect(saved.regexStudio?.scripts).toEqual([{...expected,id:copy!.id,scriptName:'Saved beacon',
      findRegex:'/beacon/iu',replaceString:'<b>$1</b>',disabled:false,minDepth:0,maxDepth:5,placement:[1,2]}])
    expect(saved.source).toEqual(prior?.source)
    expect(repo.readPresets().presetRevisions[base.revision]).toEqual(prior)
    await page.reload()
    await page.getByRole('button',{name:'Open preset · Harbor',exact:true}).click()
    await page.getByRole('button',{name:'Regex Studio',exact:true}).click()
    await expect(field('Rule name')).toHaveValue('Saved beacon')
    await expect(field('Replacement')).toHaveValue('<b>$1</b>')
  }finally{
    await host.close()
    rmSync(root,{recursive:true,force:true})
  }
})
