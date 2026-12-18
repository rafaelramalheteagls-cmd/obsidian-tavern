import {expect,test} from 'vitest'
import {compileRegex,regexKey,testRegex,UnsupportedRegex} from './src/regex.ts'

const run=(source:string,flags:string,text:string)=>{
  let steps=0
  const result=testRegex(compileRegex(source,flags),text,n=>{steps+=n})
  return {result,steps}
}
test.each([
  ['\\bdrag(on|ons)\\b','i','The DRAGONS slept',true],
  ['\\bdrag(on|ons)\\b','i','dragonfly',false],
  ['^elf$','m','x\nelf\ny',true],
  ['^elf$','','x\nelf\ny',false],
  ['a.c','','a\nc',false],
  ['a.c','s','a\nc',true],
  ['caf[eé]','iu','CAFÉ au lait',true],
  ['\\p{Lu}{2,}','u','abc DEF',true],
  ['colou?r','','color',true],
  ['x{2,3}y','','xxxxy',true],
  ['x{2,3}y','','xy',false],
  ['(?:red|blue) (?<thing>moon)','','a blue moon',true],
  ['[^a-z]+','','abc',false],
  ['','','anything',true],
  ['a|','','zzz',true],
  ['\\d+\\s*gold','','pay 40 gold',true],
  ['\\/path','','a/path',true]
] as const)('matches %s/%s like the native engine',(source,flags,text,expected)=>{
  expect(new RegExp(source,flags).test(text)).toBe(expected)
  expect(run(source,flags,text).result).toBe(expected)
})
test('catastrophic patterns stay linear',()=>{
  const text='a'.repeat(20000)+'!'
  for(const [source,expected] of [['(a+)+$',false],['(a|a)*$',true],['(a*)*b',false],['(.*a){12}x',false],['^(\\w+\\s?)*$',false]] as const){
    const {result,steps}=run(source,'',text)
    expect(result).toBe(expected)
    expect(steps).toBeLessThan(text.length*200)
  }
})
test('rejects unsupported constructs and parses SillyTavern keys',()=>{
  for(const [source,flags] of [['(a)\\1',''],['a(?=b)',''],['(?<=a)b',''],['(?<!a)b',''],['\\k<n>(?<n>a)',''],['a','v'],['a{1,9999}',''],['(','']])
    expect(()=>compileRegex(source!,flags!)).toThrow(UnsupportedRegex)
  expect(regexKey('/dragon/i')).toEqual({source:'dragon',flags:'i'})
  expect(regexKey('/a\\/b/gi')).toEqual({source:'a/b',flags:'gi'})
  expect(regexKey('/a/b/')).toBeNull()
  expect(regexKey('dragon')).toBeNull()
  expect(regexKey('/dragon/x')).toBeNull()
  expect(run('dragon','gy','a dragon').result).toBe(true)
})
