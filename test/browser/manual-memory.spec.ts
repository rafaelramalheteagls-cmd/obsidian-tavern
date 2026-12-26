import {expect,test,type Page} from '@playwright/test'
import {mkdtempSync,rmSync,writeFileSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {randomUUID} from 'node:crypto'
import {workspaceDefaults} from '../../packages/contracts/src/index.ts'
import {SqliteRepository} from '../../packages/database/src/index.ts'
import {openLocal} from '../../apps/server/src/http.ts'
import {Narrative} from '../../apps/server/src/index.ts'
import {captureGateway} from '../fixtures/compilation.ts'
import {restrictNetwork} from '../network.ts'
import {openWorkspaceNavigation} from './navigation.ts'

test.beforeAll(()=>restrictNetwork())

for(const form of ['desktop','mobile'] as const)for(const locale of ['en','pt-BR'] as const){
  const pt=locale==='pt-BR'
  const t=(en:string,br:string)=>pt?br:en
  const viewport=form==='mobile'?{width:390,height:844}:{width:1440,height:1000}
  test(`manual memory on ${form} in ${locale}`,async({page,context})=>{
    test.setTimeout(50000)
    await page.setViewportSize(viewport)
    const root=mkdtempSync(join(tmpdir(),'tavern-manual-memory-'))
    const repo=new SqliteRepository(join(root,'stories.sqlite'),undefined,true)
    const app=new Narrative(repo,Date.now)
    const owner='synthetic'
    const branch=app.createSession(owner,{key:'scene',title:t('Copper ferry','Balsa de cobre'),presetFree:true})
    const rootRevision=app.view(branch).guard.head
    const first=app.execute(owner,{op:'begin',key:randomUUID(),mode:'normal',guard:app.view(branch).guard,
      text:t('Where is the ferry?','Onde está a balsa?')})
    app.finish(owner,first,t('The ferry waits by the quay.','A balsa espera no cais.'),'stop')
    app.execute(owner,{op:'accept',key:randomUUID(),attempt:first})
    writeFileSync(join(root,'workspace-preferences.json'),JSON.stringify({...workspaceDefaults,language:locale}))
    const calls:Parameters<typeof captureGateway>[0]=[]
    const host=await openLocal(repo,captureGateway(calls,520),true,root)
    const title=t('Manual memory','Memória manual')
    const details=t('Session details','Detalhes da sessão')
    const button=(name:string,target=page)=>target.getByRole('button',{name,exact:true})
    const panel=(target=page)=>target.getByRole('region',{name:title,exact:true})
    const editor=(target=page)=>panel(target).getByRole('textbox',{name:t('Story facts and previous events','Fatos da história e eventos anteriores')})
    const toggle=()=>panel().getByRole('checkbox',{name:t('Include in roleplay requests','Incluir nas solicitações de interpretação')})
    const open=async(target:Page=page)=>{
      await button(details,target).click()
      await expect(panel(target)).toBeVisible()
    }
    const save=t('Save memory','Salvar memória')
    const note=t('The copper ferry departs after the third bell.\nA blue lamp marks the quay.',
      'A balsa de cobre parte depois do terceiro sino.\nUma lanterna azul marca o cais.')
    const capture=async(state:string)=>{
      expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBe(viewport.width)
      await expect(page.locator('body')).not.toContainText('#pair=')
      await page.screenshot({path:`test-results/obs-011/${form}-${locale.toLowerCase()}-${state}.png`,animations:'disabled'})
    }
    try{
      await context.route('**/*',route=>new URL(route.request().url()).origin===host.origin?route.continue():route.abort())
      await context.routeWebSocket('**/*',ws=>ws.close())
      await page.goto(host.link)
      await open()
      await expect(panel().getByRole('status')).toContainText(t('No memory saved','Nenhuma memória salva'))
      await editor().fill(note)
      await toggle().check()
      await expect(panel().getByRole('status')).toHaveText(t('Unsaved edits','Edições não salvas'))
      await button(save).click()
      await expect(panel().getByRole('status')).toHaveText(t('Memory saved','Memória salva'))
      await expect(panel()).toContainText(t('Continue and Regenerate exclude','Continuar e Regenerar excluem'))
      expect(repo.read().sessionConfigurations[app.view(branch).configuration!.id]?.manualMemory?.text).toBe(note)
      await capture('saved')
      await page.reload()
      await open()
      await expect(editor()).toHaveValue(note)
      await expect(toggle()).toBeChecked()
      if(form==='desktop'&&!pt){
        const second=await context.newPage()
        try{
          await second.goto(host.origin)
          await open(second)
          await editor(second).fill('Unsaved note from the other window')
          await toggle().uncheck()
          await button(save).click()
          await expect(panel().getByRole('status')).toHaveText('Memory saved')
          await button(save,second).click()
          await expect(panel(second).getByRole('status')).toContainText('The conversation or configuration changed')
          await expect(editor(second)).toHaveValue('Unsaved note from the other window')
          await button('Revert edits',second).click()
          await expect(editor(second)).toHaveValue(note)
          await expect(panel(second).getByRole('checkbox',{name:'Include in roleplay requests'})).not.toBeChecked()
        }finally{await second.close()}
        await editor().fill('Local unsaved draft')
        await button('Close session details').click()
        await openWorkspaceNavigation(page)
        const navigation=page.waitForEvent('dialog')
        const leaving=button('API Connections').click()
        const warning=await navigation
        expect(warning.message()).toBe('Discard unsaved memory edits?')
        await warning.dismiss()
        await leaving
        await page.keyboard.press('Escape')
        await open()
        await expect(editor()).toHaveValue('Local unsaved draft')
        await button('Revert edits').click()
        await editor().fill('a'.repeat(8000))
        await toggle().check()
        await button(save).click()
        await expect(panel().getByRole('status')).toHaveText('Memory saved')
        await button('Close session details').click()
        const composer=page.locator('.composer textarea')
        await composer.fill('Keep this unsent draft.')
        await button('Send').click()
        const inspector=page.getByRole('dialog')
        // The chat gives the reason; the inspector opens only when asked for.
        await expect(page.locator('.spaceNotice').getByText('Shorten or disable Manual memory before sending.',{exact:true})).toBeVisible()
        await expect(inspector).toHaveCount(0)
        await page.locator('.spaceNotice').getByRole('button',{name:'See details',exact:true}).click()
        await expect(inspector.getByText('Shorten or disable Manual memory before sending.',{exact:true})).toBeVisible()
        expect(calls).toHaveLength(0)
        expect(app.view(branch).history).toHaveLength(2)
        await inspector.getByRole('button',{name:'Close',exact:true}).click()
        await expect(composer).toHaveValue('Keep this unsent draft.')
        await composer.fill('Long required user turn. '.repeat(90))
        await button('Send').click()
        await expect(page.locator('.spaceNotice')).toBeVisible()
        await expect(page.locator('.spaceNotice').getByText('Shorten or disable Manual memory before sending.',{exact:true})).toHaveCount(0)
        await page.locator('.spaceNotice').getByRole('button',{name:'See details',exact:true}).click()
        await expect(inspector.getByText('Shorten or disable Manual memory before sending.',{exact:true})).toHaveCount(0)
        await inspector.getByRole('navigation',{name:'Inspector sections'}).getByRole('button',{name:'Budget',exact:true}).click()
        await expect(inspector.getByText('Removing the note alone does not make this plan eligible.')).toBeVisible()
        expect(calls).toHaveLength(0)
        expect(app.view(branch).history).toHaveLength(2)
        await inspector.getByRole('button',{name:'Close',exact:true}).click()
        await open()
        await editor().fill(note)
        await button(save).click()
        await expect(panel().getByRole('status')).toHaveText('Memory saved')
      }
      app.execute(owner,{op:'rollback',key:randomUUID(),target:rootRevision,guard:app.view(branch).guard})
      await page.reload()
      await open()
      await expect(editor()).toHaveValue(note)
      await expect(panel()).toContainText(t('Excluded because the saved anchor is outside this history.',
        'Excluída porque a âncora salva está fora deste histórico.'))
      await capture('excluded')
      await panel().getByRole('checkbox',{name:pt?/^Revisei esta memória\./:/^I reviewed this memory\./}).check()
      await button(save).click()
      await expect(panel().getByRole('status')).toHaveText(t('Memory saved','Memória salva'))
      await expect(panel()).not.toContainText(t('Excluded because','Excluída porque'))
      const clear=page.waitForEvent('dialog')
      const clearing=button(t('Clear memory','Limpar memória')).click()
      await (await clear).accept()
      await clearing
      await expect(editor()).toHaveValue('')
      await expect(toggle()).not.toBeChecked()
    }finally{
      await context.close()
      await host.close()
      rmSync(root,{recursive:true,force:true})
    }
  })
}
