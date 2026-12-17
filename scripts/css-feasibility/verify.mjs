import {build} from 'vite'
import {chromium} from '@playwright/test'
import {readFileSync,mkdirSync} from 'node:fs'
import assert from 'node:assert/strict'
import {restrictNetwork} from '../../test/network.ts'
import {snapshot} from '../../test/semantic-fixtures.ts'
import {compile} from './compile.mjs'
import {author,story} from './card.mjs'

restrictNetwork()
const css=compile(author)
const denied=[
  '@import "/pixel";','@font-face{font-family:a;src:url(/pixel)}',
  '.atlas{background:url(/pixel)}',String.raw`.atlas{background:\75rl(/pixel)}`,
  String.raw`@\69mport "/pixel";`,'.atlas{background:image-set("/pixel" 1x)}',
  '.atlas{--jade:url(/pixel);background:var(--jade)}',
  '.atlas{background:var(--jade,url(/pixel))}', '.atlas{filter:url(#host)}',
  '.atlas{background:linear-gradient(red,image-set(url(/pixel) 1x))}',
  '.atlas{cursor:url(data:,x),auto}', '.atlas{background:src("/pixel")}',
  '.atlas{position:fixed}', '.atlas{--jade:var(--jade)}', '.atlas{background:URL(/pixel)}',
  '.atlas{background:u/**/rl(/pixel)}', '.atlas{background:url(blob:test)}',
  ':host{display:none}', '::slotted(span){color:red}', 'body{color:red}',
  '.atlas{content:"</style><img src=/pixel>"}', '.atlas{width:999999px}',
  '.atlas{grid-template-columns:repeat(999999,1fr)}',
  '.atlas{color:'+'var('.repeat(13)+'red'+')'.repeat(13)+'}',
  '.atlas{}'.repeat(49),'.atlas{'+'color:red;'.repeat(129)+'}', ' '.repeat(4097)
]
for(const input of denied)assert.throws(()=>compile(input),/unsupported or unsafe/)
assert.equal(compile(author+' '.repeat(4096-Buffer.byteLength(author))),css)
compile('.atlas{}'.repeat(48))
compile('.atlas{'+'color:red;'.repeat(128)+'}')
console.log('rejected',denied.length)

const result=await build({configFile:false,publicDir:false,logLevel:'error',
  build:{write:false,rollupOptions:{input:'apps/web/src/semantic/probe.tsx',output:{entryFileNames:'probe.js'}}}})
const files=new Map(result.output.map(f=>['/'+f.fileName,f.type==='chunk'?f.code:Buffer.from(f.source).toString()]))
const validator=await build({configFile:false,publicDir:false,logLevel:'error',
  build:{write:false,rollupOptions:{input:'scripts/css-feasibility/compile.mjs',preserveEntrySignatures:'strict'}}})
assert.equal(validator.output.length,1)
files.set('/validator.js',validator.output[0].code)
const hostStyle=`
body{margin:0;background:#091320;color:#c7dae5;font:15px system-ui}
main,aside{max-width:740px;margin:24px auto;padding:0 10px}
aside{font:bold 12px monospace;letter-spacing:2px;color:#8aefda}
.semanticPanel{padding:0;border:none}
.semanticPanel .containment{padding:0}
.semanticStory button{padding:7px 14px;border-color:#465c71;border-radius:20px}
`
const origin='http://127.0.0.1:41999'
const csp=readFileSync('apps/server/src/http.ts','utf8').match(/'content-security-policy':"([^"]+)"/)[1]
const config=JSON.parse(readFileSync('.tools/lean-local.json','utf8'))
const browser=await chromium.launch({executablePath:config.chromium,args:['--disable-background-networking',
  '--host-resolver-rules=MAP * ~NOTFOUND','--proxy-server=http://127.0.0.1:1','--proxy-bypass-list=<-loopback>']})
console.log(browser.version())
const dir='.tmp/css-probe/captures'
mkdirSync(dir,{recursive:true})
try{
  for(const width of [1024,320])for(const locale of ['en','pt-BR']){
    const pt=locale==='pt-BR',source=story(pt)
    const context=await browser.newContext({viewport:{width,height:800},locale,hasTouch:width===320,
      serviceWorkers:'block',reducedMotion:'reduce'})
    const events=[],allowed=new Map(files)
    const style=[...files.keys()].find(k=>k.endsWith('.css'))
    allowed.set(style,files.get(style)+hostStyle)
    allowed.set('/','<!doctype html><html lang="'+locale+'"><meta charset="utf-8"><meta name="viewport" content="width=device-width">'+
      '<link rel="stylesheet" href="'+style+'"><aside class="c0">✧　'+(pt?'CADERNO DE BORDO':'SHIP’S JOURNAL')+
      '</aside><main></main><script type="module" src="/probe.js"></script>')
    await context.route('**/*',route=>{
      const url=new URL(route.request().url()),path=url.pathname
      if(url.origin!==origin||url.search||!allowed.has(path)){
        events.push(url.href===origin+'/pixel'?'pixel':'unexpected')
        return route.abort()
      }
      const body=allowed.get(path)
      allowed.delete(path)
      return route.fulfill({body,headers:{'content-security-policy':csp},
        contentType:path==='/'?'text/html':path===style?'text/css':'text/javascript'})
    })
    const page=await context.newPage()
    page.setDefaultTimeout(4000)
    page.on('pageerror',()=>events.push('error'))
    page.on('popup',()=>events.push('popup'))
    let blocked=0
    page.on('console',msg=>{
      if(/inline style/i.test(msg.text()) && /Content Security Policy/i.test(msg.text()))blocked++
    })
    await page.goto(origin)
    page.on('framenavigated',f=>{if(f.url()!=='about:srcdoc')events.push('navigation')})
    const show=(backend,extra={})=>page.evaluate(([row,b])=>window.experiment.show([row],b),
      [{...snapshot(source),locale,...extra},backend])
    const host=page.locator('.island')
    for(const guard of [{html:false},{omp:true}]){
      await show('shadow',guard)
      assert.equal(await host.count(),0)
    }
    await show('frame')
    const frame=page.locator('iframe')
    await page.frameLocator('iframe').locator('section').waitFor()
    // Only canonical CSS without a raw-text terminator enters the existing generated envelope.
    await frame.evaluate((f,sheet)=>{
      if(f.contentDocument||f.sandbox.length||sheet.includes('<'))throw Error('frame boundary')
      f.srcdoc=f.srcdoc.replace('</head>','<style>'+sheet+'</style></head>')
    },css)
    const inner=page.frameLocator('iframe')
    await inner.locator('style').waitFor({state:'attached'})
    assert.equal(await inner.locator('.c4').evaluate(e=>getComputedStyle(e).display),'block')
    assert(blocked>0)
    const frameViolations=blocked
    await show('shadow')
    const sibling=page.locator('aside')
    const signature=()=>sibling.evaluate(e=>[getComputedStyle(e).color,getComputedStyle(e).backgroundImage,e.textContent])
    const before=await signature()
    const applied=await host.evaluate(async(el,{author,denied})=>{
      const {compile}=await import('/validator.js')
      function apply(input){
        let checked
        try{checked=compile(input)}catch{return null}
        const sheet=new CSSStyleSheet()
        sheet.replaceSync(checked)
        el.shadowRoot.adoptedStyleSheets=[sheet]
        return checked
      }
      const canonical=apply(author)
      const original=el.shadowRoot.adoptedStyleSheets[0]
      for(const input of denied){
        if(apply(input)!==null||el.shadowRoot.adoptedStyleSheets[0]!==original)throw Error('unsafe replacement')
      }
      return canonical
    },{author,denied})
    assert.equal(applied,css)
    const read=()=>host.evaluate(el=>{
      const root=el.shadowRoot
      const style=(sel,pseudo)=>getComputedStyle(root.querySelector(sel),pseudo)
      return [style('.c1').display,style('.c4').display,style('.c4').gridTemplateColumns.split(' ').length,
        style('.c3').backgroundImage.includes('radial-gradient'),style('.c2').color,
        style('.c10').transform!=='none',style('.c10').filter!=='none',
        style('.c3','::before').animationName,style('summary').transitionDuration,
        [...root.querySelectorAll('*'),document.documentElement,el.parentElement].every(e=>e.scrollWidth<=e.clientWidth+1)]
    })
    assert.deepEqual(await read(),['flex','grid',width===320?1:2,true,'rgb(138, 239, 218)',true,true,'none','0s',true])
    assert.deepEqual(await signature(),before)
    // An offset child may extend its own scroll area but cannot cover the host label.
    const offset=compile('.pin{position:absolute;top:-100px;height:200px;width:200px;background:red}')
    assert(await host.evaluate((el,checked)=>{
      const root=el.shadowRoot
      const extra=new CSSStyleSheet()
      extra.replaceSync(checked)
      root.adoptedStyleSheets.push(extra)
      const rect=root.querySelector('.c10').getBoundingClientRect()
      const x=rect.left+rect.width/2,y=el.getBoundingClientRect().top-5
      const clipped=rect.top<y && rect.bottom>y && document.elementFromPoint(x,y)!==el
      root.adoptedStyleSheets.pop()
      return clipped
    },offset))
    await page.screenshot({path:dir+'/'+locale+'-'+width+'.png',fullPage:true})
    await page.emulateMedia({reducedMotion:'no-preference'})
    assert.deepEqual((await read()).slice(7,9),['glow','0.2s'])
    assert(await host.evaluate(el=>el.shadowRoot.querySelector('.c3').getAnimations({subtree:true}).length>0))
    // Trusted constant probes inline precedence against the two-class gold rule.
    const ratio=await host.evaluate(el=>{
      const bar=el.shadowRoot.querySelector('.c7.c8')
      bar.style.setProperty('width','75%')
      return bar.getBoundingClientRect().width/bar.parentElement.getBoundingClientRect().width
    })
    assert(Math.abs(ratio-0.75)<0.001)
    assert.equal(blocked,frameViolations)
    await page.locator('summary').click()
    assert.equal(await page.locator('details').getAttribute('open'),null)
    await page.locator('.semanticStory button').click()
    assert.equal(await page.locator('pre').textContent(),source)
    assert.equal(await host.count(),0)
    await page.locator('.semanticStory button').click()
    await page.evaluate(()=>window.experiment.revoke())
    assert.equal(await host.count(),0)
    assert.deepEqual(events,[])
    // Trusted positive control only, same policy and request observer.
    const pixel=page.waitForEvent('requestfailed',r=>r.url()===origin+'/pixel')
    await sibling.evaluate(el=>{
      const sheet=new CSSStyleSheet()
      sheet.replaceSync('.c0{background-image:url(/pixel)}')
      const box=el.appendChild(document.createElement('div'))
      box.attachShadow({mode:'open'}).adoptedStyleSheets=[sheet]
      box.shadowRoot.append(Object.assign(document.createElement('div'),{className:'c0',textContent:'control'}))
    })
    await pixel
    await context.close()
    assert.deepEqual(events,['pixel'])
    console.log(locale,width,'passed')
  }
}finally{await browser.close()}
