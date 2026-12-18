import {test,expect} from '@playwright/test'
import {mkdtempSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {randomUUID} from 'node:crypto'
import {SqliteRepository} from '../../packages/database/src/index.ts'
import {openLocal} from '../../apps/server/src/http.ts'
import {prepareGeneration} from '../../apps/server/src/prepare-generation.ts'
import {gatewaySettings} from '../../apps/server/src/bound-planner.ts'
import {nexusRecoveryFixture} from '../fixtures/vfi-nexus.ts'
import {restrictNetwork} from '../network.ts'

test.beforeAll(()=>restrictNetwork())
test('a saved malformed Nexus no longer blocks the next send; Continue remains guarded',async({page,context})=>{
  const root=mkdtempSync(join(tmpdir(),'vfi-r1-browser-')),repo=new SqliteRepository(join(root,'story.sqlite'))
  const f=nexusRecoveryFixture(repo)
  const seeded=prepareGeneration(f.app,'fixture',{key:'seed',mode:'normal',text:'Synthetic setup.',guard:f.guard(),configuration:f.cfg()},gatewaySettings(f.gateway))
  const a=f.app.execute('fixture',seeded.command)
  f.app.finish('fixture',a,f.bad,'stop')
  const bad=f.app.execute('fixture',{op:'accept',key:'seed-accepted',attempt:a})
  f.setOutput(f.good)
  const host=await openLocal(repo,f.gateway,true,root)
  try{
    await context.route('**/*',r=>new URL(r.request().url()).origin===host.origin?r.continue():r.abort())
    await context.routeWebSocket('**/*',ws=>ws.close())
    await page.goto(host.link)
    await expect(page.getByRole('button',{name:'Continue',exact:true})).toBeDisabled()
    const input=page.locator('.composer textarea')
    await input.fill('Find the blue-lamp.')
    const sent=page.waitForResponse(x=>x.url().endsWith('/api/generate')&&x.request().method()==='POST')
    await page.getByRole('button',{name:'Send',exact:true}).click()
    expect((await sent).ok()).toBe(true)
    await expect.poll(()=>f.app.view(f.branch).history.at(-1)?.text).toBe(f.good)
    expect(f.calls.at(-1)?.some(x=>x.content==='VFI_LORE_GOOD')).toBe(true)
    expect(f.calls.at(-1)?.some(x=>x.content==='VFI_LORE_FORBIDDEN')).toBe(false)
    expect(repo.read().revisions[bad]?.text).toBe(f.bad)
    const command=async(url:string,body:object)=>page.evaluate(async({url,body})=>{
      const {csrf}=await (await fetch('/api/session')).json()
      const result=await fetch('/api/'+url,{method:'POST',headers:{'content-type':'application/json','x-csrf':csrf},body:JSON.stringify(body)})
      return {status:result.status,body:await result.text()}
    },{url,body})
    const old=await command('action',{op:'fork',key:randomUUID(),guard:f.guard(),target:bad})
    expect(old.status).toBe(200)
    const sibling=Object.keys(repo.read().branches).find(id=>id!==f.branch)!
    const generate=(mode:string)=>command('generate',{mode,text:'',key:randomUUID(),guard:f.guard(sibling),configuration:f.cfg(sibling)})
    expect((await generate('continue')).body).toContain('omp-continuation-ambiguous')
    expect((await generate('regenerate')).body).toContain('"status":"accepted"')
    expect((await generate('alternative')).body).toContain('"status":"accepted"')
    expect((await command('action',{op:'select',key:randomUUID(),guard:f.guard(sibling),target:bad})).status).toBe(200)
    expect(f.guard(sibling).head).toBe(bad)
    expect((await command('action',{op:'rollback',key:randomUUID(),guard:f.guard(sibling),target:repo.read().revisions[bad]!.parent})).status).toBe(200)
    expect(f.guard(sibling).head).not.toBe(bad)
    expect(repo.read().revisions[bad]?.text).toBe(f.bad)
  }finally{await host.close()}
})
