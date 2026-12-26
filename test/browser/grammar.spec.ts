import {expect,test,type Page} from '@playwright/test'
import {randomUUID} from 'node:crypto'
import {once} from 'node:events'
import {mkdtempSync,rmSync} from 'node:fs'
import {createServer,type ServerResponse} from 'node:http'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {defaults} from '../../packages/contracts/src/index.ts'
import {SqliteRepository} from '../../packages/database/src/index.ts'
import {LoopbackGateway} from '../../packages/provider-gateway/src/index.ts'
import {openLocal} from '../../apps/server/src/http.ts'
import {restrictNetwork} from '../network.ts'
import {openWorkspaceNavigation} from './navigation.ts'
import {desktopProfiles} from '../../apps/server/src/desktop-platform.ts'

test.beforeAll(()=>restrictNetwork())
test.use({viewport:{width:1440,height:900},deviceScaleFactor:1})
const button=(page:Page,name:string)=>page.getByRole('button',{name,exact:true})
async function capture(page:Page,name:string){
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth&&!location.hash.includes('pair='))).toBe(true)
  expect(await page.locator('.writingModal,.writingBody,.writingLine,.grammarReview,.composerRow').evaluateAll(nodes=>
    nodes.every(node=>node.scrollWidth<=node.clientWidth+1))).toBe(true)
  await page.screenshot({path:'test-results/obs-010.2/'+name+'.png',animations:'disabled'})
}
for(const pt of [false,true])test('reviewed grammar on isolated loopback · '+(pt?'PT-BR':'EN'),async({page,context})=>{
  const root=mkdtempSync(join(tmpdir(),'tavern-grammar-'))
  const calls:string[]=[],responses:ServerResponse[]=[],outside:string[]=[],writes:string[]=[]
  const server=createServer(async(req,res)=>{
    let body=''
    for await(const part of req)body+=part
    calls.push(body)
    responses.push(res)
  })
  server.listen(0,'127.0.0.1')
  await once(server,'listening')
  const addr=server.address()
  if(!addr||typeof addr==='string')throw Error('mock')
  const base='http://127.0.0.1:'+addr.port+'/v1'
  const local=new LoopbackGateway({base,approvedPort:addr.port,syntheticKey:'synthetic-'+randomUUID()})
  const profiles=desktopProfiles(root)
  const id=randomUUID()
  profiles.save({...defaults(id),name:'Copper Quill',model:'mock-chat',base,auth:'keyless'})
  const repo=new SqliteRepository(join(root,'story.sqlite'),undefined,true)
  const host=await openLocal(repo,local,true,root)
  const t=(en:string,br:string)=>pt?br:en
  const click=(en:string,br:string)=>button(page,t(en,br)).click()
  const composer=page.locator('.composer textarea')
  const modal=page.locator('dialog.writingModal')
  const draft=t('**She do not** know. They is here.','**Ela não sabem** disso. Eles está aqui.')+'\n{{protected}}'
  const corrections=pt?[{original:'Ela não sabem',replacement:'Ela não sabe'},{original:'Eles está',replacement:'Eles estão'}]:
    [{original:'She do not',replacement:'She does not'},{original:'They is',replacement:'They are'}]
  function respond(index:number,content=JSON.stringify({corrections})){
    responses[index]!.end(JSON.stringify({choices:[{index:0,message:{content,reasoning_content:'hidden fixture'},finish_reason:'stop'}],
      usage:{prompt_tokens:143,completion_tokens:58,total_tokens:201}}))
  }
  async function stage(){
    await click('Writing Assistant','Assistente de escrita')
    await expect(button(page,t('Local spelling','Ortografia local'))).toHaveAttribute('aria-pressed','true')
    await click('AI grammar','Gramática com IA')
    await modal.getByLabel(t('Grammar connection','Conexão de gramática')).selectOption(id)
    await modal.getByLabel(t('Billing','Cobrança')).selectOption(pt?'paid':'free')
    if(!calls.length)await capture(page,pt?'15-profile-desktop-pt':'16-profile-desktop-en')
    await click('Review request','Revisar solicitação')
    await expect(modal.locator('.grammarReview')).toContainText('Copper Quill')
    await expect(modal.locator('.grammarReview')).not.toContainText('protected')
  }
  const confirm=async(n:number)=>{
    await click('I confirm free use · Send once','Aceitar cobranças · Enviar uma vez')
    await expect.poll(()=>calls.length).toBe(n)
  }
  try{
    await context.route('**/*',route=>{
      if(new URL(route.request().url()).origin===host.origin)return route.continue()
      outside.push('external')
      return route.abort()
    })
    await context.routeWebSocket('**/*',ws=>ws.close())
    await page.goto(host.link)
    await expect(composer).toBeVisible()
    if(pt){
      await openWorkspaceNavigation(page)
      await button(page,'API Connections').click()
      await button(page,'Appearance').click()
      await button(page,'Appearance Studio').click()
      await page.locator('dialog.inkStudio').getByRole('button',{name:'Parchment',exact:true}).click()
      await button(page,'Apply profile').click()
      await expect(page.locator('dialog.inkStudio')).toContainText('Profile applied.')
      await page.keyboard.press('Escape')
      await button(page,'Language').click()
      await page.getByLabel('Interface language',{exact:true}).selectOption('pt-BR')
      await button(page,'Taverna').click()
    }
    const before=repo.read()
    page.on('request',req=>{
      const path=new URL(req.url()).pathname
      if(req.method()!=='GET'&&!path.startsWith('/api/writing/grammar/')&&path!=='/api/drafts')writes.push(path)
    })
    await composer.fill(draft)
    await click('Writing Assistant','Assistente de escrita')
    await expect(button(page,t('Local spelling','Ortografia local'))).toBeVisible()
    await capture(page,pt?'05-modes-desktop-pt':'01-modes-desktop-en')
    await page.keyboard.press('Escape')
    await stage()
    expect(calls).toHaveLength(0)
    await capture(page,pt?'06-consent-desktop-pt':'02-consent-desktop-en')
    await page.setViewportSize({width:390,height:844})
    await modal.locator('.grammarReview button').scrollIntoViewIfNeeded()
    await capture(page,pt?'07-consent-mobile-pt':'03-consent-mobile-en')
    await confirm(1)
    expect(calls[0]).not.toContain('protected')
    expect(JSON.parse(calls[0]!).stream).toBe(false)
    respond(0)
    const accepted=button(page,t('Accept','Aceitar'))
    await accepted.first().click()
    await button(page,t('Reject','Rejeitar')).last().click()
    const expected=draft.replace(corrections[0]!.original,corrections[0]!.replacement)
    await expect(modal.locator('pre').last()).toHaveText(expected)
    await expect(modal).not.toContainText('hidden fixture')
    await expect(modal).toContainText('201')
    await modal.evaluate(el=>el.scrollTop=el.scrollHeight)
    await capture(page,pt?'08-edits-mobile-pt':'04-edits-mobile-en')
    await page.setViewportSize({width:1440,height:900})
    await capture(page,pt?'09-edits-desktop-pt':'10-edits-desktop-en')
    await click('Apply to draft','Aplicar ao rascunho')
    await expect(composer).toHaveValue(expected)
    await expect(composer).toBeFocused()
    await capture(page,pt?'11-applied-desktop-pt':'12-applied-desktop-en')
    await click('Undo grammar','Desfazer gramática')
    await expect(composer).toHaveValue(draft)
    await stage()
    await confirm(2)
    respond(1,'{"corrections":[{"original":"unknown","replacement":"bad"}]}')
    await expect(modal.getByRole('alert')).toBeVisible()
    await capture(page,pt?'13-invalid-desktop-pt':'14-invalid-desktop-en')
    await expect(composer).toHaveValue(draft)
    await page.keyboard.press('Escape')
    await stage()
    await confirm(3)
    await click('Cancel request','Cancelar solicitação')
    await expect.poll(()=>responses[2]?.destroyed).toBe(true)
    await expect(composer).toHaveValue(draft)
    await page.keyboard.press('Escape')
    await stage()
    await confirm(4)
    if(pt)await page.evaluate(()=>{location.hash='home'})
    else await composer.evaluate(el=>{
      Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype,'value')!.set!.call(el,'newer text')
      el.dispatchEvent(new InputEvent('input',{bubbles:true}))
    })
    await expect(modal).toHaveCount(0)
    await expect.poll(()=>responses[3]?.destroyed).toBe(true)
    if(!pt)await expect(composer).toHaveValue('newer text')
    expect(calls).toHaveLength(4)
    expect(profiles.catalog().selected).toBe('demo')
    expect(repo.read()).toEqual(before)
    expect(outside).toEqual([])
    expect(writes).toEqual([])
  }finally{
    await host.close()
    server.closeAllConnections()
    server.close()
    rmSync(root,{recursive:true,force:true})
  }
})
