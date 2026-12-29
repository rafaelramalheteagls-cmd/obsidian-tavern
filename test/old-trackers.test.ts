import {expect,it} from 'vitest'
import {parseOmp} from '../packages/core/src/index.ts'
import {changedMessages} from '../apps/server/src/planner.ts'
import {ompBlock} from './fixtures/omp.ts'
import {trackerStories,truths,writtenReplies} from './fixtures/tracker-stories.ts'
import {defaultTrackers} from './fixtures/world-stories.ts'
import {momentForms,trackerMoments,trackerVerdict,wholeTrackers,type MomentScore} from './tracker-moments.ts'
import {fullReplies,holding,keyOf,listed,sameValue,withoutReplaced} from './tracker-requests.ts'

const contract={...defaultTrackers,trackers:['obs-T01','obs-T02','obs-T03','obs-T05','obs-T06','obs-T13']}
it.each(trackerStories.map(story=>[story.id,story] as const))('leaves out of old replies only what a newer one says again: %s',(_,story)=>{
  const replies=writtenReplies(story),short=withoutReplaced(replies)
  expect(replies).toHaveLength(30)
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
