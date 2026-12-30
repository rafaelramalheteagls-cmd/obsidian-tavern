import {expect,test} from 'vitest'
import {activeSlots,newWorld,stepWorld,tellState,type ActiveWorld,type Observation,type ObservationSource} from '../packages/world-engine/src/index.ts'
import {admissionLimits,admit,entryOf,envelope,project,resolve,type PathMessage} from './admission.ts'
import {answerFor,branches,interval,least,run,tallyOf} from './admission-trial.ts'
import {custodyDevelopment} from './fixtures/custody-development.ts'
import {slips} from './fixtures/custody-scenes.ts'

const setting={cast:['Rolf','Ute','Paul','Mira'],player:'Mira',known:[{thing:'red ledger',holder:'Rolf'},{thing:'blue jug',holder:'Ute'},{thing:'tin cup',holder:'Paul'}]}
const story=(...texts:string[]):PathMessage[]=>texts.map((text,at)=>({id:'m'+(at+1),narrator:!text.startsWith('>'),text:text.replace(/^> ?/,'')}))
const events=(...rows:string[])=>'SUMMARY:\nA day.\n\nFACTS:\nNONE\n\nEVENTS:\n'+rows.join('\n')
const results=(text:string,path:PathMessage[],from=setting)=>admit(text,path,from).verdicts.map(({result,why})=>why??result)
const applied=(text:string,path:PathMessage[],from=setting)=>project(path,from,[admit(text,path,from)]).applied.map(({thing,to})=>thing+'>'+to)
const gives='Rolf gives Ute the red ledger.'

test('the parts of an answer: absent, none, rows and refused are four things',()=>{
  expect(envelope('SUMMARY:\nx').state).toBe('absent')
  expect(envelope(events('NONE')).state).toBe('none')
  expect(envelope(events('GIVE | red ledger | Ute | 1')).state).toBe('rows')
  expect(envelope('```\r\n'+events('GIVE | red ledger | Ute | 1').replaceAll('\n','\r\n')+'\r\n```').lines).toEqual(['GIVE | red ledger | Ute | 1'])
  // A line that looks like an event is not looked for in the summary.
  expect(envelope('SUMMARY:\nGIVE | red ledger | Ute | 1').state).toBe('absent')
  for(const [text,why] of [[events('NONE','GIVE | red ledger | Ute | 1'),'none and rows'],[events('x')+'\nEVENTS:\ny','two headings'],[events(''),'empty'],[events('a | b')+'\nFACTS:\nNONE','another part inside'],
    [events('GIVE | red ledger | \u202EetU | 1'),'control characters'],[events(...Array.from({length:admissionLimits.rows+1},()=>'GIVE | red ledger | Ute | 1')),'too much'],[events('x'.repeat(admissionLimits.bytes+1)),'too much']] as const)
    expect(envelope(text)).toMatchObject({state:'refused',why,lines:[]})
  expect(envelope(events('GIVE | red ledger | Ute | 1'),'length')).toMatchObject({state:'refused',why:'cut'})
})
test('a line is complete or it is broken, and nothing is filled in',()=>{
  expect(entryOf('- GIVE | red ledger | Ute | [4]',0)).toMatchObject({operation:'GIVE',thing:'red ledger',to:'Ute',messages:[4]})
  for(const line of ['GONE | blue jug | 8','GIVE | red ledger | Ute','GIVE | red ledger |  | 4','MOVE | red ledger | Ute | 4','GIVE | red ledger | Ute | 4 | did not happen','GIVE | red ledger | Ute | soon','{"thing":"red ledger","thing":"blue jug"}'])expect(entryOf(line,0).broken).toBeTruthy()
  expect(resolve('ledger',['red ledger','blue jug'])).toBe('red ledger');expect(resolve('ledger',['red ledger','black ledger'])).toBeUndefined()
})
test('what is good counts beside a broken line, but not in its group',()=>{
  const path=story(gives,'Paul gives Mira the tin cup.')
  expect(applied(events('GIVE | red ledger | Ute | 1','GONE | blue jug | 2'),path)).toEqual(['red ledger>Ute'])
  // Nobody can tell what this line was about.
  expect(applied(events('GIVE | red ledger | Ute | 1','and so on'),path)).toEqual([])
  // A swap stands or falls as one.
  const swap=story(gives+' Ute gives Rolf the blue jug.')
  expect(applied(events('GIVE | red ledger | Ute | 1','GIVE | blue jug | Rolf | 1'),swap)).toEqual(['red ledger>Ute','blue jug>Rolf'])
  expect(applied(events('GIVE | red ledger | Ute | 1','GIVE | blue jug | Rolf'),swap)).toEqual([])
  expect(applied(events('GIVE | red ledger | Ute | 1','GIVE | blue jug | Mira | 1'),swap)).toEqual([])
  expect(results(events('GIVE | red ledger | Ute | 1','GIVE | red ledger | Paul | 1'),path)).not.toContain('admitted')
  expect(applied(events('GIVE | red ledger | Ute | 1','GIVE | red ledger | Ute | 1'),path)).toEqual(['red ledger>Ute'])
})
test('a broken first link does not hide a next one that the text tells, and a broken last one leaves a doubt',()=>{
  const path=story(gives,'> Well.','Ute gives Paul the red ledger.'),cut=project(path,setting,[admit(events('GIVE | red ledger | 1','GIVE | red ledger | Paul | 3'),path,setting)])
  expect(cut.applied.map(({to})=>to)).toEqual(['Paul']);expect(cut.holders.get('red ledger')).toEqual({holder:'Paul',sure:true})
  const last=project(path,setting,[admit(events('GIVE | red ledger | Ute | 1','GIVE | red ledger | Paul'),path,setting)])
  expect(last.holders.get('red ledger')).toEqual({holder:'Rolf',sure:false})
})
test('the text has to tell it: speech, plans, dreams, denials and another person are nothing',()=>{
  for(const text of ['"Rolf gives Ute the red ledger," says Paul.','Rolf will give Ute the red ledger.','Paul dreams that Rolf gives Ute the red ledger.','Rolf does not give Ute the red ledger.','If it rains, Rolf gives Ute the red ledger.','Paul gives Mira the red ledger.','Years ago Rolf gave Ute the red ledger.',
    'Ute says that Rolf gave her the red ledger.','He gives it to her.','> '+gives,'Rolf gives Ute the red ledger to hold for a moment.','Rolf lends Ute the red ledger.'])expect(applied(events('GIVE | red ledger | Ute | 1'),story(text)),text).toEqual([])
  expect(results(events('GIVE | red ledger | Ute | 2','GIVE | red ledger | Ute | 9'),story('Nothing.',gives))).toEqual(['admitted','no such message'])
  // The right sentence in another message is not the proof of this one.
  expect(applied(events('GIVE | red ledger | Ute | 1'),story('They wait.',gives))).toEqual([])
  expect(applied(events('GIVE | Red  Ledger | ute | 1'),story(gives))).toEqual(['red ledger>Ute'])
  expect(results(events('GONE | blue jug | broken | 1'),story('The blue jug breaks.'))).toEqual(['out of scope'])
})
test('every change rests on the exact words of the path, and never on a sentence of the reader',()=>{
  const path=story('They wait. '+gives+' It rains.'),[one]=project(path,setting,[admit(events('GIVE | red ledger | Ute | 1'),path,setting)]).applied
  const {start,end,id}=one!.evidence[0]!;expect(path.find(row=>row.id===id)!.text.slice(start,end).trim()).toBe(gives)
})
test('a changed path never keeps what rested on the old one',()=>{
  const all=custodyDevelopment.map(branches);expect(all.flatMap(({faults})=>faults)).toEqual([]);expect(all.reduce((sum,row)=>sum+row.checks,0)).toBeGreaterThan(300)
  const path=story(gives),note=admit(events('GIVE | red ledger | Ute | 1'),path,setting)
  expect(project(path,setting,[note]).applied).toHaveLength(1);expect(project([{...path[0]!,hidden:true}],setting,[note]).applied).toEqual([])
})
test('why a note must not enter the state of the app, even in doubt: it changes what a prompt is told',()=>{
  const source=(id:string,authority:'keeper'|'witness'):ObservationSource=>({contract:1,id,version:1,authority}),names={shared:new Set<string>(),players:new Set(['mira'])}
  const owner=(by:ObservationSource,value:string,doubtful=false):Observation=>({source:by,subject:{kind:'item',name:'red ledger'},attribute:'owner',value,modality:'fact',time:'lasting',span:{start:0,end:0},...(doubtful?{audience:'doubtful' as const}:{})})
  const step=(world:ActiveWorld,place:number,...observations:Observation[])=>stepWorld(world,{id:'m'+place,place,prose:'They walk on.',people:setting.cast,observations},names)
  const told=(world:ActiveWorld)=>tellState(world,{sent:place=>place>=2,asked:'the red ledger',players:names.players,room:500,cost:texts=>texts.join('').length}).map(({text})=>text)
  const start=()=>{const world=newWorld();step(world,1,owner(source('tracker','keeper'),'Rolf'));return world}
  const alone=start(),repeated=start(),other=start();step(alone,2)
  step(repeated,2,owner(source('notes','witness'),'Rolf',true));step(other,2,owner(source('notes','witness'),'Ute',true))
  expect(told(alone)).toEqual(['[message 1] red ledger: owner Rolf'])
  // The same value moves `told`, another one leaves a doubt: either way the line is gone from the prompt.
  expect(told(repeated)).toEqual([]);expect(told(other)).toEqual([])
  // The experiment has a world of its own.
  const before=JSON.stringify(activeSlots(alone)),path=story('They walk on.',gives);project(path,setting,[admit(events('GIVE | red ledger | Ute | 2'),path,setting)]);expect(JSON.stringify(activeSlots(alone))).toBe(before)
})
test('the comparison: the key is sound, a broken line stops A only, and the numbers repeat',()=>{
  expect(custodyDevelopment.flatMap(slips)).toEqual([])
  const sum=(arm:'A'|'B'|'C')=>custodyDevelopment.map((scene,index)=>tallyOf(run(scene,'careless, one line broken',index,arm),'careless, one line broken')).reduce((all,row)=>({applied:all.applied+row.applied,took:all.took+row.took}),{applied:0,took:0})
  expect(sum('A')).toEqual({applied:0,took:0});expect(sum('B').took).toBeGreaterThan(0);expect(sum('C').applied).toBeGreaterThan(0);expect(sum('C').took).toBe(0)
  expect(answerFor(custodyDevelopment[0]!,'careless, one line broken',0)).toEqual(answerFor(custodyDevelopment[0]!,'careless, one line broken',0))
  expect(least(59,59)).toBeGreaterThan(.95);expect(least(58,58)).toBeLessThan(.95);expect(least(7,7)).toBeCloseTo(.652,2)
  const rows=custodyDevelopment.map((scene,index)=>tallyOf(run(scene,'clean',index,'C'),'clean'));expect(interval(rows,row=>row.applied/row.events)).toEqual(interval(rows,row=>row.applied/row.events))
})
