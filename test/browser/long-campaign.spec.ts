import {expect,test} from '@playwright/test'
import {mkdtempSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {SqliteRepository} from '../../packages/database/src/index.ts'
import {Narrative} from '../../apps/server/src/index.ts'
import {openLocal} from '../../apps/server/src/http.ts'
import {captureGateway} from '../fixtures/compilation.ts'
import {restrictNetwork} from '../network.ts'
import {openWorkspaceNavigation} from './navigation.ts'

test.beforeAll(()=>restrictNetwork())
test.use({viewport:{width:1920,height:1080}})

for(const locale of ['en','pt-BR'])test('opt-in History Priority without a model profile: '+locale,async({page,context})=>{
  test.setTimeout(45000)
  page.setDefaultTimeout(8_000)
  const tr=(en:string,pt:string)=>locale==='en'?en:pt
  const root=mkdtempSync(join(tmpdir(),'tavern-long-campaign-ui-'))
  const repo=new SqliteRepository(join(root,'test.sqlite')),app=new Narrative(repo,()=>42)
  const branch=app.createSession('test',{key:'long',title:'Long Campaign',presetFree:true})
  app.execute('test',{op:'import',key:'history',guard:app.view(branch).guard,turns:Array.from({length:10},(_,i)=>[
    {role:'user' as const,texts:['U'+i+' An old question by the harbor. '.repeat(i<8?42:1)],selected:0,at:i*2},
    {role:'assistant' as const,texts:['A'+i+' The lantern keeper points to the wet pier. '.repeat(i<8?36:1)],selected:0,at:i*2+1}
  ]).flat()})
  const original=app.view(branch).history
  const calls:Parameters<typeof captureGateway>[0]=[]
  const host=await openLocal(repo,captureGateway(calls,1600),true,root)
  const button=(label:string)=>page.getByRole('button',{name:label,exact:true})
  const assignment=page.locator('.modelAssignment')
  const settings=async()=>{
    await openWorkspaceNavigation(page)
    await page.getByRole('link',{name:tr('Settings','Configurações'),exact:true}).click()
    await button(tr('Model Profiles','Perfis de modelo')).click()
  }
  const shot=(name:string)=>page.screenshot({path:join(process.env.TAVERN_R3_CAPTURES??'test-results/long-campaign',locale+'-'+name+'.png'),
    animations:'disabled'})
  try{
    await context.route('**/*',r=>new URL(r.request().url()).origin===host.origin?r.continue():r.abort())
    await context.routeWebSocket('**/*',s=>s.close())
    await page.addInitScript(language=>localStorage.setItem('locale',language),locale)
    await page.goto(host.link)
    await settings()
    const optIn=assignment.getByLabel(tr('Long campaign profile','Perfil de campanha longa'))
    await expect(optIn).not.toBeChecked()
    await optIn.check()
    await assignment.getByLabel(tr('Protected recent turns','Turnos recentes protegidos')).fill('2')
    await button(tr('Apply to current session','Aplicar à sessão atual')).click()
    await expect(page.getByText(tr('Session configuration saved.','Configuração da sessão salva.'))).toBeVisible()
    expect(app.view(branch).configuration?.model).toEqual({usePreset:false,longCampaign:{protect:2}})
    await assignment.scrollIntoViewIfNeeded()
    await shot('session')
    await button(tr('Back to chat','Voltar à conversa')).click()
    const compose=page.locator('textarea[aria-describedby="composer-shortcuts"]')
    await compose.fill('Keep the letter sealed.')
    const reply=page.waitForResponse(r=>r.url().endsWith('/api/inspect/preview')&&r.ok())
    await button(tr('Inspect prompt','Inspecionar prompt')).click()
    const artifact=await (await reply).json()
    expect(artifact.ledger.historyTurns).toMatchObject({total:11,minimumRecent:2,removed:expect.any(Number)})
    expect(artifact.ledger.historyTurns.removed).toBeGreaterThan(0)
    const summary=page.getByRole('region',{name:tr('Long campaign history','Histórico da campanha longa')})
    await expect(summary).toContainText(tr('Turns removed from the plan','Turnos retirados do plano'))
    await summary.scrollIntoViewIfNeeded()
    await shot('inspector')
    await page.getByRole('dialog').getByRole('button',{name:tr('Close','Fechar'),exact:true}).click()
    await settings()
    await expect(optIn).toBeChecked()
    await assignment.getByLabel(tr('Protected recent turns','Turnos recentes protegidos')).fill('10')
    await button(tr('Apply to current session','Aplicar à sessão atual')).click()
    await expect.poll(()=>app.view(branch).configuration?.model?.longCampaign?.protect).toBe(10)
    await button(tr('Back to chat','Voltar à conversa')).click()
    await compose.fill('This message cannot fit with ten protected turns.')
    const blocked=page.waitForResponse(r=>r.url().endsWith('/api/inspect/preview')&&r.ok())
    await button(tr('Inspect prompt','Inspecionar prompt')).click()
    const plan=await (await blocked).json()
    expect(plan.dispatchEligible).toBe(false)
    expect(plan.diagnostics.map((d:{code:string})=>d.code)).toContain('context-overflow')
    await expect(summary).toContainText(tr('Protected input estimate','Estimativa da entrada protegida'))
    await summary.scrollIntoViewIfNeeded()
    await shot('blocked')
    await page.getByRole('dialog').getByRole('button',{name:tr('Close','Fechar'),exact:true}).click()
    // A direct local send must also fail closed, not just a disabled UI button.
    const guard=app.view(branch).guard,configuration=app.view(branch).configuration!.id
    const status=await page.evaluate(async ({guard,configuration})=>{
      const auth=await fetch('/api/session').then(r=>r.json())
      const r=await fetch('/api/generate',{method:'POST',headers:{'content-type':'application/json','x-csrf':auth.csrf},
        body:JSON.stringify({key:crypto.randomUUID(),mode:'normal',text:'Still protected.',guard,configuration})})
      return r.status
    },{guard,configuration})
    expect(status).toBe(400)
    expect(calls).toEqual([])
    expect(app.view(branch).history).toEqual(original)

    const sent=await page.evaluate(async ({branch,guard,configuration})=>{
      const auth=await fetch('/api/session').then(r=>r.json())
      const headers={'content-type':'application/json','x-csrf':auth.csrf}
      const update=await fetch('/api/model-profiles/bind',{method:'POST',headers,body:JSON.stringify({
        branch,configuration,model:{longCampaign:{protect:2}}
      })})
      if(!update.ok)throw Error('session budget rebind failed')
      const next=await update.json()
      const r=await fetch('/api/generate',{method:'POST',headers,body:JSON.stringify({
        key:crypto.randomUUID(),mode:'normal',text:'Keep the letter sealed.',guard,configuration:next.configuration
      })})
      return {status:r.status,body:await r.text()}
    },{branch,guard,configuration})
    expect(sent.status).toBe(200)
    expect(sent.body).toContain('"status":"accepted"')
    expect(calls).toHaveLength(1)
    const prompt=calls[0]!.content.map(row=>row.content).join('\n')
    expect(prompt).not.toContain('U0')
    expect(prompt).toContain('U9')
    expect(prompt).toContain('A9')
    expect(prompt).toContain('Keep the letter sealed.')
    expect(app.view(branch).history.slice(0,-2)).toEqual(original)
  }finally{await host.close()}
})
