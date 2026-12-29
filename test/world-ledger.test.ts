import {randomUUID} from 'node:crypto'
import {mkdtempSync} from 'node:fs'
import {createRequire} from 'node:module'
import {join} from 'node:path'
import {pathToFileURL} from 'node:url'
import {describe,expect,test} from 'vitest'
import {wasmDatabase,type WasmDb} from '../apps/android/src/worker/wasm-sql.ts'
import {pathTo,omittedIds,withoutOmitted,writeStoryState,type Memory,type Repository} from '../packages/core/src/index.ts'
import {SqliteRepository} from '../packages/database/src/index.ts'
import {SqlRepository} from '../packages/database/src/repository.ts'
import {longCampaigns} from './fixtures/long-campaigns.ts'
import {at,worldHost} from './fixtures/world-host.ts'
import {ledger,readable,told,type Change,type Choice,type Row} from './world-ledger.ts'

// The rules of docs/plans/PHASE_5_WORLD_STATE.md, tried with the prototype.

type Loose=Change extends infer C?C extends Change?Omit<C,'source'>&{turn:number}:never:never
/** The replies of a campaign, and records that read them. */
function campaign(id:string){
  const story=longCampaigns.find(row=>row.id===id)!,path=story.turns.map((turn,index)=>({id:'t'+index,text:turn.reply})),rows:Row[]=[]
  return {path,rows,
    read(...changes:Loose[]){
      // One record for each message, as one reading of it.
      for(const turn of new Set(changes.map(row=>row.turn)))rows.push({id:'r'+rows.length,version:4,kind:'world',story:id,sources:['t'+turn],origin:'model',created:rows.length,
        changes:changes.filter(row=>row.turn===turn).map(({turn,...change})=>({...change,source:'t'+turn}) as Change)})
    },
    choose(target:string,choice:Choice,turn=path.length-1){rows.push({id:'c'+rows.length,version:4,kind:'world-choice',story:id,sources:['t'+turn],target,choice,created:rows.length})},
    world:(options={})=>ledger(rows,id,path,options),told:(options={})=>told(ledger(rows,id,path,options))}
}

describe('mistakes of the memory in the long campaigns',()=>{
  test('a repaired bridge stays in the world, with how it was before',()=>{
    const lodge=campaign('pass-en')
    lodge.read({op:'set',name:'rope bridge',attribute:'condition',to:'down',turn:0,quote:'It went down with the wind an hour ago'},
      {op:'set',name:'rope bridge',attribute:'condition',from:'down',to:'rebuilt',turn:57,quote:'The bridge is rebuilt'})
    expect(lodge.told()).toEqual(['rope bridge | condition | rebuilt | stated | was down'])
    expect(lodge.told({end:50})).toEqual(['rope bridge | condition | down | stated'])
  })
  test('something that is over keeps its last value and how it ended',()=>{
    const lodge=campaign('pass-en')
    lodge.read({op:'set',name:'debt of Duarte',attribute:'owed to',to:{name:'Tobias'},turn:6,quote:'you pay me before we leave this place'},
      {op:'end',name:'debt of Duarte',attribute:'owed to',how:'paid',turn:42,quote:'Paid in full, before witnesses'})
    expect(lodge.told()).toEqual(['debt of Duarte | owed to | Tobias | ended (paid)'])
  })
  test('two courses at once cannot both be the course',()=>{
    const ship=campaign('voyage-en')
    ship.read({op:'set',name:'the ship',attribute:'bound for',to:{name:'Santa Clara'},turn:0,quote:'We make for Santa Clara'},
      {op:'set',name:'the ship',attribute:'bound for',to:{name:'Porto Novo'},turn:54,quote:'Porto Novo, two days to the south'})
    // Nobody wrote what it was before, so the owner sees both instead of one that is wrong.
    expect(ship.told()).toEqual(['the ship | bound for | Santa Clara | contradictory | or Porto Novo'])
    ship.choose('r1:0','confirm')
    expect(ship.told()).toEqual(['the ship | bound for | Porto Novo | confirmed | was Santa Clara'])
  })
  test('a deed given to the wrong person is a conflict only where the right one is known',()=>{
    const lodge=campaign('pass-en')
    // The words do stand in the message. A quote proves that something was said, not who did it.
    const wrong:Loose={op:'set',name:'debt of Duarte',attribute:'owed to',to:{name:'Otto'},turn:6,quote:'Otto grunts that he is witness'}
    lodge.read(wrong)
    expect(lodge.told()).toEqual(['debt of Duarte | owed to | Otto | stated'])
    const both=campaign('pass-en')
    both.read({op:'set',name:'debt of Duarte',attribute:'owed to',to:{name:'Tobias'},turn:6,quote:'Tobias counts the coins onto the table'},wrong)
    expect(both.told()).toEqual(['debt of Duarte | owed to | Tobias | contradictory | or Otto'])
  })
  test('where the key is and where Irene believes it is are two things',()=>{
    const lodge=campaign('pass-en')
    lodge.read({op:'set',name:'iron key',attribute:'at',to:'under the altar',turn:15,quote:'the iron key of the archive goes into the hollow beneath it'},
      {op:'set',name:'iron key',attribute:'at',to:'under the altar',believer:'Irene',turn:15,quote:'Under the altar stone'},
      {op:'set',name:'iron key',attribute:'at',from:'under the altar',to:'in the old clock',turn:30,quote:'hang it on the hook behind the pendulum of the old clock'})
    expect(lodge.told()).toEqual(['iron key | at | in the old clock | stated | was under the altar','Irene believes: iron key | at | under the altar | stated'])
  })
  test('Bento was never dead: a correction is not a change',()=>{
    const lodge=campaign('pass-en')
    lodge.read({op:'set',name:'Bento',attribute:'life',to:'dead',turn:18,quote:'He died on the pass eleven winters ago'},
      {op:'set',name:'Bento',attribute:'life',to:'alive',always:true,turn:45,quote:'He is alive'})
    const [slot]=lodge.world().slots
    expect(slot).toMatchObject({status:'stated',now:{value:'alive',corrects:true},before:[{value:'dead'}]})
  })
})

describe('proposals',()=>{
  test('what is only concluded, or is not in the message, waits and changes nothing',()=>{
    const lodge=campaign('pass-en')
    lodge.read({op:'set',name:'Tobias',attribute:'plan',to:'to sell the archive',inferred:true,turn:15,quote:'he will sell what is in the archive'},
      {op:'set',name:'Rita',attribute:'holds',to:{name:'the seal'},turn:60,quote:'Rita takes the seal'})
    expect(lodge.world().slots).toEqual([])
    expect(lodge.world().proposals.map(row=>row.why)).toEqual([['inferred'],['unsupported']])
    lodge.choose('r0:0','confirm');lodge.choose('r1:0','reject')
    expect(lodge.told()).toEqual(['Tobias | plan | to sell the archive | confirmed'])
    expect(lodge.world().proposals).toEqual([])
    // Taking a decision back is one more decision. Nothing is deleted.
    lodge.choose('r0:0','release')
    expect(lodge.world().slots).toEqual([]);expect(lodge.world().proposals).toHaveLength(1)
  })
  test('one name for two people is never settled by guessing',()=>{
    const lodge=campaign('pass-en')
    lodge.read({op:'meet',name:'Maria',kind:'person',turn:0},{op:'meet',name:'Maria',kind:'person',apart:true,turn:6},
      {op:'set',name:'Maria',attribute:'at',to:'the mill',turn:9,quote:'Hay loft'},{op:'set',name:'Maria',attribute:'at',to:'the kitchen',turn:51,quote:'Celia puts the knife down'})
    expect(lodge.world().entities).toHaveLength(2)
    expect(lodge.world().proposals.map(row=>[row.why.includes('ambiguous'),row.maybe])).toEqual([[true,['e1','e2']],[true,['e1','e2']]])
    lodge.choose('r3:0',{is:'e2'})
    expect(lodge.world().slots.map(row=>row.entity)).toEqual(['e2'])
  })
  test('two names are one person only once the owner says so, and it can be undone',()=>{
    const lodge=campaign('pass-en')
    lodge.read({op:'set',name:'Otto',attribute:'craft',to:'keeper',turn:0,quote:'Otto bars the door'},{op:'set',name:'the old keeper',attribute:'eyes',to:'failing',turn:12,quote:'You are going blind'})
    const people=()=>lodge.world().entities.map(row=>row.names)
    expect(people()).toEqual([['Otto'],['the old keeper']])
    lodge.choose('the old keeper',{same:'Otto'});expect(people()).toEqual([['Otto','the old keeper']])
    lodge.choose('the old keeper','release');expect(people()).toEqual([['Otto'],['the old keeper']])
  })
  test('what the owner confirmed stands until the story says from what it changed',()=>{
    const ship=campaign('voyage-en'),chart=(rest:object)=>({op:'set' as const,name:'true chart',attribute:'at',...rest}) as Loose
    ship.read(chart({to:'the drum',turn:12,quote:'push it into the big drum'}));ship.choose('r0:0','confirm',13)
    ship.read(chart({to:'the table',turn:27}),chart({to:'the lantern room',turn:30,quote:'carries it to the lantern room'}))
    expect(ship.told()).toEqual(['true chart | at | the drum | contradictory | or the lantern room'])
    ship.rows.pop();ship.read(chart({from:'the drum',to:'the lantern room',turn:30,quote:'carries it to the lantern room'}))
    expect(ship.told()).toEqual(['true chart | at | the lantern room | stated | was the drum'])
  })
})

const wasm=createRequire(new URL('../apps/android/package.json',import.meta.url)).resolve('@sqlite.org/sqlite-wasm')
const sqlite3=await ((await import(pathToFileURL(wasm).href)) as {default:()=>Promise<any>}).default()
const open:Record<string,()=>Repository>={
  Windows:()=>new SqliteRepository(join(mkdtempSync(join(process.env.TAVERN_TEST_ROOT!,'ledger-')),'stories.sqlite')),
  Android:()=>new SqlRepository(wasmDatabase(new sqlite3.oo1.DB(':memory:') as WasmDb))
}
describe.each(Object.keys(open))('with the real chat of the app on the %s database',platform=>{
  test('edits, swipes, regenerated replies, branches, hidden messages, backup and deletion need no repair',async()=>{
    const repo=open[platform]!(),chat=await worldHost(repo,{read:()=>null,write(){},create(){},exists:()=>false,remove(){}})
    const world=(branch=chat.branch,from:Repository=repo)=>{
      const state=from.read(),own=state.branches[branch]!,path=pathTo(state,own.head).slice(1)
      return told(ledger(Object.values(state.memories),own.story,path,{hidden:new Set(omittedIds(withoutOmitted(path,own.omitted)))}))
    }
    const lantern=(to:string)=>'lantern | at | '+to+' | stated'
    /** Reads the newest reply, as a later version of the app would, and saves it as a version 4 record. */
    const note=(branch=chat.branch)=>{
      const {story,history}=chat.app.view(branch),last=history.at(-1)!,to=/Rain at ([^.]+)\./.exec(last.text)![1]!,id=randomUUID()
      const row:Row={id,version:4,kind:'world',story,sources:[last.id],origin:'model',changes:[{op:'set',name:'lantern',attribute:'at',to,always:true,source:last.id,quote:'Rain at '+to}],created:1}
      writeStoryState(repo,branch,state=>{state.memories[id]=row as unknown as Memory})
    }
    const now=(branch?:string)=>world(branch).map(row=>row.split(' | ')[2])
    await chat.say(at('Quay'));note();await chat.say(at('Inn'));note()
    const inn=(await chat.view()).guard.head
    expect(now()).toEqual(['Inn'])
    await chat.say(at('Cellar'),'alternative');expect(world()).toEqual([lantern('Quay')])
    note();expect(now()).toEqual(['Cellar'])
    await chat.act('select',inn);expect(now()).toEqual(['Inn'])
    await chat.say(at('Attic'),'regenerate');expect(now()).toEqual(['Quay']);await chat.act('select',inn)
    const other=await chat.act('fork',inn);await chat.say(at('Tower'),'normal',other);note(other)
    expect([now(),now(other)]).toEqual([['Inn'],['Tower']])
    const edited=await chat.act('edit',inn,chat.branch,at('Barn'))
    expect(now(edited)).toEqual(['Quay'])
    await chat.act('hide',inn,other);expect(world(other)).toEqual(['lantern | at | Tower | stated | was Quay'])
    await chat.act('unhide',inn,other);expect(world(other)).toEqual(['lantern | at | Tower | stated | was Quay, Inn'])
    // Rows of a later release stay as they are, and nobody reads them.
    const later={id:'later',version:4,kind:'later',story:chat.app.view(chat.branch).story,sources:[inn]}
    writeStoryState(repo,chat.branch,state=>{state.memories.later=later as unknown as Memory})
    const before=[world(),world(other),world(edited)],copy=open[platform]!()
    const {records,schema}=repo.exportRecords!();copy.replaceRecords!(records,schema)
    expect([world(chat.branch,copy),world(other,copy),world(edited,copy)]).toEqual(before)
    expect(copy.read().memories.later).toEqual(later)
    copy.removeSession!(chat.app.view(chat.branch).story);expect(Object.values(copy.read().memories)).toEqual([])
    copy.close();await chat.host.close()
  })
})
test('any order of storage and any detour gives the same world',()=>{
  let seed=7;const random=(most:number)=>(seed=(seed*1103515245+12345)%2147483648)%most
  for(let round=0;round<200;round++){
    const path=Array.from({length:12},(_,index)=>({id:'m'+index,text:'Message '+index})),off=Array.from({length:4},(_,index)=>({id:'x'+index,text:'Message '+index}))
    const rows:Row[]=Array.from({length:30},(_,index)=>{
      const from=random(4)?path:off,source=from[random(from.length)]!,to='v'+random(4)+(from===off?'-elsewhere':'')
      return random(6)?{id:'r'+index,version:4,kind:'world',story:'s',sources:[source.id],origin:random(5)?'model':'owner',created:random(9),
        changes:[{op:'set',name:'n'+random(3),attribute:'a',to,...(random(2)?{from:'v'+random(4)}:{}),source:source.id,quote:source.text}]}:
        {id:'c'+index,version:4,kind:'world-choice',story:'s',sources:[source.id],target:'r'+random(30)+':0',choice:random(2)?'confirm':'reject',created:random(9)}
    })
    const end=random(13),hidden=new Set(random(2)?['m'+random(12)]:[]),options={end,hidden},world=ledger(rows,'s',path,options)
    expect(ledger([...rows].sort(()=>random(3)-1),'s',path,options)).toEqual(world)
    // Nothing from another branch, a hidden message or a later one.
    expect(JSON.stringify(world)).not.toMatch(/elsewhere|"x\d"/)
    for(const slot of world.slots)for(const entry of [slot.now,...slot.before,...slot.rivals])expect(hidden.has(entry.source)||entry.place>=end).toBe(false)
    expect(ledger(rows,'s',path.slice(0,end),{hidden})).toEqual(world)
  }
})
test('damaged and foreign rows are left out',()=>{
  const good:Row={id:'a',version:4,kind:'world',story:'s',sources:['m'],origin:'model',created:1,changes:[{op:'set',name:'key',attribute:'at',to:'here',source:'m',quote:'here'}]}
  expect(readable(good)).toBe(true)
  for(const bad of [null,{},{...good,version:5},{...good,sources:[]},{...good,changes:[{...good.changes[0],source:'other'}]},{...good,changes:[{...good.changes[0],to:{name:'x',more:1}}]},
    {...good,changes:[{...good.changes[0],name:'\u0000'}]},{...good,origin:'somebody'},{id:'c',version:4,kind:'world-choice',story:'s',sources:['m'],target:'a:0',choice:'maybe',created:1}])expect(readable(bad)).toBe(false)
})
