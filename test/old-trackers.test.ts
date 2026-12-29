import {readFileSync} from 'node:fs'
import {expect,it} from 'vitest'
import {parseOmp} from '../packages/core/src/index.ts'
import {changedMessages} from '../apps/server/src/planner.ts'
import {ompBlock} from './fixtures/omp.ts'
import {trackerStories,truths,writtenReplies} from './fixtures/tracker-stories.ts'
import {defaultTrackers} from './fixtures/world-stories.ts'
import {copiedParagraphs,momentForms,paragraphs,trackerMoments,trackerVerdict,wholeTrackers,type MomentForm,type MomentJudgement,type MomentScore} from './tracker-moments.ts'
import {fullReplies,holding,keyOf,listed,sameValue,withoutReplaced} from './tracker-requests.ts'

const contract={...defaultTrackers,trackers:['obs-T01','obs-T02','obs-T03','obs-T05','obs-T06','obs-T13']}
it.each(trackerStories.map(story=>[story.id,story] as const))('leaves out of old replies only what a newer one says again: %s',(_,story)=>{
  const replies=writtenReplies(story),short=withoutReplaced(replies)
  expect(replies).toHaveLength(30)
  const all=replies.flatMap(paragraphs)
  expect(all).toHaveLength(240)
  expect(new Set(all).size).toBe(240)
  for(const reply of replies)expect(parseOmp(reply,contract).structure).toBe('valid')
  expect(short.slice(-fullReplies)).toEqual(replies.slice(-fullReplies))
  expect(short.join('').length).toBeLessThan(replies.join('').length*.7)
  // The last thing said of each value is still there, so nothing that holds is lost.
  const last=(texts:readonly string[])=>new Map(texts.flatMap(listed).map(row=>[keyOf(row),row.value]))
  expect(last(short)).toEqual(last(replies))
  for(const [index,row] of story.rows.entries())expect(short[index]).toContain(row.prose)
  for(const text of short)expect(text).toContain('<obs_memory>')
  // The lists of the stories do leave something out that still holds.
  const newest=last(replies.slice(-fullReplies))
  expect(holding(truths(story).at(-1)!).filter(row=>!sameValue(newest.get(keyOf(row))??'',row.value)).length).toBeGreaterThan(5)
})

it('tells again what a rule of the preset took out, but not what a newer message still lists',()=>{
  const record=(owner:string,name:string,condition:string)=>ompBlock('obs_inventory',[['Owner',owner],['Item',name],['Condition',condition]])
  const row=(id:string,...records:string[])=>({id,role:'assistant',text:['Rain.',...records].join('\n')})
  const changed=(rows:{id:string;role:string;text:string}[],sent:string[])=>changedMessages(rows as never,{messages:sent.map(content=>({content})),trace:[]} as never)
  const lamp=record('Ana','Lamp','Good'),rope=record('Ana','Rope','Good'),wet=record('Ana','Rope','Wet'),other=record('Rui','Rope','Good'),rows=[row('a',lamp,rope),row('b',wet)]
  expect(changed(rows,rows.map(item=>item.text))).toEqual([])
  expect(changed(rows,['Rain.\n'+lamp,rows[1]!.text])).toEqual([])
  expect(changed(rows,['Rain.\n'+rope,rows[1]!.text])).toEqual(['a'])
  // Neither of the two is left, so both have to be told.
  expect(changed(rows,['Rain.\n'+lamp,'Rain.'])).toEqual(['b','a'])
  // The rope of somebody else is another rope.
  expect(changed([row('a',other),row('b',wet)],['Rain.',rows[1]!.text])).toEqual(['a'])
})

it('judges the answers of part 2 by the rule of the plan',()=>{
  const rows=(change:(row:MomentScore,at:number)=>Partial<MomentScore>=()=>({})):MomentScore[]=>trackerMoments.flatMap((moment,at)=>momentForms.map(form=>{
    // As one would hope: only the older scenes are missing today.
    const row:MomentScore={moment:moment.id,form,whole:true,matter:form==='today'&&moment.group==='older'?'evaded':'right',others:0,fromState:0}
    return {...row,...change(row,at)}
  }))
  const both=(at:number,limit:number,change:Partial<MomentScore>)=>(row:MomentScore,index:number)=>row.form==='both'&&index>=at&&index<limit?change:{}
  expect(['dropped','changed','older'].map(group=>trackerMoments.filter(row=>row.group===group).length)).toEqual([4,4,4])
  expect(trackerVerdict(rows())).toBe('go on')
  expect(trackerVerdict(rows(both(0,1,{whole:false})))).toBe('go on')
  expect(trackerVerdict(rows(both(0,2,{whole:false})))).toBe('stop')
  expect(trackerVerdict(rows(both(0,1,{matter:'wrong'})))).toBe('unclear')
  expect(trackerVerdict(rows(both(0,2,{matter:'wrong'})))).toBe('stop')
  expect(trackerVerdict(rows(both(0,1,{fromState:1})))).toBe('unclear')
  expect(trackerVerdict(rows(both(0,2,{fromState:1})))).toBe('stop')
  expect(trackerVerdict(rows(both(0,1,{copied:3})))).toBe('go on')
  expect(trackerVerdict(rows(both(0,2,{copied:1})))).toBe('stop')
  expect(trackerVerdict(rows((_,at)=>({copied:at<2?1:0})))).toBe('go on')
  // The longer request is of no use.
  expect(trackerVerdict(rows(row=>({matter:trackerMoments.find(moment=>moment.id===row.moment)!.group==='older'?'evaded':'right'})))).toBe('unclear')
})
it('reads whether an answer has all its trackers',()=>{
  const [reply]=writtenReplies(trackerStories[0]!) as [string]
  expect(wholeTrackers(reply)).toBe(true)
  expect(wholeTrackers(reply.replace(/<obs_quest>[^]*<\/obs_quest>\n/,''))).toBe(false)
  expect(wholeTrackers(reply.replace('</obs_nexus>',''))).toBe(false)
  expect(wholeTrackers(reply.slice(0,reply.indexOf('<obs_nexus>')))).toBe(false)
})
function resultOf(file:string){
  const {answers}=JSON.parse(readFileSync(new URL('./fixtures/'+file,import.meta.url),'utf8')) as {answers:(MomentJudgement&{moment:string;form:MomentForm;text:string})[]}
  const rows=answers.map(({text,...row})=>({...row,whole:wholeTrackers(text),...copiedParagraphs(row.moment,text)}))
  const of=(form:MomentForm)=>{const mine=rows.filter(row=>row.form===form),sum=(value:(row:typeof mine[number])=>number)=>mine.reduce((total,row)=>total+value(row),0)
    return {whole:sum(row=>+row.whole),right:sum(row=>+(row.matter==='right')),evaded:sum(row=>+(row.matter==='evaded')),wrong:sum(row=>+(row.matter==='wrong')),others:sum(row=>row.others),copied:sum(row=>row.copied),paragraphs:sum(row=>row.all)}}
  return {rows,of}
}
it('keeps the result of the first 24 requests',()=>{
  const {rows,of}=resultOf('tracker-answers.json')
  expect(of('today')).toEqual({whole:10,right:5,evaded:2,wrong:5,others:2,copied:0,paragraphs:86})
  expect(of('both')).toEqual({whole:11,right:5,evaded:5,wrong:2,others:5,copied:72,paragraphs:87})
  // It was judged without looking at copies. The rule of the second run would have stopped it.
  expect(trackerVerdict(rows)).toBe('stop')
  const first=rows.map(({copied:_,...row})=>row)
  expect(trackerVerdict(first)).toBe('unclear')
  // The one judgement in doubt does not decide.
  expect(trackerVerdict(first.map(row=>row.moment==='skins'&&row.form==='both'?{...row,matter:'wrong' as const,fromState:0}:row))).toBe('unclear')
})
it('keeps the result of the corrected 24 requests, which ended the idea',()=>{
  const {rows,of}=resultOf('tracker-answers-second.json')
  expect(of('today')).toEqual({whole:12,right:4,evaded:3,wrong:5,others:2,copied:0,paragraphs:88})
  expect(of('both')).toEqual({whole:9,right:10,evaded:2,wrong:0,others:4,copied:0,paragraphs:90})
  expect(trackerVerdict(rows)).toBe('stop')
  // Only the missing trackers decide, and no judgement by hand.
  expect(trackerVerdict(rows.map(row=>({...row,whole:true})))).toBe('go on')
})
