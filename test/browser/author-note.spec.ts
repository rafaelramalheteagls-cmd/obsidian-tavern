import {expect,test} from '@playwright/test'
import {mkdtempSync,writeFileSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {workspaceDefaults} from '../../packages/contracts/src/index.ts'
import {openLocal} from '../../apps/server/src/http.ts'
import {Narrative} from '../../apps/server/src/index.ts'
import {SqliteRepository} from '../../packages/database/src/index.ts'
import {captureGateway} from '../fixtures/compilation.ts'
import {restrictNetwork} from '../network.ts'

test.beforeAll(()=>restrictNetwork())
for(const [viewport,language,interfaceMode] of [[{width:1280,height:900},'en','advanced'],[{width:375,height:760},'pt-BR','simple']] as const)
test('writes, sends, turns off and removes an author’s note · '+language,async({page})=>{
  const t=(en:string,pt:string)=>language==='en'?en:pt
  await page.setViewportSize(viewport)
  const root=mkdtempSync(join(tmpdir(),'tavern-note-'))
  const repo=new SqliteRepository(join(root,'ui.sqlite'),undefined,true),story=new Narrative(repo,Date.now)
  const branch=story.createSession('mock',{key:'scene',title:'Harbor',presetFree:true})
  writeFileSync(join(root,'workspace-preferences.json'),JSON.stringify({...workspaceDefaults,language,interfaceMode}))
  const calls:Parameters<typeof captureGateway>[0]=[]
  const host=await openLocal(repo,captureGateway(calls,8192),true,root)
  try{
    await page.route('**/*',route=>new URL(route.request().url()).origin===host.origin?route.continue():route.abort())
    await page.goto(host.link)
    const panel=page.getByRole('region',{name:t('Author’s note','Nota do autor'),exact:true})
    const details=()=>page.getByRole('button',{name:t('Session details','Detalhes da sessão'),exact:true}).filter({visible:true}).first().click()
    const close=()=>page.getByRole('button',{name:t('Close session details','Fechar detalhes da sessão')}).click()
    await details()
    const text=panel.getByRole('textbox'),depth=panel.getByRole('spinbutton'),save=panel.getByRole('button',{name:t('Save note','Salvar nota')})
    await expect(save).toBeDisabled()
    await expect(depth).toHaveValue('4')
    await expect(panel.getByRole('combobox')).toHaveCount(interfaceMode==='simple'?0:1)
    await text.fill('Keep it tense.')
    await depth.fill('')
    await expect(save).toBeDisabled()
    await depth.fill('0')
    // Closing the details saves it.
    await close()
    await expect.poll(()=>story.view(branch).configuration!.authorNote).toEqual({text:'Keep it tense.',depth:0,role:'system',enabled:true})
    await details()
    await expect(text).toHaveValue('Keep it tense.')
    await expect(panel.getByRole('status')).toHaveText(t('Saved · In use','Salva · Em uso'))
    expect(await panel.evaluate(node=>node.scrollWidth<=node.clientWidth+1)).toBe(true)
    if(process.env.TAVERN_SHOT){await panel.scrollIntoViewIfNeeded();await page.screenshot({path:process.env.TAVERN_SHOT+viewport.width+'-note.png'})}
    await close()
    const send=async(message:string,count:number)=>{
      await page.locator('footer textarea').fill(message)
      await page.locator('footer .primary').click()
      await expect.poll(()=>calls.length).toBe(count)
      await expect(page.locator('footer .stop')).toHaveCount(0)
      return JSON.stringify(calls[count-1])
    }
    expect(await send('First',1)).toContain('Keep it tense.')
    await details()
    await panel.getByRole('checkbox').uncheck()
    await save.click()
    await expect(panel.getByRole('status')).toHaveText(t('Saved · Off','Salva · Desligada'))
    await close()
    expect(await send('Second',2)).not.toContain('Keep it tense.')
    await details()
    await text.fill('')
    await close()
    await details()
    expect(story.view(branch).configuration!.authorNote?.text).toBe('Keep it tense.')
    await panel.getByRole('button',{name:t('Remove note','Remover nota')}).click()
    await expect(panel.getByRole('status')).toHaveText(t('Note removed','Nota removida'))
    expect(story.view(branch).configuration!.authorNote).toBeUndefined()
  }finally{await page.close();await host.close()}
})
