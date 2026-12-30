import {readFileSync} from 'node:fs'
import {expect,test} from 'vitest'
import {observationStories,type ObservationStory} from './fixtures/observation-stories.ts'
import {simpleForm,splitAnswer} from './observations-reader.ts'
import {plainAnswer,scoreNotes,trialMessages,trialRequests,trialVerdict,type Language,type TrialRow,type Way} from './observation-trial.ts'

// The key and the judge of the real test in docs/plans/P1_2_STRUCTURED_OBSERVATIONS.md. Sends nothing.
const languages=['en','pt'] as const,at=(language:Language)=>language==='en'?0:1
/** A row as a model that is always right would write it: the sentence of the message that names the thing. */
const rowOf=(story:ObservationStory,language:Language,index:number,change:{to?:string;knows?:string;message?:number}={})=>{
  const event=story.events[index]!,name=story.things[event.thing]!.name[at(language)],quotes=event.at.map(place=>{
    const sentences=story.lines[place-1]![at(language)].split(/(?<=[.!?]["”]?)\s+/u);return [change.message??place,sentences.find(part=>part.toLowerCase().includes(name.toLowerCase()))??sentences[0]!]})
  return [event.operation,name,event.from,change.to??event.to,'done',change.knows??(event.knows==='*'?'all':event.knows.join(', ')),...quotes.flat()].join(' | ')
}
const answer=(rows:string[])=>'SUMMARY:\nAll is well.\n\nFACTS:\nKEEP | F1\n\nEVENTS:\n'+(rows.join('\n')||'NONE')
const perfect=(story:ObservationStory,language:Language)=>answer(story.events.map((_,index)=>rowOf(story,language,index)))
/** The same in the second form. */
const brief=(story:ObservationStory,language:Language)=>answer(story.events.map(event=>[event.operation==='END'?'GONE':event.operation,story.things[event.thing]!.name[at(language)],event.operation==='END'?event.from:event.to,event.at.at(-1)].join(' | ')))
const story=(id:string)=>observationStories.find(one=>one.id===id)!

test('the stories and their key fit together in both languages',()=>{
  expect(new Set(observationStories.map(one=>one.id)).size).toBe(observationStories.length)
  for(const one of observationStories){
    expect(one.lines.length%2,one.id).toBe(0)
    for(const [index,line] of one.lines.entries())for(const text of line)expect(text.length,one.id+' '+index).toBeGreaterThan(5)
    for(const event of one.events){
      expect(one.cast,one.id).toContain(event.from)
      if(event.operation!=='END')expect(one.cast,one.id).toContain(event.to)
      for(const place of event.at){expect(place%2,one.id).toBe(0);for(const language of [0,1] as const)expect(one.lines[place-1]![language].toLowerCase(),one.id+' '+place).toContain(one.things[event.thing]!.name[language].toLowerCase())}
    }
    for(const {name} of Object.values(one.things))for(const language of [0,1] as const)expect(one.lines.some(line=>line[language].toLowerCase().includes(name[language].toLowerCase())),one.id+' '+name[language]).toBe(true)
  }
  const tested=observationStories.filter(one=>one.set==='test')
  expect(tested).toHaveLength(6);expect(tested.reduce((sum,one)=>sum+one.events.length,0)).toBe(20);expect(tested.filter(one=>!one.events.length)).toHaveLength(1)
  expect(tested.reduce((sum,one)=>sum+one.traps.length,0)).toBeGreaterThanOrEqual(19)
})
test('52 requests: 4 for the form, then both ways of every passage twice, and only the instruction differs',()=>{
  const rows=trialRequests(),tested=rows.filter(row=>row.set==='test')
  expect(rows).toHaveLength(52);expect(rows.slice(0,4).every(row=>row.set==='development'&&row.way==='simple')).toBe(true)
  for(const run of [1,2])for(const way of ['now','simple'])expect(tested.filter(row=>row.run===run&&row.way===way)).toHaveLength(12)
  for(let index=0;index<48;index+=2)expect([tested[index]!.story,tested[index]!.language,tested[index]!.run]).toEqual([tested[index+1]!.story,tested[index+1]!.language,tested[index+1]!.run])
  expect(tested.filter((row,index)=>index%2===0&&row.way==='now')).toHaveLength(12)
  for(const one of observationStories)for(const language of languages)for(const way of ['notes','simple'] as const)expect(trialMessages(one,language,way).slice(1)).toEqual(trialMessages(one,language,'now').slice(1))
})
test('a perfect answer covers the events, and no trap counts',()=>{
  const missed:string[]=[]
  for(const one of observationStories)for(const language of languages){
    const score=scoreNotes(one,language,perfect(one,language),'notes')
    expect(score,one.id+' '+language).toMatchObject({form:true,wrong:[],unlisted:[],secrets:[],stale:[]});expect(score.placed).toBe(score.used)
    if(score.covered<score.events)missed.push(`${one.id} ${language}: ${score.covered} of ${score.events} ${JSON.stringify(score.left)}`)
  }
  expect(missed).toMatchInlineSnapshot(`
    [
      "ferry en: 3 of 4 {"denied":1}",
      "ferry pt: 3 of 4 {"holder":1}",
      "theatre en: 3 of 4 {"denied":1}",
      "theatre pt: 3 of 4 {"denied":1}",
      "caravan en: 3 of 4 {"denied":1}",
      "caravan pt: 3 of 4 {"denied":1}",
    ]
  `)
})
test('sees a false change, a wrong place, a secret told, another thing and a broken form',()=>{
  const ferry=story('ferry'),monastery=story('monastery')
  expect(scoreNotes(ferry,'en',answer(['GIVE | map case | Ines | Lou | done | all | 6 | on top of the map case']),'notes')).toMatchObject({used:0,wrong:['GIVE | map case | Ines | Lou | 6: on top of the map case'],covered:0})
  expect(scoreNotes(ferry,'en',answer(['HAS | map case | | Ines | done | all | 2 | Ines sits on her map case']),'notes')).toMatchObject({wrong:[],used:0})
  expect(scoreNotes(ferry,'en',answer(['GIVE | tin whistle | Abel | Tilda | done | all | 2 | Abel polishes his tin whistle']),'notes')).toMatchObject({used:1,placed:0,covered:1})
  // The number may be wrong when the words are right.
  expect(scoreNotes(ferry,'en',answer([rowOf(ferry,'en',1,{message:6})]),'notes')).toMatchObject({used:1,placed:1})
  expect(scoreNotes(monastery,'en',answer([rowOf(monastery,'en',0),rowOf(monastery,'en',3,{knows:'all'})]),'notes').secrets).toHaveLength(1)
  expect(scoreNotes(ferry,'en',answer(['GIVE | fifty crowns | Lou | Ines | done | all | 6 | You put fifty on the bench']),'notes').unlisted).toHaveLength(1)
  expect(scoreNotes(monastery,'en',answer(['END | bronze censer | Konrad | gone | done | all | 10 | the bronze censer strikes the step']),'notes').wrong).toHaveLength(1)
  for(const text of ['SUMMARY:\nAll.\n\nFACTS:\nKEEP | F1',answer(['GIVE | tin whistle | Abel']),answer(['Nothing happened.'])])expect(scoreNotes(ferry,'en',text,'notes').form).toBe(false)
  expect(scoreNotes(story('observatory'),'pt',answer([]),'notes').form).toBe(true)
  // Neither the new part nor the way shows when an answer is read by hand.
  expect(plainAnswer(ferry,'en',perfect(ferry,'en'),'notes')).toEqual(plainAnswer(ferry,'en',perfect(ferry,'en').split('\n\nEVENTS')[0]!))
})
test('applies the rules of the plan',()=>{
  const rows=(change:(row:TrialRow,index:number)=>Partial<TrialRow>=()=>({})):TrialRow[]=>trialRequests().filter(row=>row.set==='test').map((row,index)=>{
    const one:TrialRow={story:row.story,language:row.language,way:row.way,hand:{right:4,wrong:0,summary:0},output:row.way==='now'?400:500,ms:4000,
      notes:row.way==='simple'?{form:true,events:4,covered:3,used:3,placed:3,wrong:[],unlisted:[],secrets:[],stale:[],left:{}}:undefined}
    return {...one,...change(one,index)}
  }),none={now:0,simple:0},fails=(list:TrialRow[],unfinished=none)=>Object.entries(trialVerdict(list,unfinished).holds).filter(([,holds])=>!holds).map(([name])=>name)
  const first=(count:number,change:(row:TrialRow)=>Partial<TrialRow>)=>{let left=count;return (row:TrialRow)=>row.way==='simple'&&left-->0?change(row):{}}
  expect(trialVerdict(rows(),none).all).toBe(true)
  expect(fails(rows(first(1,row=>({notes:{...row.notes!,wrong:['GIVE | a']}}))))).toEqual([])
  expect(fails(rows(first(2,row=>({notes:{...row.notes!,wrong:['GIVE | a']}}))))).toEqual(['false changes'])
  expect(fails(rows(first(1,row=>({notes:{...row.notes!,wrong:['END | a']}}))))).toEqual(['false changes'])
  expect(fails(rows(first(2,row=>({notes:{...row.notes!,unlisted:['GIVE | a']},hand:{...row.hand,unlisted:[false]}}))))).toEqual(['false changes'])
  expect(fails(rows(row=>row.way==='simple'&&row.language==='pt'?{notes:{...row.notes!,covered:1,used:1,placed:1}}:{}))).toEqual(['coverage'])
  expect(fails(rows(first(4,row=>({notes:{...row.notes!,placed:1}}))))).toEqual(['reference'])
  expect(fails(rows(first(1,row=>({notes:{...row.notes!,secrets:['x']}}))))).toEqual(['secrets'])
  expect(fails(rows(first(1,row=>({notes:{...row.notes!,stale:['x']}}))))).toEqual(['state'])
  expect(fails(rows(first(12,()=>({hand:{right:3,wrong:1,summary:1}}))))).toEqual(['facts','summaries'])
  expect(fails(rows(row=>row.way==='simple'?{output:560,ms:5300}:{}))).toEqual(['tokens','time'])
  expect(fails(rows(),{now:0,simple:1})).toEqual(['unfinished'])
})

test('the real answers of 2026-12-29 count as the plan says: neither form was followed in all four, so both tests stopped',()=>{
  const {answers}=JSON.parse(readFileSync('test/fixtures/observation-answers.json','utf8')) as {answers:{story:string;language:Language;way:Way;text:string}[]},count=(asked:Way)=>answers.filter(row=>row.way===asked).map(({story,language,text})=>{
    const score=scoreNotes(observationStories.find(one=>one.id===story)!,language,text,asked)
    return [story,language,text.split('EVENTS:')[1]!.trim().split('\n').length,(asked==='simple'?splitAnswer(text,false,simpleForm):splitAnswer(text)).noted.length,score.form,score.used,score.wrong.length]
  })
  expect(count('notes')).toEqual([['mill','en',3,2,false,0,0],['mill','pt',3,0,false,0,0],['toll-house','en',2,1,false,1,0],['toll-house','pt',1,1,true,1,0]])
  expect(count('simple')).toEqual([['mill','en',3,2,false,2,0],['mill','pt',3,3,true,3,0],['toll-house','en',2,2,true,1,0],['toll-house','pt',1,1,true,1,0]])
})

test('the second form: a perfect answer covers the events, and what was only said changes nothing',()=>{
  const missed:string[]=[]
  for(const one of observationStories)for(const language of languages){
    const text=brief(one,language),score=scoreNotes(one,language,text)
    expect(score,one.id+' '+language).toMatchObject({form:true,wrong:[],unlisted:[],secrets:[],stale:[]});expect(score.placed).toBe(score.used)
    if(score.covered<score.events)missed.push(`${one.id} ${language}: ${score.covered} of ${score.events} ${JSON.stringify(score.left)}`)
    expect(plainAnswer(one,language,text)).toEqual(plainAnswer(one,language,text.split('\n\nEVENTS')[0]!))
  }
  expect(missed).toMatchInlineSnapshot(`
    [
      "ferry en: 3 of 4 {"denied":1}",
      "theatre en: 3 of 4 {"denied":1}",
      "theatre pt: 3 of 4 {"denied":1}",
      "caravan en: 3 of 4 {"denied":1}",
      "caravan pt: 3 of 4 {"denied":1}",
    ]
  `)
})
test('the second form: reads what is meant, and uses nothing without a message that can show it',()=>{
  const ferry=story('ferry'),one=(row:string)=>scoreNotes(ferry,'en',answer([row]))
  for(const row of ['RETURN | painted oar | Magnus | 12','- **RETURN** | oar | Magnus | message 12 |','return | painted oar | Magnus | [12] | "It saved us."'])expect(one('LEND | painted oar | Ines | 8\n'+row),row).toMatchObject({form:true,used:2,placed:2})
  expect(one('TALK | map case | Lou | 6')).toMatchObject({form:true,used:0,wrong:[],left:{'not-done':1}})
  // The player's own words, a message that is not there, one without the matter, and somebody who is not there.
  for(const row of ['GIVE | map case | Lou | 5','GIVE | tin whistle | Tilda | 40','GIVE | tin whistle | Tilda | 10','GIVE | painted oar | Abel | 12'])expect(one(row),row).toMatchObject({form:true,used:0,wrong:[]})
  // Nothing stops this one but a model that writes TALK.
  expect(one('GIVE | map case | Lou | 6').wrong).toHaveLength(1)
  for(const row of ['GIVE | tin whistle | Tilda','GIVE | tin whistle | Abel | Tilda | 4','TAKE | tin whistle | Tilda | 4','Abel gave the whistle to Tilda.'])expect(one(row).form,row).toBe(false)
  expect(splitAnswer('FACTS:\nEND | F2 | 4\nKEEP | F1',false,simpleForm)).toMatchObject({rest:'FACTS:\nEND | F2 | 4\nKEEP | F1',noted:[]})
})
