import {expect,test} from 'vitest'
import {emptyLorebooks,fallback,type Json,type LorebookState} from '@tavern/core'
import {activate,crossing,planLore,simulateLore,type SimulationLine} from './src/index.ts'

const id=(n:number)=>'00000000-0000-4000-8000-'+String(n).padStart(12,'0')
type Value=Record<string,Json>
function add(state:LorebookState,n:number,values:Value[]){
  const book=id(n),revision=id(100+n)
  state.lorebooks[book]={id:book,revision,archived:false,epoch:0}
  state.lorebookRevisions[revision]={book,id:revision,prior:null,number:1,created:0,dialect:'sillytavern-1.19.1',
    details:{},card:{},unmapped:{},source:{kind:'native',diagnostics:[]},
    entries:values.map((value,index)=>({id:id(n*10000+index),value:{
      uid:index,keys:['dock'],content:'lit',shared:{},card:{},unmapped:{},unmappedExtensions:{},settings:{},...value
    }}))}
  return {book,revision}
}
function run(values:Value[],ancestry=['dock'],budget=1000){
  const state=emptyLorebooks(),pins=[add(state,1,values)]
  return planLore(state,{pins,budget},{ancestry})
}
const reasons=(values:Value[],lines?:string[])=>run(values,lines).trace.map(d=>d.reason)

test('legacy fixture keeps its original text and message charge',()=>{
  expect(activate(['LANTERN'])).toEqual([{...crossing,text:'A blue lantern marks the ferry crossing after dusk.',
    reason:'included'}])
  expect(activate(['lantern'],undefined,4)[0]?.reason).toBe('lore-budget')
})

test('disabled precedes constant, constant bypasses keys, primary is literal OR',()=>{
  expect(reasons([{enabled:false,shared:{constant:true}},{shared:{constant:true},keys:[]},{keys:[]},
    {keys:['','  ']},{keys:['a','DOCK']},{keys:['d.ck']},{shared:{selective:false},secondaryKeys:['absent']}]))
    .toEqual(['disabled','included','no-match','no-match','included','no-match','included'])
})
test.each([
  [0,[false,true,true]],[1,[true,true,false]],[2,[true,false,false]],[3,[false,false,true]]
] as const)('selective %i across zero, one and two hits',(logic,expected)=>{
  const value={shared:{selective:true},secondaryKeys:['blue','lamp'],settings:{selectiveLogic:logic}}
  for(const [i,line] of ['dock','dock blue','dock blue lamp'].entries()){
    const decision=run([value],[line]).trace[0]!
    expect(decision.reason).toBe(expected[i]?'included':'selective-mismatch')
    expect(decision.evidence.secondaryMatches).toBe(i)
  }
  expect(reasons([value,{...value,secondaryKeys:[]}],['blue lamp'])).toEqual(['no-match','no-match'])
})
test('empty selective list is inactive and default logic requires any hit',()=>{
  const shared={selective:true}
  expect(reasons([{shared,secondaryKeys:[]},{shared,secondaryKeys:['red']}])).toEqual(['included','selective-mismatch'])
})
test('canonical Unicode, punctuation, combining marks, astral letters and later occurrences',()=>{
  const word={keys:['CAFÉ'],settings:{matchWholeWords:true}}
  for(const line of ['caféine','𐐀café','café_','café2','café\u0307','海café'])expect(reasons([word],[line])).toEqual(['no-match'])
  expect(reasons([word,{...word,card:{case_sensitive:true}},{...word,card:{case_sensitive:true},settings:{caseSensitive:false}}],
    ['caféine (cafe\u0301)!'])).toEqual(['included','no-match','included'])
})
test('depth counts current last, preserves zero, null inherits, no cross-message hits',()=>{
  const state=emptyLorebooks(),pin=add(state,1,[{settings:{scanDepth:0}},{settings:{scanDepth:1}},
    {settings:{scanDepth:null,caseSensitive:null,matchWholeWords:null}},{keys:['dock\nnow']}])
  state.lorebookRevisions[pin.revision]!.card={scan_depth:2}
  expect(planLore(state,{pins:[pin],budget:50},{ancestry:['DOCK'],current:'now'}).trace.map(d=>d.reason))
    .toEqual(['no-match','no-match','included','no-match'])
  expect(reasons([{}],['dock',...Array<string>(6).fill('x')])).toEqual(['no-match'])
})
test('exact archived revisions, duplicate source UIDs, order then pin then stable ID, no mutation',()=>{
  const state=emptyLorebooks(),a=add(state,1,[{order:0},{order:0}]),b=add(state,2,[{order:0},{order:1}])
  state.lorebookRevisions[a.revision]!.entries.reverse()
  state.lorebooks[a.book]={id:a.book,revision:id(500),epoch:1,archived:true}
  const before=structuredClone(state),selection={pins:[b,a],budget:100}
  const plan=simulateLore(state,selection,[],'dock')
  expect(plan.blocks.map(block=>block.entry)).toEqual([20001,20000,10000,10001].map(id))
  expect(plan).toEqual(planLore(state,selection,{ancestry:[],current:'dock'}))
  expect(state).toEqual(before)
  for(const pins of [[a,a],[{...a,revision:b.revision}],[{...a,revision:id(500)}],[{...a,book:'__proto__'}]])
    expect(()=>simulateLore(state,{pins,budget:1},[])).toThrow('invalid-lore-input')
})
test('synthetic fixture only scans authorized selected lines, trace contains no text',()=>{
  const state=emptyLorebooks(),pin=add(state,1,[{keys:['secret'],content:'private block'},{keys:['public']}])
  const fixture:SimulationLine[]=(['sibling','discarded','private','reasoning','candidate'] as const).map(kind=>({kind,text:'secret'}))
  fixture.push({kind:'selected',text:'public'})
  const result=simulateLore(state,{pins:[pin],budget:100},fixture)
  expect(result.trace.map(d=>d.reason)).toEqual(['no-match','included'])
  expect(JSON.stringify(result.trace)).not.toMatch(/secret|private block|public|lit"/)
})
test('inert bytes and bounded placement proposals, no script, URL or macro execution, regex only in the linear matcher',()=>{
  const content='<script>throw 1</script>{{user}} https://offline.invalid/\r\n'
  const result=run([{content,position:'at-depth',role:'assistant',settings:{depth:0}},
    {cardPosition:'after_char'},{position:'examples-start'},{position:'at-depth',settings:{depth:129}},
    {useRegex:true},{keys:['/(a+)+$/i']},{position:'before-character',cardPosition:'after_char'},{position:'authors-note-start'},{position:'outlet'}])
  expect(result.blocks.map(b=>b.placement)).toEqual([{position:'at-depth',role:'assistant',depth:0},
    {position:'after-character',role:'system',depth:null},{position:'examples-start',role:'system',depth:null},
    {position:'before-character',role:'system',depth:null},{position:'authors-note-start',role:'system',depth:null}])
  expect(result.blocks[0]?.content).toBe(content)
  expect(result.trace.slice(2).map(d=>[d.reason,d.unsupported])).toEqual([['included',null],['unsupported','placement'],
    ['included',null],['no-match',null],['unsupported','placement'],['included',null],['unsupported','placement']])
  expect(run([{keys:['/(a)\\1/']},{keys:['dock'],secondaryKeys:['/(?=x)/']}]).trace.map(d=>[d.reason,d.unsupported,d.blocking]))
    .toEqual([['unsupported','regex',['keys']],['unsupported','regex',['secondaryKeys']]])
})
test('supported advanced rules no longer block; unknown settings and metadata fail closed even for constants',()=>{
  const rules:Value[]=[{probability:0},{group:'a'},{sticky:1},{delay:1},{cooldown:2},{ignoreBudget:true},
    {preventRecursion:true},{matchScenario:true},{triggers:['quiet']},{selectiveLogic:5},{newRule:false}]
  const entries:Value[]=[...rules.map(settings=>({settings,shared:{constant:true}})),{unmapped:{position:42}},
    {unmappedExtensions:{script:'x'}},{card:{priority:0}},{futureRule:1}]
  expect(reasons(entries)).toEqual([...Array<string>(8).fill('included'),'trigger-mismatch',
    ...Array<string>(6).fill('unsupported')])
  expect(run(entries).trace.slice(9).map(d=>d.blocking)).toEqual([['settings/selectiveLogic'],['settings/newRule'],
    ['unmapped/position'],['unmappedExtensions/script'],['card/priority'],['futureRule']])
  expect(reasons([{settings:{probability:100,useProbability:true,triggers:[],sticky:null,group:'',ignoreBudget:false,
    delayUntilRecursion:0,displayIndex:9},shared:{comment:'display only'}}])).toEqual(['included'])
})
test('message overhead, exact fit, oversized skip, stable tie, zero and injected estimator',()=>{
  const cost=fallback.message({role:'system',content:'lit'})
  expect(cost).toBe(5)
  const result=run([{content:'longer'},{},{}],['dock'],cost)
  expect(result.trace.map(d=>d.reason)).toEqual(['budget-excluded','included','budget-excluded'])
  expect(result.used).toBe(cost)
  expect(run([{}],['dock'],0).blocks).toEqual([])
  const state=emptyLorebooks(),pins=[add(state,1,[{}])]
  expect(simulateLore(state,{pins,budget:8},[],'dock',{...fallback,message:()=>9}).trace[0]?.reason).toBe('budget-excluded')
})
test('invalid fields, costs, identities and budgets fail separately from decisions',()=>{
  const invalid:Value[]=[{enabled:null},{content:7},{keys:[false]},{shared:{constant:1}},
    {settings:{scanDepth:-1}},{settings:{caseSensitive:'yes'}},{order:null}]
  for(const value of invalid)expect(()=>run([value])).toThrow('invalid-lore-input')
  for(const budget of [-1,0.5,Infinity])expect(()=>run([],[],budget)).toThrow('invalid-lore-input')
  const state=emptyLorebooks(),pin=add(state,1,[{},{}])
  const plan=()=>simulateLore(state,{pins:[pin],budget:1},[])
  expect(()=>simulateLore(state,{pins:[pin],budget:1},[],undefined,{...fallback,message:()=>NaN})).toThrow('invalid-lore-input')
  const entries=state.lorebookRevisions[pin.revision]!.entries
  entries[0]!.id=entries[1]!.id
  expect(plan).toThrow('invalid-lore-input')
  entries[0]!.id='bad'
  expect(plan).toThrow('invalid-lore-input')
})
test('bounds pins, entries, messages, key length, total keys, bytes and scan work',()=>{
  const many=(n:number,value:Value)=>Array<Value>(n).fill(value)
  const aggregate=(n:number,values:Value[])=>{
    const state=emptyLorebooks(),pins=Array.from({length:n},(_,i)=>add(state,i+1,values))
    return ()=>simulateLore(state,{pins,budget:0},[])
  }
  const keys=Array<string>(128).fill('x')
  for(const attempt of [aggregate(33,[]),aggregate(2,many(513,{})),aggregate(2,many(17,{keys})),
    aggregate(5,[{content:'x'.repeat(220000)}]),()=>run([{keys:['x'.repeat(257)]}]),
    ()=>run([{}],Array<string>(129).fill('')),()=>run([{}],['x'.repeat(8193)]),
    ()=>run(many(6,{keys}),Array<string>(6).fill('x'.repeat(8192)))])
    expect(attempt).toThrow('lore-plan-limit')
})

test('book-level unknowns fail closed, empty extensions and scan depth zero are explicit',()=>{
  const state=emptyLorebooks(),pin=add(state,1,[{secondaryKeys:['blue']},{shared:{constant:true}}])
  const revision=state.lorebookRevisions[pin.revision]!
  const decisions=()=>simulateLore(state,{pins:[pin],budget:50},[],'dock').trace.map(d=>d.reason)
  revision.unmapped={extensions:{}}
  expect(decisions()).toEqual(['selective-mismatch','included'])
  revision.card={scan_depth:0,recursive_scanning:false}
  expect(decisions()).toEqual(['no-match','included'])
  revision.card={recursive_scanning:true}
  expect(decisions()).toEqual(['selective-mismatch','included'])
  // A zero book budget is a cap, not an unsupported rule: matching still runs, admission does not.
  revision.card={token_budget:0}
  expect(decisions()).toEqual(['selective-mismatch','budget-excluded'])
  revision.card={}
  revision.unmapped={extensions:{futureRule:true}}
  expect(decisions()).toEqual(['unsupported','unsupported'])
  expect(revision.unmapped).toEqual({extensions:{futureRule:true}})
})

test('rejects malformed fixture labels, invalid advanced types and over-limit depth without fallback',()=>{
  expect(()=>simulateLore(emptyLorebooks(),{pins:[],budget:0},
    [{kind:'other',text:'secret'}] as unknown as SimulationLine[])).toThrow('invalid-lore-input')
  expect(()=>run([{settings:{sticky:false}}])).toThrow('invalid-lore-input')
  expect(()=>run([{settings:{scanDepth:129}}])).toThrow('lore-plan-limit')
  expect(()=>run([{keys:Array<string>(129).fill('')}])).toThrow('lore-plan-limit')
})
test('book token_budget caps that book only and keeps the global budget',()=>{
  const state=emptyLorebooks(),a=add(state,1,[{order:3},{order:2}]),b=add(state,2,[{order:1}])
  const cost=fallback.message({role:'system',content:'lit'})
  state.lorebookRevisions[a.revision]!.card={token_budget:cost}
  const plan=planLore(state,{pins:[a,b],budget:10*cost},{ancestry:['dock']})
  expect(plan.trace.map(d=>[d.book,d.reason])).toEqual([[a.book,'included'],[a.book,'budget-excluded'],[b.book,'included']])
  expect(plan.used).toBe(2*cost)
  state.lorebookRevisions[a.revision]!.card={token_budget:0}
  expect(planLore(state,{pins:[a],budget:10*cost},{ancestry:['dock']}).trace.map(d=>[d.reason,d.unsupported]))
    .toEqual([['budget-excluded',null],['budget-excluded',null]])
})
