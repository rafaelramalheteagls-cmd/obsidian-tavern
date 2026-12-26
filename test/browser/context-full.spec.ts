import {expect,test} from '@playwright/test'
import {randomUUID} from 'node:crypto'
import {once} from 'node:events'
import {mkdtempSync,rmSync,writeFileSync} from 'node:fs'
import {createServer} from 'node:http'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {defaults,workspaceDefaults} from '../../packages/contracts/src/index.ts'
import {SqliteRepository} from '../../packages/database/src/index.ts'
import {desktopProfiles} from '../../apps/server/src/desktop-platform.ts'
import {DesktopDocuments} from '../../apps/server/src/desktop-documents.ts'
import {ModelLibrary} from '../../apps/server/src/models.ts'
import {openLocal} from '../../apps/server/src/http.ts'
import {Narrative} from '../../apps/server/src/index.ts'
import {restrictNetwork} from '../network.ts'

test.beforeAll(()=>restrictNetwork())
for(const [viewport,language,interfaceMode] of [[{width:1280,height:900},'en','advanced'],[{width:390,height:844},'pt-BR','simple']] as const)
test('a story that does not fit is explained in the chat and goes on with a larger limit · '+language,async({page,context})=>{
  test.setTimeout(60000)
  page.setDefaultTimeout(8000)
  await page.setViewportSize(viewport)
  const t=(en:string,pt:string)=>language==='en'?en:pt
  const dir=mkdtempSync(join(tmpdir(),'tavern-context-full-')),repo=new SqliteRepository(join(dir,'chat.sqlite'),undefined,true)
  const app=new Narrative(repo,Date.now),branch=app.createSession('synthetic',{key:'chat',title:'The quay',presetFree:true})
  app.execute('synthetic',{op:'import',key:'history',guard:app.view(branch).guard,turns:[
    {role:'user',texts:['Where is the ferry?'],selected:0,at:1},{role:'assistant',texts:['The ferry waits in the fog. '.repeat(600)],selected:0,at:2}]})
  new ModelLibrary(new DesktopDocuments(dir),app).bind({branch,configuration:app.view(branch).configuration!.id,model:{longCampaign:{protect:2,auto:true}}})
  writeFileSync(join(dir,'workspace-preferences.json'),JSON.stringify({...workspaceDefaults,language,interfaceMode}))
  const asked:string[]=[]
  const upstream=createServer(async(req,res)=>{
    let body=''
    for await(const part of req)body+=part
    asked.push(body)
    res.writeHead(200,{'Content-Type':'text/event-stream'})
    res.end('data: '+JSON.stringify({model:'any',choices:[{index:0,delta:{content:'The tide turns.'}}]})+'\n\n'+
      'data: {"choices":[{"index":0,"finish_reason":"stop"}]}\n\ndata: [DONE]\n\n')
  })
  upstream.listen(0,'127.0.0.1')
  await once(upstream,'listening')
  const address=upstream.address()
  if(!address||typeof address==='string')throw Error('No address')
  const profiles=desktopProfiles(dir),id=randomUUID()
  profiles.save({...defaults(id),base:'http://127.0.0.1:'+address.port+'/v1',auth:'keyless',name:'Tide house',model:'tide',contextLimit:4096})
  profiles.select(id)
  const host=await openLocal(repo,undefined,true,dir),errors:string[]=[]
  page.on('pageerror',error=>errors.push(error.message))
  try{
    await context.route('**/*',route=>new URL(route.request().url()).origin===host.origin?route.continue():route.abort())
    await page.addInitScript(locale=>localStorage.setItem('locale',locale),language)
    await page.goto(host.link)
    const composer=page.locator('.composer textarea'),notice=page.locator('.spaceNotice')
    await composer.fill('I wave at the ferry.');await composer.press('Enter')
    await expect(notice).toContainText(t('Your message was not sent','Sua mensagem não foi enviada'))
    await expect(notice).toContainText(t('4,096','4.096'))
    // The inspector stays closed, the text is back in the box and nothing left the computer.
    await expect(page.getByRole('dialog')).toHaveCount(0)
    await expect(composer).toHaveValue('I wave at the ferry.')
    expect(asked).toEqual([])
    expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true)
    await page.screenshot({path:'test-results/context-full/'+language+'.png',animations:'disabled'})
    const details=notice.getByRole('button',{name:t('See details','Ver detalhes')})
    if(interfaceMode==='advanced'){
      await details.click()
      await expect(page.getByText('Prompt Inspector Pro')).toBeVisible()
      await page.getByRole('button',{name:'Close',exact:true}).first().click()
    }else await expect(details).toHaveCount(0)
    await notice.getByRole('button',{name:t('Raise the limit to 64,000','Aumentar o limite para 64.000')}).click()
    await expect(page.getByText(t('Limit raised. Send your message again.','Limite aumentado. Envie a mensagem de novo.'))).toBeVisible()
    await expect(notice).toHaveCount(0)
    const {credentialRef:_reference,provisioned:_present,...now}=profiles.catalog().profiles.find(item=>item.id===id)!
    expect(now).toMatchObject({name:'Tide house',model:'tide',contextLimit:64000,maxOutput:defaults(id).maxOutput})
    await expect(composer).toHaveValue('I wave at the ferry.')
    await expect(composer).toBeEnabled()
    await composer.press('Enter')
    await expect(page.locator('.feed')).toContainText('The tide turns.')
    expect(asked).toHaveLength(1)
    expect(asked[0]).toContain('I wave at the ferry.')
    expect(errors).toEqual([])
  }finally{
    await host.close();upstream.close()
    rmSync(dir,{recursive:true,force:true})
  }
})
