import {expect,test} from '@playwright/test'
import {randomUUID} from 'node:crypto'
import {once} from 'node:events'
import {mkdtempSync,rmSync,writeFileSync} from 'node:fs'
import {createServer} from 'node:http'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {defaults} from '../../packages/contracts/src/index.ts'
import {SqliteRepository} from '../../packages/database/src/index.ts'
import {desktopProfiles} from '../../apps/server/src/desktop-platform.ts'
import {openLocal} from '../../apps/server/src/http.ts'
import {Narrative} from '../../apps/server/src/index.ts'
import {workspaceDefaults} from '../../packages/contracts/src/index.ts'
import {restrictNetwork} from '../network.ts'

test.beforeAll(()=>restrictNetwork())
for(const [viewport,language] of [[{width:1280,height:900},'en'],[{width:411,height:805},'pt-BR']] as const)
test('changes the model of a connection without leaving the chat · '+language,async({page,context})=>{
  test.setTimeout(60000)
  await page.setViewportSize(viewport)
  const t=(en:string,pt:string)=>language==='en'?en:pt
  const dir=mkdtempSync(join(tmpdir(),'tavern-quick-model-'))
  const repo=new SqliteRepository(join(dir,'chat.sqlite'),undefined,true)
  new Narrative(repo,Date.now).execute('synthetic',{op:'create',key:'chat',title:'The quay'})
  writeFileSync(join(dir,'workspace-preferences.json'),JSON.stringify({...workspaceDefaults,language}))
  let lists=0,fail=false
  const asked:string[]=[]
  const names=['tide-large','tide-small','harbor/fast-8b',...Array.from({length:40},(_,i)=>'extra-'+i)]
  const upstream=createServer(async(req,res)=>{
    let body=''
    for await(const part of req)body+=part
    if(req.url?.endsWith('/models')){
      lists++
      res.writeHead(fail?401:200,{'Content-Type':'application/json'})
      return res.end(JSON.stringify(fail?{error:{message:'no'}}:{object:'list',data:names.map(id=>({id,object:'model',
        ...(id==='tide-small'?{pricing:{prompt:'0',completion:'0'}}:id==='tide-large'?{pricing:{prompt:'0.000001',completion:'0.000002'}}:{})}))}))
    }
    asked.push(JSON.parse(body).model)
    res.writeHead(200,{'Content-Type':'text/event-stream'})
    res.end('data: '+JSON.stringify({model:'any',choices:[{index:0,delta:{content:'The tide turns.'}}]})+'\n\n'+
      'data: {"choices":[{"index":0,"finish_reason":"stop"}]}\n\ndata: [DONE]\n\n')
  })
  upstream.listen(0,'127.0.0.1')
  await once(upstream,'listening')
  const address=upstream.address()
  if(!address||typeof address==='string')throw Error('No address')
  const base='http://127.0.0.1:'+address.port+'/v1'
  const profiles=desktopProfiles(dir),first=randomUUID(),second=randomUUID()
  const saved={base,auth:'keyless' as const,discovery:true,contextLimit:16000,temperature:.9}
  profiles.save({...defaults(first),...saved,name:'Tide house',model:'tide-large'})
  profiles.save({...defaults(second),...saved,name:'Closed list',discovery:false,model:'fixed-model'})
  profiles.select(first)
  const host=await openLocal(repo,undefined,true,dir)
  const errors:string[]=[]
  page.on('pageerror',error=>errors.push(error.message))
  try{
    await context.route('**/*',route=>new URL(route.request().url()).origin===host.origin?route.continue():route.abort())
    await page.goto(host.link)
    const trigger=page.getByRole('button',{name:/^(Connection and model|Conexão e modelo):/})
    const dialog=page.getByRole('dialog',{name:t('Connection and model','Conexão e modelo')})
    const search=dialog.getByRole('searchbox')
    const models=dialog.getByRole('region',{name:t('Models of Tide house','Modelos de Tide house')})
    const composer=page.locator('.composer textarea')
    await expect(trigger).toContainText('Tide house')
    await composer.fill('A draft that stays.')
    // Nothing is asked until the owner opens the picker.
    expect(lists).toBe(0)
    await trigger.click()
    await expect(models.getByRole('status')).toHaveText(t('43 models','43 modelos'))
    expect(lists).toBe(1)
    await expect(models.getByRole('button',{name:/^tide-large/})).toHaveAttribute('aria-pressed','true')
    await expect(models.getByRole('button',{name:'tide-small '+t('free','grátis')})).toBeVisible()
    await expect(models.getByRole('button',{name:t('tide-large ≈ US$ 1.80','tide-large ≈ US$ 1,80')})).toBeVisible()
    await expect(models).toContainText(t('Approximate cost of 100 replies','Custo aproximado de 100 respostas'))
    expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true)
    expect(await dialog.evaluate(node=>node.scrollWidth<=node.clientWidth+1)).toBe(true)
    await page.screenshot({path:'test-results/quick-model-'+viewport.width+'.png',animations:'disabled'})
    await search.fill('FAST harbor')
    await expect(models.getByRole('listitem')).toHaveCount(2)
    await models.getByRole('button',{name:'harbor/fast-8b',exact:true}).click()
    await expect(dialog).toHaveCount(0)
    await expect(trigger).toHaveAccessibleName(/harbor\/fast-8b$/)
    await expect(page.getByText(t('Model changed to harbor/fast-8b','Modelo trocado para harbor/fast-8b'))).toBeVisible()
    await expect(composer).toHaveValue('A draft that stays.')
    // Only the model changed, and the next message goes to it without connecting again.
    const {credentialRef:_reference,provisioned:_present,...now}=profiles.catalog().profiles.find(p=>p.id===first)!
    expect(now).toEqual({...defaults(first),...saved,name:'Tide house',model:'harbor/fast-8b'})
    await page.locator('.composerRow .primary').click()
    await expect(page.locator('.feed')).toContainText('The tide turns.')
    expect(asked).toEqual(['harbor/fast-8b'])

    // The list is kept while the page is open. The one in use comes first.
    await trigger.click()
    await expect(models.getByRole('button',{pressed:true})).toHaveText('harbor/fast-8b')
    await expect(models.getByRole('listitem').first()).toHaveText('harbor/fast-8b')
    expect(lists).toBe(1)
    // A refused save keeps the model and says so.
    await page.route('**/api/connections',route=>route.request().method()==='POST'?
      route.fulfill({status:400,contentType:'application/json',body:JSON.stringify({code:'invalid-profile'})}):route.continue())
    await models.getByRole('button',{name:/^tide-small/}).click()
    await expect(dialog.getByRole('alert')).toContainText(t('The model was not changed.','O modelo não foi trocado.'))
    expect(profiles.catalog().profiles.find(p=>p.id===first)!.model).toBe('harbor/fast-8b')
    await page.unroute('**/api/connections')
    // An update that fails still lets the owner type an ID.
    fail=true
    await models.getByRole('button',{name:t('Update the model list','Atualizar a lista de modelos')}).click()
    await expect(models.getByRole('status')).toContainText(t('The provider refused the key.','O provedor recusou a chave.'))
    expect(lists).toBe(2)
    await search.fill('tide-next')
    await models.getByRole('button',{name:t('Use “tide-next”','Usar “tide-next”')}).click()
    await expect(dialog).toHaveCount(0)
    await expect(trigger).toHaveAccessibleName(/tide-next$/)

    // A connection whose list is not allowed is never asked. Its model can still be typed.
    await trigger.click()
    await dialog.getByRole('button',{name:/Closed list/}).click()
    await expect(dialog).toHaveCount(0)
    await trigger.click()
    await expect(dialog).toContainText(t('This connection does not list its models.','Esta conexão não lista os modelos.'))
    const before=lists
    fail=false
    // Going to one that lists its models keeps the picker open on them.
    await dialog.getByRole('button',{name:/Tide house/}).click()
    await expect(models.getByRole('status')).toHaveText(t('43 models','43 modelos'))
    expect(lists).toBe(before+1)
    await page.keyboard.press('Escape')
    await expect(trigger).toBeFocused()
    expect(errors).toEqual([])
  }finally{
    upstream.closeAllConnections()
    upstream.close()
    await host.close()
    rmSync(dir,{recursive:true,force:true})
  }
})
