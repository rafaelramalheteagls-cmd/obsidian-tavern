import {test,expect} from '@playwright/test'
import {mkdtempSync,writeFileSync} from 'node:fs'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import {workspaceDefaults} from '../../packages/contracts/src/index.ts'
import {SqliteRepository} from '../../packages/database/src/index.ts'
import {CharacterLibraryService} from '../../apps/server/src/characters.ts'
import {openLocal} from '../../apps/server/src/http.ts'
import {Narrative} from '../../apps/server/src/index.ts'
import {restrictNetwork} from '../network.ts'
import {openSettingsPart} from './navigation.ts'

const blank={kind:'character' as const,description:'',personality:'',scenario:'',firstMessage:'',alternateGreetings:[],exampleDialogue:'',
  systemPrompt:'',postHistoryInstructions:'',creatorNotes:'',privateNotes:'',creator:'',characterVersion:'',lorebook:null,extensions:{},avatar:null,cover:null}
type Probe=Window&{alerts:string[];elsewhere:boolean;armed:string}

test.beforeAll(()=>restrictNetwork())
for(const phone of [false,true])test.describe(phone?'phone':'computer',()=>{
  const pt=phone,t=(en:string,other:string)=>pt?other:en,language=pt?'pt-BR':'en'
  test.use({viewport:phone?{width:390,height:844}:{width:1100,height:900},isMobile:phone,hasTouch:phone,deviceScaleFactor:1,locale:language})
  test('a reply that ends while the owner is elsewhere tells it once',async({page})=>{
    page.setDefaultTimeout(6500)
    const root=mkdtempSync(join(tmpdir(),'reply-alert-')),repo=new SqliteRepository(join(root,'stories.sqlite'),undefined,true)
    const app=new Narrative(repo,Date.now),library=new CharacterLibraryService(repo,()=>false)
    const [mira,rowan]=['Mira','Rowan'].map(name=>library.save({fields:{...blank,name,description:'A sailor.'},tags:[],collections:[]}).revision.id)
    const single=app.createSession('mock',{key:'one',title:'Port',presetFree:true})
    const group=app.createSession('mock',{key:'two',title:'Crew',characterRevision:mira!,presetFree:true,group:[{revision:mira!},{revision:rowan!}]})
    writeFileSync(join(root,'workspace-preferences.json'),JSON.stringify({...workspaceDefaults,language,interfaceMode:'simple'}))
    const host=await openLocal(repo,undefined,true,root),errors:string[]=[]
    page.on('pageerror',error=>errors.push(error.message))
    const input=page.getByRole('textbox',{name:t('Write a message…','Escreva uma mensagem…')})
    const replies=()=>Object.values(repo.read().attempts).filter(item=>item.status==='accepted').length
    const say=async()=>{await input.fill('Hello.');await input.press('Control+Enter')}
    const alerts=()=>page.evaluate(()=>(window as unknown as Probe).alerts)
    const elsewhere=(value:boolean)=>page.evaluate(value=>{(window as unknown as Probe).elsewhere=value;(window as unknown as Probe).alerts=[]},value)
    const ready=phone?'Resposta pronta':'587',failed=phone?'A resposta falhou':'440'
    try{
      await page.route('**/*',route=>new URL(route.request().url()).origin===host.origin?route.continue():route.abort())
      await page.addInitScript(([locale,id,phone])=>{
        localStorage.setItem('locale',locale);if(!localStorage.getItem('branch'))localStorage.setItem('branch',id)
        const probe=window as unknown as Probe
        probe.alerts=[];probe.elsewhere=false
        if(phone){
          const mark=()=>{const root=document.documentElement;if(root)root.dataset.platform='android';return !!root}
          if(!mark())new MutationObserver((_,seen)=>{if(mark())seen.disconnect()}).observe(document,{childList:true})
          globalThis.tavernAlerts={arm:async(ready,failed)=>{probe.armed=ready+' / '+failed},end:async text=>{probe.armed='';if(text)probe.alerts.push(text)}}
          Object.defineProperty(document,'hidden',{get:()=>probe.elsewhere})
        }else{
          document.hasFocus=()=>!probe.elsewhere
          // The first note tells which sound it is.
          const start=OscillatorNode.prototype.start
          let last=0
          OscillatorNode.prototype.start=function(at){((window as unknown as {starts:string[]}).starts??=[]).push(this.frequency.value+' +'+(Date.now()-last));if(Date.now()-last>150)probe.alerts.push(String(this.frequency.value));last=Date.now();start.call(this,at)}
        }
      },[language,single,phone] as const)
      await page.goto(host.link)
      await expect(input).toBeEnabled()
      if(!phone){
        // A computer is silent until asked.
        await elsewhere(true);await say()
        await expect.poll(replies).toBe(1);await expect(input).toBeEnabled()
        expect(await alerts()).toEqual([])
        await elsewhere(false)
        await page.evaluate(()=>{location.hash='settings'})
        await openSettingsPart(page,t('Interface mode','Modo da interface'))
        await page.getByRole('button',{name:'Hear the sound'}).click()
        expect(await alerts()).toEqual([ready])
        await page.getByLabel('Play a sound while I use another window').check()
        await page.evaluate(()=>{location.hash='chat'})
        await expect(input).toBeEnabled()
      }
      // Looking at the chat, nothing to tell.
      const before=replies()
      await elsewhere(false);await say()
      await expect.poll(replies).toBe(before+1);await expect(input).toBeEnabled()
      expect(await alerts()).toEqual([])
      await elsewhere(true);await say()
      await expect.poll(alerts).toEqual([ready])
      await expect(input).toBeEnabled()

      // The app holds the texts while a reply is on its way, in case Android pauses the page.
      let armed='',asked=0
      await page.route('**/api/generate',async route=>{asked++;armed=await page.evaluate(()=>(window as unknown as Probe).armed);await route.abort()})
      await elsewhere(true);await say()
      await expect.poll(alerts).toEqual([failed]).catch(async error=>{
        throw Error(JSON.stringify({asked,replies:replies(),errors,...await page.evaluate(()=>({alerts:(window as unknown as Probe).alerts,starts:(window as unknown as {starts:string[]}).starts,
          box:document.querySelector<HTMLTextAreaElement>('.composer textarea')?.value,send:document.querySelector<HTMLButtonElement>('.composer button.send, .composer button[type=submit]')?.disabled,
          focus:document.activeElement?.tagName,busy:document.querySelectorAll('[aria-busy=true]').length,foot:document.querySelector('footer')?.innerText}))}),{cause:error})
      })
      await page.unroute('**/api/generate')
      if(phone){
        expect(armed).toBe('Resposta pronta / A resposta falhou')
        expect(await page.evaluate(()=>(window as unknown as Probe).armed)).toBe('')
      }

      // A round of a group tells once, after the last member.
      await page.evaluate(id=>localStorage.setItem('branch',id),group)
      await page.reload()
      await expect(input).toBeEnabled()
      const count=replies()
      await elsewhere(true);await say()
      await expect.poll(replies).toBe(count+2)
      await expect.poll(alerts).toEqual([ready])
      await expect(input).toBeEnabled()
      expect(await alerts()).toEqual([ready])

      if(phone){
        // Pressing the notification comes back to the chat.
        await page.evaluate(()=>{location.hash='settings'})
        await openSettingsPart(page,t('Interface mode','Modo da interface'))
        const choice=page.getByLabel('Avisar enquanto uso outro aplicativo')
        await expect(choice).toBeChecked()
        await choice.scrollIntoViewIfNeeded()
        await page.screenshot({path:'test-results/reply-alert/phone.png',animations:'disabled'})
        await choice.uncheck()
        await page.evaluate(()=>window.dispatchEvent(new Event('tavernreply')))
        await expect(input).toBeEnabled()
        await elsewhere(true);await say()
        await expect.poll(replies).toBe(count+4);await expect(input).toBeEnabled()
        expect(await alerts()).toEqual([])
      }
      expect(errors).toEqual([])
    }finally{await host.close()}
  })
})
