import {beforeAll,expect,test} from 'vitest'
import {projectPresetRegex} from '@tavern/compatibility'
import {messageTextLimit} from '@tavern/contracts'
import type {Json} from '@tavern/core'
import {literalPreset} from '../../test/fixtures/compilation.ts'
import {reviewOmpPreset} from '../../test/fixtures/omp-reference.ts'
import {inspectVisual,limits} from './src/regex-profile.ts'
import {runDisplay,warmRegexWorker} from './src/regex-service.ts'
import {nodeRegexSandbox} from './src/regex-sandbox.ts'

// Real worker processes: start one outside the display deadline so a cold runner
// cannot turn the first display into a timeout fallback.
beforeAll(async()=>{expect(await warmRegexWorker(30_000,nodeRegexSandbox)).toBe(true)},60_000)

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
  const result=await runDisplay(job,nodeRegexSandbox)
  expect(result).toEqual({status:'ok',text:'$[A]$[a]',trace:job.definitions.map((d,i)=>({
    identity:d.identity,index:i,reason:i===2?'no-match':'applied',matches:[1,2,0][i]}))})
  expect(job).toEqual(saved)
  expect((await runDisplay({...job,definitions:[...job.definitions].reverse()},nodeRegexSandbox)).status).toBe('invalid-request')
  expect((await runDisplay({...job,profile:'import' as never},nodeRegexSandbox)).status).toBe('invalid-request')
})

test('advances Unicode empty matches including the terminal position and supports m and s',async()=>{
  expect(await runDisplay(request('🌱a',{findRegex:'/(?:)/gu',replaceString:'!'}),nodeRegexSandbox))
    .toMatchObject({status:'ok',text:'!🌱!a!',trace:[{matches:3}]})
  expect((await runDisplay(request('a\nb',{findRegex:'/^a.b/msu',replaceString:''}),nodeRegexSandbox)).text).toBe('')
  expect((await runDisplay(request('',{findRegex:'/^/u'}),nodeRegexSandbox)).text).toBe('b')
})

test('requires explicit visual intent, exact placement, inclusive depths and edit opt-in',async()=>{
  const job=request('a',{disabled:true},{promptOnly:true,markdownOnly:false},{promptOnly:true},{markdownOnly:false},
    {placement:[2,5]},{placement:[1]},{minDepth:2},{maxDepth:0},{runOnEdit:false},{minDepth:-1},
    {substituteRegex:1},{trimStrings:['a']},{},{minDepth:1,maxDepth:1,placement:[1,2]})
  const unknown=job.definitions[12]!
  delete unknown.source.disabled
  unknown.enabledIntent=undefined
  const result=await runDisplay({...job,depth:1,operation:'edit'},nodeRegexSandbox)
  expect(result.text).toBe('b')
  expect(result.trace.map(d=>d.reason)).toEqual(['disabled','prompt-only','dual-scope','unsupported-scope',
    'unsupported-placement','other-placement','depth','depth','edit','unsupported-scope',
    'unsupported-substitution','unsupported-trim','unknown-intent','applied'])
  expect((await runDisplay({...request('a',{placement:[1],runOnEdit:false}),placement:1},nodeRegexSandbox)).text).toBe('b')
})

test('excludes invalid grammar, unsupported flags, macros and ambiguous dollar substitutions',async()=>{
  const result=await runDisplay(request('a',...['/a/g','/a/uu','/a/uy','/a/uv','a','/(/u','/(?=a)/u','/a{2}/u',
    '/(a)\\1/u','/(?<x>a)/u'].map(findRegex=>({findRegex})),
    ...['$&','$0','$1','$10','$<x>','$$$','{{user}}',"$'"].map(replaceString=>({replaceString})),{}),nodeRegexSandbox)
  expect(result.text).toBe('b')
  expect(result.trace.map(d=>d.reason)).toEqual([...Array(5).fill('unsupported-flags'),
    ...Array(5).fill('unsupported-syntax'),...Array(8).fill('unsupported-replacement'),'applied'])
})

test('accounts for unchanged spans, expansion and cumulative output before committing',async()=>{
  const text='a'+'x'.repeat(limits.input-1)
  expect(await runDisplay(request(text,{}),nodeRegexSandbox)).toMatchObject({status:'ok',text:'b'+text.slice(1)})
  for(const job of [
    request(text+'x',{}),request(text,{replaceString:'bb'}),
    request(text,{}, {findRegex:'/(.+)/u',replaceString:'$1$1'}),
    request(text,...Array(5).fill({findRegex:'/./u'})),
    request('a',{findRegex:'/'+'x'.repeat(limits.pattern+1)+'/u'}),
    request('a',{replaceString:'x'.repeat(limits.replacement+1)})
  ]){
    const result=await runDisplay(job,nodeRegexSandbox)
    expect(result.status).toBe('budget-exceeded')
    expect(result.text===job.input).toBe(true)
    expect(result.trace.every(d=>d.matches===0&&d.reason==='budget-exceeded')).toBe(true)
  }
  expect((await runDisplay(request(text,...Array(4).fill({findRegex:'/./u'})),nodeRegexSandbox)).status).toBe('ok')
  const exact=request('x'.repeat(512),{findRegex:'/'+'x'.repeat(512)+'/u',replaceString:'x'.repeat(2048)})
  expect((await runDisplay(exact,nodeRegexSandbox)).text.length).toBe(2048)
})

test('bounds scripts and matches across the batch',async()=>{
  const text='a'.repeat(512)
  const job=request(text,{}, {findRegex:'/b/gu'},...Array(30).fill({disabled:true}))
  expect((await runDisplay(job,nodeRegexSandbox)).status).toBe('ok')
  expect((await runDisplay({...job,input:text+'a'},nodeRegexSandbox))).toMatchObject({status:'budget-exceeded',text:text+'a'})
  expect((await runDisplay(request('a',...Array(33).fill({})),nodeRegexSandbox)).status).toBe('budget-exceeded')
})

const stalled=()=>request('a'.repeat(64)+'!',{findRegex:'/!/u',replaceString:'?'},{findRegex:'/^(a+)+$/u'})
test('interrupts pathological matching repeatedly and releases capacity only after disposal',async()=>{
  for(let i=0;i<2;i++){
    const job=stalled()
    expect(await runDisplay({...job,deadlineMs:350},nodeRegexSandbox)).toEqual({status:'timeout',text:job.input,
      trace:job.definitions.map(({identity,index})=>({identity,index,matches:0,reason:'timeout'}))})
    expect((await runDisplay(request('a',{}),nodeRegexSandbox)).text).toBe('b')
  }
})

test('cancels before, during and after, bounds FIFO waits and snapshots queued jobs',async()=>{
  const job=request('a',{})
  expect((await runDisplay({...job,signal:AbortSignal.abort()},nodeRegexSandbox)).status).toBe('cancelled')
  const active=new AbortController(),queued=new AbortController()
  const blocked=runDisplay({...stalled(),signal:active.signal},nodeRegexSandbox)
  const waiting=runDisplay({...job,signal:queued.signal},nodeRegexSandbox)
  const timeout=runDisplay({...job,deadlineMs:25},nodeRegexSandbox)
  const saved=runDisplay(job,nodeRegexSandbox)
  job.definitions[0]!.source.replaceString='changed'
  expect((await runDisplay(job,nodeRegexSandbox)).status).toBe('queue-full')
  queued.abort()
  expect((await waiting).status).toBe('cancelled')
  expect((await timeout).status).toBe('timeout')
  await new Promise(resolve=>setTimeout(resolve,120))
  active.abort()
  expect(await blocked).toMatchObject({status:'cancelled',text:stalled().input})
  expect((await saved).text).toBe('b')
  const after=new AbortController()
  const result=await runDisplay({...job,signal:after.signal},nodeRegexSandbox)
  after.abort()
  expect(result).toMatchObject({status:'ok',text:'changed'})
})

test('passes inert text through without interpreting external actions or tracing payloads',async()=>{
  const value='<script>throw Error("fixture")</script> https://example.invalid /command'
  const result=await runDisplay(request('synthetic-private',{findRegex:'/.+/u',replaceString:value}),nodeRegexSandbox)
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

function expandedRequest(input:string,...patches:Patch[]){
  return {...request(input,...patches),profile:'synthetic-display-v2'} as const
}

test('expanded profile uses native bare, flagless, first/global and UTF-16 matching',async()=>{
  for(const [findRegex,input,expected] of [
    ['a','aa','ba'],['/a/','aa','ba'],['/a/gi','Aa','bb'],['/^a.b/ms','x\na\nb','x\nb'],
    ['/(?:)/gu','🌙','b🌙b'],['/(?:)/g','🌙','b\ud83cb\udf19b'],['/./g','🌙','bb'],['/./gu','🌙','b']
  ] as const){
    expect(await runDisplay(expandedRequest(input,{findRegex}),nodeRegexSandbox)).toMatchObject({status:'ok',text:expected})
  }
})

test('expanded profile handles lookaround, counted groups, references and ordered literal trims',async()=>{
  const job=expandedRequest('>aa-aa:22!',{
    findRegex:'/(?<=>)(?<word>a{2})-\\k<word>:(\\d)\\2(?=!)/g',
    replaceString:'$<word>.$2.$0.{{MaTcH}}.$$'
  })
  expect(await runDisplay(job,nodeRegexSandbox)).toMatchObject({status:'ok',text:'>aa.2.aa-aa:22.aa-aa:22.$!'})
  const trimmed=expandedRequest('abcabc',{findRegex:'/(abcabc)(x)?/',trimStrings:['b','ac'],
    replaceString:'abc$1:$2:{{match}}'})
  expect((await runDisplay(trimmed,nodeRegexSandbox)).text).toBe('abc::')
  expect((await runDisplay(expandedRequest('abc',{findRegex:'/(?<!x)(?:a)(?!d)/',replaceString:'X'}),nodeRegexSandbox)).text).toBe('Xbc')
  expect((await runDisplay(expandedRequest('0123456789',{findRegex:'/(0)(1)(2)(3)(4)(5)(6)(7)(8)(9)/',replaceString:'$10$01'}),nodeRegexSandbox)).text).toBe('90')
})

test('keeps ambiguous flags, macro behavior and unbound capture references excluded',async()=>{
  const job=expandedRequest('a',{findRegex:'/a/y'},{findRegex:'/a/gg'},{findRegex:'/(/'},
    {replaceString:'$<missing>'},{replaceString:'$2'},{replaceString:'{{user}}'},{trimStrings:['{{char}}']},
    {substituteRegex:2},{disabled:true},{promptOnly:true},{minDepth:-1})
  const result=await runDisplay(job,nodeRegexSandbox)
  expect(result.text).toBe('b')
  expect(result.trace.map(d=>d.reason)).toEqual(['unsupported-flags','unsupported-flags','unsupported-syntax',
    'unsupported-replacement','unsupported-replacement','unsupported-replacement','unsupported-trim',
    'unsupported-substitution','disabled','applied','no-match'])
})

test('rules for the message itself run first at any depth, then the ones that show it, in the displayed text',async()=>{
  const job=expandedRequest('a',{findRegex:'c',replaceString:'d'},{findRegex:'b',replaceString:'c',promptOnly:true},
    {findRegex:'a',replaceString:'b',markdownOnly:false,minDepth:9},{findRegex:'a',replaceString:'x',markdownOnly:false,promptOnly:true},
    {findRegex:'c',replaceString:'e',placement:[1,2,3,5]})
  const result=await runDisplay(job,nodeRegexSandbox)
  expect(result.trace.map(item=>[item.index,item.reason])).toEqual([[0,'no-match'],[1,'applied'],[2,'applied'],[3,'prompt-only'],[4,'applied']])
  expect(result.text).toBe('e')
})

test('processes a deterministic 120-rule chain and bounds aggregate intermediate output',async()=>{
  const chain=expandedRequest('v0',...Array.from({length:120},(_,i)=>({findRegex:'^v'+i+'$',replaceString:'v'+(i+1)})))
  const result=await runDisplay(chain,nodeRegexSandbox)
  expect(result.text).toBe('v120')
  expect(result.trace.every(d=>d.matches===1)).toBe(true)
  expect(await runDisplay(chain,nodeRegexSandbox)).toEqual(result)
  const text='a'.repeat(16384)
  const identity={findRegex:'^a',replaceString:'a'}
  const grow={findRegex:'/(.+)/',replaceString:'$1'.repeat(8)}
  const exact=await runDisplay(expandedRequest(text,grow,...Array(63).fill(identity)),nodeRegexSandbox)
  expect(exact.status).toBe('ok')
  expect(exact.text.length).toBe(131072)
  expect(await runDisplay(expandedRequest(text,grow,...Array(64).fill(identity)),nodeRegexSandbox)).toMatchObject({status:'budget-exceeded',text})
  const miss={findRegex:'^z'}
  expect((await runDisplay(expandedRequest(text,grow,...Array(95).fill(miss)),nodeRegexSandbox)).status).toBe('ok')
  expect(await runDisplay(expandedRequest(text,grow,...Array(96).fill(miss)),nodeRegexSandbox)).toMatchObject({status:'budget-exceeded',text})
})

test('expanded exact pattern, replacement, request, scan and batch budgets fail closed',async()=>{
  const text='a'.repeat(16384),pattern='x'.repeat(4608),replacement='z'.repeat(11264)
  const maxBatch=Array(128).fill({findRegex:'x'.repeat(512),replaceString:'z'.repeat(2048)})
  const exact=await runDisplay(expandedRequest(text,...maxBatch),nodeRegexSandbox)
  expect(exact.status).toBe('ok')
  expect(exact.trace.filter(d=>d.reason==='no-match')).toHaveLength(128)
  expect((await runDisplay(expandedRequest(pattern,{findRegex:pattern,replaceString:replacement}),nodeRegexSandbox)).text).toBe(replacement)
  for(const patches of [
    [...maxBatch,{}],[...maxBatch.slice(1),{findRegex:'y'.repeat(513)}],
    [...maxBatch.slice(1),{replaceString:'z'.repeat(2049)}],
    [{findRegex:pattern+'x'}],[{replaceString:replacement+'z'}],
    Array(24).fill({replaceString:'\0'.repeat(10922)}),
    [{findRegex:'/(.+)/',replaceString:'$1'.repeat(8)+'x'}],
    [{findRegex:'/(.+)/',trimStrings:Array(8).fill('z'),replaceString:'$1'.repeat(9),placement:[2]}],
    [{findRegex:'('.repeat(97)}]
  ]){
    expect(await runDisplay(expandedRequest(text,...patches),nodeRegexSandbox)).toMatchObject({status:'budget-exceeded',text})
  }
})

test('expanded catastrophic matching rolls back earlier results and frees the child slot',async()=>{
  const job=expandedRequest('a'.repeat(64)+'!',{findRegex:'!',replaceString:'?'},{findRegex:'/^(a+)+$/'})
  expect(await runDisplay({...job,deadlineMs:400},nodeRegexSandbox)).toMatchObject({status:'timeout',text:job.input})
  expect(await runDisplay(expandedRequest('a',{}),nodeRegexSandbox)).toMatchObject({status:'ok',text:'b'})
})

test('a reply as long as a chat message can be is displayed, and nothing longer',async()=>{
  const text='a'+'x'.repeat(messageTextLimit-1)
  expect(await runDisplay(expandedRequest(text,{findRegex:'^a',replaceString:'b'}),nodeRegexSandbox)).toMatchObject({status:'ok',text:'b'+text.slice(1)})
  expect((await runDisplay(expandedRequest(text+'x',{findRegex:'^a'}),nodeRegexSandbox)).status).toBe('budget-exceeded')
})
