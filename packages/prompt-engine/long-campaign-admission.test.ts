import {expect,test} from 'vitest'
import {fallback,type Message,type Mode,type TokenEstimator} from '@tavern/core'
import {allocateBudget,historyBudgetUnits,strictBudget,type BudgetUnit} from './src/budget.ts'

const msg=(role:Message['role'],content='x'):Message=>({role,content})
const normalLimits={contextLimit:40_000,output:128,margin:128}
const config=(protect=1,consecutive:'allow'|'block'|'merge'='allow')=>({...strictBudget,longCampaign:true as const,
  policy:{kind:'history-priority' as const,priorities:[],protect},projection:{...strictBudget.projection,consecutive}})
const history=(n:number)=>Array.from({length:n},(_,i)=>[msg('user','u'+i),msg('assistant','a'+i)]).flat()
const locked:BudgetUnit={id:'prefix',category:'history',locked:true}
const lore:BudgetUnit={id:'lore',category:'lorebook',optional:'lorebook'}

for(const requested of [2047,2048,2049])test('wire boundary '+requested+' with ample tokens',()=>{
  const rows=history(Math.floor((requested-1)/2))
  if(requested%2===0)rows.unshift(msg('assistant','Opening'))
  rows.push(msg('user','current'))
  expect(rows).toHaveLength(requested)
  const result=allocateBudget(rows,historyBudgetUnits(rows,[],true),fallback,normalLimits,'normal',config())
  expect(result.ledger.removed.map(row=>row.id)).toEqual(requested===2049?['history/0','history/1']:[])
  expect(result.messages).toEqual(rows.slice(requested===2049?2:0))
  expect(result.diagnostics).toEqual([])
})

test('joint count and token pressure continues past the first limit; 50 recent pairs and the prefix survive',()=>{
  const rows=history(1030), units=historyBudgetUnits(rows,[],true)
  const protectedPrefix=msg('assistant','PREFIX'), world=msg('system','LORE')
  const keep=[world,...rows.slice(-100),protectedPrefix]
  const limits={...normalLimits,inputCeiling:fallback.input(keep)}
  const run=(cap:number)=>allocateBudget([world,...rows,protectedPrefix],[lore,...units,locked],fallback,
    {...limits,inputCeiling:cap},'continue',config(50))
  const exact=run(limits.inputCeiling)
  expect(exact.messages).toEqual(keep)
  expect(exact.ledger.removed).toHaveLength(1960)
  expect(exact.ledger.input).toBe(limits.inputCeiling)
  expect(run(limits.inputCeiling-1).ledger.assessment?.blocker).toBe('input-ceiling-overflow')
})

test('distinguishes individual length and blocked count without removing any protected messages',()=>{
  const rows=Array.from({length:2049},()=>msg('assistant'))
  let result=allocateBudget(rows,historyBudgetUnits(rows,[],true),fallback,normalLimits,'normal',config())
  expect(result.diagnostics).toEqual(['message-count-limit'])
  expect(result.ledger.removed).toEqual([])
  rows[100]=msg('assistant','x'.repeat(32001))
  result=allocateBudget(rows,historyBudgetUnits(rows,[],true),fallback,normalLimits,'normal',config())
  expect(result.diagnostics).toEqual(['message-count-limit','message-length-limit'])
  expect(result.ledger.removed).toEqual([])
})

test('counts projected messages rather than raw entries, and rechecks merged length',()=>{
  const rows=Array.from({length:2049},()=>msg('assistant','abcdefghijklmnopqrst'))
  const units=historyBudgetUnits(rows,[],true)
  const result=allocateBudget(rows,units,fallback,normalLimits,'normal',config(1,'merge'))
  expect(result.messages).toHaveLength(1)
  expect(result.diagnostics).toEqual(['message-length-limit'])
  expect(result.ledger.removed).toEqual([])
})

const opaque:TokenEstimator={...fallback,id:'opaque',additive:false,input:rows=>fallback.input(rows)+(rows.length%5)*23+
  rows.reduce((cost,m,i)=>cost+(i%3===0?m.content.length%19:0),0)}
const additive:TokenEstimator={...fallback,id:'role-dependent',message:m=>fallback.message(m)+(String(m.role)==='developer'?9:4),
  input:rows=>7+rows.reduce((sum,m)=>sum+additive.message(m),0)}
const modes:Mode[]=['normal','continue','regenerate','alternative','impersonate']
let seed=4823
const random=(n:number)=>(seed=(Math.imul(seed,1664525)+1013904223)>>>0)%n

// Slow oracle: take the first eligible prefix of removed groups. Rebuild the full
// projection at each group boundary, with no pruning inside that projection.
for(const policy of ['allow','block','merge'] as const)for(const counter of [additive,opaque])
test('matches a linear full-projection oracle: '+policy+' / '+counter.id,()=>{
  for(let iteration=0;iteration<45;iteration++){
    const rows=[msg('assistant','Opening')],units:BudgetUnit[]=[{id:'opening',category:'history'}]
    const protect=1+random(3)
    const count=5+random(22)
    const insert=(role:Message['role'],unit:BudgetUnit,content:string)=>{rows.push(msg(role,content));units.push(unit)}
    for(let i=0;i<count;i++){
      const group='pair-'+i
      insert('user',{id:group+'-u',category:'history',optional:'history',group},'U'.repeat(1+random(410)))
      if(random(3)===0)insert(['system','assistant','user'][random(3)] as Message['role'],
        {id:'injection-'+i,category:'lorebook',optional:'lorebook',locked:random(4)===0},'inject Ã°Å¸Ëœâ‚¬ '.repeat(1+random(6)))
      insert('assistant',{id:group+'-a',category:'history',optional:'history',group},'A'.repeat(1+random(620)))
      if(random(5)===0)insert('assistant',{id:'orphan-'+i,category:'history'},'orphan')
    }
    insert('assistant',locked,'Prefix')
    const active=config(protect,policy)
    active.projection={...active.projection,normalization:'system-as-developer',roles:['developer','user','assistant']}
    const mode=modes[iteration%modes.length]!
    const limits={...normalLimits,inputCeiling:110+random(3300)}
    const removed=new Set<string>()
    let exact
    for(let i=0;;i++){
      const filtered=rows.filter((_,j)=>!removed.has(units[j]!.group??''))
      const metadata=units.filter(unit=>!removed.has(unit.group??'')).map(({optional:_optional,...unit})=>unit)
      exact=allocateBudget(filtered,metadata,counter,limits,mode,{...strictBudget,projection:active.projection})
      if((exact.ledger.input<=limits.inputCeiling&&exact.messages.length<=2048)||i===count-protect)break
      removed.add('pair-'+i)
    }
    const actual=allocateBudget(rows,units,counter,limits,mode,active)
    expect(actual.messages).toEqual(exact.messages)
    expect(actual.roles).toEqual(exact.roles)
    expect(actual.diagnostics).toEqual(exact.diagnostics)
    expect(actual.ledger.input).toBe(exact.ledger.input)
    expect(actual.ledger.costs).toEqual(exact.ledger.costs)
    expect(actual.ledger.removed.map(row=>[row.group,row.cost])).toEqual(units.flatMap((unit,i)=>removed.has(unit.group??'')?
      [[unit.group,counter.message(rows[i]!)]]:[]))
  }
})
