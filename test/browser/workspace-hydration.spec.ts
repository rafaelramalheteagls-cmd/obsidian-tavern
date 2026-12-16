import {expect,test} from '@playwright/test'
import {mkdtempSync,readFileSync,rmSync,writeFileSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {workspaceDefaults} from '../../packages/contracts/src/index.ts'
import {MemoryRepository} from '../../packages/database/src/index.ts'
import {openLocal} from '../../apps/server/src/http.ts'
import {restrictNetwork} from '../network.ts'
import {openWorkspaceNavigation} from './navigation.ts'

test.beforeAll(()=>restrictNetwork())
test('loads saved preferences before exposing controls, then persists a language edit',async({page,context})=>{
  const root=mkdtempSync(join(tmpdir(),'tavern-hydration-'))
  writeFileSync(join(root,'workspace-preferences.json'),JSON.stringify({...workspaceDefaults,left:2}))
  const host=await openLocal(new MemoryRepository(),undefined,true,root)
  let received!:()=>void,release!:()=>void
  const requested=new Promise<void>(resolve=>{received=resolve})
  const released=new Promise<void>(resolve=>{release=resolve})
  let first=true
  try{
    await page.setViewportSize({width:1920,height:1080})
    await context.route('**/*',async route=>{
      const url=new URL(route.request().url())
      if(url.origin!==host.origin)return route.abort()
      if(first&&url.pathname==='/api/workspace/preferences'&&route.request().method()==='GET'){
        first=false
        received()
        await released
      }
      await route.continue()
    })
    await context.routeWebSocket('**/*',ws=>ws.close())
    await page.goto(host.link)
    await requested
    await expect(page.getByLabel('Language',{exact:true})).toHaveCount(0)
    const loaded=page.waitForResponse(r=>r.url().endsWith('/api/workspace/preferences')&&r.request().method()==='GET'&&r.ok())
    release()
    await loaded
    const shell=page.locator('.shell')
    await expect(shell).toHaveAttribute('data-left-width','2')
    await openWorkspaceNavigation(page)
    await page.getByLabel('Language',{exact:true}).selectOption('pt-BR')
    await expect(page.locator('html')).toHaveAttribute('lang','pt-BR')
    await expect.poll(()=>JSON.parse(readFileSync(join(root,'workspace-preferences.json'),'utf8')).language).toBe('pt-BR')
    await page.reload()
    await expect(shell).toHaveAttribute('data-left-width','2')
    await expect(page.locator('html')).toHaveAttribute('lang','pt-BR')
  }finally{
    release()
    try {
      await context.close()
    } finally {
      await host.close()
    }
    rmSync(root,{recursive:true,force:true})
  }
})
