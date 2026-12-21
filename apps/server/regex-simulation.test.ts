import {expect,test,vi} from 'vitest'
import {MemoryRepository} from '@tavern/database'
import {EngineManager} from './src/engine.ts'
import {engineFixture} from '../../test/fixtures/engine-reference.ts'
import {nodeRegexSandbox} from './src/regex-sandbox.ts'

const create={name:'Light',pattern:'lamp',replacement:'star',flags:'gu',enabled:true,min:null,max:3,placement:[2],edit:false}
const sample={consent:true,input:'lamp lamp',selection:'all',depth:0,placement:2,operation:'display'}
function setup(rows=[{create},{create:{...create,pattern:'star',replacement:'<b>$0</b>'}}]){
  const repo=new MemoryRepository(),engine=new EngineManager(repo,Date.now,nodeRegexSandbox)
  const original=engine.create({name:'Port'})
  const {base}=engine.saveRegex({base:original.base,remove:[],rows})
  const controller=new AbortController()
  const run=(extra:object={})=>engine.simulateRegex({...sample,base,...extra},controller.signal)
  return {repo,engine,base,original,controller,run,id:engine.inspectRegex(base).rules[0]!.id}
}

test('uses the Studio overlay, exact single identity and saved order without state or activation changes',async()=>{
  const {repo,engine,base,run,id}=setup()
  const writes=[vi.spyOn(repo,'write'),vi.spyOn(repo,'writePresets')]
  const before=repo.readPresets()
  const preview=()=>engine.preview({base,order:'default',strategy:'native',mode:'normal',group:false})
  const plan=preview()
  expect(await run({selection:{id}})).toEqual({status:'ok',text:'star star',trace:[{index:0,reason:'applied',matches:2}]})
  expect(await run()).toEqual({status:'ok',text:'<b>star</b> <b>star</b>',trace:[
    {index:0,reason:'applied',matches:2},{index:1,reason:'applied',matches:2}]})
  for(const [extra,reason] of [[{depth:4},'depth'],[{operation:'edit'},'edit'],[{placement:1},'other-placement']] as const)
    expect((await run(extra)).trace.map(d=>d.reason)).toEqual([reason,reason])
  expect(preview()).toEqual(plan)
  expect(repo.readPresets()).toEqual(before)
  for(const write of writes)expect(write).not.toHaveBeenCalled()
})

test('requires strict consent, exact current ownership and a bounded synthetic request',async()=>{
  const {run,base,original,id}=setup()
  for(const extra of [{consent:false},{consent:undefined},{selection:{id:'missing'}},{selection:[id,id]},
    {selection:{id,pattern:'x'}},{base:original.base},{base:{...base,preset:'other'}},{base:{...base,revision:'other'}},
    {operation:'prompt'},{placement:3},{depth:-1},{input:''},{input:'x'.repeat(16385)},
    {definitions:[]},{profile:'synthetic-display-v2'},{path:'fixture'},{deadlineMs:100},{draft:{}}])
    await expect(run(extra)).rejects.toThrow()
})

test('rejects stale completion, supports cancellation and rolls the whole batch back on a limit',async()=>{
  const {engine,base,run,controller,id}=setup()
  const pending=run()
  controller.abort()
  expect(await pending).toMatchObject({status:'cancelled',text:sample.input})
  const other=setup()
  const late=other.run()
  other.engine.saveRegex({base:other.base,rows:other.engine.inspectRegex(other.base).rules.map(({id})=>({id})),remove:[]})
  await expect(late).rejects.toThrow('stale')
  const next=engine.saveRegex({base,remove:[engine.inspectRegex(base).rules[1]!.id],
    rows:[{id},{create:{...create,pattern:'star',replacement:'x'.repeat(11000)}}]})
  const input='lamp '.repeat(15)
  const result=await engine.simulateRegex({...sample,base:next.base,input},new AbortController().signal)
  expect(result).toEqual({status:'budget-exceeded',text:input,trace:[0,1].map(index=>({index,matches:0,reason:'budget-exceeded'}))})
})

test('preserves imported trim literals and absent fields, excludes unsupported scopes and rejects opaque batches',async()=>{
  const engine=new EngineManager(new MemoryRepository(),Date.now,nodeRegexSandbox)
  const fixture=JSON.parse(engineFixture.toString())
  const row={id:'a',scriptName:'Lamp',findRegex:'/(lamp)/g',replaceString:'$1',trimStrings:['am'],
    placement:[2],disabled:false,promptOnly:false,markdownOnly:true,substituteRegex:0}
  const load=(rows:unknown[])=>{
    fixture.extensions.regex_scripts=rows
    const {ticket}=engine.stage('fixture',Buffer.from(JSON.stringify(fixture)))
    const {base}=engine.confirm('fixture',{ticket,name:'Fixture'})
    return (selection:unknown='all')=>engine.simulateRegex({...sample,base,selection},new AbortController().signal)
  }
  const run=load([row,{...row,id:'b',trimStrings:undefined},{...row,id:'c',promptOnly:true},
    {...row,id:'d',disabled:undefined},{...row,id:'e',disabled:true},{...row,id:'f',replaceString:'{{user}}'}])
  const result=await run()
  expect(result.text).toBe('lp lp')
  expect(result.trace.map(d=>d.reason)).toEqual(['applied','unsupported-trim','dual-scope','unknown-intent','disabled','unsupported-replacement'])
  const ambiguous=load([row,{id:'a'}])
  await expect(ambiguous()).rejects.toThrow('invalid-request')
  await expect(ambiguous({id:'a'})).rejects.toThrow('invalid-request')
  await expect(load([{...row,future:{api_key:'synthetic'}}])()).rejects.toThrow('invalid-request')
})
