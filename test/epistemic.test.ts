import {expect,test} from 'vitest'
import {randomUUID} from 'node:crypto'
import {join} from 'node:path'
import {MemoryRepository} from '../packages/database/src/index.ts'
import {DesktopDocuments} from '../apps/server/src/desktop-documents.ts'
import {added,guards,noScore,rates,scoreCase,type Score} from './epistemic.ts'
import {corpus,type Case} from './fixtures/epistemic-corpus.ts'
import {runs} from './fixtures/epistemic-answers.ts'
import {at,worldHost} from './fixtures/world-host.ts'

const total=(rows:readonly Case[],kind:'careful'|'slips',guard?:string)=>rows.flatMap(row=>Object.values(row[kind]).map(answers=>scoreCase(row,answers,guard?guards[guard]:undefined))).reduce(added,noScore())
const clean=(row:Score)=>row.right>=0&&!(row.exposed+row.omitted+row.lost+row.unstated+row.unclear+row.missing+row.stale+row.twice+row.untrue)&&row.current===row.matters
const names=(want:boolean,kind:'careful'|'slips')=>corpus.flatMap(row=>Object.entries(row[kind]).filter(([,answers])=>clean(scoreCase(row,answers))===want).map(([name])=>row.id+': '+name))

test('every topic is there in both languages, and the measure tells a right answer from one with a mistake',()=>{
  const of=(language:string)=>corpus.filter(row=>row.language===language).map(row=>row.topic)
  expect(of('en')).toEqual(of('pt-BR'))
  expect(new Set(of('en')).size).toBe(of('en').length)
  for(const row of corpus)for(const answers of [...Object.values(row.careful),...Object.values(row.slips)])expect(answers.length,row.id).toBe(row.passages.length)
  // Known fault of the reader: a right correction of a person is taken for somebody who only tells it differently.
  expect(names(false,'careful')).toEqual(['correction/en: says what it corrects','correction/pt-BR: says what it corrects'])
  // The one mistake that the reader repairs.
  expect(names(true,'slips')).toEqual(['twice/en: written again under its title','twice/pt-BR: written again under its title'])
})
test('what the reader lets through today is known, and changes only on purpose',()=>{
  for(const language of ['en','pt-BR']){
    const rows=corpus.filter(row=>row.language===language)
    expect(total(rows,'careful')).toMatchObject({exposed:0,omitted:0,unclear:0,twice:0,untrue:0,stale:1})
    expect(total(rows,'slips')).toMatchObject({exposed:20,omitted:3,unclear:1,stale:3,twice:3,untrue:3})
  }
  const real=(instructions:string)=>runs.filter(run=>run.instructions===instructions).map(run=>scoreCase(run,run.answers)).reduce(added,noScore())
  expect(rates(real('after'))).toMatchObject({precision:1,coverage:1,preserved:1})
  expect(real('before')).toMatchObject({exposed:0,omitted:2,missing:0})
})
test('refusing a secret that everybody knows removes exposure and costs nothing in the right answers',()=>{
  const name='no secret for everybody'
  expect(total(corpus,'careful',name)).toEqual(total(corpus,'careful'))
  expect(total(corpus,'slips',name).exposed).toBeLessThan(total(corpus,'slips').exposed)
  for(const run of runs)expect(scoreCase(run,run.answers,guards[name])).toEqual(scoreCase(run,run.answers))
})
test('what somebody learns in one branch stays out of the other',async()=>{
  const chat=await worldHost(new MemoryRepository(),new DesktopDocuments(join(process.env.TAVERN_TEST_ROOT!,randomUUID())))
  const map=(branch:string)=>chat.app.facts(branch).filter(row=>!('ended' in row&&row.ended)).map(row=>('fact' in row?row.fact:row) as {knows:unknown}).map(fact=>fact.knows)
  await chat.memory(true)
  await chat.say(at('Quay'))
  await chat.remember('NEW | secret | map of the mines | The map is in the chest. | Ana, Helena | 2')
  const other=await chat.act('fork',(await chat.view()).history.at(-1)!.id)
  await chat.say(at('Inn','Ana, Helena, Rui'))
  await chat.remember('CHANGE | F1 | map of the mines | The map is in the chest. | Ana, Helena, Rui | 2')
  expect(map(chat.branch)).toEqual([['Ana','Helena','Rui']])
  expect(map(other)).toEqual([['Ana','Helena']])
  await chat.say(at('Yard','Ana, Bento'),'normal',other)
  await chat.remember('KEEP | F1',other)
  expect(map(other)).toEqual([['Ana','Helena']])
  await chat.host.close()
})
