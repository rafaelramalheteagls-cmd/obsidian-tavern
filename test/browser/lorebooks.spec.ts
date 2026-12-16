import {expect,test} from '@playwright/test'
import {mkdtempSync,readFileSync,rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {SqliteRepository} from '../../packages/database/src/index.ts'
import {openLocal} from '../../apps/server/src/http.ts'
import {Narrative} from '../../apps/server/src/index.ts'
import {restrictNetwork} from '../network.ts'
import {openWorkspaceNavigation} from './navigation.ts'

test.beforeAll(()=>restrictNetwork())
const artifactDir='test-results/obs-013.2'
for(const language of ['en','pt-BR'] as const)for(const layout of ['desktop','mobile'] as const){
  test.describe(language+' '+layout,()=>{
    const mobile=layout==='mobile',portuguese=language==='pt-BR'
    test.use({viewport:mobile?{width:390,height:844}:{width:1440,height:900},isMobile:mobile,hasTouch:mobile,deviceScaleFactor:1,locale:language})
    test('creates and edits an inert lorebook in the localized Studio',async({page,context})=>{
      page.setDefaultTimeout(6500)
      const root=mkdtempSync(join(tmpdir(),'tavern-lorebook-studio-'))
      const repo=new SqliteRepository(join(root,'stories.sqlite'),undefined,true)
      const session=new Narrative(repo,Date.now).createSession('fixture',{key:'lorebook-session',title:'Harbor Session',presetFree:true})
      const host=await openLocal(repo,undefined,true,root)
      const label=(english:string,pt:string)=>portuguese?pt:english
      const button=(english:string,pt:string)=>page.getByRole('button',{name:label(english,pt),exact:true})
      const field=(english:string,pt:string)=>page.getByLabel(label(english,pt),{exact:true})
      const text=(english:string,pt:string)=>page.getByRole('textbox',{name:label(english,pt),exact:true})
      const heading=page.getByRole('heading',{name:label('Lorebook Studio','Estúdio de livros de mundo'),exact:true})
      const alerts:string[]=[]
      page.on('pageerror',error=>alerts.push(error.name))
      try{
        await context.route('**/*',route=>new URL(route.request().url()).origin===host.origin?route.continue():route.abort())
        await context.routeWebSocket('**/*',ws=>ws.close())
        await page.addInitScript(locale=>localStorage.setItem('locale',locale),language)
        await page.goto(host.link)
        await openWorkspaceNavigation(page)
        await page.getByRole('link',{name:label('Lorebook Studio','Estúdio de livros de mundo'),exact:true}).click()
        await expect(heading).toBeVisible()
        await button('New lorebook','Novo livro de mundo').click()
        await expect(page.getByRole('heading',{name:label('New lorebook','Novo livro de mundo'),exact:true})).toBeFocused()
        const book=label('Harbor Almanac','Almanaque do porto'),entry=label('Copper Beacon','Farol de cobre')
        await field('Name','Nome').fill(book)
        await text('Description','Descrição').fill(label('Local notes about harbor landmarks.','Notas locais sobre pontos de referência do porto.'))
        await button('Add entry','Adicionar entrada').click()
        await field('Entry label','Rótulo da entrada').fill(entry)
        await field('Primary keys, one per line','Chaves primárias, uma por linha').fill(label('harbor\nbeacon','porto\nfarol'))
        await text('Content','Conteúdo').fill(label('The copper beacon stands above the north quay.','O farol de cobre fica acima do cais norte.'))
        await page.getByRole('combobox',{name:label('Placement','Posicionamento'),exact:true}).selectOption('at-depth')
        await field('Depth','Profundidade').fill('0')
        await button('Save revision','Salvar revisão').click()
        await expect(page.getByRole('status')).toContainText(label('Revision saved.','Revisão salva.'))
        await field('Search lorebooks','Buscar livros de mundo').fill(label('Almanac','Almanaque'))
        await expect(button(book,book)).toBeVisible()
        await button(entry,entry).focus()
        await page.keyboard.press('Enter')
        await expect(text('Content','Conteúdo')).toHaveValue(label('The copper beacon stands above the north quay.','O farol de cobre fica acima do cais norte.'))
        await expect(page.locator('body')).not.toContainText('pair=')
        expect(await page.evaluate(()=>location.hash)).toBe('#lorebooks')
        expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBe(page.viewportSize()!.width)
        if(mobile)await page.locator('#lore-editor').evaluate(element=>element.scrollIntoView({block:'start'}))
        await page.screenshot({path:artifactDir+'/'+layout+'-'+language+'.png',animations:'disabled'})

        if(!mobile&&!portuguese){
          const other=await context.newPage()
          other.setDefaultTimeout(6500)
          await other.goto(host.origin+'/#lorebooks')
          await other.getByRole('button',{name:book,exact:true}).click()
          await other.getByRole('textbox',{name:'Description',exact:true}).fill('Concurrent change')
          await text('Description','Descrição').fill('An updated library description.')
          await button('Save revision','Salvar revisão').click()
          await expect(page.getByRole('status')).toContainText('Revision saved.')
          await other.getByRole('button',{name:'Save revision',exact:true}).click()
          await expect(other.getByRole('alert')).toContainText('changed in another window')
          await expect(other.getByRole('alert')).toBeFocused()
          await other.close()

          await text('Description','Descrição').fill('Discard this draft')
          page.once('dialog',dialog=>dialog.dismiss())
          await button('Bindings','Vínculos').click()
          await expect(text('Description','Descrição')).toHaveValue('Discard this draft')
          await button('Cancel edits','Cancelar edições').click()
          await expect(text('Description','Descrição')).toHaveValue('An updated library description.')

          await button('Review export','Revisar exportação').click()
          const [download]=await Promise.all([page.waitForEvent('download'),button('Download JSON','Baixar JSON').click()])
          const exported=JSON.parse(readFileSync((await download.path())!,'utf8'))
          expect(exported.entries['0']).toMatchObject({comment:entry,depth:0})
          await button('Import and extract','Importar e extrair').click()
          await page.getByLabel('Local JSON file').setInputFiles({name:'bad.json',mimeType:'application/json',buffer:Buffer.from('{}')})
          await button('Preview JSON','Prévia do JSON').click()
          await expect(page.getByRole('alert')).toContainText('Could not complete the request')
          const fixture=JSON.stringify({name:'Fog Chart',api_key:'synthetic-private-value',entries:{0:{uid:0,key:['fog'],content:'Follow the bell.'}}})
          await page.getByLabel('Local JSON file').setInputFiles({name:'fog.json',mimeType:'application/json',buffer:Buffer.from(fixture)})
          await button('Preview JSON','Prévia do JSON').click()
          await expect(page.getByText('Private data removed')).toBeVisible()
          await expect(page.locator('body')).not.toContainText('synthetic-private-value')
          await expect(button('Confirm import','Confirmar importação')).toBeDisabled()
          await page.getByLabel('I reviewed this import and its diagnostics.').check()
          await button('Confirm import','Confirmar importação').click()
          await expect(page.getByRole('heading',{name:'Fog Chart'})).toBeVisible()

          await button('Bindings','Vínculos').click()
          await page.getByRole('combobox',{name:'Binding target'}).selectOption('session:'+session)
          await page.getByRole('combobox',{name:'Lorebook to pin'}).selectOption({label:book})
          await page.getByRole('combobox',{name:'Revision to pin'}).selectOption({label:'1'})
          await button('Set pin','Definir vínculo').click()
          await button('Save bindings','Salvar vínculos').click()
          await expect(page.getByRole('status')).toContainText('Bindings saved.')
          await expect(page.getByText(book+' · Pinned revision 1',{exact:true})).toBeVisible()
          await expect(page.getByText('Session configuration',{exact:true}).locator('..').locator('dd')).toHaveText('2')
          await button('Library','Biblioteca').click()
          await button(book,book).click()
          await button('Archive lorebook','Arquivar livro de mundo').click()
          await field('Show archived','Mostrar arquivados').check()
          await expect(button(book,book)).toBeVisible()
          await button('Restore lorebook','Restaurar livro de mundo').click()
          await field('Show archived','Mostrar arquivados').uncheck()
          await button('Bindings','Vínculos').click()
          await page.getByRole('combobox',{name:'Binding target'}).selectOption('session:'+session)
          await expect(page.getByText(book+' · Pinned revision 1',{exact:true})).toBeVisible()
          await button('Unbind '+book,'').click()
          await button('Save bindings','Salvar vínculos').click()
          await expect(page.getByText(book+' · Pinned revision 1',{exact:true})).toHaveCount(0)
        }
        expect(alerts).toEqual([])
      }finally{await host.close();rmSync(root,{recursive:true,force:true})}
    })
  })
}
