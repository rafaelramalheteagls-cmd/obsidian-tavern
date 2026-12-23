import {expect,it} from 'vitest'
import {compile} from '../apps/web/src/semantic/css.ts'
import {project} from '../apps/web/src/semantic/parse.ts'
import {receive,type Part} from '../apps/web/src/semantic/model.ts'

function style(css:string,attr=''){
  return compile([css],[[0,attr]],new Map([['badge','c7']]),new Map([['hero','i2']]))
}
it('extracts located raw text and decoded inline CSS only in opted-in balanced panels',()=>{
  const prefix='🌙\r\n~~~html\n<div style="color:pink">demo</div>\n~~~\n'
  const island='<style>.badge{color:red}</style>\n<section id="hero"><style>#hero .badge{color:blue}</style><b class="badge" style="color:&#35;abc!important">HP</b></section>'
  const text=prefix+island+'\nAfter'
  expect(project(text)).toBe('style')
  const parts=project(text,compile) as Part[]
  expect(parts[0]).toMatchObject({text:prefix})
  expect(parts[1]).toMatchObject({start:prefix.length,end:prefix.length+island.length,
    styling:{sheet:'.c0{color:red;}#i0 .c0{color:blue;}',inline:[[1,'color','#abc',true]],loss:false}})
  expect(()=>receive(text,parts)).toThrow()
  expect(project('<div><style>p{}<b>x</b></div>',compile)).toBe('markup')
  expect(project('<pre><style>b{color:red}</style></pre>',compile)).toBe('markup')
})
it('maps nested selectors without changing specificity and retains responsive rules',()=>{
  const s=style('@media (max-width:600px){@container (min-width:20px){#hero:is(.badge,:not(.unknown)) > b:nth-child(2n+1)::after{content:"+";color:var(--ink,red)}}}')
  expect(s.loss).toBe(false)
  expect(s.sheet).toContain('#i2:is(.c7,:not(.unused1))>b:nth-child(2n+1)::after')
  expect(s.sheet).toContain('var(--ot-ink,red)')
})
it.each([
  '@import "/pixel";','@font-face{src:url(/pixel)}',String.raw`@\69mport "/pixel";`,
  ':host{color:red}',':is(:host-context(body)){display:none}','::slotted(b){color:red}',
  'div{background:image-set("/pixel" 1x)}','div{background:URL(/pixel)}',
  'div{--x:url(file:///pixel)}','div{filter:url(#host)}','div{--x:var(--x)}',
  'div{background:var(--x,url(/pixel))}',String.raw`div{background:\75rl(/pixel)}`,
  'div{background:u/**/rl(/pixel)}','div{background:linear-gradient(red,src("/pixel"))}',
  'div{cursor:url(data:,x),auto}','div{background:paint(x)}','div{width:999999px}',
  'div{grid-template-columns:repeat(99999,1fr)}','div{color:'+'var('.repeat(20)+'red'+')'.repeat(20)+'}',
  'div{background:attr(title type(<url>))}','div{color:???}'
])('rejects unsafe or ambiguous CSS case %#',css=>{
  const s=style(css)
  expect(s.loss).toBe(true)
  expect(s.sheet).not.toMatch(/pixel|display:none|color:red|url\(|paint\(|99999/)
})
it('keeps inherited text styles and drawing colors, but no inherited host variables',()=>{
  expect(style('','font-family:inherit;fill:none;stroke:#bca0ed;stroke-width:1.65;stroke-linecap:round')).toMatchObject({loss:false})
  expect(style('div{--x:inherit}').loss).toBe(true)
  expect(style('path{fill:url(#host);stroke:url(/pixel)}').loss).toBe(true)
})
it('retains neighboring declarations and bounds repeated rules',()=>{
  const s=style('.badge{color:red;background:url(/pixel);display:flex}'+'b{opacity:1}'.repeat(110),'background:url(/pixel);width:80%')
  expect(s.loss).toBe(true)
  expect(s.sheet).toMatch(/^\.c7\{color:red;display:flex;\}/)
  expect(s.sheet.match(/opacity/g)).toHaveLength(95)
  expect(s.inline).toEqual([[0,'width','80%',false]])
})
it('keeps nested selector specificity and maps attribute tokens across message panels',()=>{
  const source='<style>@layer base,theme;@layer theme{[id="hero"]{--a:var(--b,var(--c,red));&:has(> [class~=badge]){color:var(--a)}}}</style><div>one</div>\nProse\n<section id="hero"><b class="badge">two</b></section>'
  const parts=project(source,compile) as Part[]
  expect(parts[1]).toMatchObject({text:'\nProse\n'})
  for(const p of [parts[0],parts[2]])expect(p).toMatchObject({styling:{loss:false,sheet:expect.stringContaining('[id="i0"]{--ot-a:var(--ot-b,var(--ot-c,red));&:has(>[class~=c0]){color:var(--ot-a);}}')}})
  expect(project('<div class="badge">next</div>',compile)).toEqual([expect.not.objectContaining({styling:expect.anything()})])
})
it.each([
  'b{--a:var(--b);--b:var(--a)}',
  'b{--a:var(--b,var(--c,image-set("/pixel" 1x)))}',
  'b{--a:var(--b,var(--c,url(/pixel)))}',
  'b{animation:var(--x)}','b{&:has(:host){color:red}}',
  'b{&:has(:has(i)){color:red}}','b{&{&{&{&{color:red}}}}}',
  '@layer x{b{&{--a:src("/pixel")}}}',String.raw`b{&:has(.\78){color:red}}`,
  'b{'+Array.from({length:9},(_,i)=>'--a'+i+':var(--a'+(i+1)+') var(--a'+(i+1)+');').join('')+'}'
])('bounds new grammar and rejects resource channels %#',css=>{
  const s=style(css)
  expect(s.loss).toBe(true)
  expect(s.sheet).not.toMatch(/pixel|color:red/)
})
it('scopes inline and sheet animation names per panel including lists',()=>{
  const source='<style>@keyframes glow{to{opacity:1}}div{animation:glow 1s ease,2s glow infinite}</style><div style="animation-name:glow">a</div>\n<div style="animation:1s glow">b</div>'
  const parts=project(source,compile) as Part[]
  for(const [i,p] of [parts[0],parts[2]].entries()){
    if(p?.kind!=='panel')throw Error('panel')
    expect(p.styling?.sheet.split('ot'+i+'-glow')).toHaveLength(4)
    expect(p.styling?.inline[0]?.[2]).toContain('ot'+i+'-glow')
  }
})
