import {expect,test} from 'vitest'
import {abstention,blindMessages,blindRequests,blindVerdict,byChance,decide,developmentScenes,instruction,placed,pointless,readAnswer,readings,reservedScenes,rules,scorePair,scoreStrategy,standing,stillThere,type Readings} from './blind-verification.ts'
import {keyAnswer,readersWith,simulatedReaders} from './blind-readers.ts'
import {custodyDevelopment} from './fixtures/custody-development.ts'
import {custodyHoldout} from './fixtures/custody-holdout.ts'

const reserved=reservedScenes(),scene=(id:string)=>reserved.find(one=>one.id===id)!,cheap={B:{tokens:1,ms:1},C:{tokens:1,ms:1}}

test('72 reserved scenes, balanced, with a key that fits its passage',()=>{
  expect(reserved).toHaveLength(72);expect(new Set(reserved.map(one=>one.id)).size).toBe(72)
  const kinds=[...new Set(reserved.map(one=>one.kind))];expect(kinds).toHaveLength(12)
  for(const language of ['en','pt'])for(const kind of kinds)expect(reserved.filter(one=>one.language===language&&one.kind===kind)).toHaveLength(3)
  for(const one of reserved){
    const people=new Set([...one.people,'UNKNOWN','NOBODY'])
    expect(one.people,one.id).toEqual(expect.arrayContaining([one.player,one.before.has,one.before.owns]))
    expect(one.key.has,one.id).toHaveLength(1)
    for(const value of [...one.key.has!,...one.key.owns??[]])expect(people.has(value),one.id+' '+value).toBe(true)
    for(const value of one.key.loan??[])expect(['YES','NO','UNKNOWN'],one.id).toContain(value)
    for(const value of one.key.back??[])expect([...one.people,'NO','UNKNOWN'],one.id).toContain(value)
    expect(one.at.length>0||one.key.has![0]==='UNKNOWN',one.id).toBe(true)
    for(const at of one.at)expect(one.path[at-1],one.id).toBeDefined()
    expect(one.path.at(-1)!.narrator,one.id).toBe(true)
    // Lent, kept, owned: three different things in the key.
    if(one.key.loan?.[0]==='YES'){expect(one.key.back,one.id).toEqual(one.key.owns);expect(one.key.has,one.id).not.toEqual(one.key.owns)}
  }
})
test('no object of the reserved scenes was in F0, and no two people of a scene were together there',()=>{
  const old=[...custodyDevelopment,...custodyHoldout],things=new Set(old.flatMap(one=>one.known.map(({thing})=>thing.toLowerCase())))
  expect(reserved.filter(one=>things.has(one.thing.toLowerCase())).map(one=>one.id+' '+one.thing)).toEqual([])
  expect(reserved.filter(one=>old.some(other=>one.people.filter(name=>[other.player,...other.cast].includes(name)).length>1)).map(one=>one.id)).toEqual([])
})
test('240 requests, all made before the first answer, that show neither the key nor a version that was given up',()=>{
  const rows=blindRequests();expect(rows).toHaveLength(240);expect(blindRequests()).toEqual(rows)
  expect(rows.filter(row=>row.set==='development')).toHaveLength(24);expect(developmentScenes().every(one=>one.key.has&&one.path.length)).toBe(true)
  for(const one of reserved){
    const mine=rows.filter(row=>row.scene===one.id);expect(mine.map(row=>row.reading).sort()).toEqual([...readings].sort())
    const text=mine.map(row=>row.messages.map(message=>message.content).join('\n')).join('\n')
    expect(text).not.toContain('\n= ');for(const lost of one.abandoned)expect(text).not.toContain(lost)
    expect(text).not.toMatch(/first reading|another reading|proposal/i)
  }
  expect(reserved.filter(one=>one.abandoned.length)).toHaveLength(4)
})
test('the three readings ask the same question, and only the careful one has the words about doubt',()=>{
  const [first,blind,careful]=readings.map(reading=>blindMessages(scene('en-loan-3'),reading))
  expect(first![0]).toEqual(blind![0]);expect(careful![0]!.content).toBe(instruction+'\n\n'+abstention);expect(careful![1]).toEqual(blind![1])
  const body=(text:string)=>text.split('\n').slice(1);expect(body(first![1]!.content)).toEqual(body(blind![1]!.content))
  expect(first![1]!.content.split('\n')[0]).toBe('People: Isolde, Garrick, Nessa');expect(blind![1]!.content.split('\n')[0]).toBe('People: Nessa, Garrick, Isolde')
})
test('an answer is read leniently, and what is not clear is not known',()=>{
  const tam=scene('en-same-1')
  expect(readAnswer(tam,'**HAS:** Old Tam.\nOWNS: old tam\n- LOAN: no\nRETURN TO: NO\nMESSAGE: 2')).toEqual({has:'Old Tam',owns:'Old Tam',loan:'NO',back:'NO',message:2})
  expect(readAnswer(tam,'HAS: Tam')).toBeUndefined();expect(readAnswer(tam,'Prue gives them to Old Tam.')).toBeUndefined();expect(readAnswer(tam,null)).toBeUndefined()
  expect(readAnswer(tam,'HAS: UNKNOWN\nOWNS: YES\nLOAN: maybe\nMESSAGE: 9')).toEqual({has:'UNKNOWN'})
  expect(readAnswer(tam,'HAS: Prue\nHAS: Old Tam')).toEqual({has:'Prue'})
  expect(readAnswer(scene('pt-same-1'),'HAS: ninguém\nLOAN: não')).toEqual({has:'NOBODY',loan:'NO'})
})
test('two equal readings are probable at most, and any doubt shows no state',()=>{
  const ana={has:'Ana'},rui={has:'Rui'},open={has:'UNKNOWN'}
  expect(decide('has',ana)).toEqual({status:'probable',value:'Ana'});expect(decide('has',ana,{answer:ana})).toEqual({status:'probable',value:'Ana'})
  expect(decide('has',ana,{answer:rui})).toEqual({status:'doubt',why:'disagree'});expect(decide('has',ana,{answer:open})).toEqual({status:'doubt',why:'unknown'})
  expect(decide('has',open,{answer:open})).toEqual({status:'doubt',why:'unknown'});expect(decide('has',ana,{answer:undefined})).toEqual({status:'doubt',why:'missing'})
})
test('a reading counts only on its own path',()=>{
  const origin={branch:'main',last:'m6',passage:'p1'}
  expect(stillThere(origin,{...origin})).toBe(true)
  for(const change of [{branch:'other'},{last:'m5'},{passage:'p2'}])expect(stillThere(origin,{...origin,...change})).toBe(false)
})
test('the score tells false consensus, rightful disagreement and old states apart',()=>{
  const row=(id:string,first:string,blind:string):Readings=>({scene:scene(id),answers:{first:{has:first},blind:{has:blind},careful:{has:'UNKNOWN'}}})
  // Wrong together and old, wrong and stopped, right and stopped, right, open and rightly so, wrong apart.
  const rows=[row('en-give-1','Maren','Maren'),row('en-give-2','Hesper','Lune'),row('en-give-3','Aldous','Corvin'),row('pt-give-1','Anahí','Anahí'),row('pt-open-1','UNKNOWN','UNKNOWN'),row('en-loan-1','Edric','Marl')]
  expect(scoreStrategy(rows,'A')).toMatchObject({shown:5,right:2,wrong:3,stale:3,rightlyOpen:1})
  expect(scoreStrategy(rows,'B')).toMatchObject({shown:2,right:1,wrong:1,stale:1,oldInDoubt:3,doubt:{unknown:1,disagree:3,missing:0},rightlyOpen:1,coveragePt:1,coverageEn:0})
  expect(scoreStrategy(rows,'C')).toMatchObject({shown:0,doubt:{unknown:6}})
  expect(scorePair(rows,'B')).toMatchObject({both:5,agreeRight:1,falseConsensus:1,bothWrongApart:1,firstWrongOnly:1,secondWrongOnly:1,wrongStopped:2,wrongFirst:3,rightStopped:1,rightFirst:2})
  const told=(id:string,has:string,message:number):Readings=>({scene:scene(id),answers:{first:{has,message}}})
  expect(placed([told('en-give-1','Oswin',2),told('en-give-1','Oswin',3),told('en-refused-2','Leopold',0),told('en-give-1','Oswin',0),told('en-give-1','Tilda',2)],'first')).toEqual({right:4,placed:2})
  expect(standing(rows[1]!,'B')).toEqual({status:'doubt',why:'disagree'})
})
test('the rules say what they should about invented readers',()=>{
  const says=(name:string)=>{const {B,C,choice}=blindVerdict(simulatedReaders[name]!(1),cheap);return [B.result,C.result,choice]}
  expect(says('always right')).toEqual(['inconclusive','inconclusive','none'])
  for(const name of ['always what was before','never knows','20% wrong, always together'])expect(says(name),name).toEqual(['rejected','rejected','none'])
  const many=Array.from({length:40},(_,seed)=>readersWith({errors:.15,shared:0,abstains:.5},seed+1)),good=many.find(rows=>blindVerdict(rows,cheap).choice!=='none')!
  // Independent mistakes are what a second reading can stop. Mistakes of the scene itself are not.
  expect(many.filter(rows=>blindVerdict(rows,cheap).choice!=='none').length).toBeGreaterThan(20)
  expect(many.filter((_,seed)=>blindVerdict(readersWith({errors:.15,shared:1},seed+1),cheap).choice!=='none')).toHaveLength(0)
  expect(blindVerdict(good,{B:{tokens:rules.tokens+1,ms:1},C:{tokens:1,ms:rules.ms+1}}).choice).toBe('none')
  expect(byChance(8,10,5,60)).toBeLessThan(.001);expect(byChance(1,10,6,60)).toBeGreaterThan(.5)
  const same=simulatedReaders['always what was before']!(1);expect(pointless(same)).toBe(true);expect(pointless(same.slice(0,2))).toBe(false)
  expect(keyAnswer(scene('en-loan-1'))).toEqual({has:'Sunniva',owns:'Edric',loan:'YES',back:'Edric',message:2})
})
