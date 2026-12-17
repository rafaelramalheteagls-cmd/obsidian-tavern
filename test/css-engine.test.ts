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
it('retains neighboring declarations and bounds repeated rules',()=>{
  const s=style('.badge{color:red;background:url(/pixel);display:flex}'+'b{opacity:1}'.repeat(110),'background:url(/pixel);width:80%')
  expect(s.loss).toBe(true)
  expect(s.sheet).toMatch(/^\.c7\{color:red;display:flex;\}/)
  expect(s.sheet.match(/opacity/g)).toHaveLength(95)
  expect(s.inline).toEqual([[0,'width','80%',false]])
})
