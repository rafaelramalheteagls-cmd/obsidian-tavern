import {expect,test} from '@playwright/test'
import {mkdtempSync,readFileSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {openLocal} from '../../apps/server/src/http.ts'
import {Narrative} from '../../apps/server/src/index.ts'
import {ChronicleService} from '../../apps/server/src/chronicles.ts'
import {SqliteRepository} from '../../packages/database/src/index.ts'
import {restrictNetwork} from '../network.ts'

test.beforeAll(()=>restrictNetwork())
for(const viewport of [{width:1280,height:800},{width:375,height:760}])
test('finds a message in another chat, opens it there, and exports the chat · '+viewport.width,async({page})=>{
  await page.setViewportSize(viewport)
  const root=mkdtempSync(join(tmpdir(),'tavern-chat-search-'))
  const repo=new SqliteRepository(join(root,'ui.sqlite'),undefined,true),story=new Narrative(repo,Date.now)
  const chronicles=new ChronicleService(story,()=>false,()=>false)
  const campaign=chronicles.campaign({title:'Harbor',description:'',cover:null,character:null,defaultCharacterRevision:null,defaultPersonaRevision:null}).id
  const chat=(title:string)=>chronicles.create('mock',{title,key:title.replaceAll(/\W/g,''),campaign,provider:null,opening:{kind:'empty'}}).branch
  const old=chat('Old: harbor'),current=chat('Current')
  const turn=(branch:string,n:number,reply:string)=>{
    const id=story.execute('mock',{op:'begin',guard:story.view(branch).guard,key:branch.slice(0,20)+n,mode:'normal',text:'Question '+n})
    story.finish('mock',id,reply,'stop')
    story.execute('mock',{op:'accept',attempt:id,key:branch.slice(0,20)+'a'+n})
  }
  for(let n=0;n<16;n++)turn(old,n,n===4?'The hidden CAFÉ opens at dusk.':'Waves roll in. '.repeat(20))
  turn(current,1,'Quiet here.')
  const host=await openLocal(repo,undefined,true,root)
  try{
    await page.route('**/*',route=>new URL(route.request().url()).origin===host.origin?route.continue():route.abort())
    await page.addInitScript(branch=>localStorage.setItem('branch',branch),current)
    await page.goto(host.link)
    await expect(page.locator('.feed .messageBody')).toHaveCount(2)
    // Without a character, nobody of the sample chat is named.
    await expect(page.locator('.feed')).toContainText('Narrator');await expect(page.locator('.feed')).not.toContainText('Mira')
    await page.locator('.tavernToolStrip').or(page.locator('#workspace-navigation')).getByRole('button',{name:'Search library'}).filter({visible:true}).first().click()
    const finder=page.getByRole('dialog',{name:'Search library'})
    await finder.getByRole('textbox').fill('cafe hidden')
    await finder.getByRole('button',{name:'Search the text of messages'}).click()
    await expect(finder.getByRole('status')).toHaveText('Results · 1')
    await expect(finder.locator('mark')).toHaveText('hidden')
    if(process.env.TAVERN_SHOT)await page.screenshot({path:process.env.TAVERN_SHOT+viewport.width+'-find.png'})
    expect(await finder.locator('.finderBody,.finderResults,.finderRow').evaluateAll(nodes=>nodes.every(node=>node.scrollWidth<=node.clientWidth+1))).toBe(true)
    await finder.getByRole('combobox',{name:'Where to search'}).selectOption('chat')
    await expect(finder.getByText('No message has these words.')).toBeVisible()
    await finder.getByRole('combobox',{name:'Where to search'}).selectOption('active')
    await finder.locator('.finderRow').click()
    await expect(finder).toHaveCount(0)
    const message=page.locator('.feed .row').filter({hasText:'The hidden CAFÉ opens at dusk.'})
    await expect(message).toBeInViewport()
    await expect(message).toBeFocused()
    // It stays there: nothing pulls the feed back to its end.
    await page.waitForTimeout(400)
    await expect(message).toBeInViewport()
    await expect(page.locator('.feed .row').last()).not.toBeInViewport()
    if(process.env.TAVERN_SHOT)await page.screenshot({path:process.env.TAVERN_SHOT+viewport.width+'-jump.png'})

    const panel=page.getByRole('region',{name:'Export this chat'})
    if(!await panel.isVisible())await page.getByRole('button',{name:/^(Details|Session details)$/}).filter({visible:true}).first().click()
    const text=page.waitForEvent('download')
    await panel.getByRole('button',{name:'Text file'}).click()
    const saved=await text
    expect(saved.suggestedFilename()).toBe('Old harbor.txt')
    expect(readFileSync(await saved.path(),'utf8')).toContain(':\nThe hidden CAFÉ opens at dusk.\n')
    const log=page.waitForEvent('download')
    await panel.getByRole('button',{name:'SillyTavern'}).click()
    expect((await log).suggestedFilename()).toBe('Old harbor.jsonl')
    await panel.scrollIntoViewIfNeeded()
    if(process.env.TAVERN_SHOT)await page.screenshot({path:process.env.TAVERN_SHOT+viewport.width+'-export.png'})
  }finally{await page.close();await host.close()}
})
