import {readFileSync} from 'node:fs'
import {expect,test} from 'vitest'
import {chapterRequest,factsRequest} from '../packages/memory-engine/src/index.ts'
import {deedsOf,known,mistaken,verdict,worded,type Side} from './deeds.ts'
import {deedStories} from './fixtures/deed-stories.ts'

const stored=(JSON.parse(readFileSync('test/fixtures/campaign-answers.json','utf8')) as {answers:{key:string;text:string}[]}).answers
const mill=deedStories.find(row=>row.id==='mill-en')!

test('both languages tell the same, with the same key',()=>{
  for(const name of ['mill','wagon']){
    const [en,pt]=['-en','-pt'].map(end=>deedStories.find(row=>row.id===name+end)!)
    expect(en!.passages.map(row=>row.key)).toEqual(pt!.passages.map(row=>row.key))
    expect(en!.passages.map(row=>row.lines.map(line=>line[0]))).toEqual(pt!.passages.map(row=>row.lines.map(line=>line[0])))
    expect(en!.cast).toEqual(pt!.cast)
  }
  for(const story of deedStories)for(const deed of story.deeds.flat())expect(story.cast).toEqual(expect.arrayContaining([deed.by,...(deed.to?[deed.to]:[])]))
})
test('only the compared words differ, and the present version is the request of the app',()=>{
  const passage=factsRequest([{name:'Ana',text:'It rains.'}],[],[],true),chapter=chapterRequest(['One.','Two.'],true)
  for(const [kind,request] of [['passage',passage],['chapter',chapter]] as const){
    expect(worded('present',kind,request)).toBe(request)
    const tried=worded('tried',kind,request)
    expect(tried[0]!.content).not.toBe(request[0]!.content)
    expect(tried.slice(1)).toEqual(request.slice(1))
  }
})
test('the mistakes are found in the stored answers that made them, and not in those that did not',()=>{
  for(const row of known){
    const answers=stored.filter(answer=>answer.key.startsWith(row.key+'/'))
    expect(answers.some(answer=>mistaken(row,answer.text)),row.id).toBe(true)
  }
  const of=(id:string)=>known.find(row=>row.id===id)!
  expect(mistaken(of('strike'),'SUMMARY:\nCelia risca o nome diante de Rita.')).toBe(false)
  expect(mistaken(of('lender'),'SUMMARY:\nTobias lent Duarte thirty crowns, witnessed by Otto.')).toBe(false)
  expect(mistaken(of('copy'),'SUMMARY:\nIvo deixou uma cópia falsa na mesa e tirou a carta do tambor.')).toBe(false)
  const facts=(line:string)=>'SUMMARY:\nx\n\nFACTS:\n'+line
  expect(mistaken(of('seal-en'),facts("NEW | secret | forged seal | Tobias's seal is forged. | Duarte, Irene, Tobias | 3"))).toBe(false)
  expect(mistaken(of('seal-en'),facts("NEW | secret | forged seal | Tobias's seal is forged. | Duarte, Irene | 3"))).toBe(true)
  expect(mistaken(of('bridge-en'),facts('CHANGE | F1 | bridge down | The bridge is rebuilt and can be crossed. | all | 14'))).toBe(false)
  expect(mistaken(of('bridge-pt'),facts('CHANGE | F1 | ponte | Ninguém atravessa a ponte até ser refeita. | all | 14'))).toBe(true)
})
test('a deed given to somebody else is put before a person',()=>{
  const outcome=(text:string)=>Object.fromEntries(deedsOf(text,mill.deeds[0]!,mill.cast).map(row=>[row.id,row.outcome]))
  expect(outcome('Berta lent Caio twelve coins, and Edgar wrote it into the mill book. Dalva lent Flora her lamp.')).toMatchObject({coins:'right',book:'right',lamp:'right',tar:'absent'})
  expect(outcome('Edgar lent Caio twelve coins. Flora lent Dalva her lamp.')).toMatchObject({coins:'read',lamp:'read'})
  expect(outcome('Caio borrowed twelve coins from Berta.')).toMatchObject({coins:'right'})
  expect(outcome('Caio drove the wedge into the gap, and Edgar sealed the joint with tar.')).toMatchObject({wedge:'read',tar:'right'})
})
test('words are proposed only with fewer mistakes, enough of them before, and no harm',()=>{
  const side=(change:Partial<Side>={}):Side=>({answers:48,known:16,knownWrong:6,owners:8,ownersMissing:8,ends:8,endsMissing:7,newWrong:2,deeds:136,told:100,toRead:3,facts:20,matters:24,right:50,exposed:2,omitted:10,...change})
  const better=side({knownWrong:1,ownersMissing:2,endsMissing:1,right:56,omitted:4})
  expect(verdict(side(),better).passed).toEqual({summaries:true,owners:true,ends:true})
  expect(verdict(side(),side()).passed).toEqual({summaries:false,owners:false,ends:false})
  // Too rare with the present words to say anything.
  expect(verdict(side({knownWrong:3}),{...better,knownWrong:0}).passed).toEqual({summaries:false,owners:true,ends:true})
  for(const harm of [{told:80},{exposed:4},{facts:25},{known:15}])expect(Object.values(verdict(side(),{...better,...harm}).passed)).toEqual([false,false,false])
  expect(verdict(side(),{...better,newWrong:3}).passed).toEqual({summaries:false,owners:true,ends:true})
})
