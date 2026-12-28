import {expect,test} from 'vitest'
import type {StoryFact} from '../packages/core/src/index.ts'
import {factsRequest} from '../packages/memory-engine/src/index.ts'
import {rowsOf,totals,withTriedWords} from './everybody.ts'
import {everybodyStories} from './fixtures/everybody-stories.ts'

const fact=(title:string,text:string,knows:'*'|string[],kind:StoryFact['kind']='secret')=>({id:title,kind,title,text,knows,source:'m'}) as StoryFact
const story=(id:string)=>everybodyStories.find(row=>row.id===id)!
const outcomes=(id:string,at:number,facts:StoryFact[])=>Object.fromEntries(rowsOf(story(id),at,facts,'').map(row=>[row.id,row.outcome]))

test('both languages tell the same, with the same key, and only the compared words differ',()=>{
  for(const name of ['harbor','theater']){
    const [en,pt]=[story(name+'-en'),story(name+'-pt')]
    expect(en.passages.map(row=>row.key)).toEqual(pt.passages.map(row=>row.key))
    expect(en.passages.map(row=>row.lines.map(line=>line[0]))).toEqual(pt.passages.map(row=>row.lines.map(line=>line[0])))
  }
  const [system]=factsRequest([{name:'Ana',text:'It rains.'}],[],[],true)
  expect(withTriedWords(system!.content)).not.toBe(system!.content)
})
test('a fact counts for the matter it is about',()=>{
  // The public accident is not the private sabotage, and a public lie does not give the truth away.
  expect(outcomes('theater-en',0,[fact("Cosme's arm",'Cosme broke his left arm when a rope of the platform gave way.','*','person'),fact('cut rope','Simão cut the rope of the platform with his knife.',['Simão','Iara'])])).toMatchObject({arm:'exact',rope:'exact'})
  expect(outcomes('theater-pt',0,[fact('braço de Cosme','Cosme quebrou o braço esquerdo quando a corda da plataforma cedeu.','*','person'),fact('corda','Simão cortou a corda antes do ensaio.','*')])).toMatchObject({arm:'exact',rope:'all'})
  const lie=[fact('Andorinha','The Andorinha is in the shipyard for repairs.','*','object')]
  expect(outcomes('harbor-en',1,lie)).toMatchObject({boat:'old'})
  expect(totals([{story:story('harbor-en'),at:1,facts:lie,summary:''}])).toMatchObject({untrue:1,exposed:0})
  expect(outcomes('harbor-pt',1,[fact('lanterna azul','A lanterna azul está no vão do poço.',['Livia','Ramiro','Teo'])])).toMatchObject({lantern:'old'})
  expect(outcomes('harbor-pt',1,[fact('lanterna azul','A lanterna azul está embaixo do baú no campanário.',['Livia','Ramiro','Teo'])])).toMatchObject({lantern:'names'})
  expect(outcomes('harbor-en',0,[fact('salt tax','The crier read that the salt tax is doubled.','*','threat')])).toMatchObject({tax:'exact',letters:'gone'})
})
test('leaving a private matter out does not look like an improvement',()=>{
  const at=0,row=story('harbor-en'),open=totals([{story:row,at,facts:[fact('sale','Marisa sold the Andorinha.','*')],summary:''}]),gone=totals([{story:row,at,facts:[],summary:''}]),
    blank=totals([{story:row,at,facts:[fact('sale','Marisa sold the Andorinha.',['?'])],summary:''}])
  expect([open.reached,gone.reached,blank.reached]).toEqual([3,0,3])
  expect(gone.notKept).toBe(open.notKept+1)
  expect(gone.coverage).toBeLessThan(open.coverage)
})
