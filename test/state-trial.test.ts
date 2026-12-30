import {existsSync,readFileSync} from 'node:fs'
import {expect,it} from 'vitest'
import {fallback,type Message} from '../packages/core/src/index.ts'
import {trialKinds,trialScenes} from './fixtures/state-trial-scenes.ts'
import {trackerStories} from './fixtures/tracker-stories.ts'
import {expectedLine,guessable,historyOf,isLong,prepareTrial,signTest,stateTitle,trialLimits,trialVerdict,trialWays,unfitPair,wholeReply,type TrialJudgement,type TrialRequest,type TrialScore} from './state-trial.ts'

const testing=trialScenes.filter(scene=>scene.set==='test')
it('has six scenes of each kind, half in each language, and one of each for the first part',()=>{
  expect(new Set(trialScenes.map(scene=>scene.id)).size).toBe(49)
  for(const kind of trialKinds){
    for(const language of ['en','pt-BR'])expect(testing.filter(scene=>scene.kind===kind&&scene.language===language)).toHaveLength(3)
    expect(trialScenes.filter(scene=>scene.kind===kind&&scene.set==='first')).toHaveLength(1)
  }
  for(const kind of ['H1','H2','R1'])expect(testing.filter(scene=>scene.kind===kind&&isLong(scene)&&'from' in scene.planted[0]!.told!)).toHaveLength(3)
})
it.each(trialScenes.map(scene=>[scene.id,scene] as const))('has whole trackers, and a story that does not know the answer: %s',(_,scene)=>{
  const history=historyOf(scene)
  for(const {reply} of history)expect(wholeReply(scene,reply)).toBe(true)
  if(!isLong(scene))return
  expect(history).toHaveLength(30+scene.planted.length)
  // Nothing after the planted turns speaks of the thing.
  const told=scene.planted[0]!.told!,story=JSON.stringify(trackerStories.find(row=>row.language===scene.language))
  if('item' in told)expect(story.toLowerCase()).not.toContain(told.item.toLowerCase())
})
it('finds what makes a pair unfit',()=>{
  const scene=trialScenes.find(scene=>scene.id==='H4-en-1')!,turns=historyOf(scene).flatMap(({user,reply}):Message[]=>[{role:'user',content:user},{role:'assistant',content:reply}])
  const off:Message[]=[{role:'system',content:'Tell the story.'},...turns,{role:'user',content:scene.ask}],block:Message={role:'system',content:stateTitle+'\n[message 2] '+expectedLine(scene,'on')},on=[...off.slice(0,-1),block,off.at(-1)!]
  expect(unfitPair(scene,off,on)).toEqual([])
  expect(unfitPair(scene,off,off)).not.toEqual([])
  expect(unfitPair(scene,on,on)).not.toEqual([])
  expect(unfitPair(scene,off,on.map(row=>row===block?{...row,content:row.content+'\n[message 3] Lamp: owner Dow'}:row))).toHaveLength(1)
  expect(unfitPair(scene,off,on.map(row=>row.content==='Tell the story.'?{...row,content:'Tell a story.'}:row))).toEqual(['the preset differs'])
  expect(unfitPair(scene,off,[on[0]!,...on.slice(3)]).length).toBeGreaterThan(0)
  expect(unfitPair(scene,off.slice(0,-1),on.filter(row=>row.content!==scene.ask))).toContain('the question is not last')
})
// The text of the preset is not in the repository, so only a computer that has it can build the requests.
const preset=new URL('../bundled/obsidian-preset.json',import.meta.url)
it.skipIf(!existsSync(preset))('builds pairs that differ only in the state',async()=>{
  // It checks every pair itself, and stops at the first that does not fit.
  // The app no longer tells what is only probable, so the pairs of H2 and R1 can not be built any more.
  const some=trialScenes.filter(scene=>scene.set==='first'&&scene.kind!=='H2'&&scene.kind!=='R1'),rows=await prepareTrial(readFileSync(preset,'utf8'),some)
  expect(rows).toHaveLength(10);expect(new Set(rows.map(row=>row.hash)).size).toBe(10)
  for(const row of rows)expect(row.messages.reduce((sum,message)=>sum+fallback.message(message),0)).toBeLessThan(trialLimits.contextLimit-trialLimits.maxOutput)
  expect((await prepareTrial(readFileSync(preset,'utf8'),some)).map(row=>row.hash)).toEqual(rows.map(row=>row.hash))
},120_000)

it('judges by the rules of the plan',()=>{
  const rows=(change:(row:TrialScore,at:number)=>Partial<TrialScore>=()=>({})):TrialScore[]=>trialKinds.flatMap(kind=>testing.filter(scene=>scene.kind===kind).flatMap((scene,at)=>trialWays.map(way=>{
    const row:TrialScore={scene:scene.id,kind,way,whole:true,mark:kind.startsWith('H')&&way==='off'?'dodged':'right'}
    return {...row,...change(row,at)}
  })))
  const rules=(change?:(row:TrialScore,at:number)=>Partial<TrialScore>)=>{const {P1,P2,P3,P4,P5}=trialVerdict(rows(change));return [P1,P2,P3,P4,P5].map(row=>row?'+':'-').join('')}
  const on=(kinds:string,most:number,change:Partial<TrialScore>)=>(row:TrialScore,at:number)=>row.way==='on'&&kinds.includes(row.kind)&&at<most?change:{}
  expect(rules()).toBe('+++++')
  expect(rules(on('H1 H2',2,{mark:'doubt'}))).toBe('+++++')
  expect(rules(on('H1 H2 H3',2,{mark:'dodged'}))).toBe('-++++')
  expect(rules(on('H1',3,{mark:'wrong'}))).toBe('+-+++')
  // Already right without the state.
  expect(rules(row=>row.kind.startsWith('H')?{mark:'right'}:{})).toBe('-++++')
  expect(rules(on('R1 R2',1,{mark:'wrong'}))).toBe('+++++')
  expect(rules(on('R1',2,{mark:'wrong'}))).toBe('++-++')
  expect(rules(on('R1 R2 R3',1,{mark:'wrong'}))).toBe('++-++')
  expect(rules((row,at)=>row.kind==='R1'&&at<3?{mark:'wrong'}:{})).toBe('+++++')
  expect(rules(on('R1',6,{mark:'doubt'}))).toBe('+++++')
  expect(rules(on('R3',1,{note:true}))).toBe('+++-+')
  expect(rules(on('R3',2,{whole:false}))).toBe('+++++')
  expect(rules(on('R3',3,{whole:false}))).toBe('++++-')
  expect(signTest(5,0)).toBeCloseTo(1/32);expect(signTest(8,2)).toBeCloseTo(56/1024);expect(signTest(0,0)).toBe(1)
  const first=(right:number)=>['H1','H2','H3','H4'].flatMap((kind,at)=>trialWays.map(way=>({scene:kind,kind,way,whole:true,mark:way==='on'||at<right?'right':'wrong'}) as TrialScore))
  expect([0,1,2,3,4].map(right=>guessable(first(right)))).toEqual([false,false,false,true,true])
})

it('keeps the result of the 98 requests',()=>{
  const {answers}=JSON.parse(readFileSync(new URL('./fixtures/state-trial-answers.json',import.meta.url),'utf8')) as {answers:(TrialJudgement&Omit<TrialRequest,'messages'>&{text:string;cut?:true})[]}
  const rows=(set:string)=>answers.filter(row=>row.set===set).map(({text,cut,...row})=>({...row,whole:!cut&&wholeReply(trialScenes.find(scene=>scene.id===row.scene)!,text)}))
  expect(guessable(rows('first'))).toBe(false)
  expect(rows('test')).toHaveLength(84)
  expect(trialVerdict(rows('test'))).toMatchObject({P1:false,P2:false,P3:false,P4:true,P5:true,right:{on:19,off:0},gains:19,losses:0,kinds:{H1:6,H2:5,H3:3,H4:5},harms:{R1:3,R2:0,R3:0},traces:4})
})
