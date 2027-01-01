import {expect,test} from '@playwright/test'
import {mkdtempSync,rmSync,writeFileSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {workspaceDefaults} from '../../packages/contracts/src/index.ts'
import {SqliteRepository} from '../../packages/database/src/index.ts'
import {CharacterLibraryService} from '../../apps/server/src/characters.ts'
import {Narrative} from '../../apps/server/src/index.ts'
import {openLocal} from '../../apps/server/src/http.ts'
import {playOn} from '../fixtures/play-on.ts'
import {restrictNetwork} from '../network.ts'

test.beforeAll(()=>restrictNetwork())
for(const [language,mobile] of [['en',false],['pt-BR',true]] as const)test.describe(language,()=>{
  test.use({viewport:mobile?{width:390,height:844}:{width:1400,height:900},isMobile:mobile,hasTouch:mobile,deviceScaleFactor:1,locale:language})
  test('the story map shows the paths, opens them and renames them',async({page,context},info)=>{
    page.setDefaultTimeout(6500)
    const t=(en:string,pt:string)=>language==='pt-BR'?pt:en,root=mkdtempSync(join(tmpdir(),'story-map-')),owner='fixture'
    const repo=new SqliteRepository(join(root,'stories.sqlite'),undefined,true),app=new Narrative(repo,Date.now)
    const card=new CharacterLibraryService(repo,()=>false).save({fields:{name:'Nell',kind:'character',description:'',personality:'',scenario:'',firstMessage:t('The quay is quiet.','O cais está quieto.'),
      alternateGreetings:[],exampleDialogue:'',systemPrompt:'',postHistoryInstructions:'',creatorNotes:'',privateNotes:'',creator:'',characterVersion:'',lorebook:null,extensions:{},avatar:null,cover:null},tags:[],collections:[]})
    const main=app.createSession(owner,{key:'map',title:t('Quay','Cais'),characterRevision:card.revision.id,presetFree:true})
    let step=0
    const say=(branch:string,lines:string[][])=>playOn(repo,branch,()=>Date.now()-100_000+step++,lines)
    const fork=(from:string,number:number)=>String(app.execute(owner,{op:'fork',key:'fork-'+step++,guard:app.view(from).guard,target:app.view(from).history[number-1]!.id}))
    const long=t('It rains over the quay. ','Chove sobre o cais. ').repeat(20)
    say(main,Array.from({length:160},(_,index)=>[(index+1)+'. '+long]))
    const boat=fork(main,20)
    say(boat,[[t('I take the boat.','Pego o barco.')],[t('The boat leaks.','O barco vaza.'),t('The boat sings.','O barco canta.')]])
    let deep=boat
    for(let index=0;index<5;index++){deep=fork(deep,22+index);say(deep,[[t('Turn ','Curva ')+(index+1)]])}
    for(let index=0;index<12;index++)say(fork(main,(index+3)*10),[[t('Detour ','Desvio ')+(index+1)]])
    writeFileSync(join(root,'workspace-preferences.json'),JSON.stringify({...workspaceDefaults,language,interfaceMode:'simple'}))
    const host=await openLocal(repo,undefined,true,root),errors:string[]=[]
    page.on('pageerror',error=>errors.push(error.message))
    const map=page.getByRole('dialog',{name:t('Story map','Mapa da história')}),path=(name:string)=>map.locator('.mapPath').filter({has:page.locator(':scope>.mapCard',{hasText:name})}).last()
    const openMap=async()=>{
      await page.getByRole('button',{name:t('Session details','Detalhes da sessão'),exact:true}).filter({visible:true}).first().click()
      await page.getByRole('button',{name:t('Story map','Mapa da história'),exact:true}).click()
      await expect(map.locator('.mapPath').first()).toBeVisible()
    }
    try{
      await context.addInitScript(id=>localStorage.setItem('branch',localStorage.getItem('branch')??id),main)
      await page.goto(host.link)
      await expect(page.locator('.feed [data-message]').last()).toBeVisible()
      await openMap()
      await expect(map.locator('.mapPath')).toHaveCount(19)
      await expect(map.locator('[aria-current=true]')).toHaveAccessibleName(t('Open Main','Abrir Principal'))
      await expect(map.locator('.mapPoint').first()).toContainText(t('After message 20:','Depois da mensagem 20:'))
      await expect(map.locator('.mapPoint').nth(1)).toContainText(t('2 versions','2 versões'))
      // Nothing spills sideways, also five paths deep.
      expect(await map.evaluate(el=>el.scrollWidth-el.clientWidth)).toBeLessThanOrEqual(1)
      expect(await map.locator('.mapCard').evaluateAll(cards=>Math.min(...cards.map(card=>card.getBoundingClientRect().width)))).toBeGreaterThan(200)
      await page.screenshot({path:info.outputPath('map.png')})
      // Rename, and back on the map.
      await path(t('I take the boat.','Pego o barco.')).locator(':scope>.mapCard').getByRole('button',{name:t('Rename','Renomear')}).click()
      await page.getByRole('textbox',{name:t('Name','Nome')}).fill(t('By boat','De barco'))
      await page.getByRole('button',{name:t('Save','Salvar'),exact:true}).click()
      await expect(map.getByRole('button',{name:t('Open By boat','Abrir De barco'),exact:true})).toBeVisible()
      // Where it leaves: the message that both share, of the path it opens.
      await map.getByRole('button',{name:t('Where it leaves: By boat','Onde se separa: De barco'),exact:true}).click()
      await expect(map).toBeHidden()
      const shared=page.locator('[data-message="'+app.view(main).history[19]!.id+'"]')
      await expect(shared).toBeFocused()
      await expect(shared).toBeInViewport()
      expect(await page.evaluate(()=>localStorage.getItem('branch'))).toBe(boat)
      // By keyboard, to the end of another path.
      await openMap()
      await expect(map.locator('[aria-current=true]')).toHaveAccessibleName(t('Open By boat','Abrir De barco'))
      await path(t('Detour 12','Desvio 12')).locator('.mapOpen').focus()
      await page.keyboard.press('Enter')
      await expect(map).toBeHidden()
      await expect(page.locator('.feed [data-message]').last()).toContainText(t('Detour 12','Desvio 12'))
      await expect(page.locator('.feed [data-message]').last()).toBeInViewport()
      expect(errors).toEqual([])
    }finally{await page.close();await host.close();rmSync(root,{recursive:true,force:true})}
  })
})
