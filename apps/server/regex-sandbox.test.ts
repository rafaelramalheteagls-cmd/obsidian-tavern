import {expect,test} from 'vitest'
import {projectPresetRegex} from '@tavern/compatibility'
import {literalPreset} from '../../test/fixtures/compilation.ts'
import {runDisplay} from './src/regex-service.ts'
import {transform} from './src/regex-transform.ts'
import type {RegexSandbox} from './src/platform.ts'

const rule={id:'safe',scriptName:'x',disabled:false,markdownOnly:true,promptOnly:false,
  findRegex:'/a/gu',replaceString:'b',trimStrings:[],substituteRegex:0,placement:[2]}
const {definitions}=projectPresetRegex({...literalPreset(),source:{extensions:{regex_scripts:[rule]}}})
const job={input:'banana',definitions,profile:'synthetic-display-v2',depth:0,operation:'display',placement:2} as const

// Shaped like the Android worker: it receives the JSON batch and runs the shared pure transform.
const inline:RegexSandbox={async run(payload){return {text:JSON.stringify(transform(JSON.parse(payload)))}}}

test('an injected sandbox runs the shared transform and the host still validates its reply',async()=>{
  expect(await runDisplay(job,inline)).toMatchObject({status:'ok',text:'bbnbnb',trace:[{reason:'applied',matches:3}]})
  const lying:RegexSandbox={async run(){return {text:JSON.stringify({text:'injected',outcomes:[{reason:'applied',matches:99999}]})}}}
  expect(await runDisplay(job,lying)).toMatchObject({status:'internal-failure',text:'banana'})
  // The host rechecks the reply size before parsing, even when the adapter ignores maxReplyBytes.
  let limit=0
  const oversized:RegexSandbox={async run(payload,options){
    limit=options.maxReplyBytes
    const reply=JSON.parse((await inline.run(payload,options) as {text:string}).text)
    return {text:JSON.stringify(reply)+' '.repeat(options.maxReplyBytes)}
  }}
  expect(await runDisplay(job,oversized)).toMatchObject({status:'internal-failure',text:'banana'})
  const wide:RegexSandbox={async run(_payload,options){
    // Fewer UTF-16 units than the limit, more UTF-8 bytes.
    return {text:JSON.stringify({text:'é'.repeat(Math.ceil(options.maxReplyBytes/2)),outcomes:[{reason:'applied',matches:3}]})}
  }}
  expect(await runDisplay(job,wide)).toMatchObject({status:'internal-failure',text:'banana'})
  expect(limit).toBeGreaterThan(0)
  const malformed:RegexSandbox={async run(){return {} as {text:string}}}
  expect(await runDisplay(job,malformed)).toMatchObject({status:'internal-failure',text:'banana'})
  const broken:RegexSandbox={run(){throw Error('synthetic')}}
  expect(await runDisplay(job,broken)).toMatchObject({status:'internal-failure',text:'banana'})
  for(const failure of ['timeout','cancelled','internal-failure'] as const)
    expect(await runDisplay(job,{async run(){return failure}})).toMatchObject({status:failure,text:'banana'})
})

test('the sandbox receives the deadline, reply limit and signal',async()=>{
  let seen:Parameters<RegexSandbox['run']>[1]|undefined
  const signal=new AbortController().signal
  const started=performance.now()
  await runDisplay({...job,signal},{async run(payload,options){seen=options;return inline.run(payload,options)}})
  expect(seen!.signal).toBe(signal)
  expect(seen!.deadline).toBeGreaterThan(started)
  expect(seen!.maxReplyBytes).toBeGreaterThan(0)
})
