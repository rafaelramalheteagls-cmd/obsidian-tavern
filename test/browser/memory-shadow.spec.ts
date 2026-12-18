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
    await openWorkspaceNavigation(page)
    await page.getByRole('button',{name:'Shadow Quay',exact:true}).click()
    await page.getByRole('button',{name:'Inspect prompt',exact:true}).click()
    const dialog=page.getByRole('dialog')
    await dialog.getByText('Automatic Memory — Shadow Mode',{exact:true}).click()
    await dialog.getByLabel('Memory query (optional)').fill('Where is Mira?')
    await dialog.getByRole('button',{name:'Retrieve evidence'}).click()
    await expect(dialog.getByText('Mira: lighthouse',{exact:true})).toBeVisible()
    await expect(dialog.getByText('Confirmed in narration',{exact:false})).toBeVisible()
    await dialog.getByRole('button',{name:'Rebuild local index'}).click()
    await expect(dialog.getByText('Mira: lighthouse',{exact:true})).toBeVisible()
    await dialog.getByRole('button',{name:'Close',exact:true}).click()
    await openWorkspaceNavigation(page)
    await Promise.all([saved(),page.getByLabel('Language',{exact:true}).selectOption('pt-BR')])
    await page.getByRole('link',{name:'Configurações',exact:true}).click()
    await page.getByRole('button',{name:'Espaço de trabalho',exact:true}).click()
    await expect(page.getByRole('checkbox',{name:'Memória automática — modo sombra'})).toBeChecked()
  }finally{await context.close();await host.close();rmSync(root,{recursive:true,force:true})}
})
