// How heavy a long chat is on screen: phone size, slowed processor, synthetic text, no AI.
// pnpm build && node --import tsx scripts/benchmark-chat.mts [messages…]
// THROTTLE=4 is the default slowdown. DIST=folder measures another build. STREAM=0 leaves the arriving reply out.
import {existsSync,mkdtempSync,rmSync,writeFileSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {chromium,type Page} from '@playwright/test'
import {workspaceDefaults} from '../packages/contracts/src/index.ts'
import {gatewaySettings} from '../apps/server/src/bound-planner.ts'
import {prepareGeneration} from '../apps/server/src/prepare-generation.ts'
import {PresetLibrary} from '../apps/server/src/presets.ts'
import {captureGateway} from '../test/fixtures/compilation.ts'
import {longChat} from '../test/fixtures/long-chat.ts'
import {closing,footerRecords,ompPreset,opening,prose} from '../test/fixtures/omp.ts'

const sizes=process.argv.slice(2).map(Number),throttle=Number(process.env.THROTTLE??4)
const root=mkdtempSync(join(tmpdir(),'tavern-bench-chat-'))
writeFileSync(join(root,'workspace-preferences.json'),JSON.stringify({...workspaceDefaults,language:'en',interfaceMode:'simple'}))
const chat=await longChat(root,1,true),{app,repo}=chat
const branch=app.createSession('synthetic',{key:'bench',title:'Quay',presetFree:true}),library=new PresetLibrary(repo),preset=ompPreset()
library.save('Lantern structures',preset)
library.bindSession(branch,app.view(branch).configuration!.id,{preset:preset.preset,revision:preset.id,order:preset.orders[0]!.id,strategy:'native'})
const {command}=prepareGeneration(app,'synthetic',{key:'seed',guard:app.view(branch).guard,mode:'normal',text:'What now?'},gatewaySettings(captureGateway([],128000)))
// Seven trackers, as most replies of the bundled preset have.
const attempt=app.execute('synthetic',command),reply=[opening,...Array(4).fill(prose+' '+prose),'<obs_nexus>',...footerRecords.slice(0,5),'</obs_nexus>',closing].join('\n\n')
app.finish('synthetic',attempt,reply,'stop')
app.execute('synthetic',{op:'accept',key:'accept',attempt})
// A reply that arrives in 20 pieces.
chat.answers.reply=async res=>{
  res.setHeader('Content-Type','text/event-stream')
  for(let i=0;i<20;i++){
    res.write('data: '+JSON.stringify({choices:[{index:0,delta:{content:'The keeper nods. '}}]})+'\n\n')
    await new Promise(done=>setTimeout(done,50))
  }
  res.end('data: '+JSON.stringify({choices:[{index:0,delta:{},finish_reason:'stop'}]})+'\n\ndata: [DONE]\n\n')
}
const browser=await chromium.launch({headless:true,...(process.env.TAVERN_CHROMIUM?{executablePath:process.env.TAVERN_CHROMIUM}:{})})
const round=(value:number)=>Math.round(value),middle=(values:number[])=>round([...values].sort((a,b)=>a-b)[values.length>>1]!)
/** Runs `step` once for each frame and says how long the frames took. */
const frames=(page:Page,step:'up'|'top'|'wait',count:number)=>page.evaluate(async([step,count])=>{
  const feed=document.querySelector('.feed')!,took:number[]=[]
  const frame=()=>new Promise<number>(done=>requestAnimationFrame(done))
  let last=await frame()
  for(let i=0;i<count;i++){
    if(step==='up')feed.scrollTop-=600
    if(step==='top')feed.scrollTop=feed.scrollHeight*(1-(i+1)/count)
    const now=await frame()
    took.push(now-last);last=now
  }
  return took
},[step,count] as const)

const table:Record<string,unknown>[]=[]
let row:Record<string,unknown>={}
const note=(values:Record<string,unknown>)=>{Object.assign(row,values);console.log(JSON.stringify(values))}
try{
  for(const size of sizes.length?sizes:[200,1000,5000]){
    const context=await browser.newContext({viewport:{width:411,height:860},deviceScaleFactor:2,isMobile:true,hasTouch:true,serviceWorkers:'block',locale:'en-US'})
    const page=await context.newPage(),cdp=await context.newCDPSession(page)
    page.setDefaultTimeout(600_000)
    // The loader of these scripts names the functions that are sent to the page.
    await page.addInitScript('globalThis.__name=value=>value')
    if(process.env.DIST)await page.route(url=>url.origin===chat.host.origin&&!url.pathname.startsWith('/api/'),route=>{
      const path=join(process.env.DIST!,new URL(route.request().url()).pathname.replace(/\/$/,'/index.html'))
      return existsSync(path)?route.fulfill({path}):route.continue()
    })
    // The host answers with the real chat, and the page gets it with many more messages before it.
    await page.route('**/api/chats/'+branch,async route=>{
      const answer=await route.fetch(),view=await answer.json(),[ask,told]=view.history
      const older=Array.from({length:Math.max(0,size-view.history.length)},(_,i)=>i%2?{...told,id:'old-'+i,text:told.text.replaceAll('Mira','Mira '+i)}:{...ask,id:'old-'+i,text:'Question '+i+'. '+prose})
      await route.fulfill({response:answer,json:{...view,history:[...older,...view.history]}})
    })
    await page.goto(chat.host.link)
    await page.locator('.composer textarea').waitFor()
    await page.evaluate(async([profile,branch])=>{
      const {csrf}=await (await fetch('/api/session')).json()
      for(const [route,body] of [['connections',profile],['connections/select',profile.id]])
        await fetch('/api/'+route,{method:'POST',headers:{'Content-Type':'application/json','X-CSRF':csrf},body:JSON.stringify(body)})
      localStorage.setItem('branch',branch)
    },[{...chat.profile,contextLimit:128000},branch] as const)
    await cdp.send('Emulation.setCPUThrottlingRate',{rate:throttle})
    row={messages:size};table.push(row)
    const start=Date.now()
    await page.reload({waitUntil:'commit'})
    await page.locator(`.feed [data-message="${app.view(branch).history.at(-1)!.id}"] .ompResponse`).waitFor()
    await page.evaluate(()=>new Promise(done=>requestAnimationFrame(()=>setTimeout(done))))
    note({messages:size,'open ms':Date.now()-start})
    await page.waitForLoadState('networkidle')
    await frames(page,'wait',5)
    const [elements,rows]=await page.evaluate(()=>[document.querySelectorAll('*').length,document.querySelectorAll('.feed [data-message]').length])
    await cdp.send('HeapProfiler.collectGarbage')
    const heap=(await cdp.send('Runtime.getHeapUsage')).usedSize/1e6
    note({rows,elements,'heap MB':round(heap)})
    await page.evaluate(()=>{
      const seen=window as unknown as {keys:number[]};seen.keys=[]
      addEventListener('keydown',event=>requestAnimationFrame(()=>setTimeout(()=>seen.keys.push(performance.now()-event.timeStamp))),true)
    })
    await page.locator('.composer textarea').focus()
    for(const key of 'the lantern'){await page.keyboard.press(key===' '?'Space':key);await frames(page,'wait',2)}
    const keys=await page.evaluate(()=>(window as unknown as {keys:number[]}).keys)
    note({'key ms':middle(keys),'worst key':round(Math.max(...keys))})
    const more=page.locator('.feed .messageMore').last(),menu=Date.now()
    await more.evaluate(node=>(node as HTMLElement).click())
    await page.evaluate(()=>new Promise(done=>requestAnimationFrame(()=>setTimeout(done))))
    note({'menu ms':Date.now()-menu})
    await more.evaluate(node=>(node as HTMLElement).click())
    const shot=Date.now();await page.screenshot({timeout:120_000});note({'screenshot ms':Date.now()-shot})
    const up=await frames(page,'up',60),top=await frames(page,'top',20)
    note({'scroll frame ms':middle(up),'worst scroll':round(Math.max(...up)),'to top worst':round(Math.max(...top))})
    await page.evaluate(()=>{const feed=document.querySelector('.feed')!;feed.scrollTop=feed.scrollHeight})
    if(process.env.STREAM!=='0'){
      await page.evaluate(()=>{
        const seen=window as unknown as {long:number[]};seen.long=[]
        new PerformanceObserver(list=>seen.long.push(...list.getEntries().map(entry=>entry.duration))).observe({type:'longtask'})
      })
      const send=Date.now()
      await page.keyboard.press('Control+Enter')
      await page.locator('.feed .row[aria-busy=true]').waitFor()
      await page.locator('.feed .row[aria-busy=true]').waitFor({state:'detached'})
      const streaming=Date.now()-send,long=await page.evaluate(()=>(window as unknown as {long:number[]}).long)
      note({'stream ms':streaming,'stream blocked ms':round(long.reduce((sum,value)=>sum+value,0))})
    }
    await context.close()
  }
  console.table(table)
}finally{await browser.close();await chat.close();rmSync(root,{recursive:true,force:true})}
