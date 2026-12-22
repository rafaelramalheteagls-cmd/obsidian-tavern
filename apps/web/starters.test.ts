import {expect,test} from 'vitest'
import {characterFields,characterTags} from '@tavern/contracts'
import {starterFields,starters} from './src/starters.ts'

test('every starter character is a valid library character in English and Portuguese',()=>{
  expect(starters.length).toBeGreaterThanOrEqual(3)
  for(const starter of starters)for(const language of ['en','pt-BR']){
    const {fields,tags}=starterFields(starter,language)
    expect(characterFields.safeParse(fields).success).toBe(true)
    expect(characterTags.safeParse(tags).success).toBe(true)
    // The greeting is read before any persona is chosen, so it never needs the owner's name.
    expect(fields.firstMessage).not.toContain('{{')
    expect(fields.scenario).toContain('{{user}}')
  }
  // Pictures are separate files: the page policy blocks inlined ones.
  const art=starters.flatMap(item=>[item.art.avatar,item.art.cover])
  expect(new Set(art).size).toBe(starters.length*2)
  for(const url of art)expect(url).toMatch(/\.webp$/)
  // Names are distinct, so an added starter is found again by name and never duplicated.
  for(const language of ['en','pt'] as const)expect(new Set(starters.map(item=>item[language].name)).size).toBe(starters.length)
})
