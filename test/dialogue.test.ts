import {expect,test} from 'vitest'
import {parseNarrative} from '../apps/web/src/narrative-markdown.ts'

const parts=(text:string)=>parseNarrative(text).flatMap(node=>node.kind==='paragraph'?node.lines.flat():[])
const quotes=(text:string)=>parts(text).filter(part=>part.dialogue).map(part=>part.text)

test('marks complete mixed spans with original punctuation and whitespace',()=>{
  const line='Mira said, “Wait   here.”   "Go!" «مرحبا» „Sim“  🌒'
  expect(quotes(line)).toEqual(['“Wait   here.”','"Go!"','«مرحبا»','„Sim“'])
  expect(parts(line).map(p=>p.text).join('')).toBe(line)
  expect(quotes('“One”\n«Two»\n"unfinished')).toEqual(['“One”','«Two»'])
  expect(quotes('“A”“B”')).toEqual(['“A”','“B”'])
})
test('keeps emphasis structure and never pairs through inline code',()=>{
  expect(parts('“a **bell**” *«b»*').filter(p=>p.dialogue)).toEqual([
    {text:'“a ',kind:'text',dialogue:true},{text:'bell',kind:'strong',dialogue:true},
    {text:'”',kind:'text',dialogue:true},{text:'«b»',kind:'emphasis',dialogue:true}
  ])
  expect(quotes('`"code"` «ok»')).toEqual(['«ok»'])
  expect(quotes('“before `code` after”')).toEqual([])
})
test('falls back for hostile lines, escapes, mismatches, nested delimiters and incomplete text',()=>{
  for(const text of ["don't ‘go’",'“x «y» z”','"say "yes" now"','«no”','“not\nclosed”',
    String.raw`He said \"hello\"`,'a "b','`"lost"','*“unclosed”','""','[“x”](evil)','https://test.invalid "q"',
    '<img onerror="x">','<obs_T01>“x”','```\n"code"\n```'])expect(quotes(text)).toEqual([])
})
test('bounds quote work by the shared mark and character limits',()=>{
  for(const text of ['«q»'.repeat(1025),'"'.repeat(40000)])expect(parseNarrative(text)).toEqual([{kind:'literal',text}])
  expect(JSON.stringify(parseNarrative('“q”',false))).not.toContain('dialogue')
})
