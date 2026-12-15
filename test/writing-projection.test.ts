import {expect,test} from 'vitest'
import {writingBlocks,writingEdits,type Check} from '../packages/contracts/src/writing.ts'
import {workspaceDefaults,workspacePreferences} from '../packages/contracts/src/index.ts'

const draft=(text:string):Check=>({text,locale:'pt-BR',dictionary:['Líria','Bruma']})

test('projects punctuation and skips opaque syntax and unsupported text',()=>{
  const input=draft([
    '  “Olá, Líria!” Bruma chegou.  ','<obs_world>','private tracker','</obs_world>',
    '{{private','secret macro','}}','[private](https://example.invalid)','/roll private',
    '    private code','~~~','private fence','~~~','[[TAVERN_1]] token collision','שלום misto',
    'visit example.invalid','Campeã, você vem?'
  ].join('\r\n'))
  expect(writingBlocks(input)).toEqual([
    {id:1,text:'“Olá, [[TAVERN_1]]!” [[TAVERN_2]] chegou.'},
    {id:2,text:'Campeã, você vem?'}
  ])
  expect(writingBlocks(draft("LÍRIA’s sino e Bruma-azul ficaram."))[0]?.text)
    .toBe('[[TAVERN_1]] sino e [[TAVERN_2]] ficaram.')
})

test('resolves block-local anchors against UTF-16 offsets and preserves surrounding bytes',()=>{
  const input=draft('🙂\r\n Líria sentou. Bruma sairam!  \r\nBruma sairam!')
  const [edit]=writingEdits(input,[{block:2,original:'sairam!',replacement:'saiu.'}],false)
  expect(edit).toEqual({start:input.text.lastIndexOf('sairam!'),end:input.text.length,original:'sairam!',replacement:'saiu.'})
  const [first]=writingEdits(input,[{block:1,original:'sairam!',replacement:'saiu.'}],false)
  expect(input.text.slice(0,first!.start)+first!.replacement+input.text.slice(first!.end))
    .toBe('🙂\r\n Líria sentou. Bruma saiu.  \r\nBruma sairam!')
})

test('rejects ambiguous, overlapping, partial and out-of-bounds edits atomically',()=>{
  const input=draft('ola ola, coração ficou. Líria voltou.')
  const edit={block:1,original:'ficou',replacement:'saiu'}
  for(const corrupt of [
    {...edit,original:'ola'},{...edit,original:'coraça'},{...edit,original:'[[TAVERN_1]]'},
    {...edit,replacement:'LÍRIA'},{...edit,replacement:'\ud800'},{...edit,block:2},edit
  ])expect(()=>writingEdits(input,[edit,corrupt],false)).toThrow('invalid')
  expect(()=>writingBlocks(draft('a '.repeat(301)))).toThrow('context-overflow')
  expect(()=>writingBlocks(draft('a\udfff'))).toThrow('invalid')
  expect(()=>writingEdits(draft('ficou\r\n'+ ' '.repeat(7993)),[{...edit,replacement:'retornou'}],false)).toThrow('length')
})

test('restores original names and rejects changed or repositioned markers in block rewrites',()=>{
  const input=draft('Líria falou com Bruma.')
  const original=writingBlocks(input)[0]!.text
  const replacement='[[TAVERN_1]] spoke with [[TAVERN_2]].'
  expect(writingEdits(input,[{block:1,original,replacement}],true)[0]?.replacement)
    .toBe('Líria spoke with Bruma.')
  for(const invalid of [
    'She spoke with [[TAVERN_2]].','[[TAVERN_2]] spoke with [[TAVERN_1]].',
    '[[TAVERN_1]] [[TAVERN_1]] spoke with [[TAVERN_2]].','[[TAVERN_01]] spoke with [[TAVERN_2]].',
    'A[[TAVERN_1]] spoke with [[TAVERN_2]].','[[TAVERN_1]] spoke with [[TAVERN_2]]. Bruma.',
    '[[TAVERN_1]] spoke with [[TAVERN_2]]. <code>','[[TAVERN_1]], [[TAVERN_2]].'
  ])expect(()=>writingEdits(input,[{block:1,original,replacement:invalid}],true)).toThrow('invalid')
})

test('workspace dictionary preserves legacy preferences and rejects invalid locale lists',()=>{
  const dictionary={'pt-BR':['Líria'],'en-US':['Aeltharyn'],'en-GB':[]}
  expect(workspacePreferences.parse(workspaceDefaults)).not.toHaveProperty('writingDictionary')
  expect(workspacePreferences.parse({...workspaceDefaults,writingDictionary:dictionary}).writingDictionary).toEqual(dictionary)
  for(const candidate of [
    {...dictionary,language:['word']}, {...dictionary,'pt-BR':['Líria','LI\u0301RIA']},
    {...dictionary,'en-US':['two words']},{...dictionary,'en-US':['x'.repeat(49)]},
    {...dictionary,'en-US':Array.from({length:101},(_,i)=>'X'+String.fromCharCode(0x100+i))}
  ])expect(workspacePreferences.safeParse({...workspaceDefaults,writingDictionary:candidate}).success).toBe(false)
})
