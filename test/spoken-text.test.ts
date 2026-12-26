import {expect,test} from 'vitest'
import {languageOf,spokenText} from '../apps/web/src/spoken-text.ts'

test('a voice gets the story without marks, code or hidden blocks',()=>{
  expect(spokenText(['*Mira waves.* **"You came back,"** she says. 😊\n\n# Night\n\n- One lamp\n- Two `boats`'])).toEqual(
    ['Mira waves. "You came back," she says.','Night','One lamp','Two boats'])
  expect(spokenText(['Before.\n\n```\nlet x=1\n```\n\nAfter.'])).toEqual(['Before.','After.'])
  expect(spokenText(['<think>She lies.</think>She smiles.\n\n<obs_nexus>\n<obs_mind>\nThought: no\n</obs_mind>\n</obs_nexus>'])).toEqual(['She smiles.'])
  // A block that was cut short hides the rest, never the story before it.
  expect(spokenText(['She smiles.\n<obs_nexus>\nThought: no'])).toEqual(['She smiles.'])
  expect(spokenText(['<!-- secret --><span style="color:red">Red</span> sky.'])).toEqual(['Red sky.'])
  expect(spokenText(['***','…','😊'])).toEqual([])
})

test('long text goes in pieces that end with a sentence and lose no word',()=>{
  const story='A lanterna azul marca a travessia. "Você demorou!" ela diz. '.repeat(40).trim()
  const pieces=spokenText([story])
  expect(pieces.length).toBeGreaterThan(5)
  expect(pieces.join(' ')).toBe(story)
  for(const piece of pieces){expect(piece.length).toBeLessThanOrEqual(300);expect(piece).toMatch(/[.!"]$/)}
  const endless='palavra '.repeat(200).trim()
  expect(spokenText([endless]).join(' ')).toBe(endless)
  const wall='x'.repeat(900)
  expect(spokenText([wall]).join('')).toBe(wall)
})

test('the language comes from the text, and from the app when it does not tell',()=>{
  expect(languageOf('Lia afasta o olhar da janela e não diz que está com medo.','en')).toBe('pt')
  expect(languageOf('She looks away from the window and says that it is late.','pt')).toBe('en')
  expect(languageOf('Mira!','pt')).toBe('pt')
  expect(languageOf('Mira!','en')).toBe('en')
})
