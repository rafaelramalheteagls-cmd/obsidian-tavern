import {expect,test,type Locator} from '@playwright/test'
import {mkdtempSync,rmSync,writeFileSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {workspaceDefaults} from '../../packages/contracts/src/index.ts'
import {openLocal} from '../../apps/server/src/http.ts'
import {Narrative} from '../../apps/server/src/index.ts'
import {SqliteRepository} from '../../packages/database/src/index.ts'
import {restrictNetwork} from '../network.ts'
import {closeDetails,openDetails,openWorkspaceNavigation} from './navigation.ts'

test.beforeAll(()=>restrictNetwork())
for(const [language,layout] of [['en','desktop'],['pt-BR','mobile']] as const)test.describe(language+' '+layout,()=>{
  const mobile=layout==='mobile',pt=language==='pt-BR',t=(en:string,other:string)=>pt?other:en
  test.use({viewport:mobile?{width:375,height:760}:{width:1280,height:900},isMobile:mobile,hasTouch:mobile,deviceScaleFactor:1,locale:language})
  test('names, pins, hides, removes, brings back and moves between versions',async({page,context})=>{
    page.setDefaultTimeout(6500)
    const root=mkdtempSync(join(tmpdir(),'everyday-')),repo=new SqliteRepository(join(root,'stories.sqlite'),undefined,true),story=new Narrative(repo,Date.now)
    const harbor=story.createSession('mock',{key:'harbor',title:'Harbor',presetFree:true})
    const last=()=>story.view(harbor).guard
    story.execute('mock',{op:'import',key:'history',guard:last(),turns:['Good morning.','The harbor sleeps.','I open the door.','A bell rings.'].map((text,index)=>
      ({role:index%2?'assistant' as const:'user' as const,texts:index===3?[text,'A gull cries.','The rain stops.']:[text],selected:0,at:Date.UTC(2024,2,index+1,12)}))})
    story.execute('mock',{op:'fork',key:'fork',guard:last(),target:last().head})
    story.createSession('mock',{key:'library',title:'Library',presetFree:true})
    writeFileSync(join(root,'workspace-preferences.json'),JSON.stringify({...workspaceDefaults,language,interfaceMode:'simple',messageTimes:true}))
    const host=await openLocal(repo,undefined,true,root,undefined,[],{welcome:false}),errors:string[]=[],asked:string[]=[]
    page.on('pageerror',error=>errors.push(error.message))
    page.on('dialog',dialog=>{asked.push(dialog.message());void dialog.accept()})
    const list=page.locator('.chronicleNav nav'),row=(title:string)=>list.locator('.chatRow').filter({hasText:title}),dialog=page.getByRole('dialog')
    const heading=page.locator('.tavernHeader h1'),messages=page.locator('.feed [data-message]:not([data-message="opening"])')
    const options=async(name:string,choice:string)=>{
      await openWorkspaceNavigation(page)
      await list.getByRole('button',{name:t('Options of','Opções de')+' '+name,exact:true}).click()
      await list.getByRole('button',{name:choice,exact:true}).click()
    }
    const act=async(message:Locator,name:string)=>{
      await message.getByRole('button',{name:t('More message actions','Mais ações da mensagem')}).click()
      await message.getByRole('button',{name,exact:true}).click()
    }
    const shot=(name:string)=>page.screenshot({path:'test-results/everyday/'+name+'-'+layout+'.png',animations:'disabled'})
    try{
      await context.route('**/*',route=>new URL(route.request().url()).origin===host.origin?route.continue():route.abort())
      await page.addInitScript(locale=>localStorage.setItem('locale',locale),language)
      await page.goto(host.link)
      await openWorkspaceNavigation(page)
      await expect(list.locator('.chatOpen').first()).toContainText('Library')
      await expect(row('Harbor').first()).toContainText('A bell rings.')

      // Pinned chats come first, branches right after their chat.
      await options('Harbor',t('Pin','Fixar'))
      await expect(list.locator('.chatOpen').first()).toContainText('Harbor')
      await expect(list.getByRole('img',{name:t('Pinned','Fixada')})).toHaveCount(1)
      await options('Harbor',t('Rename','Renomear'))
      await dialog.getByRole('textbox').fill('The old harbor')
      await dialog.getByRole('button',{name:t('Save','Salvar')}).click()
      await expect(dialog).toHaveCount(0)
      await options('The old harbor · '+t('Branch','Ramificação'),t('Rename','Renomear'))
      await dialog.getByRole('textbox').fill('She stays')
      await dialog.getByRole('button',{name:t('Save','Salvar')}).click()
      await expect(row('She stays · The old harbor')).toHaveCount(1)
      await openWorkspaceNavigation(page)
      await shot('list')
      await list.locator('.chatOpen').first().click()
      await expect(heading).toHaveText('The old harbor')
      await page.locator('.tavernHeader').getByRole('button',{name:t('Rename chat','Renomear conversa')}).click()
      await expect(dialog.getByRole('textbox')).toHaveValue('The old harbor')
      await dialog.getByRole('textbox').press('Escape')
      await expect(dialog).toHaveCount(0)
      await expect(messages.first().locator('time')).toContainText('2024'.slice(2))

      // Versions: the arrows of the keyboard, or a finger over the last reply. The end never asks for a new one.
      const move=async(step:-1|1)=>{
        if(!mobile){await page.locator('footer textarea').focus();await page.keyboard.press(step>0?'ArrowRight':'ArrowLeft');return}
        await messages.last().evaluate((node,step)=>{
          const send=(type:string,x:number)=>{
            const touch=new Touch({identifier:1,target:node,clientX:x,clientY:300})
            node.dispatchEvent(new TouchEvent(type,{bubbles:true,touches:type==='touchend'?[]:[touch],changedTouches:[touch]}))
          }
          send('touchstart',180);send('touchend',180-step*100)
        },step)
      }
      await expect(messages.last()).toContainText('A bell rings.')
      await move(1);await expect(messages.last()).toContainText('A gull cries.')
      await move(1);await expect(messages.last()).toContainText('The rain stops.')
      await move(1)
      await expect(page.getByText(t('This is the newest version.','Esta é a versão mais nova.'))).toBeVisible()
      await move(-1);await expect(messages.last()).toContainText('A gull cries.')
      if(!mobile){
        await page.locator('footer textarea').fill('Hi')
        await page.keyboard.press('ArrowLeft')
        await page.waitForTimeout(200)
        await expect(messages.last()).toContainText('A gull cries.')
        await page.locator('footer textarea').fill('')
      }

      // Hidden from the AI, and back.
      await act(messages.nth(1),t('Hide from the AI','Esconder da IA'))
      await expect(messages.nth(1)).toContainText(t('Hidden from the AI','Escondida da IA'))
      await expect(messages).toHaveCount(4)
      await shot('hidden')
      await messages.nth(1).getByRole('button',{name:t('Show to the AI','Mostrar para a IA')}).click()
      await expect(messages.nth(1)).not.toContainText(t('Hidden from the AI','Escondida da IA'))

      // Removed: only that message goes, and the details can bring it back.
      await act(messages.nth(1),t('Delete message','Apagar mensagem'))
      await expect(messages).toHaveCount(3)
      expect(asked.at(-1)).toContain(t('Only it leaves the chat','Só ela sai da conversa'))
      await expect(page.locator('.feed')).not.toContainText('The harbor sleeps.')
      await openDetails(page,pt)
      await expect(page.getByText(t('1 deleted message','1 mensagem apagada'))).toBeVisible()
      await shot('details')
      await page.getByRole('button',{name:t('Bring back','Trazer de volta')}).click()
      await expect(messages).toHaveCount(4)
      await closeDetails(page,pt)
      await act(messages.last(),t('Delete message','Apagar mensagem'))
      await expect(messages).toHaveCount(3)
      expect(asked.at(-1)).toContain(t('Recovery','Recuperação'))
      expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true)
      expect(errors).toEqual([])
    }finally{await host.close();rmSync(root,{recursive:true,force:true})}
  })

  test('a new chat like this one starts from its character',async({page,context})=>{
    page.setDefaultTimeout(6500)
    const root=mkdtempSync(join(tmpdir(),'everyday-')),repo=new SqliteRepository(join(root,'stories.sqlite'),undefined,true)
    writeFileSync(join(root,'workspace-preferences.json'),JSON.stringify({...workspaceDefaults,language,interfaceMode:'simple'}))
    const host=await openLocal(repo,undefined,true,root,undefined,[],{welcome:false}),errors:string[]=[]
    page.on('pageerror',error=>errors.push(error.message))
    try{
      await context.route('**/*',route=>new URL(route.request().url()).origin===host.origin?route.continue():route.abort())
      await page.addInitScript(locale=>localStorage.setItem('locale',locale),language)
      await page.goto(host.link)
      await page.getByRole('button',{name:t('New chat','Nova conversa'),exact:true}).filter({visible:true}).first().click()
      await page.getByRole('dialog').getByRole('button',{name:/^(Chat with|Conversar com) /}).first().click()
      await expect(page.getByRole('dialog')).toHaveCount(0)
      const heading=page.locator('.tavernHeader h1'),name=await heading.innerText(),first=Object.keys(repo.read().sessions)
      await openDetails(page,pt)
      await page.getByRole('button',{name:t('New chat like this','Nova conversa igual')}).filter({visible:true}).click()
      await expect.poll(()=>Object.keys(repo.read().sessions).length).toBe(first.length+1)
      await expect(heading).toHaveText(name)
      // The chat the app starts with has no character.
      const {sessions,sessionConfigurations}=repo.read(),of=Object.values(sessions).flatMap(session=>sessionConfigurations[session.configuration]!.characterRevision??[])
      expect(of).toHaveLength(2)
      expect(new Set(of).size).toBe(1)
      expect(errors).toEqual([])
    }finally{await host.close();rmSync(root,{recursive:true,force:true})}
  })
})
