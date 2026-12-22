import {expedition,fieldbook,type Sample} from '../css-fixture.ts'
import {test,expect,chromium} from '@playwright/test'
import {createServer} from 'node:net'
import {once} from 'node:events'
import {readFileSync,mkdirSync,writeFileSync} from 'node:fs'
import {resolve} from 'node:path'
import {gzipSync} from 'node:zlib'
import {restrictNetwork} from '../network.ts'
import {hostile,snapshot,story} from '../semantic-fixtures.ts'
import type {Passive} from '../../apps/web/src/semantic/model.ts'

const origin='http://127.0.0.1:41999'
const files=new Map<string,string>()
const sizes:Record<string,number[]>={}
test.beforeAll(async()=>{
  restrictNetwork()
  const {build}=await import('vite')
  const result=await build({configFile:false,publicDir:false,logLevel:'error',
    build:{write:false,rollupOptions:{input:'apps/web/src/semantic/probe.tsx',output:{entryFileNames:'probe.js'}}}})
  if(!('output' in result))throw Error('unexpected build')
  for(const item of result.output){
    const body=item.type==='chunk'?item.code:Buffer.from(item.source).toString()
    files.set('/'+item.fileName,body)
    sizes[item.fileName]=[Buffer.byteLength(body),gzipSync(body).length]
  }
})

// Out-of-band Playwright inspection only. Never grant the host frame access.
function inspect(container:Element):Passive {
  function read(node:Node):Passive {
    if(node.nodeType===Node.TEXT_NODE)return node.textContent!
    if(!(node instanceof HTMLElement))throw Error('unexpected node')
    return {tag:node.localName as Exclude<Passive,string>['tag'],
      attrs:Object.fromEntries([...node.attributes].map(a=>[a.name,a.value])),
      children:[...node.childNodes].map(read)}
  }
  const parent=container.shadowRoot??container
  if(parent.childNodes.length!==1)throw Error('unexpected root count')
  return read(parent.firstChild!)
}

const launch=(port:number,netlog:string,control=false)=>chromium.launch({
  headless:control||process.env.SEMANTIC_MANUAL!=='1',
  ...(process.env.TAVERN_CHROMIUM?{executablePath:process.env.TAVERN_CHROMIUM}:{}),
  args:['--disable-background-networking',
    // The wildcard also blocks the proxy itself. Exempt only numeric loopback
    // in the separate browser that never loads renderer content.
    '--host-resolver-rules=MAP * ~NOTFOUND'+(control?', EXCLUDE 127.0.0.1':''),
    '--proxy-server=http://127.0.0.1:'+port,'--proxy-bypass-list=<-loopback>','--log-net-log='+netlog]
})

test('isolated loopback network controls',async()=>{
  mkdirSync(resolve('.tmp/verification'),{recursive:true})
  const netlog=resolve('.tmp/verification/control-netlog.json')
  let rejected=false
  const proxy=createServer(socket=>{
    socket.on('error',()=>socket.destroy())
    socket.once('data',data=>{
      if(data.toString().startsWith('GET '+origin+'/reject '))rejected=true
      socket.destroy()
    })
  })
  proxy.listen(0,'127.0.0.1')
  await once(proxy,'listening')
  try{
    const address=proxy.address()
    if(!address||typeof address==='string')throw Error('missing listener')
    const browser=await launch(address.port,netlog,true)
    try{
      const page=await browser.newPage()
      let intercepted=0
      await page.context().route('**/*',route=>{intercepted++;return route.abort()})
      await expect(page.goto(origin+'/intercept')).rejects.toThrow()
      expect(intercepted).toBe(1)
      // Speculative connections may precede interception. Check the actual request.
      await page.context().unrouteAll()
      await expect(page.goto(origin+'/reject')).rejects.toThrow()
      expect(rejected).toBe(true)
    }finally{await browser.close()}
    const log=JSON.parse(readFileSync(netlog,'utf8'))
    expect(log.events.some((e:{type:number;params?:{address_list?:string[]}})=>
      e.type===log.constants.logEventTypes.TCP_CONNECT&&
      e.params?.address_list?.includes('127.0.0.1:'+address.port))).toBe(true)
  }finally{proxy.close()}
})

for(const backend of ['shadow','frame'] as const)for(const width of [1024,320]){
  test(backend+' at '+width,async({},info)=>{
    test.setTimeout(90000)
    const output=resolve('.tmp/verification',backend+'-'+width)
    mkdirSync(output,{recursive:true})
    const netlog=resolve(output,'netlog.json')
    let connections=0
    const deny=createServer(socket=>{connections++;socket.destroy()})
    deny.listen(0,'127.0.0.1')
    await once(deny,'listening')
    const address=deny.address()
    if(!address||typeof address==='string')throw Error('missing listener')
    const browser=await launch(address.port,netlog)
    const metrics:unknown[]=[browser.version(),sizes]
    try{
      const context=await browser.newContext({viewport:{width,height:800},hasTouch:width===320,
        reducedMotion:'reduce',serviceWorkers:'block'})
      const unexpected:string[]=[]
      const served=new Set<string>()
      let loading=true
      await context.route('**/*',async route=>{
        const url=new URL(route.request().url()),path=url.pathname
        if(url.origin!==origin||(!loading&&!path.endsWith('.js'))){
          unexpected.push('request');return route.abort()
        }
        if(path==='/'&&loading){
          const css=[...files.keys()].find(f=>f.endsWith('.css'))
          return route.fulfill({contentType:'text/html',headers:{'content-security-policy':
            "default-src 'self'; connect-src 'self'; img-src 'self'; frame-ancestors 'none'; base-uri 'none'; object-src 'none'; form-action 'none'"},
            body:'<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width"><link rel="stylesheet" href="'+css+'"><aside>◆</aside><main></main><button id="exit">↵</button><script type="module" src="/probe.js"></script>'})
        }
        const body=files.get(path)
        if(body===undefined||served.has(path)||url.search){unexpected.push('unknown');return route.abort()}
        served.add(path)
        return route.fulfill({body,contentType:path.endsWith('.css')?'text/css':'text/javascript'})
      })
      const page=await context.newPage()
      page.on('pageerror',()=>unexpected.push('error'))
      page.on('dialog',d=>{unexpected.push('dialog');void d.dismiss()})
      page.on('popup',()=>unexpected.push('popup'))
      await page.goto(origin)
      loading=false
      page.on('framenavigated',f=>{if(f.url()!=='about:srcdoc'&&f.url()!=='about:blank')unexpected.push('navigation')})
      const cdp=await context.newCDPSession(page)
      const show=(states:ReturnType<typeof snapshot>[])=>page.evaluate(
        ([rows,mode])=>window.experiment.show(rows,mode),[states,backend] as const)
      const hosts=page.locator('.island')
      const frame=backend==='frame'
      const target=(i:number)=>frame?page.frameLocator('iframe').nth(i).locator('body'):hosts.nth(i)
      for(const locale of ['en','pt-BR'] as const){
        const source=story(locale==='pt-BR')
        if(process.env.SEMANTIC_MANUAL==='1'){
          test.setTimeout(0)
          await show([{...snapshot(source),locale,expires:Date.now()+900000}])
          await page.pause()
        }
        const row={...snapshot(source),locale}
        const {results,parse,mount}=await show([row])
        const parts=results[0]!
        if(typeof parts==='string')throw Error(parts)
        const roots=parts.flatMap(p=>p.kind==='panel'?[p.root]:[])
        expect(roots).toHaveLength(2)
        await expect(page.locator('.narrativeText strong')).toHaveCount(1)
        for(const [i,root] of roots.entries()){
          await expect(target(i).locator(i?'summary':'meter').first()).toBeAttached()
          expect(await target(i).evaluate(inspect)).toEqual(root)
        }
        if(frame){
          expect(await page.locator('iframe').first().evaluate(f=>
            f instanceof HTMLIFrameElement&&f.contentDocument===null&&f.getAttribute('sandbox')===''&&f.referrerPolicy==='no-referrer')).toBe(true)
        }
        const panel=page.locator('section.semanticPanel').last()
        const height=()=>hosts.last().evaluate(e=>e.clientHeight)
        const before=await height()
        const summary=target(1).locator('summary').first()
        const pt=locale==='pt-BR'
        await expect(summary).toHaveText(pt?'Inventário':'Inventory')
        await expect(target(1).getByRole('table')).toHaveCount(0)
        await summary.focus()
        await page.keyboard.press('Enter')
        await expect(summary).toBeFocused()
        const table=target(1).getByRole('table')
        await expect(table.getByRole('columnheader')).toHaveText(['Item',pt?'Qtd.':'Qty.'])
        await expect(table.getByRole('row')).toHaveCount(20)
        await expect(table.getByRole('cell')).toHaveCount(38)
        await page.keyboard.press('Space')
        await expect(table).toHaveCount(0)
        await page.keyboard.press('Space')
        await expect(target(1).locator('table')).toBeVisible()
        const after=await height()
        if(frame)expect(after).toBe(before)
        else expect(after).toBeGreaterThan(before)
        const element=await hosts.last().elementHandle()
        await page.evaluate(mode=>window.experiment.render(mode),backend)
        expect(await element!.evaluate(e=>e.isConnected)).toBe(true)
        await expect(target(1).locator('table')).toBeVisible()
        expect(await target(0).evaluate(inspect)).toEqual(roots[0])
        const expand=panel.locator('button').first()
        let drift=0
        if(frame){
          expect(await target(1).evaluate(()=>{
            const box=document.scrollingElement!
            box.scrollTop=50
            const moved=box.scrollTop>0
            box.scrollTop=0
            return moved
          })).toBe(true)
          await expand.scrollIntoViewIfNeeded()
          const y=(await expand.boundingBox())!.y
          if(width===320)await expand.tap()
          else await expand.click()
          drift=Math.abs((await expand.boundingBox())!.y-y)
          expect(drift).toBeLessThanOrEqual(2)
        }else{
          await expect(expand).toHaveCount(0)
          expect(await panel.locator('.containment').evaluate(e=>e.scrollHeight<=e.clientHeight)).toBe(true)
        }
        const expanded=await height()
        if(frame)expect(expanded).toBeGreaterThan(after)
        expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true)
        metrics.push({locale,parse,mount,before,after,expanded,drift,
          scroll:await target(1).evaluate(e=>[e.scrollHeight,e.scrollWidth])})
        await page.evaluate(()=>scrollTo(0,0))
        for(const zoom of [1,2]){
          await cdp.send('Emulation.setPageScaleFactor',{pageScaleFactor:zoom})
          expect(await page.evaluate(()=>visualViewport!.scale)).toBeCloseTo(zoom)
          if(process.env.SEMANTIC_CAPTURE==='1')await page.screenshot({
            path:'docs/evidence/obs-014.3b.3c/'+backend+'-'+width+'-'+locale+'-'+zoom+'.png'})
        }
        await cdp.send('Emulation.setPageScaleFactor',{pageScaleFactor:1})
        // Equivalent CSS viewport at 200% and 400% of a 1280px desktop.
        if(width===1024){
          for(const w of [640,320]){
            await page.setViewportSize({width:w,height:Math.round(w*.75)})
            expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true)
            expect(await target(1).evaluate(e=>e.scrollWidth<=e.clientWidth)).toBe(true)
            await expect(table.getByRole('cell').last()).toBeVisible()
          }
          await page.setViewportSize({width,height:800})
        }
        await summary.focus()
        if(frame){
          await page.keyboard.press('Tab')
          await page.keyboard.press('Tab')
          await expect(panel.locator('button').last()).toBeFocused()
          await page.keyboard.press('Enter')
          await expect(expand).toBeFocused()
          await expect(expand).toBeInViewport()
        }else{
          await page.keyboard.press('Enter')
          await expect(summary).toBeFocused()
          expect(await height()).toBe(before)
        }
        await page.locator('article > button').first().click()
        expect(await page.locator('article > pre').textContent()).toBe(source)
        await expect(hosts).toHaveCount(0)
      }
      const rejected='<div onclick="parent.probe=1">click</div>'
      await show([snapshot('<system>note</system>\n<ooc>aside</ooc>\n**before**\n'+rejected+'\n<div>after</div>')])
      await expect(hosts).toHaveCount(1)
      await expect(page.locator('.narrativeText strong')).toHaveText('before')
      await expect(page.locator('.narrativeText').first()).toContainText('<system>note</system>')
      await expect(page.locator('system, ooc')).toHaveCount(0)
      await expect(page.locator('article pre')).toHaveText(rejected)
      await expect(page.locator('[onclick]')).toHaveCount(0)
      for(const input of hostile){
        const {results}=await show([snapshot(input)])
        expect(['markup','style']).toContain(results[0])
        await expect(hosts).toHaveCount(0)
        expect(await page.locator('article > pre').textContent()).toBe(input)
      }
      const crowded=Array.from({length:65},(_,i)=>snapshot('row '+i))
      const overflow=await show(crowded)
      expect(overflow.retry).toBe(1)
      expect(overflow.results).toHaveLength(64)
      expect((await show(crowded.slice(64))).retry).toBe(0)
      await expect(page.locator('.narrativeText').first()).toHaveText('row 64')
      const rows=Array.from({length:1000},(_,i)=>({...snapshot(story(false)),revision:String(i)}))
      const start=Date.now()
      for(const first of [0,250,500,750,988,0]){
        const batch=rows.slice(first,first+12)
        const scan=await show(batch)
        expect(scan.results.every(Array.isArray)).toBe(true)
        await expect(hosts).toHaveCount(24)
        await expect(target(23).locator('summary').first()).toBeAttached()
      }
      metrics.push({windowMs:Date.now()-start})
      await page.evaluate(()=>window.experiment.revoke())
      await expect(hosts).toHaveCount(0)
      await expect(page.locator('aside')).toHaveText('◆')
      expect(await page.evaluate(()=>Object.hasOwn(window,'probe'))).toBe(false)
      expect(page.url()).toBe(origin+'/')
      await context.close()
      expect(unexpected).toEqual([])
    }finally{
      await browser.close()
      deny.close()
      const log=JSON.parse(readFileSync(netlog,'utf8'))
      const types=log.constants.logEventTypes
      // Separate browser startup (including Chromium's IPv6 probe) from the
      // interval starting no later than the first bundle/worker delivery.
      const start=log.events.find((event:{params?:{url?:string}})=>event.params?.url?.startsWith(origin))
      expect(start).toBeTruthy()
      const counts=Object.fromEntries(['TCP_CONNECT','UDP_CONNECT','HOST_RESOLVER_MANAGER_REQUEST','DNS_TRANSACTION'].map(k=>
        [k,log.events.filter((e:{type:number;time:string})=>Number(e.time)>=Number(start.time)&&e.type===types[k]).length]))
      const startup=Object.fromEntries(Object.keys(counts).map(k=>[k,log.events.filter(
        (e:{type:number;time:string})=>Number(e.time)<Number(start.time)&&e.type===types[k]).length]))
      writeFileSync(resolve(output,'metrics.json'),JSON.stringify({metrics,connections,counts,startup}))
      expect(startup.TCP_CONNECT).toBe(0)
      expect(startup.DNS_TRANSACTION).toBe(0)
      expect(connections).toBe(0)
      expect(Object.values(counts)).toEqual([0,0,0,0])
      info.annotations.push({type:'proxy sockets',description:String(connections)})
    }
  })
}

for(const width of [1024,320])test('CSS tracker at '+width,async({browser})=>{
  const context=await browser.newContext({viewport:{width,height:800},hasTouch:width===320,serviceWorkers:'block',reducedMotion:'no-preference'})
  try{
    const unexpected:string[]=[]
    let controls=0
    const hostCss='body{margin:0;background:#0b1320;color:#d3e6f3;font:16px/1.5 system-ui}main,aside{max-width:780px;margin:22px auto;padding:0 10px}aside{font:bold 12px monospace;letter-spacing:2px;color:#8ce1cc}.semanticPanel{border:none;padding:0}.semanticStory button{color:#add2df;border-color:#506b83;padding:6px 14px;border-radius:20px}'
    const csp=readFileSync('apps/server/src/http.ts','utf8').match(/'content-security-policy':"([^"]+)"/)![1]!
    await context.route('**/*',route=>{
      const url=new URL(route.request().url())
      const path=url.pathname
      if(url.origin===origin&&!url.search){
        if(path==='/control'){controls++;return route.abort()}
        if(path==='/')return route.fulfill({contentType:'text/html',headers:{'content-security-policy':csp},
          body:'<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width"><link rel="stylesheet" href="'+[...files.keys()].find(x=>x.endsWith('.css'))+'"><aside class="c0">✦ &nbsp; IRIA &nbsp; / &nbsp; VII</aside><main></main><script type="module" src="/probe.js"></script>'})
        const body=files.get(path)
        if(body!==undefined)return route.fulfill(path.endsWith('.css')?{contentType:'text/css',body:body+hostCss}:{contentType:'text/javascript',body})
      }
      unexpected.push('request')
      return route.abort()
    })
    const page=await context.newPage()
    page.on('pageerror',()=>unexpected.push('error'))
    await page.goto(origin)
    page.on('framenavigated',f=>{if(f.url()!=='about:srcdoc'&&f.url()!=='about:blank')unexpected.push('navigation')})
    await page.evaluate(()=>{document.body.style.backgroundImage='url(/control)'})
    await expect.poll(()=>controls).toBe(1)
    const host=page.locator('.island')
    if(process.env.SEMANTIC_BENCH==='1'){
      const data=await page.evaluate(base=>window.experiment.benchmark(base),snapshot(fieldbook(false,true).source))
      console.log(JSON.stringify({width,version:browser.version(),...data}))
      expect(unexpected).toEqual([])
      expect(data).toMatchObject({losses:0,roots:48,sheets:48,hits:4992,entries:12})
      expect(data.peakBytes).toBeLessThanOrEqual(1048576)
    }
    const show=(source:string,locale:'en'|'pt-BR'='en',mode:'frame'|'shadow'='shadow',grant=true)=>
      page.evaluate(([row,backend,consent])=>window.experiment.show([row],backend,consent),[{...snapshot(source),locale},mode,grant] as const)
    await show(expedition(false),'en','shadow',false)
    await expect(host).toHaveCount(0)
    for(const locale of ['en','pt-BR'] as const){
      const source=expedition(locale==='pt-BR')
      const {results}=await show(source,locale)
      expect(results[0]).toBeInstanceOf(Array)
      await expect(host.locator('h2')).toHaveCSS('color','rgb(255, 255, 255)')
      await expect(page.getByRole('status')).toHaveCount(0)
      await expect(host.locator('b').first()).toHaveCSS('animation-name','ot0-flare')
      const stats=host.locator('section > div').nth(1)
      expect(await stats.evaluate(el=>getComputedStyle(el).gridTemplateColumns.split(' ').length)).toBe(width===320?1:3)
      const bar=stats.locator('div > div:nth-child(2) > div').first()
      expect(await bar.evaluate(el=>el.clientWidth/el.parentElement!.clientWidth)).toBeCloseTo(.84,1)
      await expect(bar).toHaveCSS('transition-duration','0.3s')
      const toggle=page.locator('article > button')
      await toggle.click()
      await expect(host).toHaveCount(0)
      expect(await page.locator('article > pre').textContent()).toBe(source)
      await page.emulateMedia({reducedMotion:'reduce'})
      await toggle.click()
      await expect(host.locator('b').first()).toHaveCSS('animation-name','none')
      await expect(stats).toHaveCSS('display','grid')
      expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true)
      await page.mouse.move(0,0)
      await page.screenshot({path:resolve('.tmp/verification','css-'+locale+'-'+width+'.png')})
      await page.emulateMedia({reducedMotion:'no-preference'})
    }
    const pair='<style>@keyframes pulse{to{opacity:.5}}div{animation:pulse 2s infinite;color:lime}</style><div>one</div>\n<div style="animation:3s pulse infinite!important;transition:color .2s">two</div>'
    await page.evaluate(rows=>window.experiment.show(rows,'shadow',true),[snapshot(pair),snapshot('<div>other</div>')])
    const first=host.nth(0).locator('div'),second=host.nth(1).locator('div')
    await expect(first).toHaveCSS('animation-name','ot0-pulse')
    await expect(second).toHaveCSS('animation-name','ot1-pulse')
    await expect(second).toHaveCSS('color','rgb(0, 255, 0)')
    await expect(host.nth(2).locator('div')).not.toHaveCSS('color','rgb(0, 255, 0)')
    await page.emulateMedia({reducedMotion:'reduce'})
    await expect(first).toHaveCSS('animation-name','none')
    await expect(second).toHaveCSS('animation-name','none')
    await expect(second).toHaveCSS('transition-duration','0s')
    await page.emulateMedia({reducedMotion:'no-preference'})
    await expect(second).toHaveCSS('animation-name','ot1-pulse')
    await expect(second).toHaveCSS('animation-duration','3s')
    await expect(second).toHaveCSS('transition-duration','0.2s')
    expect(await page.evaluate(()=>{
      window.experiment.revokeCss()
      return document.querySelector('.island')===null
    })).toBe(true)
    for(const locale of ['en','pt-BR'] as const)for(const watch of [false,true]){
      const {source,css,panels}=fieldbook(locale==='pt-BR',watch)
      await show(source,locale)
      await expect(host).toHaveCount(panels.length)
      await expect(page.getByRole('status')).toHaveCount(0)
      if(watch){
        await expect(page.locator('.narrativeText strong')).toHaveText(locale==='en'?'Midnight.':'Meia-noite.')
        const split=host.first().locator('section > div')
        expect(await split.evaluate(el=>getComputedStyle(el).gridTemplateColumns.split(' ').length)).toBe(width===320?1:2)
        const summary=host.locator('summary')
        await page.locator('article > button').focus()
        await page.keyboard.press('Tab')
        await expect(summary).toBeFocused()
        await expect(summary).toHaveCSS('outline-width','2px')
        await page.keyboard.press('Enter')
        await expect(host.locator('ol')).toBeHidden()
        await page.keyboard.press('Enter')
        await expect(host.locator('ol')).toBeVisible()
        await summary.evaluate(el=>el.blur())
      }else{
        await expect(host.nth(1).locator('section')).toHaveCSS('border-left-width','4px')
        await expect(host.nth(2).locator('strong').first()).toHaveCSS('color','rgb(203, 180, 255)')
      }
      expect(await host.evaluateAll(nodes=>nodes.every(n=>n.scrollWidth<=n.clientWidth&&
        [...n.shadowRoot!.querySelectorAll('*')].every(el=>!el.clientWidth||el.scrollWidth<=el.clientWidth)))).toBe(true)
      const path=resolve('.tmp/verification',(watch?'watch-':'fieldbook-')+locale+'-'+width)
      const actual=await page.screenshot({path:path+'.png',fullPage:true})
      // Only the fixed trusted fixture reaches native CSS. Never use worker output here.
      await host.evaluateAll((nodes,{panels,css})=>{
        function build(node:Sample|string):Node{
          if(typeof node==='string')return document.createTextNode(node)
          const el=document.createElement(node.tag)
          for(const [key,value] of Object.entries(node.attrs)){
            if(key==='style')el.style.width=value.slice('width:'.length)
            else el.setAttribute(key,value)
          }
          el.append(...node.children.map(build))
          return el
        }
        const sheet=new CSSStyleSheet()
        sheet.replaceSync(css)
        nodes.forEach((node,i)=>{
          const root=node.shadowRoot!
          root.adoptedStyleSheets=[sheet]
          root.replaceChildren(build(panels[i]!))
        })
      },{panels,css})
      const reference=await page.screenshot({path:path+'-reference.png',fullPage:true})
      expect(actual.equals(reference)).toBe(true)
    }
    await show(expedition(false),'en','frame')
    await expect(page.frameLocator('iframe').locator('style,[style]')).toHaveCount(0)
    await expect(page.frameLocator('iframe').locator('summary')).toHaveText('Signal fire')
    await show('<div class="box" style="color:lime!important;color:blue;margin-left:5px!important;margin:0"><style>:host{display:none}.box{background:url(/pixel);color:red!important}b{position:fixed;inset:0;z-index:999}</style><b style="background:image-set(&quot;/pixel&quot; 1x)">Test</b></div>')
    await expect(page.getByRole('status')).toHaveCount(1)
    await expect(host.locator('b')).toHaveCSS('color','rgb(0, 255, 0)')
    await expect(host.locator('.c0')).toHaveCSS('margin-left','5px')
    expect(await page.locator('aside').evaluate(el=>{const r=el.getBoundingClientRect();return document.elementFromPoint(r.x+5,r.y+5)===el})).toBe(true)
    expect(await page.evaluate(()=>{window.experiment.revoke();return document.querySelector('.island')===null})).toBe(true)
    expect(unexpected).toEqual([])
    expect(controls).toBe(1)
  }finally{await context.close()}
})
