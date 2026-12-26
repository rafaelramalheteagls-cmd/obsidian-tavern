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

const sharp=createRequire(new URL('../../apps/server/package.json',import.meta.url))('sharp') as (input:Buffer)=>{png:()=>{toBuffer:()=>Promise<Buffer>}}
const blank={kind:'character' as const,description:'',personality:'',scenario:'',firstMessage:'',alternateGreetings:[],exampleDialogue:'',
  systemPrompt:'',postHistoryInstructions:'',creatorNotes:'',privateNotes:'',creator:'',characterVersion:'',lorebook:null,extensions:{},avatar:null,cover:null}
const picture=async(name:string,color:string)=>({name:name+'.png',mimeType:'image/png',buffer:await sharp(Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="600" height="900">'+
  '<rect width="600" height="900" fill="'+color+'"/><circle cx="300" cy="330" r="150" fill="#f3d9c4"/><rect x="130" y="500" width="340" height="400" rx="120" fill="#f3d9c4"/></svg>')).png().toBuffer()})

test.beforeAll(()=>restrictNetwork())
for(const [language,mobile,theme] of [['en',false,'classic'],['pt-BR',true,'midnight']] as const)test.describe(language,()=>{
  const pt=language==='pt-BR',t=(en:string,other:string)=>pt?other:en
  test.use({viewport:mobile?{width:375,height:760}:{width:1200,height:900},isMobile:mobile,hasTouch:mobile,deviceScaleFactor:1,locale:language})
  test('a character keeps several pictures and any of them can become the photo',async({page})=>{
    page.setDefaultTimeout(6500)
    const root=mkdtempSync(join(tmpdir(),'gallery-')),repo=new SqliteRepository(join(root,'ui.sqlite'),undefined,true)
    const library=new CharacterLibraryService(repo,()=>true),app=new Narrative(repo,Date.now)
    const mira=library.save({fields:{...blank,name:'Mira Vale',description:'Keeps the lighthouse.',firstMessage:'Mira waves.'},tags:['sea'],collections:[]})
    const branch=app.createSession('mock',{key:'one',title:'Harbor',characterRevision:mira.revision.id,presetFree:true})
    writeFileSync(join(root,'workspace-preferences.json'),JSON.stringify({...workspaceDefaults,language,interfaceMode:'simple',appearance:{profiles:[],active:theme}}))
    const host=await openLocal(repo,undefined,true,root),errors:string[]=[]
    page.on('pageerror',error=>errors.push(error.message))
    const card=page.getByRole('dialog',{name:'Mira Vale',exact:true}),viewer=page.locator('dialog.galleryView')
    const thumbs=card.getByRole('list',{name:t('Gallery','Galeria')}).getByRole('button')
    const head=()=>library.editor(mira.character.id),shot=(name:string)=>page.screenshot({path:'test-results/character-gallery/'+name+'-'+language+'.png',animations:'disabled'})
    const open=()=>page.locator('.feed').getByRole('button',{name:t('Card of ','Ficha de ')+'Mira Vale',exact:true}).first().click()
    const press=(name:string)=>viewer.getByRole('button',{name,exact:true}).click()
    const used=()=>{const state=repo.read();return state.sessionConfigurations[state.sessions[state.branches[branch]!.story]!.configuration]!.characterRevision}
    try{
      await page.route('**/*',route=>new URL(route.request().url()).origin===host.origin?route.continue():route.abort())
      await page.addInitScript(([locale,id])=>{localStorage.setItem('locale',locale!);localStorage.setItem('branch',id!)},[language,branch])
      await page.goto(host.link)
      await open()
      await expect(thumbs).toHaveCount(0)
      const field=card.locator('.galleryAdd input')
      // Several at once. A file that is not an image is reported and does not stop the others.
      await field.setInputFiles([await picture('a','#8a2f3c'),{name:'b.png',mimeType:'image/png',buffer:Buffer.from('no')},await picture('c','#2f5f8a'),await picture('d','#3c7a4a')])
      await expect(thumbs).toHaveCount(3)
      await expect(card.getByRole('alert')).toBeVisible()
      expect(head().revision.number).toBe(1)
      expect(await thumbs.first().locator('img').evaluate((node:HTMLImageElement)=>node.naturalWidth>0)).toBe(true)
      expect(await card.evaluate(node=>node.scrollWidth<=node.clientWidth)).toBe(true)

      await thumbs.first().click()
      await expect(viewer.getByText('1 / 3')).toBeVisible()
      await press(t('Previous picture','Imagem anterior'))
      await expect(viewer.getByText('3 / 3')).toBeVisible()
      await page.keyboard.press('ArrowRight')
      await expect(viewer.getByText('1 / 3')).toBeVisible()
      await expect(viewer.getByRole('button',{name:t('Use as photo','Usar como foto')})).toBeInViewport({ratio:1})
      await expect(viewer.getByRole('button',{name:t('Close','Fechar'),exact:true})).toBeInViewport({ratio:1})
      await shot('viewer')
      // Escape closes only the picture.
      await page.keyboard.press('Escape')
      await expect(viewer).toHaveCount(0)
      await expect(card).toBeVisible()

      // The new photo reaches this chat, which was up to date.
      const first=head().character.gallery![0]!
      await thumbs.first().click()
      await press(t('Use as photo','Usar como foto'))
      await expect(card).toHaveCount(0)
      expect(head().revision.fields.avatar).toBe(first)
      expect(used()).toBe(head().revision.id)
      await expect(page.locator('.feed .avatar img').first()).toHaveAttribute('src',new RegExp(first))
      // A tall photo fills the circle and does not stretch out of it.
      await expect.poll(()=>page.locator('.feed .avatar img').first().evaluate((node:HTMLImageElement)=>{
        const image=node.getBoundingClientRect(),circle=node.parentElement!.getBoundingClientRect()
        return node.naturalHeight>node.naturalWidth&&image.width===image.height&&image.bottom<=circle.bottom&&image.top>=circle.top
      })).toBe(true)
      await open()
      await expect(thumbs).toHaveCount(3)
      await card.getByRole('button',{name:t('See the picture larger','Ver a foto maior')}).click()
      await expect(viewer.getByRole('button',{name:t('Remove','Remover'),exact:true})).toHaveCount(0)
      await press(t('Next picture','Próxima imagem'))
      await press(t('Remove','Remover'))
      await expect(viewer.getByText(t('It cannot be undone.','Não dá para desfazer.'))).toBeVisible()
      await press(t('Remove','Remover'))
      await expect(viewer).toHaveCount(0)
      await expect(thumbs).toHaveCount(2)
      await shot('card')

      // In the editor the choice waits for Save, like the other fields.
      await card.getByRole('button',{name:t('Edit character','Editar personagem')}).click()
      const editor=page.locator('.characterEditor')
      await editor.getByRole('list',{name:t('Gallery','Galeria')}).getByRole('button').last().click()
      await press(t('Use as photo','Usar como foto'))
      await expect(viewer).toHaveCount(0)
      expect(head().revision.fields.avatar).toBe(first)
      // The saved photo stays in sight until then.
      await expect(editor.getByRole('list',{name:t('Gallery','Galeria')}).getByRole('button')).toHaveCount(2)
      await editor.locator('.gallery').scrollIntoViewIfNeeded()
      await shot('editor')
      await editor.getByRole('button',{name:t('Save character','Salvar personagem')}).click()
      await expect.poll(()=>head().revision.fields.avatar).not.toBe(first)
      expect(head().character.gallery).toEqual([first])
      expect(errors).toEqual([])
    }finally{await host.close()}
  })
})
