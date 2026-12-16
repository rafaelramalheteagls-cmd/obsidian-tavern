import {expect,test} from 'vitest'
import {parseNarrative} from '../apps/web/src/narrative-markdown.ts'
import {projectPresetRegex} from '../packages/compatibility/src/index.ts'
import {literalPreset} from './fixtures/compilation.ts'

test('inspecting enabled visual intent leaves canonical and rendered text unchanged',()=>{
  const message={text:'East landing'}
  const rule={id:'direction',scriptName:'Compass',findRegex:'/East/g',replaceString:'West',
    placement:[2],markdownOnly:true,disabled:false}
  const revision={...literalPreset(),source:{extensions:{regex_scripts:[rule]}}}
  const result=projectPresetRegex(revision)
  expect(result.definitions[0]).toMatchObject({enabledIntent:true,executable:false})
  expect(parseNarrative(message.text)).toEqual([{kind:'paragraph',lines:[[{kind:'text',text:'East landing'}]]}])
  expect(message.text).toBe('East landing')
})

const tick=String.fromCharCode(96)
const fence=tick.repeat(3)
test('projects plain paragraphs, headings, quotations, lists and a fenced block',()=>{
  expect(parseNarrative([
    '# East landing','First line','Second line','','> The tide is turning.','> Stay near the bell.',
    '- Blue lamp','- Copper bell','4. Wait','9. Cross',fence+'txt','  no tide here','',fence
  ].join('\n'))).toEqual([
    {kind:'heading',level:1,line:[{kind:'text',text:'East landing'}]},
    {kind:'paragraph',lines:[[{kind:'text',text:'First line'}],[{kind:'text',text:'Second line'}]]},
    {kind:'space',text:''},
    {kind:'quote',lines:[[{kind:'text',text:'The tide is turning.'}],[{kind:'text',text:'Stay near the bell.'}]]},
    {kind:'list',ordered:false,items:[
      {value:null,line:[{kind:'text',text:'Blue lamp'}]},{value:null,line:[{kind:'text',text:'Copper bell'}]}
    ]},
    {kind:'list',ordered:true,items:[
      {value:4,line:[{kind:'text',text:'Wait'}]},{value:9,line:[{kind:'text',text:'Cross'}]}
    ]},
    {kind:'code',text:'  no tide here\n'}
  ])
})

test('keeps Unicode and spacing in bounded inline emphasis and code',()=>{
  expect(parseNarrative('قبل **الصوت**  e _luz_ '+tick+'<foo> '+tick+' 🙂')).toEqual([
    {kind:'paragraph',lines:[[{kind:'text',text:'قبل **الصوت**  e _luz_ '+tick+'<foo> '+tick+' 🙂'}]]}
  ])
  expect(parseNarrative('قبل **الصوت**  e _luz_ '+tick+'a_b '+tick+' 🙂')).toEqual([
    {kind:'paragraph',lines:[[
      {kind:'text',text:'قبل '},{kind:'strong',text:'الصوت'},{kind:'text',text:'  e '},
      {kind:'emphasis',text:'luz'},{kind:'text',text:' '},{kind:'code',text:'a_b '},{kind:'text',text:' 🙂'}
    ]]}
  ])
  expect(parseNarrative('**café *lunar* 🤍** and a_b_c')).toEqual([
    {kind:'paragraph',lines:[[{kind:'strong',text:'café *lunar* 🤍'},{kind:'text',text:' and a_b_c'}]]}
  ])
})

test.each([
  '[**unsafe**](javascript:alert(1))',
  '![cover](https://fixture.invalid/image)',
  '[a][alias] **visible punctuation**',
  '<img src=https://fixture.invalid/a onerror=alert(1)> *raw*',
  '<!-- **inert** -->',
  '<svg/onload=alert(1)>',
  '*unfinished',
  'literal \\*star\\*',
  tick+'incomplete'
])('retains unsafe or incomplete syntax as text (%s)',text=>{
  expect(parseNarrative(text)).toEqual([{kind:'paragraph',lines:[[{kind:'text',text}]]}])
})

test('keeps an incomplete fence and structure-like text literal',()=>{
  const incomplete=fence+'txt\n**literal code**\n'
  expect(parseNarrative(incomplete)).toEqual([{kind:'literal',text:incomplete}])
  const structured='<obs_world>\r\nWeather: **Rain**\r\n</obs_world>'
  expect(parseNarrative(structured)).toEqual([{kind:'literal',text:structured}])
  expect(parseNarrative(fence+'\n<img src=x>\n**literal**\n'+fence)).toEqual([
    {kind:'code',text:'<img src=x>\n**literal**'}
  ])
})

test('uses literal fallback for large inputs, long line lists and markup-heavy messages',()=>{
  for(const text of [
    '*'.repeat(100_000)+' trailing',
    ('a\n').repeat(1025),
    ('**a** ').repeat(1025)
  ])expect(parseNarrative(text)).toEqual([{kind:'literal',text}])
  expect(parseNarrative('* '.repeat(8000)).length).toBe(1)
})
