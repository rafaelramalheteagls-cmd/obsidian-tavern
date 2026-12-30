import {expect,test} from 'vitest'
import {activeSlots,nameKey,newWorld,saidBefore,stepWorld,type Observation,type ObservationSource} from '../packages/world-engine/src/index.ts'
import {conflicts} from './fixtures/memory-facts.ts'
import {notedCases,notedCast,notedPlayer} from './fixtures/memory-observations.ts'
import {checkRows,holderFits,proven,simpleForm,splitAnswer,standIn,type Checked,type PassageMessage} from './observations-reader.ts'

// What time, branches and damage do to structured observations: docs/plans/P1_2_STRUCTURED_OBSERVATIONS.md.
// The reader is an experiment, and the app does not have it. The engine is the real one, with a sentence that stands for a checked quote.

const names={players:new Set([nameKey(notedPlayer)]),people:[...notedCast,'Marta','Edric','Lena']}
const say=(text:string,id=text.slice(0,12),narrator=true):PassageMessage=>({id,narrator,text})
/** What would be kept: the checked rows, and the text of each message they rest on. */
type Kept={checked:Checked;rests:{id:string;text:string}[]}
const note=(passage:readonly PassageMessage[],...rows:string[]):Kept[]=>checkRows(splitAnswer('EVENTS:\n'+rows.join('\n')).noted,passage,names).filter(one=>one.observation)
  .map(checked=>({checked,rests:[...new Set([checked.at!,...checked.needs])].map(at=>({id:passage[at]!.id,text:passage[at]!.text}))}))
const tracker:ObservationSource={contract:1,id:'tracker',version:1,authority:'keeper'}
const owner=(name:string,value:string,source=tracker):Observation=>({source,subject:{kind:'item',name},attribute:'owner',value,modality:'fact',time:'lasting',span:{start:0,end:0}})
/** Reads a path from its beginning. A note counts only while every message it rests on is there, unchanged. */
function read(path:readonly PassageMessage[],kept:readonly Kept[],had?:[thing:string,who:string],trackers:Record<string,Observation[]>={}){
  const world=newWorld(),now=new Map(path.filter(one=>!one.void).map(one=>[one.id,one.text]))
  if(had)stepWorld(world,{id:'before',place:0,prose:'',people:names.people,observations:[owner(...had)]},{shared:new Set(),players:names.players})
  for(const [at,{id,text}] of path.entries()){
    const use=kept.filter(({checked,rests})=>rests[0]!.id===id&&rests.every(one=>now.get(one.id)===one.text)&&
      holderFits(checked,activeSlots(world).find(slot=>slot.attribute==='owner'&&nameKey(slot.name)===nameKey(checked.row.thing))?.value)).map(({checked})=>checked.observation!)
    stepWorld(world,{id,place:at+1,prose:[text,...use.map(standIn)].join('\n'),people:names.people,observations:[...trackers[id]??[],...use]},{shared:new Set(),players:names.players})
  }
  return world
}
const has=(world:ReturnType<typeof read>)=>activeSlots(world).filter(slot=>slot.attribute==='owner').map(slot=>slot.value+(slot.waits?' ?'+slot.waits.value:''))
const lend=say('"Until Sunday," says Teodor, and Quill straps the oak shield to her arm.','lend'),quiet=say('Rain drums on the shutters.','quiet'),
  back=say('On Sunday the oak shield hangs on the wall of Teodor again. Quill has even polished it.','back')
const lent='LEND | oak shield | Teodor | Quill | done | all | 1 | Quill straps the oak shield to her arm',returned='RETURN | oak shield | Quill | Teodor | done | all | 2 | the oak shield hangs on the wall of Teodor again',shield=['oak shield','Teodor'] as [string,string]

test('an answer that is broken, cut or says nothing gives no observation and keeps its other parts',()=>{
  for(const tail of ['','\n\nEVENTS:\nNONE','\n\nEVENTS:','\n\nEVENTS:\n{"events":[{"operation":"GIVE"','\n\nEVENTS:\nGIVE | oak shield | Teodor','\n\nEVENTS:\nTAKE | oak shield | Teodor | Quill | done | all | 1 | Quill straps the oak shield'])
    expect(splitAnswer('SUMMARY:\nAll is well.\n\nFACTS:\nKEEP | F1'+tail)).toMatchObject({rest:'SUMMARY:\nAll is well.\n\nFACTS:\nKEEP | F1',noted:[]})
  // The row that was cut may name a wrong message or half a quote.
  expect(splitAnswer('FACTS:\nKEEP | F1\nEVENTS:\n'+lent+'\n'+returned.slice(0,-20),true)).toMatchObject({cut:false,noted:[{operation:'LEND'}]})
  // The end of a fact is not the end of a thing.
  expect(splitAnswer('FACTS:\nEND | F2 | 4\nKEEP | F1')).toMatchObject({rest:'FACTS:\nEND | F2 | 4\nKEEP | F1',noted:[]})
})
test('a loan and its return, also when both come late or twice',()=>{
  const path=[lend,back],notes=note(path,lent,returned)
  expect(has(read([lend],notes,shield))).toEqual(['Quill']);expect(has(read(path,notes,shield))).toEqual(['Teodor'])
  // The same event out of two answers, and twice in one.
  expect(note(path,lent,lent)).toHaveLength(1)
  expect(has(read(path,[...notes,...note(path,lent,returned)],shield))).toEqual(['Teodor'])
})
test('a note that comes late does not undo what was told after its message',()=>{
  const later=say('Quill gives Iris the oak shield.','later'),path=[lend,quiet,later],told={later:[owner('oak shield','Iris')]}
  expect(has(read(path,[],shield,told))).toEqual(['Iris'])
  expect(has(read(path,note([lend],lent),shield,told))).toEqual(['Iris'])
})
test('swipes, branches, edits, hidden and cut messages take their notes with them',()=>{
  const notes=note([lend,back],lent,returned),other=say('Teodor keeps the oak shield on his knees, and Quill leaves.','swipe')
  expect(has(read([other],notes,shield))).toEqual(['Teodor'])
  // The other branch left before the return.
  expect(has(read([lend,quiet],notes,shield))).toEqual(['Quill'])
  expect(has(read([{...lend,text:lend.text.replace('Quill','Iris')},quiet],notes,shield))).toEqual(['Teodor'])
  expect(has(read([{...lend,void:true},quiet],notes,shield))).toEqual(['Teodor'])
  expect(note([{...lend,void:true}],lent)).toEqual([])
})
test('a note over two messages needs both of them',()=>{
  const row=notedCases.find(one=>one.about==='told over two messages')!,passage=row.passage.map((one,at)=>say(one.text,'m'+at,one.who==='Narrator')),notes=note(passage,...row.rows)
  expect(has(read(passage,notes,['sealed letter','Corin']))).toEqual(['Selma'])
  expect(has(read([say('Corin burns a letter.','m0'),...passage.slice(1)],notes,['sealed letter','Corin']))).toEqual(['Corin'])
  // Only three people know it.
  expect(saidBefore(read(passage,notes,['sealed letter','Corin']),99).filter(slot=>slot.value==='Selma'&&!slot.untold)).toEqual([])
})
test('wrong rows that can be seen change nothing, and a right one holds against the wrong holder',()=>{
  for(const row of notedCases.filter(one=>one.sort==='seen')){
    const passage=row.passage.map((one,at)=>say(one.text,'m'+at,one.who==='Narrator')),thing=row.rows[0]!.split('|')[1]!.trim()
    expect(has(read(passage,note(passage,...row.rows),[thing,row.had!])),row.about).toEqual([row.had])
  }
  // Whoever is said to have had it did not.
  expect(has(read([lend],note([lend],lent),['oak shield','Iris']))).toEqual(['Iris'])
})
test('against trackers: a wrong note is stopped unless its quote is real and only the meaning is wrong',()=>{
  const sum:Record<string,Record<string,number>>={},wrong:Record<string,string[]>={}
  for(const language of ['en','pt'] as const)for(const row of conflicts){
    if(!row.fact||row.owner)continue
    const thing=language==='en'?'silver key':'chave de prata',passage=[say(row[language],'now')],quote=row[language].split('.')[0]!
    const notes=note(passage,`GIVE | ${thing} | Marta | ${row.fact} | done | all | 1 | ${quote}`)
    const slots=activeSlots(read(passage,notes,[thing,'Marta'],row.tracker?{now:[owner(thing,row.tracker)]}:{})).filter(slot=>slot.attribute==='owner'),slot=slots[0]!
    const out=slots.length>1||slot.waits?'doubt':slot.value===row.truth?'right':slot.value==='Marta'?'old':'false'
    const count=sum[language]??={};count[out]=(count[out]??0)+1
    if(out==='false')(wrong[language]??=[]).push(row.about)
  }
  // Known limit, not a goal: "Marta shakes her head" is really there, and says nothing of the key.
  expect({sum,wrong}).toMatchInlineSnapshot(`
    {
      "sum": {
        "en": {
          "doubt": 8,
          "false": 2,
          "right": 6,
        },
        "pt": {
          "doubt": 8,
          "false": 2,
          "right": 6,
        },
      },
      "wrong": {
        "en": [
          "refused, both are wrong",
          "refused, only a wrong fact",
        ],
        "pt": [
          "refused, both are wrong",
          "refused, only a wrong fact",
        ],
      },
    }
  `)
})
test('the second form rests on accepted messages of the narrator only',()=>{
  const use=(passage:PassageMessage[],row:string)=>checkRows(splitAnswer('EVENTS:\n'+row,false,simpleForm).noted.map(one=>proven(one,passage,names.players)),passage,names).filter(one=>one.observation).map(one=>[one.row.to,one.at,one.needs])
  const gift=say('Halvard presses the copper lantern into the hands of Iris.','gift'),row='GIVE | copper lantern | Iris | 1'
  expect(use([gift],row)).toEqual([['Iris',0,[0]]])
  expect(use([{...gift,narrator:false}],row)).toEqual([]);expect(use([{...gift,void:true}],row)).toEqual([])
  // What the message leaves out may stand in one of the two before it, and then both are needed.
  const path=[say('Corin lays the sealed letter on the table.','a'),say('I nod to Selma.','b',false),say('Selma slides it under her coat, and Corin looks away.','c')]
  expect(use(path,'GIVE | sealed letter | Selma | 3')).toEqual([['Selma',2,[0,2]]])
  expect(use([{...path[0]!,void:true},...path.slice(1)],'GIVE | sealed letter | Selma | 3')).toEqual([])
  expect(use([path[0]!,quiet,quiet,quiet,path[2]!],'GIVE | sealed letter | Selma | 5')).toEqual([])
})
