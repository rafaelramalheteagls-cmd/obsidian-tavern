import assert from 'node:assert/strict'
import {execFileSync,fork} from 'node:child_process'
import {once} from 'node:events'
import {setTimeout as delay} from 'node:timers/promises'
import {mkdtempSync,readdirSync,readFileSync,rmSync} from 'node:fs'
import {arch,cpus,platform,release,tmpdir,totalmem} from 'node:os'
import {join} from 'node:path'
import {fileURLToPath} from 'node:url'
import {gzipSync} from 'node:zlib'
import {chromium,type Locator,type Page} from '@playwright/test'
import {SqliteRepository} from '../packages/database/src/index.ts'
import {create,begin,finish,accept} from '../packages/chat-engine/src/index.ts'
import {reduceTurn} from '../packages/world-engine/src/index.ts'
import {guardOf} from '../packages/core/src/index.ts'
import {openLocal} from '../apps/server/src/http.ts'

const messages=1000
const rounded=(n:number)=>Number(n.toFixed(2))
const nextFrame=(page:Page)=>page.evaluate(()=>new Promise<void>(resolve=>{
  requestAnimationFrame(()=>requestAnimationFrame(()=>resolve()))
}))

async function host(root:string){
  const server=await openLocal(new SqliteRepository(join(root,'bench.sqlite'),undefined,true),undefined,true,root)
  process.once('message',()=>{void server.close().then(()=>process.disconnect?.())})
  process.send?.({origin:server.origin,link:server.link,rss:process.memoryUsage().rss})
}

function seed(root:string){
  const repo=new SqliteRepository(join(root,'bench.sqlite'),undefined,true)
  try{
    repo.write(state=>{
      create(state,'empty','Empty benchmark session',0)
      create(state,'large','Large benchmark session',1)
      for(let i=0;i<messages/2;i++){
        const id='synthetic-turn-'+i
        begin(state,guardOf(state.branches.large!),'normal',id,'owner',i+2,'What did you see near marker '+i+'?',reduceTurn)
        finish(state,id,'owner','The river was still beneath the bridge at marker '+i+'.','stop',false)
        accept(state,id,'owner',false,i+2,reduceTurn)
      }
    })
  }finally{repo.close()}
}

function residentBytes(pids:number[]){
  if(platform()!=='win32')return null
  try{
    const command='Get-Process -Id '+pids.join(',')+' -ErrorAction SilentlyContinue | Select-Object Id,WorkingSet64 | ConvertTo-Json -Compress'
    const result=JSON.parse(execFileSync('powershell.exe',['-NoProfile','-NonInteractive','-Command',command],
      {encoding:'utf8',windowsHide:true,timeout:10000})) as {Id:number;WorkingSet64:number}[]|{Id:number;WorkingSet64:number}
    return new Map([result].flat().map(row=>[row.Id,row.WorkingSet64]))
  }catch{return null}
}

async function inputProbe(page:Page,composer:Locator){
  await composer.fill('')
  const samples=[]
  for(const key of 'ferry'){
    await composer.evaluate(element=>{
      document.documentElement.removeAttribute('data-input-ms')
      element.addEventListener('input',event=>{
        const start=event.timeStamp
        requestAnimationFrame(()=>requestAnimationFrame(()=>{
          document.documentElement.setAttribute('data-input-ms',String(performance.now()-start))
        }))
      },{once:true,capture:true})
    })
    await composer.press(key)
    await page.waitForFunction(()=>document.documentElement.hasAttribute('data-input-ms'))
    samples.push(rounded(await page.evaluate(()=>Number(document.documentElement.getAttribute('data-input-ms')))))
  }
  assert.equal(await composer.inputValue(),'ferry')
  return samples
}

async function sample(viewport:{width:number;height:number}){
  const root=mkdtempSync(join(tmpdir(),'tavern-ui-bench-'))
  let child:ReturnType<typeof fork>|undefined
  try{
    seed(root)
    const start=performance.now()
    child=fork(fileURLToPath(import.meta.url),['host',root],{stdio:['ignore','ignore','ignore','ipc']})
    const exit=once(child,'exit')
    const [ready]=await Promise.race([
      once(child,'message'),
      exit.then(()=>{throw Error('Synthetic browser benchmark host exited at startup')}),
      delay(15000,undefined,{ref:false}).then(()=>{throw Error('Synthetic browser benchmark host did not start')}),
    ])
    const hostReadyMs=rounded(performance.now()-start)
    const {origin,link,rss}=ready as {origin:string;link:string;rss:number}
    const browser=await chromium.launch({headless:true,
      ...(process.env.TAVERN_CHROMIUM?{executablePath:process.env.TAVERN_CHROMIUM}:{}),
      args:['--disable-background-networking','--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1']})
    try{
      const context=await browser.newContext({viewport,locale:'en-US',serviceWorkers:'block'})
      await context.route('**/*',request=>new URL(request.request().url()).origin===origin?request.continue():request.abort())
      await context.routeWebSocket('**/*',socket=>socket.close())
      await context.addInitScript(()=>{if(!localStorage.getItem('branch'))localStorage.setItem('branch','empty')})
      const page=await context.newPage()
      page.setDefaultTimeout(10000)
      const composer=page.locator('.composer textarea')
      const heading=(name:string)=>page.getByRole('heading',{name,exact:true})
      const appReady=async()=>{
        await heading('Empty benchmark session').waitFor()
        await composer.waitFor()
        await nextFrame(page)
      }
      let mark=performance.now()
      await page.goto(link).catch(()=>{throw Error('Synthetic benchmark pairing navigation failed')})
      await appReady()
      const coldBrowserMs=rounded(performance.now()-mark)
      mark=performance.now()
      await page.reload()
      await appReady()
      const warmBrowserMs=rounded(performance.now()-mark)
      const smallInputMs=await inputProbe(page,composer)
      await page.getByRole('button',{name:'Open conversations',exact:true}).click()
      const select=page.locator('#workspace-navigation').getByRole('button',{name:'Large benchmark session',exact:true})
      await select.waitFor()
      mark=performance.now()
      await select.evaluate(button=>(button as HTMLButtonElement).click())
      await heading('Large benchmark session').waitFor()
      assert.equal(await page.locator('.feed .messageBody').count(),messages)
      await nextFrame(page)
      const sessionLoadMs=rounded(performance.now()-mark)
      const largeInputMs=await inputProbe(page,composer)
      const panelButton=page.getByRole('button',{name:'Session details',exact:true})
      mark=performance.now()
      await panelButton.evaluate(button=>(button as HTMLButtonElement).click())
      await page.locator('#workspace-details.open').waitFor()
      await nextFrame(page)
      const detailsMs=rounded(performance.now()-mark)
      await page.keyboard.press('Escape')
      await page.waitForFunction(()=>document.activeElement?.getAttribute('aria-label')==='Session details')
      const cdp=await browser.newBrowserCDPSession()
      const processes=(await cdp.send('SystemInfo.getProcessInfo')).processInfo
      const pids=[...new Set([child.pid!,...processes.map(proc=>proc.id)])]
      const memory=residentBytes(pids)
      const browserWorkingSet=processes.map(({type,id})=>({type,bytes:memory?.get(id)??null}))
      const js=await context.newCDPSession(page)
      const heap=await js.send('Runtime.getHeapUsage')
      const characters=page.getByRole('button',{name:'Characters',exact:true})
      mark=performance.now()
      await characters.evaluate(button=>(button as HTMLButtonElement).click())
      await heading('Characters').waitFor()
      await nextFrame(page)
      const charactersMs=rounded(performance.now()-mark)
      return {hostReadyMs,coldBrowserMs,warmBrowserMs,sessionLoadMs,smallInputMs,largeInputMs,detailsMs,charactersMs,
        hostReadyRssBytes:rss,hostLoadedWorkingSetBytes:memory?.get(child.pid!)??null,browserWorkingSet,rendererJsHeapUsedBytes:heap.usedSize,
        browser:browser.version()}
    }finally{await browser.close()}
  }finally{
    if(child?.pid&&child.exitCode===null&&child.signalCode===null){
      const exit=once(child,'exit')
      if(child.connected)child.send('close')
      const closed=await Promise.race([exit.then(()=>true),delay(10000,false,{ref:false})])
      if(!closed){child.kill();await exit}
    }
    rmSync(root,{recursive:true,force:true})
  }
}

function assets(){
  const directory='apps/web/dist/assets'
  return readdirSync(directory).filter(name=>/\.(js|css)$/.test(name)).map(name=>{
    const bytes=readFileSync(join(directory,name))
    return {name,bytes:bytes.length,gzipBytes:gzipSync(bytes,{level:9}).length}
  })
}

async function benchmark(){
  const profiles=[]
  for(const viewport of [{width:1920,height:1080},{width:390,height:844}]){
    const rounds=[]
    for(let i=0;i<3;i++)rounds.push(await sample(viewport))
    profiles.push({viewport,rounds})
  }
  process.stdout.write(JSON.stringify({node:process.version,platform:platform(),release:release(),arch:arch(),
    cpu:cpus()[0]?.model,logicalCpus:cpus().length,ramBytes:totalmem(),messages,profiles,assets:assets()},null,2)+'\n')
}

if(process.argv[2]==='host')await host(process.argv[3]!)
else await benchmark()
