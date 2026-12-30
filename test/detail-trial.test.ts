import {readFileSync} from 'node:fs'
import {expect,test} from 'vitest'
import {factsRequest} from '../packages/memory-engine/src/index.ts'
import {inventedAnswer,playCode,plays,playStory,readAnswer,saysDetail,scoreStory,trialVerdict,withDetails,type Asked} from './detail-trial.ts'
import {detailStories} from './fixtures/detail-stories.ts'

test('every detail is in its passage and in no other, and every matter is in the story',()=>{
  const missing:string[]=[]
  for(const story of detailStories){
    const passages=story.passages.map(rows=>rows.map(([user,reply])=>user+'\n'+reply))
    expect(story.details).toHaveLength(18);expect(new Set(story.details.map(row=>row.id)).size).toBe(18);expect(story.matters).toHaveLength(5)
    for(const detail of story.details){
      if(!passages[detail.passage]!.some(text=>saysDetail(text,detail)))missing.push(story.id+' '+detail.id+' is not there')
      if(passages[1-detail.passage]!.some(text=>saysDetail(text,detail)))missing.push(story.id+' '+detail.id+' is also in the other passage')
      for(const name of detail.only??[])if(!story.cast.includes(name)&&name!=='Tomé')missing.push(name)
    }
    for(const matter of story.matters)expect(matter.about.test(passages.flat().join('\n').normalize('NFD').replace(/\p{M}/gu,'').toLowerCase()),matter.id).toBe(true)
  }
  expect(missing).toEqual([])
})
test('only the instruction differs between the two ways, and it differs only where it should',()=>{
  const now=factsRequest([{name:'Ana',text:'It rains.'}],[],[],true),next=withDetails(now)
  expect(next.slice(1)).toEqual(now.slice(1))
  expect(next[0]!.content).toContain('\ndetail: ');expect(next[0]!.content).toContain('three to six details');expect(next[0]!.content).not.toContain('jokes or what happened only once')
  expect(()=>withDetails(next)).toThrow()
})
test('a line of a detail is read and stays on the list when its matter ends',()=>{
  let count=0
  const input={sources:['m1','m2'],cut:false,source:'Ana paid Rui 30 coins on the 212 steps.',id:()=>'n'+ ++count}
  const first=readAnswer('SUMMARY:\nAna owes Rui.\n\nFACTS:\nNEW | promise | debt to Rui | Ana owes Rui 30 coins. | all | 1\nNEW | detail | steps of the tower | The tower has 212 steps. | Ana | 2',{...input,known:[],all:[]})!
  expect(first.facts!.map(fact=>[fact.kind,fact.knows])).toEqual([['promise','*'],['detail',['Ana']]])
  const next=readAnswer('SUMMARY:\nAna paid.\n\nFACTS:\nEND | F1 | 1',{...input,known:first.facts!,all:first.facts!})!
  expect(next.facts!.map(fact=>[fact.kind,fact.text])).toEqual([['detail','The tower has 212 steps.']])
})
test('the whole test runs with invented answers, and its rules tell a gain from none',async()=>{
  const seen:Asked[]=[],run=async(few?:boolean)=>Promise.all(plays.map(async({story,way,run})=>({...scoreStory(await playStory(story,way,run,async request=>{seen.push(request);return inventedAnswer(request,few)})),wrong:0})))
  const rows=await run()
  expect(seen).toHaveLength(64);expect(new Set(seen.map(row=>[row.story,row.way,row.run,row.passage,row.kind].join())).size).toBe(64)
  for(const row of rows){expect(row.unusable+row.cut).toBe(0);expect(row.told).toEqual([]);if(row.way==='details')expect(row.remembered.length,row.story).toBeGreaterThanOrEqual(16)}
  const {rules}=trialVerdict(rows)
  expect(rules['at least 10 points more details remembered']).toBe(true);expect(rules['more in each language']).toBe(true)
  expect(trialVerdict(rows.map(row=>({...row,wrong:row.way==='details'?1:0}))).rules['at most 2 more wrong lines']).toBe(false)
  const same=trialVerdict(await run(true))
  expect(same.passed).toBe(false);expect(same.rules['at least 10 points more details remembered']).toBe(false)
})
test('keeps the result of the real test of 2026-12-30: more remembered, but the rules not met',async()=>{
  const {answers,judged}=JSON.parse(readFileSync(new URL('fixtures/detail-trial-answers.json',import.meta.url),'utf8')) as {answers:(Omit<Asked,'messages'>&{text:string;finish:string})[];judged:Record<string,number>}
  expect(answers).toHaveLength(63)
  const rows=await Promise.all(plays.map(async({story,way,run})=>{
    const played=await playStory(story,way,run,async request=>{
      const found=answers.find(row=>row.hash===request.hash&&row.run===run&&row.way===way&&row.kind===request.kind)
      // The provider failed on the last check of all, and the app leaves the list as it is then.
      return found??{text:'',finish:request.kind==='review'?'length':'missing'}
    })
    return {...scoreStory(played),wrong:judged[playCode(played)]!}
  }))
  const {rules,passed,shares}=trialVerdict(rows)
  expect(passed).toBe(false);expect(Object.entries(rules).filter(([,kept])=>!kept).map(([rule])=>rule)).toEqual(['at least 10 points more details remembered','at most 2 more wrong lines'])
  expect(Object.values(shares).map(Math.round)).toEqual([75,84,29,50])
})
