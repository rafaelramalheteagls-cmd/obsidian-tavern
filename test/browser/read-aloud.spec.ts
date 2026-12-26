import {test,expect} from '@playwright/test'
import {mkdtempSync,readFileSync,writeFileSync} from 'node:fs'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import {workspaceDefaults} from '../../packages/contracts/src/index.ts'
import {SqliteRepository} from '../../packages/database/src/index.ts'
import {openLocal} from '../../apps/server/src/http.ts'
import {Narrative} from '../../apps/server/src/index.ts'
import {restrictNetwork} from '../network.ts'
import {openSettingsPart} from './navigation.ts'

type Said={text:string;voice:string;rate:number}
type Probe=Window&{said:Said[];finish:(outcome?:'failed')=>void;reading:boolean}

test.beforeAll(()=>restrictNetwork())
for(const phone of [false,true])test.describe(phone?'phone':'computer',()=>{
  const pt=phone,t=(en:string,other:string)=>pt?other:en,language=pt?'pt-BR':'en'
  test.use({viewport:phone?{width:390,height:844}:{width:1100,height:900},isMobile:phone,hasTouch:phone,deviceScaleFactor:1,locale:language})
  test('a message is read aloud with a voice of the device',async({page})=>{
    page.setDefaultTimeout(6500)
    const root=mkdtempSync(join(tmpdir(),'read-aloud-')),repo=new SqliteRepository(join(root,'stories.sqlite'),undefined,true),app=new Narrative(repo,Date.now)
    const branch=app.createSession('mock',{key:'one',title:'Port',presetFree:true})
    for(const [text,reply] of [['Hello, are you there?','*She waves.* "You are late," she says to the boy.'],['Onde você estava?','Ela olha para o mar. "Eu não sei", diz.\n\n<obs_nexus>\nThought: x\n</obs_nexus>']]){
      const id=app.execute('mock',{op:'begin',guard:app.view(branch).guard,key:crypto.randomUUID(),mode:'normal',text:text!})
      app.finish('mock',id,reply!,'stop');app.execute('mock',{op:'accept',attempt:id,key:crypto.randomUUID()})
    }
    const preferences=join(root,'workspace-preferences.json')
    writeFileSync(preferences,JSON.stringify({...workspaceDefaults,language,interfaceMode:'simple',...(phone?{appearance:{active:'midnight',profiles:[]}}:{})}))
    const host=await openLocal(repo,undefined,true,root),errors:string[]=[]
    page.on('pageerror',error=>errors.push(error.message))
    const rows=page.locator('.feed .messageBody'),stop=(row:number)=>rows.nth(row).locator('.messageHeader').getByRole('button',{name:t('Stop reading','Parar de ler')})
    const listen=async(row:number)=>{
      const button=rows.nth(row).getByRole('button',{name:t('Listen','Ouvir'),exact:true})
      if(phone)await rows.nth(row).getByRole('button',{name:t('More message actions','Mais ações da mensagem')}).click()
      await button.click()
    }
    const probe=()=>page.evaluate(()=>{const {said,reading}=window as unknown as Probe;return {said,reading}})
    const finish=(outcome?:'failed')=>page.evaluate(outcome=>(window as unknown as Probe).finish(outcome),outcome)
    try{
      await page.route('**/*',route=>new URL(route.request().url()).origin===host.origin?route.continue():route.abort())
      await page.addInitScript(([locale,id,phone])=>{
        localStorage.setItem('locale',locale);localStorage.setItem('branch',id)
        const probe=window as unknown as Probe
        probe.said=[];probe.reading=false
        const voices=[{id:'pt-other',name:'Outra',language:'pt-PT'},{id:'pt-1',name:'Microsoft Maria - Portuguese (Brazil)',language:'pt-BR'},{id:'pt-2',name:'Microsoft Daniel - Portuguese (Brazil)',language:'pt-BR'},...(phone?[]:[{id:'en-1',name:'Zira',language:'en-US'}])]
        if(phone){
          const mark=()=>{const root=document.documentElement;if(root)root.dataset.platform='android';return !!root}
          if(!mark())new MutationObserver((_,seen)=>{if(mark())seen.disconnect()}).observe(document,{childList:true})
          let done:(outcome:'done'|'failed')=>void=()=>{}
          globalThis.tavernVoice={voices:async()=>voices,stop:()=>{probe.reading=false},
            speak:({texts,voice,rate},ended)=>{probe.said=texts.map(text=>({text,voice,rate}));probe.reading=true;done=ended}}
          probe.finish=outcome=>{probe.reading=false;done(outcome??'done')}
        }else{
          const list=[...voices.map(voice=>({voiceURI:voice.id,name:voice.name,lang:voice.language,localService:true,default:false})),
            // A voice that sends the text away must never be used.
            {voiceURI:'cloud',name:'Cloud',lang:'pt-BR',localService:false,default:true},{voiceURI:'cloud-en',name:'Cloud',lang:'en-US',localService:false,default:true}]
          let queue:SpeechSynthesisUtterance[]=[]
          class Utterance{voice?:{voiceURI:string};rate=1;onend?:()=>void;onerror?:()=>void;constructor(readonly text:string){}}
          Object.assign(window,{SpeechSynthesisUtterance:Utterance})
          Object.defineProperty(window,'speechSynthesis',{value:{getVoices:()=>list,addEventListener(){},removeEventListener(){},cancel(){queue=[];probe.said=[];probe.reading=false},
            speak(item:SpeechSynthesisUtterance){queue.push(item);probe.reading=true;probe.said.push({text:item.text,voice:item.voice!.voiceURI,rate:item.rate})}}})
          probe.finish=outcome=>{probe.reading=false;const last=queue.at(-1)!;if(outcome)last.onerror?.(new Event('error') as SpeechSynthesisErrorEvent);else last.onend?.(new Event('end') as SpeechSynthesisEvent)}
        }
      },[language,branch,phone] as const)
      await page.goto(host.link)
      await expect(rows).toHaveCount(4)
      await page.screenshot({path:'test-results/read-aloud/chat-'+language+'.png',animations:'disabled'})
      // The language is the one of the message, not the one of the app. The panels are not read.
      await listen(3)
      await expect(stop(3)).toBeVisible()
      await expect.poll(probe).toEqual({said:[{text:'Ela olha para o mar. "Eu não sei", diz.',voice:'pt-1',rate:1}],reading:true})
      await page.screenshot({path:'test-results/read-aloud/reading-'+language+'.png',animations:'disabled'})
      await finish()
      await expect(stop(3)).toHaveCount(0)

      // Another message takes its place, and the button stops it.
      await listen(3)
      await expect(stop(3)).toBeVisible()
      await listen(2)
      await expect(stop(3)).toHaveCount(0)
      await expect.poll(async()=>(await probe()).said.map(item=>item.text)).toEqual([...['Onde você estava?']])
      await stop(2).click()
      await expect(stop(2)).toHaveCount(0)
      expect((await probe()).reading).toBe(false)

      await listen(1)
      if(phone){
        // No voice for the language: it says so and does not read with an accent of another one.
        await expect(rows.nth(1).getByRole('alert')).toContainText('não tem uma voz em inglês')
        expect((await probe()).reading).toBe(false)
      }else{
        await expect.poll(probe).toEqual({said:[{text:'She waves. "You are late," she says to the boy.',voice:'en-1',rate:1}],reading:true})
        await finish('failed')
        await expect(rows.nth(1).getByRole('alert')).toContainText('The voice stopped working')
      }

      // Leaving the chat stops the voice; the choices are saved and used.
      await listen(3)
      await expect.poll(async()=>(await probe()).reading).toBe(true)
      await page.evaluate(()=>{location.hash='settings'})
      await openSettingsPart(page,t('Interface mode','Modo da interface'))
      expect((await probe()).reading).toBe(false)
      const choice=page.getByRole('combobox',{name:t('Portuguese voice','Voz em português')})
      await expect(choice.getByRole('option')).toHaveCount(4)
      await choice.selectOption('pt-2')
      await page.getByRole('combobox',{name:t('Reading speed','Velocidade da leitura')}).selectOption('1.25')
      await expect.poll(()=>JSON.parse(readFileSync(preferences,'utf8')).speech).toEqual({rate:1.25,voices:{pt:'pt-2'}})
      await page.getByRole('button',{name:t('Try it: Portuguese voice','Testar: Voz em português')}).click()
      await expect.poll(async()=>(await probe()).said[0]?.voice).toBe('pt-2')
      await choice.scrollIntoViewIfNeeded()
      // The bar stays above the text that scrolls under it, so a theme must paint it.
      if(phone)expect(await page.locator('.settingsList').evaluate(bar=>getComputedStyle(bar).backgroundColor)).toBe('rgb(19, 31, 51)')
      await page.screenshot({path:'test-results/read-aloud/settings-'+language+'.png',animations:'disabled'})
      await page.evaluate(()=>{location.hash='chat'})
      await expect(rows).toHaveCount(4)
      expect((await probe()).reading).toBe(false)
      await listen(3)
      await expect.poll(async()=>(await probe()).said).toMatchObject([{voice:'pt-2',rate:1.25}])
      expect(errors).toEqual([])
    }finally{await host.close()}
  })
})
