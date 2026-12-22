import {expect,test} from '@playwright/test'
import {mkdtempSync,rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {SqliteRepository} from '../../packages/database/src/index.ts'
import {EngineManager} from '../../apps/server/src/engine.ts'
import {openLocal} from '../../apps/server/src/http.ts'
import {engineFixture} from '../fixtures/engine-reference.ts'
import {restrictNetwork} from '../network.ts'
import {openWorkspaceNavigation} from './navigation.ts'
import {nodeRegexSandbox} from '../../apps/server/src/regex-sandbox.ts'

test.beforeAll(()=>restrictNetwork())
for(const locale of ['en','pt-BR'])for(const mobile of [false,true])test.describe(locale+' '+(mobile?'mobile':'desktop'),()=>{
  test.use({viewport:mobile?{width:390,height:844}:{width:1440,height:900},locale,isMobile:mobile,hasTouch:mobile,deviceScaleFactor:1})
  test('inspects immutable rules and validates temporary edits without execution',async({page,context})=>{
    page.setDefaultTimeout(5000)
    const root=mkdtempSync(join(tmpdir(),'regex-studio-'))
    const repo=new SqliteRepository(join(root,'offline.sqlite'),undefined,true)
    const host=await openLocal(repo,undefined,true,root)
    const t=(en:string,pt:string)=>locale==='en'?en:pt
    const button=(en:string,pt:string)=>page.getByRole('button',{name:t(en,pt),exact:true})
    const title=t('Harbor lights','Luzes do porto')
    const script={id:'light',scriptName:t('Beacon','Farol'),findRegex:'/lantern/giu',replaceString:'<b>⚓</b>',
      disabled:false,runOnEdit:false,placement:[2],minDepth:0,maxDepth:8,markdownOnly:true,promptOnly:false,
      substituteRegex:0,trimStrings:[],future:{v:9}}
    const fixture=JSON.parse(engineFixture.toString())
    fixture.extensions.regex_scripts=[script,{...script,id:'other',scriptName:'Echo',placement:[7]}, {id:'invalid'}]
    const errors:string[]=[]
    page.on('pageerror',e=>errors.push(e.name))
    try{
      const engine=new EngineManager(repo,Date.now,nodeRegexSandbox)
      const {ticket}=engine.stage('fixture',Buffer.from(JSON.stringify(fixture)))
      const editor=engine.confirm('fixture',{ticket,name:title})
      const before=repo.readPresets()
      expect(engine.inspectRegex(editor.base)).not.toHaveProperty('rules.0.future')
      expect(()=>engine.inspectRegex({...editor.base,preset:'wrong'})).toThrow()
      await context.route('**/*',route=>{
        if(new URL(route.request().url()).origin===host.origin)return route.continue()
        errors.push('external');return route.abort()
      })
      await context.routeWebSocket('**/*',ws=>ws.close())
      await page.goto(host.link)
      await openWorkspaceNavigation(page)
      if(locale==='pt-BR')await page.getByRole('combobox',{name:'Language',exact:true}).selectOption(locale)
      await page.getByRole('link',{name:t('Preset editor','Editor de presets'),exact:true}).click()
      await button('Regex Studio','Estúdio de regex').click()
      await button('Add rule','Adicionar regra').click()
      await expect(page.getByLabel(t('Enabled intent','Intenção de ativação'))).toHaveValue('false')
      page.once('dialog',d=>d.accept())
      await button('Preset Library','Biblioteca de presets').click()
      await button('Open preset · '+title,'Abrir preset · '+title).click()
      await expect(page.getByRole('region',{name:t('Selected preset revision','Revisão selecionada do preset')})).toBeVisible()
      await button('Regex Studio','Estúdio de regex').click()
      const area=page.locator('.regexStudio')
      const field=(en:string,pt:string)=>area.getByLabel(t(en,pt))
      const pattern=area.getByRole('textbox',{name:t('Pattern','Padrão'),exact:true}),flags=field('Flags','Opções')
      const order=field('Rule order','Ordem das regras')
      await expect(pattern).toHaveValue('lantern')
      await expect(area).toContainText('invalid-fields')
      await expect(area).toContainText('unsupported-placement')
      await expect(field('Enabled intent','Intenção de ativação')).toHaveValue('true')
      await expect(field('Replacement','Substituição')).toHaveValue(script.replaceString)
      await area.evaluate(el=>el.scrollIntoView({block:'start'}))
      expect(await area.evaluate(el=>el.scrollWidth<=el.clientWidth&&document.documentElement.scrollWidth<=innerWidth)).toBe(true)
      await page.screenshot({path:'test-results/obs-014.2b/'+(mobile?'mobile':'desktop')+'-'+locale+'.png',animations:'disabled'})
      const posts:string[]=[]
      page.on('request',req=>{if(req.method()!=='GET')posts.push(req.method())})
      await button('Move down','Descer').click()
      await expect(order.locator('option:checked')).toHaveText(/^2 · /)
      const search=area.getByRole('searchbox')
      await search.fill('Echo')
      await expect(order.locator('option')).toHaveCount(1)
      const sample='<img src="/inert"> {{user}} lantern'
      await field('Synthetic text','Somente texto').fill(sample)
      const check=button('Check selected rule','Verificar regra selecionada')
      await check.click()
      await expect(area.getByRole('status')).toContainText(t('Choose user','Escolha usuário'))
      await search.fill('')
      await expect(area.getByRole('status')).toHaveCount(0)
      await order.selectOption('0')
      await flags.fill('gg')
      await field('Minimum depth','Profundidade mínima').fill('9')
      await check.click()
      await expect(area.getByRole('status').locator('li')).toHaveCount(2)
      await flags.fill('gu')
      await field('Minimum depth','Profundidade mínima').fill('-1')
      await pattern.fill('(')
      await check.click()
      await expect(area.getByRole('status')).toContainText(t('Basic field checks passed','Campos básicos verificados'))
      await expect(area.locator('pre')).toHaveText(sample)
      await expect(area.locator('img,b')).toHaveCount(0)
      await area.locator('pre').evaluate(el=>el.scrollIntoView({block:'end'}))
      await page.screenshot({path:'test-results/obs-014.2b/check-'+(mobile?'mobile':'desktop')+'-'+locale+'.png',animations:'disabled'})
      await field('Enabled intent','Intenção de ativação').selectOption('false')
      await expect(area.getByRole('status')).toHaveCount(0)
      await field('Run on edit','Executar ao editar').selectOption('true')
      await area.getByRole('checkbox',{name:t('User','Usuário')}).check()
      await expect(area.getByRole('checkbox',{checked:true})).toHaveCount(2)
      await button('Add rule','Adicionar regra').press('Enter')
      await expect(field('Rule name','Nome da regra')).toBeFocused()
      await expect(order.locator('option')).toHaveCount(3)
      page.once('dialog',d=>d.dismiss())
      await button('Preset Library','Biblioteca de presets').click()
      await expect(area).toBeVisible()
      page.once('dialog',d=>d.accept())
      await button('Reset rules','Redefinir regras').click()
      await expect(pattern).toHaveValue('lantern')
      await expect(order.locator('option:checked')).toHaveText(/^1 · /)
      expect(repo.readPresets()).toEqual(before)
      expect(posts).toEqual([])
      expect(errors).toEqual([])
    }finally{
      await host.close()
      rmSync(root,{recursive:true,force:true})
    }
  })
})

for(const locale of ['en','pt-BR'])test('turns an imported prompt rule on from the studio · '+locale,async({page})=>{
  const root=mkdtempSync(join(tmpdir(),'regex-prompt-'))
  const repo=new SqliteRepository(join(root,'offline.sqlite'),undefined,true)
  const host=await openLocal(repo,undefined,true,root)
  const t=(en:string,pt:string)=>locale==='en'?en:pt
  const rule={id:'archive',scriptName:'Archive',findRegex:'/old/g',replaceString:'',trimStrings:[],placement:[2],disabled:true,
    markdownOnly:false,promptOnly:true,runOnEdit:false,substituteRegex:0,minDepth:6,maxDepth:null}
  const fixture=JSON.parse(engineFixture.toString())
  fixture.extensions.regex_scripts=[rule,{...rule,id:'named',scriptName:'Named',substituteRegex:1}]
  try{
    const engine=new EngineManager(repo,Date.now,nodeRegexSandbox)
    const editor=engine.confirm('fixture',{ticket:engine.stage('fixture',Buffer.from(JSON.stringify(fixture))).ticket,name:'Harbor'})
    await page.goto(host.link)
    await openWorkspaceNavigation(page)
    if(locale==='pt-BR')await page.getByRole('combobox',{name:'Language',exact:true}).selectOption(locale)
    await page.getByRole('link',{name:t('Preset editor','Editor de presets'),exact:true}).click()
    await page.getByRole('button',{name:/Harbor/}).first().click()
    await page.getByRole('button',{name:t('Regex Studio','Estúdio de regex'),exact:true}).click()
    const studio=page.getByRole('region',{name:t('Regex rules','Regras de regex')})
    await expect(studio).toContainText(t('Changes only what the model reads. The chat stays the same.','Muda só o que o modelo lê. A conversa continua igual.'))
    await studio.getByLabel(t('Enabled intent','Intenção de ativação')).selectOption('true')
    await studio.getByLabel(t('Rule order','Ordem das regras')).selectOption('1')
    await studio.getByRole('button',{name:t('Turn on rule','Ativar regra'),exact:true}).click()
    await expect(studio.getByRole('button',{name:t('Turn off rule','Desativar regra'),exact:true})).toBeVisible()
    await studio.getByRole('button',{name:t('Save rules','Salvar regras'),exact:true}).click()
    await expect(studio).toContainText(t('Saved revision','Revisão salva'))
    const head=repo.readPresets().presets[editor.base.preset]!
    expect(repo.readPresets().presetRevisions[head.revision]!.regexStudio!.scripts)
      .toEqual([{...rule,disabled:false},{...rule,id:'named',scriptName:'Named',substituteRegex:1,disabled:false}])
  }finally{await host.close();rmSync(root,{recursive:true,force:true})}
})
