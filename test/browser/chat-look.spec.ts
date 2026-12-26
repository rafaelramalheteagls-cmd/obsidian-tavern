import {expect,test} from '@playwright/test'
import {mkdtempSync,writeFileSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {createRequire} from 'node:module'
import {workspaceDefaults} from '../../packages/contracts/src/index.ts'
import {SqliteRepository} from '../../packages/database/src/index.ts'
import {CharacterLibraryService} from '../../apps/server/src/characters.ts'
import {openLocal} from '../../apps/server/src/http.ts'
import {Narrative} from '../../apps/server/src/index.ts'
import {restrictNetwork} from '../network.ts'
import {closeDetails,openDetails} from './navigation.ts'

const sharp=createRequire(new URL('../../apps/server/package.json',import.meta.url))('sharp') as (input:Buffer)=>{png:()=>{toBuffer:()=>Promise<Buffer>}}
const blank={kind:'character' as const,description:'',personality:'',scenario:'',firstMessage:'',alternateGreetings:[],exampleDialogue:'',
  systemPrompt:'',postHistoryInstructions:'',creatorNotes:'',privateNotes:'',creator:'',characterVersion:'',lorebook:null,extensions:{},avatar:null,cover:null}
/** A bright and busy picture, the hardest case for the text on top. */
const picture=(a:string,b:string)=>sharp(Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="600" height="900"><defs><pattern id="p" width="120" height="120" patternUnits="userSpaceOnUse">'+
  '<rect width="120" height="120" fill="'+a+'"/><circle cx="60" cy="60" r="38" fill="'+b+'"/></pattern></defs><rect width="600" height="900" fill="url(#p)"/></svg>')).png().toBuffer()

test.beforeAll(()=>restrictNetwork())
for(const [language,mobile,theme] of [['en',false,'classic'],['pt-BR',true,'midnight'],['en',true,'parchment']] as const)test.describe(language+' '+theme,()=>{
  const pt=language==='pt-BR',t=(en:string,other:string)=>pt?other:en
  test.use({viewport:mobile?{width:375,height:760}:{width:1200,height:900},isMobile:mobile,hasTouch:mobile,deviceScaleFactor:1,locale:language})
  test('the owner chooses the image behind the chat and the message style',async({page})=>{
    page.setDefaultTimeout(6500)
    const root=mkdtempSync(join(tmpdir(),'chat-look-')),repo=new SqliteRepository(join(root,'ui.sqlite'),undefined,true)
    const app=new Narrative(repo,Date.now),mira=new CharacterLibraryService(repo,()=>false).save({fields:{...blank,name:'Mira Vale',firstMessage:'*Mira waves.* "You came back."'},tags:[],collections:[]})
    const branch=app.createSession('mock',{key:'one',title:'Harbor',characterRevision:mira.revision.id,presetFree:true})
    for(const [text,reply] of [['Hello.','"Sit down," she says, and pours the tea. The lamp turns twice before she speaks again.'],['I look at the sea and wait for her to go on.','*The wind answers first.*']]){
      const id=app.execute('mock',{op:'begin',guard:app.view(branch).guard,key:crypto.randomUUID(),mode:'normal',text:text!})
      app.finish('mock',id,reply!,'stop');app.execute('mock',{op:'accept',attempt:id,key:crypto.randomUUID()})
    }
    const other=app.createSession('mock',{key:'two',title:'Other',characterRevision:mira.revision.id,presetFree:true})
    writeFileSync(join(root,'workspace-preferences.json'),JSON.stringify({...workspaceDefaults,language,interfaceMode:'simple',appearance:{profiles:[],active:theme}}))
    const host=await openLocal(repo,undefined,true,root),errors:string[]=[]
    page.on('pageerror',error=>errors.push(error.message))
    const dialog=page.getByRole('dialog',{name:t('Look of the chat','Visual da conversa'),exact:true}),image=page.locator('.workspace>.chatBackdrop img')
    const look=async()=>{await openDetails(page,pt);await page.getByRole('button',{name:t('Message style and image','Estilo e imagem de fundo'),exact:true}).last().click();await expect(dialog).toBeVisible()}
    const done=async()=>{await dialog.getByRole('button',{name:t('Done','Pronto'),exact:true}).click();await closeDetails(page,pt)}
    const put=async(a:string,b:string)=>dialog.locator('input[type=file]').setInputFiles({name:'sea.png',mimeType:'image/png',buffer:await picture(a,b)})
    const shot=(name:string)=>page.screenshot({path:'test-results/chat-look/'+name+'-'+theme+'.png',animations:'disabled'})
    const shown=()=>image.evaluate((node:HTMLImageElement)=>node.complete&&node.naturalWidth>0)
    const go=async(id:string)=>{await page.evaluate(id=>localStorage.setItem('branch',id),id);await page.reload();await expect(page.locator('.feed .row').first()).toBeVisible()}
    try{
      await page.route('**/*',route=>new URL(route.request().url()).origin===host.origin?route.continue():route.abort())
      await page.addInitScript(([locale,id])=>{localStorage.setItem('locale',locale!);if(!localStorage.getItem('branch'))localStorage.setItem('branch',id!)},[language,branch])
      await page.goto(host.link)
      await expect(page.locator('.feed .row')).toHaveCount(5)
      await expect(image).toHaveCount(0)

      await look()
      // Opening the picker and leaving it keeps the window; Escape closes it.
      await dialog.locator('input[type=file]').dispatchEvent('cancel',{bubbles:true})
      await expect(dialog).toBeVisible()
      await page.keyboard.press('Escape')
      await expect(dialog).toHaveCount(0)
      await closeDetails(page,pt)
      await look()
      await put('#ffffff','#e0402a')
      await expect(dialog.locator('.lookPreview img')).toBeVisible()
      await shot('window')
      // The veil has the page color on every theme, and the last button is on the screen without scrolling.
      expect(await dialog.locator('.chatBackdrop span').evaluate(node=>getComputedStyle(node).backgroundColor)).not.toBe('rgba(0, 0, 0, 0)')
      await expect(dialog.getByRole('button',{name:t('Done','Pronto'),exact:true})).toBeInViewport({ratio:1})
      const scope=(await dialog.getByLabel(t('Only in this chat','Só nesta conversa')).boundingBox())!
      expect(scope.width).toBeLessThan(30)
      expect(await dialog.evaluate(node=>node.scrollWidth<=node.clientWidth)).toBe(true)
      await done()
      await expect.poll(shown).toBe(true)
      const general=await image.getAttribute('src')
      await shot('image')
      expect(await page.locator('.workspace>.chatBackdrop span').evaluate(node=>[getComputedStyle(node).backgroundColor!=='rgba(0, 0, 0, 0)',getComputedStyle(node).opacity])).toEqual([true,'0.75'])
      // The image is really visible: the page color no longer covers the messages' area.
      expect(await page.locator('.feed').evaluate(node=>getComputedStyle(node).backgroundColor)).toBe('rgba(0, 0, 0, 0)')

      // An image for this chat only. The other chat keeps the general one.
      await look()
      await dialog.getByLabel(t('Only in this chat','Só nesta conversa')).check()
      await put('#2040c0','#50e0a0')
      await expect(image).not.toHaveAttribute('src',general!)
      const own=await image.getAttribute('src')
      const slider=dialog.getByLabel(t('Soften the image','Suavizar a imagem'))
      await slider.focus();await slider.press('End');await slider.blur()
      await expect.poll(async()=>page.locator('.workspace>.chatBackdrop span').evaluate(node=>(node as HTMLElement).style.opacity)).toBe('0.95')
      await done()
      await go(other)
      await expect(image).toHaveAttribute('src',general!)
      await go(branch)
      await expect(image).toHaveAttribute('src',own!)
      await look()
      await dialog.getByRole('button',{name:t('Remove image','Remover imagem')}).click()
      await expect(image).toHaveCount(0)
      await dialog.getByLabel(t('The same in all chats','A mesma em todas as conversas')).check()
      await expect(image).toHaveAttribute('src',general!)
      await slider.focus();await slider.press('Home');for(let i=0;i<7;i++)await slider.press('ArrowRight');await slider.blur()

      // Styles
      const rows=page.locator('.feed .row'),box=async(index:number)=>(await rows.nth(index).locator('>div').boundingBox())!
      await dialog.getByRole('radio',{name:t('Bubbles','Balões')}).check()
      await done()
      const feed=(await page.locator('.feed .inner').boundingBox())!
      expect((await box(1)).x).toBeGreaterThan(feed.x+20)
      // The picture is on the outer side: left of the character's bubble, right of the owner's.
      const face=async(index:number)=>(await rows.nth(index).locator('>.avatar').boundingBox())!
      expect((await face(0)).x).toBeLessThan((await box(0)).x)
      expect((await face(1)).x).toBeGreaterThan((await box(1)).x+(await box(1)).width)
      expect(await page.locator('.feed').evaluate(node=>node.scrollWidth<=node.clientWidth)).toBe(true)
      if(mobile){
        const tops=await page.locator('.feed .alternatives>button').evaluateAll(nodes=>nodes.map(node=>Math.round(node.getBoundingClientRect().top)))
        expect(tops.length).toBeGreaterThan(2)
        expect(new Set(tops).size).toBe(1)
      }
      await shot('bubbles')
      await look()
      await dialog.getByRole('radio',{name:t('Document','Documento')}).check()
      await done()
      await expect(rows.first().locator('>.avatar')).toBeHidden()
      await expect(rows.first().getByRole('heading',{name:/Mira Vale/})).toBeVisible()
      await shot('document')
      // Everything is still there after the app opens again.
      await go(branch)
      await expect(page.locator('.shell')).toHaveAttribute('data-messages','document')
      await expect(image).toHaveAttribute('src',general!)
      expect(errors).toEqual([])
    }finally{await host.close()}
  })
})
