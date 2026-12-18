import {expect,test} from 'vitest'
import {emptyLorebooks,fallback,type Json,type LorebookState} from '@tavern/core'
import {planLore,type AuthorizedScan,type LoreSelection} from './src/index.ts'
import {contains} from './src/activation.ts'

const id=(n:number)=>'00000000-0000-4000-8000-'+String(n).padStart(12,'0')
type Value=Record<string,Json>
function add(state:LorebookState,n:number,values:Value[],card:Record<string,Json>={}){
  const book=id(n),revision=id(100+n)
  state.lorebooks[book]={id:book,revision,archived:false,epoch:0}
  state.lorebookRevisions[revision]={book,id:revision,prior:null,number:1,created:0,dialect:'sillytavern-1.19.1',
    details:{},card,unmapped:{},source:{kind:'native',diagnostics:[]},
    entries:values.map((value,index)=>({id:id(n*10000+index),value:{
      uid:index,keys:['dock'],content:'lit',shared:{},card:{},unmapped:{},unmappedExtensions:{},settings:{},...value
    }}))}
  return {book,revision}
}
function plan(values:Value[],scan:Partial<AuthorizedScan>={},selection:Partial<LoreSelection>={},card?:Record<string,Json>){
  const state=emptyLorebooks(),pins=[add(state,1,values,card)]
  return planLore(state,{pins,budget:1000,...selection},{ancestry:['dock'],...scan})
}
const reasons=(...args:Parameters<typeof plan>)=>plan(...args).trace.map(d=>d.reason)
const recursion={recursion:{enabled:true,maxSteps:3}}
const entry=(n:number)=>id(10000+n)

test('regex keys follow the reference /pattern/flags form and ignore the literal case setting',()=>{
  expect(reasons([{keys:['/\\bdocks?\\b/i']},{keys:['/^DOCK$/']},{keys:['/do.k/'],settings:{caseSensitive:true}},
    {keys:['/dock/'],secondaryKeys:['/^x/','/k$/'],settings:{selectiveLogic:0}}],{ancestry:['the DOCK','dock']}))
    .toEqual(['included','no-match','included','included'])
  // V3 use_regex: every key is a raw pattern, case-insensitive unless the entry is case sensitive.
  expect(reasons([{useRegex:true,keys:['d[o0]ck']},{useRegex:true,keys:['D[o0]CK'],settings:{caseSensitive:true}}],
    {ancestry:['d0ck']})).toEqual(['included','no-match'])
})

test('secondary logic AND ANY, NOT ALL, NOT ANY and AND ALL with regex and literal keys',()=>{
  const value=(logic:number)=>({secondaryKeys:['/bl(ue|ack)/','lamp'],settings:{selectiveLogic:logic}})
  const table=[['dock',[false,true,true,false]],['dock black',[true,true,false,false]],['dock blue lamp',[true,false,false,true]]] as const
  for(const [line,expected] of table)
    expect(reasons([0,1,2,3].map(value),{ancestry:[line]})).toEqual(expected.map(ok=>ok?'included':'selective-mismatch'))
})

test('recursion activates through admitted content, respects per-entry flags and stops on cycles',()=>{
  const chain:Value[]=[
    {keys:['dock'],content:'the ferry waits',order:50},
    {keys:['ferry'],content:'its captain is old',order:40},
    {keys:['captain'],content:'the dock is near',order:30},
    {keys:['dock'],content:'never twice',order:20,settings:{excludeRecursion:true}}]
  expect(reasons(chain)).toEqual(['included','no-match','no-match','included'])
  const deep=plan(chain,{},recursion)
  expect(deep.trace.map(d=>[d.reason,d.match,d.step])).toEqual([['included','keyword',0],['included','recursion',1],
    ['included','recursion',2],['included','keyword',0]])
  expect(deep.blocks.map(block=>block.content)).toEqual(['the ferry waits','never twice','its captain is old','the dock is near'])
  expect(plan(chain,{},{recursion:{enabled:true,maxSteps:1}}).trace.map(d=>d.reason)).toEqual(['included','included','no-match','included'])
  const prevented=[{...chain[0]!,settings:{preventRecursion:true}},chain[1]!]
  expect(reasons(prevented,{},recursion)).toEqual(['included','no-match'])
  expect(reasons(chain.slice(0,2),{},recursion,{recursive_scanning:false})).toEqual(['included','no-match'])
  // Only recursive steps may activate a delayed entry, even when its key is already in the chat. Nothing feeds the
  // first level, so the scan moves straight to level 2, which opens both levels in the same step (reference order).
  const delayed=[{content:'x',settings:{delayUntilRecursion:true}},{keys:['zzz'],content:'y',settings:{delayUntilRecursion:2}}]
  expect(reasons(delayed)).toEqual(['recursion-delayed','recursion-delayed'])
  expect(plan(delayed,{ancestry:['dock zzz']},recursion).trace.map(d=>[d.reason,d.step])).toEqual([['included',1],['included',1]])
  expect(()=>plan(chain,{},{recursion:{enabled:true,maxSteps:11}})).toThrow('lore-plan-limit')
})

test('probability and group rolls are deterministic per seed and position',()=>{
  const values=Array.from({length:40},()=>({settings:{useProbability:true,probability:50}}))
  const first=reasons(values,{seed:'s1'})
  expect(first).toEqual(reasons(values,{seed:'s1'}))
  expect(new Set(first)).toEqual(new Set(['included','probability']))
  expect(first).not.toEqual(reasons(values,{seed:'s1',position:3}))
  expect(reasons([{settings:{useProbability:true,probability:0}},{settings:{useProbability:false,probability:0}},
    {settings:{useProbability:true,probability:100}}])).toEqual(['probability','included','included'])
})

test('inclusion groups pick one winner by override, scoring or deterministic weight',()=>{
  const members=(extra:Value[]):Value[]=>extra.map((value,index)=>({order:100-index,...value,settings:{group:'g, other',...(value.settings as object)}}))
  expect(reasons(members([{},{settings:{groupOverride:true}},{settings:{groupOverride:true}}])))
    .toEqual(['group-lost','included','group-lost'])
  expect(reasons(members([{},{secondaryKeys:['blue'],settings:{useGroupScoring:true}}]),{ancestry:['dock blue']}))
    .toEqual(['group-lost','included'])
  const weighted=members([{settings:{groupWeight:0}},{settings:{groupWeight:1}}])
  for(const seed of ['a','b','c','d'])expect(reasons(weighted,{seed})).toEqual(['group-lost','included'])
  const fair=members([{},{},{}])
  const winners=new Set(['a','b','c','d','e','f','g','h'].map(seed=>reasons(fair,{seed}).indexOf('included')))
  expect(winners.size).toBeGreaterThan(1)
  // The group is decided first; only its winner rolls probability, so a failed roll leaves the group empty.
  expect(reasons(members([{settings:{groupOverride:true,useProbability:true,probability:0}},{}])))
    .toEqual(['probability','group-lost'])
  // A winner from an earlier step closes the group for recursive candidates.
  expect(reasons([{content:'ferry',settings:{group:'g'}},{keys:['ferry'],settings:{group:'g'}}],{},recursion))
    .toEqual(['included','group-lost'])
})

test('delay, sticky and cooldown use accepted activations on the selected path',()=>{
  const timed:Value[]=[{settings:{delay:4}},{keys:['absent'],settings:{sticky:3}},{settings:{cooldown:2}},{settings:{sticky:2,cooldown:2}}]
  const at=(position:number,effects:NonNullable<AuthorizedScan['effects']>)=>plan(timed,{position,effects:[...effects,...(position>3?[{at:3,entries:[]}]:[])]})
    .trace.map(d=>[d.reason,d.match])
  const fresh=[{at:1,entries:[1,2,3].map(n=>({entry:entry(n),sticky:false}))}]
  expect(at(2,[])).toEqual([['delayed',null],['no-match',null],['included','keyword'],['included','keyword']])
  // Reference windows are half-open: started at 1, sticky 3 holds positions 2-3; cooldown 2 blocks position 2 only;
  // sticky 2 holds position 2 and its cooldown then blocks positions 3-4.
  expect(at(2,fresh)).toEqual([['delayed',null],['included','sticky'],['cooldown',null],['included','sticky']])
  expect(at(3,fresh)).toEqual([['delayed',null],['included','sticky'],['included','keyword'],['cooldown',null]])
  expect(at(4,fresh)).toEqual([['included','keyword'],['no-match',null],['included','keyword'],['cooldown',null]])
  expect(at(5,fresh)).toEqual([['included','keyword'],['no-match',null],['included','keyword'],['included','keyword']])
  // Sticky 1 holds nothing beyond its own generation; the cooldown starts where the window ends, as the reference's onEnded.
  expect([2,3].map(position=>plan([{settings:{sticky:1,cooldown:1}}],{position,effects:[{at:1,entries:[{entry:entry(0),sticky:false}]},...(position>2?[{at:2,entries:[]}]:[])]})
    .trace[0]!.reason)).toEqual(['cooldown','included'])
  expect(at(6,fresh)).toEqual([['included','keyword'],['no-match',null],['included','keyword'],['included','keyword']])
  // A held activation never restarts the window.
  expect(at(6,[...fresh,{at:4,entries:[{entry:entry(1),sticky:true}]}])[1]).toEqual(['no-match',null])
  expect(()=>at(1,fresh)).toThrow('invalid-lore-input')
})

test('generation triggers, extra scan sources and default scan depth',()=>{
  const values:Value[]=[{settings:{triggers:['continue']}},{settings:{triggers:['normal','swipe']}},
    {keys:['tide'],settings:{matchScenario:true}},{keys:['tide']}]
  expect(reasons(values,{trigger:'swipe',sources:{matchScenario:'a high tide'}}))
    .toEqual(['trigger-mismatch','included','included','no-match'])
  expect(reasons(values)).toEqual(['trigger-mismatch','included','no-match','no-match'])
  expect(reasons([{}],{ancestry:['dock','x','y']},{scanDepth:2})).toEqual(['no-match'])
  expect(reasons([{}],{ancestry:['dock','x','y']},{scanDepth:2},{scan_depth:3})).toEqual(['included'])
  expect(reasons([{settings:{scanDepth:1}}],{ancestry:['dock','x']},{scanDepth:5})).toEqual(['no-match'])
})

test('ignoreBudget bypasses the lore budget only; held entries take budget priority',()=>{
  const cost=fallback.message({role:'system',content:'lit'})
  const values:Value[]=[{order:9},{order:1,settings:{ignoreBudget:true}}]
  const result=plan(values,{},{budget:cost-1})
  expect(result.trace.map(d=>d.reason)).toEqual(['budget-excluded','included'])
  expect(result.used).toBe(cost)
  const held=plan([{order:9},{order:1,keys:['x'],settings:{sticky:5}}],
    {position:2,effects:[{at:1,entries:[{entry:entry(1),sticky:false}]}]},{budget:cost})
  expect(held.trace.map(d=>d.reason)).toEqual(['budget-excluded','included'])
})

test('pathological regex keys on long chats stay bounded',()=>{
  const lines=Array.from({length:6},()=>'a'.repeat(8000)+'!')
  const started=Date.now()
  const result=plan([{keys:['/(a+)+$/','/(a|aa)*b/i','/(.*a){20}z/s']}],{ancestry:lines})
  expect(result.trace[0]?.reason).toBe('no-match')
  expect(Date.now()-started).toBeLessThan(5000)
})

test('recursion levels open in order, only after lower levels stop producing, within the step limit',()=>{
  const values:Value[]=[{content:'ferry',order:50},
    {keys:['ferry'],content:'boat',order:40,settings:{delayUntilRecursion:1}},
    {keys:['dock'],content:'late',order:30,settings:{delayUntilRecursion:2}}]
  // Step 0 admits the ferry, step 1 (level 1) the boat, step 2 finds nothing new, step 3 opens level 2.
  expect(plan(values,{},{recursion:{enabled:true,maxSteps:5}}).trace.map(d=>[d.reason,d.step]))
    .toEqual([['included',0],['included',1],['included',3]])
  expect(plan(values,{},{recursion:{enabled:true,maxSteps:2}}).trace.map(d=>d.reason))
    .toEqual(['included','included','recursion-delayed'])
  // Without recursion delayed entries stay inactive.
  expect(reasons(values)).toEqual(['included','recursion-delayed','recursion-delayed'])
})

test('a held sticky entry is not delayed until recursion',()=>{
  const effects=[{at:1,entries:[{entry:entry(0),sticky:false}]}]
  expect(plan([{keys:['zzz'],settings:{sticky:5,delayUntilRecursion:true}}],{position:2,effects}).trace.map(d=>[d.reason,d.match]))
    .toEqual([['included','sticky']])
})

test('group scoring runs before override and only removes members that opt in',()=>{
  const scored=(value:Value):Value=>({...value,settings:{group:'g',...(value.settings as object)}})
  // The override entry scores lower and opted in, so scoring removes it before override applies.
  expect(reasons([scored({order:10,settings:{groupOverride:true,useGroupScoring:true}}),
    scored({keys:['dock','bay'],order:5,settings:{useGroupScoring:true}})],{ancestry:['dock bay']}))
    .toEqual(['group-lost','included'])
  // A member without scoring stays in the weighted roll even with a lower score.
  const unscored=[scored({settings:{useGroupScoring:false,groupWeight:1000}}),scored({keys:['dock','bay'],settings:{useGroupScoring:true,groupWeight:1}})]
  expect(reasons(unscored,{ancestry:['dock bay'],seed:'x'})).toEqual(['included','group-lost'])
  // Negative logic scores primary keys only (NOT ALL matched 'bay' but scores 1); AND ANY adds matched secondaries.
  const logic=(selectiveLogic:number,secondaryKeys:string[]):Value=>scored({secondaryKeys,settings:{useGroupScoring:true,selectiveLogic}})
  expect(reasons([logic(1,['bay','zzz']),scored({keys:['dock','bay'],settings:{useGroupScoring:true}})],{ancestry:['dock bay']}))
    .toEqual(['group-lost','included'])
  expect(reasons([scored({settings:{useGroupScoring:true}}),logic(0,['bay'])],{ancestry:['dock bay']}))
    .toEqual(['group-lost','included'])
  // Every held sticky member keeps the group.
  const effects=[{at:1,entries:[0,1].map(n=>({entry:entry(n),sticky:false}))}]
  expect(reasons([scored({settings:{sticky:5}}),scored({settings:{sticky:5}}),scored({})],{position:2,effects}))
    .toEqual(['included','included','group-lost'])
})

test('budget-ignoring entries still respect the prompt ceiling',()=>{
  const cost=fallback.message({role:'system',content:'lit'})
  const values:Value[]=[{settings:{ignoreBudget:true}},{settings:{ignoreBudget:true}}]
  expect(reasons(values,{},{budget:0,ceiling:cost})).toEqual(['included','budget-excluded'])
  expect(()=>plan(values,{},{budget:10,ceiling:5})).toThrow('invalid-lore-input')
})

test('literal search matches the naive overlapping scan and stays linear for adversarial keys',()=>{
  const naive=(line:string,key:string,whole:boolean)=>{
    for(let at=line.indexOf(key);at>=0;at=line.indexOf(key,at+1)){
      const end=at+key.length
      if(!whole||(!/[\p{L}\p{M}\p{N}\p{Pc}]$/u.test(line.slice(Math.max(0,at-2),at))&&!/^[\p{L}\p{M}\p{N}\p{Pc}]/u.test(line.slice(end,end+2))))return true
    }
    return false
  }
  let seed=7
  const pick=(text:string)=>{seed=(seed*1103515245+12345)&0x7fffffff;return text[seed%text.length]!}
  for(let i=0;i<4000;i++){
    const line=Array.from({length:seed%40},()=>pick('aab ab.é')).join(''),key=Array.from({length:1+seed%4},()=>pick('aab ')).join('')
    for(const whole of [false,true])expect(contains(line,key,whole)).toBe(naive(line,key,whole))
  }
  // 256-character key over overlapping occurrences: previously quadratic and unmetered, now linear and metered.
  const key='a'.repeat(256),lines=Array.from({length:110},()=>'a'.repeat(8192))
  const started=Date.now()
  expect(()=>plan(Array.from({length:32},()=>({keys:[key],settings:{matchWholeWords:true}})),{ancestry:lines},{},{scan_depth:128}))
    .toThrow('lore-plan-limit')
  expect(reasons([{keys:[key],settings:{matchWholeWords:true}}],{ancestry:lines},{},{scan_depth:128})).toEqual(['no-match'])
  expect(Date.now()-started).toBeLessThan(2000)
})

test('cooldown starts at the first evaluated slot after a gap and survives an empty accepted evaluation',()=>{
  const rule={settings:{sticky:1,cooldown:2}}
  const first={at:1,entries:[{entry:entry(0),sticky:false}]}
  expect(reasons([rule],{position:3,effects:[first]})).toEqual(['cooldown'])
  expect(reasons([rule],{position:4,effects:[first,{at:3,entries:[]}]})).toEqual(['cooldown'])
  expect(reasons([rule],{position:5,effects:[first,{at:3,entries:[]}]})).toEqual(['included'])
})
test('overlapping group index keeps discovery order and never revives an earlier loser',()=>{
  const rules=[{order:40,settings:{group:'first',groupOverride:true}},
    {order:30,settings:{group:'first,second,second',groupOverride:true}},
    {order:20,settings:{group:'second',groupOverride:true}},
    {order:10,settings:{group:'second'}}]
  expect(reasons(rules)).toEqual(['included','group-lost','included','group-lost'])
})


test('an unscannable slot consumes depth but does not match empty or historical keys',()=>{
  expect(reasons([{keys:['/^$/']},{keys:['dock'],settings:{scanDepth:1}}],{ancestry:['dock',null]}))
    .toEqual(['no-match','no-match'])
  expect(reasons([{keys:['/^$/']}],{ancestry:['']})).toEqual(['included'])
})

test('verified OMP prose keeps chronology, sticky/cooldown and recursion with omitted slots',()=>{
  const rules=[
    {keys:['dock'],content:'ferry',settings:{scanDepth:2}},
    {keys:['ferry'],content:'The route opens.'},
    {keys:['unmatched'],settings:{sticky:3}},
    {keys:['dock'],settings:{cooldown:2}},
    {keys:['/^$/']}
  ]
  const verified={verifiedOmpProse:'A'.repeat(9000)+' dock'}
  const effect={at:1,entries:[{entry:entry(2),sticky:false},{entry:entry(3),sticky:false}]}
  const inspect=(ancestry:AuthorizedScan['ancestry'],position:number,effects:NonNullable<AuthorizedScan['effects']>)=>
    plan(rules,{ancestry,position,effects},recursion).trace.map(x=>[x.reason,x.match])
  expect(inspect([verified,null],2,[effect])).toEqual([
    ['included','keyword'],['included','recursion'],['included','sticky'],['cooldown',null],['no-match',null]
  ])
  expect(inspect([verified,null,null],3,[effect,{at:2,entries:[]}])).toEqual([
    ['no-match',null],['no-match',null],['included','sticky'],['included','keyword'],['no-match',null]
  ])
  expect(inspect([verified,null,null,null],4,[effect,{at:2,entries:[]},{at:3,entries:[]}])[2]).toEqual(['no-match',null])
  expect(()=>plan(rules,{ancestry:['A'.repeat(8193)]})).toThrow('lore-plan-limit')
  expect(()=>plan(rules,{ancestry:[{verifiedOmpProse:'A'.repeat(16385)}]})).toThrow('lore-plan-limit')
})
