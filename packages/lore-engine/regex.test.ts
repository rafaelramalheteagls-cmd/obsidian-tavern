import {expect,test} from 'vitest'
import {compileRegex,regexKey,regexScope,testRegex,UnsupportedRegex} from './src/regex.ts'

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

test.each([
  // Annex B outside u mode: legacy octal, identity escapes and a backslash before a non-letter 'c'.
  ['\\01','','\x01',true],['\\01','','\x001',false],['\\012','','\n',true],['\\08','','\x008',true],['\\377','','\xff',true],
  ['\\400','','\x200',true],['(a)\\12','','a\n',true],['(a)\\8','','a8',true],['\\8','','8',true],['[\\1]','','\x01',true],
  ['\\c1','','\\c1',true],['\\c*','','\\ccc',true],['\\cJ','','\n',true],['\\k','','k',true],['\\k<n>','','k<n>',true],
  // u mode: an escaped surrogate pair is one code point; a lone escaped half never matches a whole pair.
  ['\\uD83D\\uDE00','u','😀',true],['^\\uD83D\\uDE00+$','u','😀😀',true],['\\uD83D','u','😀',false],['\\uD83D\\uDE00','','😀',true]
] as const)('legacy and surrogate escapes %s/%s match the native engine',(source,flags,text,expected)=>{
  expect(new RegExp(source,flags).test(text)).toBe(expected)
  expect(run(source,flags,text).result).toBe(expected)
})
test('real backreferences stay explicitly unsupported',()=>{
  for(const [source,flags] of [['(a)\\1',''],['(a)(b)\\2',''],['(?<n>a)\\k<n>',''],['(?<n>a)\\k',''],['(a)\\1','u']])
    expect(()=>compileRegex(source!,flags!)).toThrow(UnsupportedRegex)
})

test('compile work is metered separately from emitted instructions and scope normalizes equivalent patterns',()=>{
  const scope=regexScope()
  const charged:number[]=[]
  const expression=compileRegex('(?:){2}(?:[A-z])','ui',scope,n=>charged.push(n))
  expect(charged.length).toBeGreaterThan(0)
  expect(compileRegex('(?:){2}(?:[A-z])','iug',scope,()=>{throw Error('compiled twice')})).toBe(expression)
  let visits=0
  expect(()=>compileRegex('(?:ab){12}','',regexScope(),()=>{
    if(++visits===5)throw Error('compile-budget')
  })).toThrow('compile-budget')
  expect(visits).toBe(5)
  expect(compileRegex('(?:(?:){2}|(?:)){3}','').program).toHaveLength(1)
})
test('memo entries are bounded across all atoms in a projection',()=>{
  const scope=regexScope()
  const text=Array.from({length:256},(_,i)=>String.fromCodePoint(0x4e00+i)).join('')
  for(let i=0;i<80;i++){
    const program=compileRegex('[^'+String.fromCharCode(0x5000+i)+']z','u',scope)
    expect(testRegex(program,text,()=>{})).toBe(false)
  }
  expect(scope.memoEntries).toBe(8192)
})
