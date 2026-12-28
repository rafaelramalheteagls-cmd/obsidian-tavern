import {expect,test} from 'vitest'
import type {StoryFact} from '../packages/core/src/index.ts'
import {createHash} from 'node:crypto'
import {readFileSync} from 'node:fs'
import {factsRequest,readFactsReply,selectFacts,storyText} from '../packages/memory-engine/src/index.ts'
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

type Answer={story:string;arm:'present'|'tried';run:number;at:number;requestHash:string;finish:string;text:string}
const answers=JSON.parse(readFileSync(new URL('./fixtures/everybody-answers.json',import.meta.url),'utf8')) as Answer[]
/** The real answers of 2026-12-28, read again as the app reads them. */
function readAgain(arm:Answer['arm'],check?:(answer:Answer,hash:string)=>void){
  const read:Parameters<typeof totals>[0][number][]=[]
  for(const run of [1,2])for(const from of everybodyStories){
    let before:StoryFact[]=[],earlier:string[]=[]
    for(const at of [0,1]){
      const answer=answers.find(row=>row.story===from.id&&row.arm===arm&&row.run===run&&row.at===at)!
      const lines=from.passages[at]!.lines.map(([name,text])=>({name,text})),text=lines.map(line=>line.name+' '+storyText(line.text)).join('\n'),known=selectFacts(before,text,()=>true)
      const messages=factsRequest(lines,earlier,known,true).map((row,index)=>index===0&&arm==='tried'?withTriedWords(row.content):row.content)
      check?.(answer,createHash('sha256').update(JSON.stringify(messages)).digest('hex').slice(0,16))
      let count=0
      const source=[text,...earlier,...before.map(row=>row.title+' '+row.text+' '+(row.knows==='*'?'':row.knows.join(' ')))].join('\n')
      const got=readFactsReply(answer.text,{known,all:before,sources:lines.map((_,index)=>'p'+(at+1)+'m'+(index+1)),source,cut:answer.finish==='length',id:()=>[from.id,arm,run,'p'+(at+1)].join('/')+'#'+ ++count})!
      before=got.facts!;earlier=[got.summary]
      read.push({story:from,at,facts:before,summary:got.summary})
    }
  }
  return totals(read)
}
test('the real answers still read with the right people, and the new words were not better',()=>{
  // The requests are the ones that were sent.
  const same=(answer:Answer,hash:string)=>expect(hash).toBe(answer.requestHash)
  const present=readAgain('present',same),tried=readAgain('tried',same)
  expect(answers).toHaveLength(32)
  expect(present).toMatchObject({matters:52,exposed:0,openToAll:0,notKept:0})
  expect(present.coverage).toBeGreaterThan(.99)
  expect(tried).toMatchObject({matters:52,exposed:4,openToAll:0,notKept:0})
})
