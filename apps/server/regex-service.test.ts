import {expect,test} from 'vitest'
import {projectPresetRegex} from '@tavern/compatibility'
import type {Json} from '@tavern/core'
import {literalPreset} from '../../test/fixtures/compilation.ts'
import {reviewOmpPreset} from '../../test/fixtures/omp-reference.ts'
import {inspectVisual,limits} from './src/regex-profile.ts'
import {runDisplay} from './src/regex-service.ts'

type Patch=Record<string,Json>
const base={scriptName:'Synthetic',findRegex:'/a/gu',replaceString:'b',disabled:false,
  markdownOnly:true,promptOnly:false,placement:[2],trimStrings:[],substituteRegex:0,runOnEdit:true}
function request(input:string,...patches:Patch[]){
  const regex_scripts=patches.map((patch,i)=>({id:'s'+i,...base,...patch}))
  const {definitions,diagnostics}=projectPresetRegex({...literalPreset(),source:{extensions:{regex_scripts}}})
  expect(diagnostics.filter(d=>d.code==='invalid-fields')).toEqual([])
  expect(definitions).toHaveLength(patches.length)
  return {profile:'synthetic-display-v1',definitions,input,placement:2,operation:'display',depth:0} as const
}

test('applies in source order, first then global, with literal dollars and optional captures',async()=>{
  const job=request('aa', {findRegex:'/a/u',replaceString:'A'},{
    findRegex:'/(a)(z)?/giu',replaceString:'$$[$1$2]'}, {findRegex:'/z/gu'})
  const saved=structuredClone(job)
  const result=await runDisplay(job)
  expect(result).toEqual({status:'ok',text:'$[A]$[a]',trace:job.definitions.map((d,i)=>({
    identity:d.identity,index:i,reason:i===2?'no-match':'applied',matches:[1,2,0][i]}))})
  expect(job).toEqual(saved)
  expect((await runDisplay({...job,definitions:[...job.definitions].reverse()})).status).toBe('invalid-request')
  expect((await runDisplay({...job,profile:'import' as never})).status).toBe('invalid-request')
})

test('advances Unicode empty matches including the terminal position and supports m and s',async()=>{
  expect(await runDisplay(request('🌱a',{findRegex:'/(?:)/gu',replaceString:'!'})))
    .toMatchObject({status:'ok',text:'!🌱!a!',trace:[{matches:3}]})
  expect((await runDisplay(request('a\nb',{findRegex:'/^a.b/msu',replaceString:''}))).text).toBe('')
  expect((await runDisplay(request('',{findRegex:'/^/u'}))).text).toBe('b')
})

test('requires explicit visual intent, exact placement, inclusive depths and edit opt-in',async()=>{
  const job=request('a',{disabled:true},{promptOnly:true,markdownOnly:false},{promptOnly:true},{markdownOnly:false},
    {placement:[2,5]},{placement:[1]},{minDepth:2},{maxDepth:0},{runOnEdit:false},{minDepth:-1},
    {substituteRegex:1},{trimStrings:['a']},{},{minDepth:1,maxDepth:1,placement:[1,2]})
  const unknown=job.definitions[12]!
  delete unknown.source.disabled
  unknown.enabledIntent=undefined
  const result=await runDisplay({...job,depth:1,operation:'edit'})
  expect(result.text).toBe('b')
  expect(result.trace.map(d=>d.reason)).toEqual(['disabled','prompt-only','dual-scope','unsupported-scope',
    'unsupported-placement','other-placement','depth','depth','edit','unsupported-scope',
    'unsupported-substitution','unsupported-trim','unknown-intent','applied'])
  expect((await runDisplay({...request('a',{placement:[1],runOnEdit:false}),placement:1})).text).toBe('b')
})

test('excludes invalid grammar, unsupported flags, macros and ambiguous dollar substitutions',async()=>{
  const result=await runDisplay(request('a',...['/a/g','/a/uu','/a/uy','/a/uv','a','/(/u','/(?=a)/u','/a{2}/u',
    '/(a)\\1/u','/(?<x>a)/u'].map(findRegex=>({findRegex})),
    ...['$&','$0','$1','$10','$<x>','$$$','{{user}}',"$'"].map(replaceString=>({replaceString})),{}))
  expect(result.text).toBe('b')
  expect(result.trace.map(d=>d.reason)).toEqual([...Array(5).fill('unsupported-flags'),
    ...Array(5).fill('unsupported-syntax'),...Array(8).fill('unsupported-replacement'),'applied'])
})

test('accounts for unchanged spans, expansion and cumulative output before committing',async()=>{
  const text='a'+'x'.repeat(limits.input-1)
  expect(await runDisplay(request(text,{}))).toMatchObject({status:'ok',text:'b'+text.slice(1)})
  for(const job of [
    request(text+'x',{}),request(text,{replaceString:'bb'}),
    request(text,{}, {findRegex:'/(.+)/u',replaceString:'$1$1'}),
    request(text,...Array(5).fill({findRegex:'/./u'})),
    request('a',{findRegex:'/'+'x'.repeat(limits.pattern+1)+'/u'}),
    request('a',{replaceString:'x'.repeat(limits.replacement+1)})
  ]){
    const result=await runDisplay(job)
    expect(result.status).toBe('budget-exceeded')
    expect(result.text===job.input).toBe(true)
    expect(result.trace.every(d=>d.matches===0&&d.reason==='budget-exceeded')).toBe(true)
  }
  expect((await runDisplay(request(text,...Array(4).fill({findRegex:'/./u'})))).status).toBe('ok')
  const exact=request('x'.repeat(512),{findRegex:'/'+'x'.repeat(512)+'/u',replaceString:'x'.repeat(2048)})
  expect((await runDisplay(exact)).text.length).toBe(2048)
})

test('bounds scripts and matches across the batch',async()=>{
  const text='a'.repeat(512)
  const job=request(text,{}, {findRegex:'/b/gu'},...Array(30).fill({disabled:true}))
  expect((await runDisplay(job)).status).toBe('ok')
  expect((await runDisplay({...job,input:text+'a'}))).toMatchObject({status:'budget-exceeded',text:text+'a'})
  expect((await runDisplay(request('a',...Array(33).fill({})))).status).toBe('budget-exceeded')
})

const stalled=()=>request('a'.repeat(64)+'!',{findRegex:'/!/u',replaceString:'?'},{findRegex:'/^(a+)+$/u'})
test('interrupts pathological matching repeatedly and releases capacity only after disposal',async()=>{
  for(let i=0;i<2;i++){
    const job=stalled()
    expect(await runDisplay({...job,deadlineMs:350})).toEqual({status:'timeout',text:job.input,
      trace:job.definitions.map(({identity,index})=>({identity,index,matches:0,reason:'timeout'}))})
    expect((await runDisplay(request('a',{}))).text).toBe('b')
  }
})

test('cancels before, during and after, bounds FIFO waits and snapshots queued jobs',async()=>{
  const job=request('a',{})
  expect((await runDisplay({...job,signal:AbortSignal.abort()})).status).toBe('cancelled')
  const active=new AbortController(),queued=new AbortController()
  const blocked=runDisplay({...stalled(),signal:active.signal})
  const waiting=runDisplay({...job,signal:queued.signal})
  const timeout=runDisplay({...job,deadlineMs:25})
  const saved=runDisplay(job)
  job.definitions[0]!.source.replaceString='changed'
  expect((await runDisplay(job)).status).toBe('queue-full')
  queued.abort()
  expect((await waiting).status).toBe('cancelled')
  expect((await timeout).status).toBe('timeout')
  await new Promise(resolve=>setTimeout(resolve,120))
  active.abort()
  expect(await blocked).toMatchObject({status:'cancelled',text:stalled().input})
  expect((await saved).text).toBe('b')
  const after=new AbortController()
  const result=await runDisplay({...job,signal:after.signal})
  after.abort()
  expect(result).toMatchObject({status:'ok',text:'changed'})
})

test('passes inert text through without interpreting external actions or tracing payloads',async()=>{
  const value='<script>throw Error("fixture")</script> https://example.invalid /command'
  const result=await runDisplay(request('synthetic-private',{findRegex:'/.+/u',replaceString:value}))
  expect(result.text).toBe(value)
  expect(result.trace).toEqual([{index:0,identity:[literalPreset().preset,'s0'],reason:'applied',matches:1}])
})

test.skipIf(!process.env.TAVERN_ENGINE_REFERENCE)('audits pinned metadata without compiling or executing reference patterns',()=>{
  const {preset,actual}=reviewOmpPreset()
  expect(actual).toBe(true)
  const {definitions}=projectPresetRegex(preset)
  const counts:Record<string,number>={}
  for(const definition of definitions){
    const result=inspectVisual(definition,{depth:0,placement:2,operation:'display'})
    const key=typeof result==='string'?result:'candidate'
    counts[key]=(counts[key]??0)+1
  }
  expect(counts).toEqual({'unsupported-syntax':18,'budget-exceeded':44,candidate:1,'unsupported-flags':57,disabled:5})
})
