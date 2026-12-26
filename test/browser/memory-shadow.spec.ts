import {expect,test} from '@playwright/test'
import {existsSync,mkdtempSync,rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {SqliteRepository} from '../../packages/database/src/index.ts'
import {CharacterLibraryService} from '../../apps/server/src/characters.ts'
import {Narrative} from '../../apps/server/src/index.ts'
import {openLocal} from '../../apps/server/src/http.ts'
import {restrictNetwork} from '../network.ts'
import {openWorkspaceNavigation} from './navigation.ts'

test.beforeAll(()=>restrictNetwork())
test.use({viewport:{width:1600,height:960}})
for(const op of ['rollback','edit','select','branch switch'] as const)test('does not display an HTTP result held across '+op,async({page,context})=>{
  const root=mkdtempSync(join(tmpdir(),'tavern-shadow-race-')),repo=new SqliteRepository(join(root,'stories.sqlite'))
  const app=new Narrative(repo,Date.now)
  const mira=new CharacterLibraryService(repo,()=>false).save({fields:{
    name:'Mira',kind:'character',description:'Synthetic navigator',personality:'Quiet',scenario:'',
    firstMessage:'',alternateGreetings:[],exampleDialogue:'',systemPrompt:'',postHistoryInstructions:'',
    creatorNotes:'',privateNotes:'',creator:'',characterVersion:'',lorebook:null,extensions:{},avatar:null,cover:null
  },tags:[],collections:[]})
  const branch=app.createSession('fixture',{key:'test-race',title:'Race Quay',characterRevision:mira.revision.id,presetFree:true})
  const rootRevision=app.view(branch).guard.head
  const accept=(key:string,text:string,mode:'normal'|'alternative')=>{
    const attempt=app.execute('fixture',{op:'begin',key,guard:app.view(branch).guard,mode,text:mode==='normal'?'The tide turns.':''})
    app.finish('fixture',attempt,text,'stop')
    return app.execute('fixture',{op:'accept',key:'accepted-'+key,attempt})
  }
  const alt=accept('seed','Mira is at the station.','normal')
  if(op==='branch switch')app.execute('fixture',{op:'fork',key:'sibling',guard:app.view(branch).guard,target:alt})
  accept('alternative','Mira is at the lighthouse.','alternative')
  const host=await openLocal(repo,undefined,true,root)
  let release=()=>{},received=()=>{}
  const gate=new Promise<void>(resolve=>{release=resolve})
  const held=new Promise<void>(resolve=>{received=resolve})
  try{
    await context.route('**/*',route=>new URL(route.request().url()).origin===host.origin?route.continue():route.abort())
    await context.routeWebSocket('**/*',ws=>ws.close())
    await page.route('**/api/inspect/memory-shadow',async route=>{
      const response=await route.fetch()
      received();await gate
      await route.fulfill({response})
    })
    await page.goto(host.link)
    await openWorkspaceNavigation(page)
    await page.getByRole('link',{name:'Settings',exact:true}).click()
    await page.getByRole('button',{name:'Workspace',exact:true}).click()
    const saved=page.waitForResponse(r=>r.url().endsWith('/api/workspace/preferences')&&r.request().method()==='POST'&&r.ok())
    await page.getByRole('checkbox',{name:'Automatic Memory — Shadow Mode'}).check()
    await saved
    await openWorkspaceNavigation(page)
    await page.getByRole('button',{name:'Race Quay',exact:true}).click()
    await page.getByRole('button',{name:'Inspect prompt',exact:true}).click()
    const dialog=page.getByRole('dialog')
    await dialog.getByText('Automatic Memory — Shadow Mode',{exact:true}).click()
    await dialog.getByLabel('Memory query (optional)').fill('Where is Mira?')
    await dialog.getByRole('button',{name:'Retrieve evidence'}).click()
    await held
    const guard=app.view(branch).guard
    if(op==='branch switch'){
      await dialog.getByRole('button',{name:'Close',exact:true}).click()
      await openWorkspaceNavigation(page)
      await page.getByRole('button',{name:/^Race Quay · /}).click()
      await expect(page.locator('.feed').getByText('Mira is at the station.',{exact:true})).toBeVisible()
      release()
      await page.getByRole('button',{name:'Inspect prompt',exact:true}).click()
      await dialog.getByText('Automatic Memory — Shadow Mode',{exact:true}).click()
      await dialog.getByLabel('Memory query (optional)').fill('Where is Mira?')
      await dialog.getByRole('button',{name:'Retrieve evidence'}).click()
      await expect(dialog.getByText('Mira: station',{exact:true})).toBeVisible()
      await expect(dialog.getByText('Mira: lighthouse',{exact:true})).toHaveCount(0)
      return
    }
    if(op==='edit')app.execute('fixture',{op,key:'change',guard,target:guard.head,text:'Mira is at the bridge.'})
    else app.execute('fixture',{op,key:'change',guard,target:op==='select'?alt:rootRevision})
    release()
    await expect(dialog.getByRole('button',{name:'Retrieve evidence'})).toBeEnabled()
    await expect(dialog.getByText('Mira: lighthouse',{exact:true})).toHaveCount(0)
  }finally{release();await context.close();await host.close();rmSync(root,{recursive:true,force:true})}
})

test('shadow is off by default and reveals only local, rebuildable evidence in both languages',async({page,context})=>{
  const root=mkdtempSync(join(tmpdir(),'tavern-shadow-ui-')), repo=new SqliteRepository(join(root,'stories.sqlite'))
  const app=new Narrative(repo,Date.now)
  const mira=new CharacterLibraryService(repo,()=>false).save({fields:{
    name:'Mira',kind:'character',description:'Synthetic navigator',personality:'Quiet',scenario:'',
    firstMessage:'',alternateGreetings:[],exampleDialogue:'',systemPrompt:'',postHistoryInstructions:'',
    creatorNotes:'',privateNotes:'',creator:'',characterVersion:'',lorebook:null,extensions:{},avatar:null,cover:null
  },tags:[],collections:[]})
  const branch=app.createSession('fixture',{key:'test-ui',title:'Shadow Quay',characterRevision:mira.revision.id,presetFree:true})
  const attempt=app.execute('fixture',{op:'begin',key:'seed',guard:app.view(branch).guard,mode:'normal',text:'The tide turns.'})
  app.finish('fixture',attempt,'Mira is at the lighthouse.','stop')
  app.execute('fixture',{op:'accept',key:'accepted',attempt})
  const host=await openLocal(repo,undefined,true,root)
  try{
    await context.route('**/*',route=>new URL(route.request().url()).origin===host.origin?route.continue():route.abort())
    await context.routeWebSocket('**/*',ws=>ws.close())
    await page.goto(host.link)
    await openWorkspaceNavigation(page)
    await page.getByRole('link',{name:'Settings',exact:true}).click()
    await page.getByRole('button',{name:'Workspace',exact:true}).click()
    const toggle=page.getByRole('checkbox',{name:'Automatic Memory — Shadow Mode'})
    await expect(toggle).not.toBeChecked()
    expect(existsSync(join(root,'memory-shadow-v1.sqlite'))).toBe(false)
    const saved=()=>page.waitForResponse(r=>r.url().endsWith('/api/workspace/preferences')&&r.request().method()==='POST'&&r.ok())
    await Promise.all([saved(),toggle.check()])
    const catalogToggle=page.getByRole('checkbox',{name:'Persistent revision catalog (experimental)'})
    await expect(catalogToggle).not.toBeChecked()
    await Promise.all([saved(),catalogToggle.check()])
    await openWorkspaceNavigation(page)
    await page.getByRole('button',{name:'Shadow Quay',exact:true}).click()
    await page.getByRole('button',{name:'Inspect prompt',exact:true}).click()
    const dialog=page.getByRole('dialog')
    await dialog.getByText('Automatic Memory — Shadow Mode',{exact:true}).click()
    await dialog.getByLabel('Memory query (optional)').fill('Where is Mira?')
    await dialog.getByRole('button',{name:'Retrieve evidence'}).click()
    await expect(dialog.getByText('Mira: lighthouse',{exact:true})).toBeVisible()
    await expect(dialog.getByText('Asserted in the latest narration',{exact:false})).toBeVisible()
    await dialog.getByText('Persistent revision catalog',{exact:true}).click()
    await dialog.getByRole('button',{name:'Check catalog'}).click()
    await expect(dialog.getByText(/Catalog built · 1 eligible revision/)).toBeVisible()
    await dialog.getByRole('button',{name:'Rebuild catalog'}).click()
    await expect(dialog.getByText(/Catalog rebuilt · 1 eligible revision/)).toBeVisible()
    await dialog.getByRole('button',{name:'Rebuild local index'}).click()
    await expect(dialog.getByText('Mira: lighthouse',{exact:true})).toBeVisible()
    await dialog.getByRole('button',{name:'Close',exact:true}).click()
    await openWorkspaceNavigation(page)
    await Promise.all([saved(),page.getByLabel('Language',{exact:true}).selectOption('pt-BR')])
    await page.getByRole('link',{name:'Configurações',exact:true}).click()
    await page.getByRole('button',{name:'Espaço de trabalho',exact:true}).click()
    const ptToggle=page.getByRole('checkbox',{name:'Memória automática — modo sombra'})
    await expect(ptToggle).toBeChecked()
    await Promise.all([saved(),ptToggle.uncheck()])
    expect(existsSync(join(root,'memory-shadow-v1.sqlite'))).toBe(true)
    expect(existsSync(join(root,'memory-catalog.sqlite'))).toBe(true)
    await page.getByRole('button',{name:'Limpar índice do modo sombra'}).click()
    await page.getByRole('button',{name:'Confirmar limpeza do índice'}).click()
    await expect(page.getByText('Índice do modo sombra limpo.',{exact:true})).toBeVisible()
    expect(existsSync(join(root,'memory-catalog.sqlite'))).toBe(false)
    expect(existsSync(join(root,'memory-shadow-v1.sqlite'))).toBe(false)
  }finally{await context.close();await host.close();rmSync(root,{recursive:true,force:true})}
})
