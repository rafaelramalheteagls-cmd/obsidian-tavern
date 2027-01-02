import {expect,test} from 'vitest'
import {fallback,type RangeSummary,type StoryFact} from '@tavern/core'
import {orchestrate,type ContextSources} from './src/index.ts'
import type {AutomaticMemoryInput} from './src/manual-memory.ts'

const history=Array.from({length:8},(_,index)=>({id:'m'+index,role:index%2?'assistant' as const:'user' as const,text:'Message '+index+'.'}))
const facts=Array.from({length:12},(_,index):StoryFact=>({id:'f'+index,kind:'object',title:'thing '+index,text:'Thing number '+index+' lies on the shelf behind the door.',knows:'*',source:'m1'}))
const sources:ContextSources<StoryFact>={history,facts,automaticMemory:[{id:'s1',version:2,kind:'summary',story:'s',sources:['m0','m1','m2','m3'],audience:'*',text:'They met.',origin:'model',created:1} satisfies RangeSummary]}
/** `limit` is the whole room. A plan is only what it was built from. */
const choose=(limit:number,eligible=(_:AutomaticMemoryInput|undefined)=>true)=>orchestrate(sources,{limit,estimator:fallback,leading:false,eligible,
  search:{rank:rows=>[...rows],find:()=>[]},build:memory=>memory,
  space:memory=>({cut:0,history:40,input:60+(memory?.reason==='included'?[memory.message,memory.facts].reduce((sum,row)=>sum+(row?fallback.message(row):0),0):0)})})

test('the origin names exactly the facts whose text goes out',()=>{
  for(const limit of [2000,2500,3000,9000]){
    const {plan,origin}=choose(limit),text=plan?.reason==='included'?plan.facts?.content??'':''
    expect(origin.facts.map(row=>row.id)).toEqual(facts.filter(row=>text.includes(row.text)).map(row=>row.id))
    expect(origin.summaries).toEqual([{id:'s1',sources:['m0','m1','m2','m3']}])
  }
  // Both cases were there: some do not fit, and all do.
  expect(choose(2000).origin.facts.length).toBeLessThan(facts.length)
  expect(choose(9000).origin.facts).toHaveLength(facts.length)
})
test('memory that is left out to save the reply has no origin',()=>{
  const {plan,origin}=choose(9000,memory=>memory?.reason!=='included')
  expect(plan).toEqual({reason:'budget'})
  expect(origin).toEqual({summaries:[],facts:[],passages:[]})
})
test('beside messages that have to stay, the newest summaries that fit go out instead of none',()=>{
  const text=(name:string)=>name+' '+'walked along the harbor wall. '.repeat(30),names=['Ana','Bia','Caio']
  const rows=names.map((name,index)=>({id:name,version:2,kind:'summary',story:'s',sources:['m'+index*2,'m'+(index*2+1)],audience:'*',text:text(name),origin:'model',created:index} satisfies RangeSummary))
  const cost=(memory:AutomaticMemoryInput|undefined)=>memory?.reason==='included'?fallback.message(memory.message):0
  const plan=(kept:number)=>orchestrate({...sources,facts:[],automaticMemory:rows},{limit:9000,estimator:fallback,leading:false,search:{rank:items=>[...items],find:()=>[]},
    build:memory=>memory,eligible:memory=>kept+cost(memory)<=9000,space:memory=>({cut:0,history:kept,input:kept+cost(memory)})})
  const one=fallback.message({role:'system',content:text('Ana')})
  expect(plan(1000).origin.summaries.map(row=>row.id)).toEqual(names)
  expect(plan(9000-one*2-150).origin.summaries.map(row=>row.id)).toEqual(['Bia','Caio'])
  expect(plan(9000-20).plan).toEqual({reason:'budget'})
})
