import {EventEmitter} from 'node:events'
import type {SpawnOptions} from 'node:child_process'
import {expect,test,vi} from 'vitest'
import {projectPresetRegex} from '@tavern/compatibility'
import {literalPreset} from '../../test/fixtures/compilation.ts'
import {runDisplay,warmRegexWorker} from './src/regex-service.ts'
import {nodeRegexSandbox} from './src/regex-sandbox.ts'

const control=vi.hoisted(()=>({fail:false,real:false,crash:false,children:[] as (EventEmitter & {
  options:SpawnOptions;kill:()=>boolean;stdout:EventEmitter;data:Buffer;file:string;args:string[]
})[]}))
vi.mock('node:child_process',async importOriginal=>{
  const actual=await importOriginal<typeof import('node:child_process')>()
  const {EventEmitter}=await import('node:events')
  return {...actual,spawn(file:string,args:string[],options:SpawnOptions){
    if(control.fail)throw Error('synthetic private startup detail')
    if(control.real){
      const proc=actual.spawn(file,args,options)
      if(control.crash)proc.once('spawn',()=>proc.kill('SIGKILL'))
      return proc
    }
    const proc=Object.assign(new EventEmitter(),{file,args,options,pid:1,exitCode:null,signalCode:null,
      kill:vi.fn(()=>true),stdout:new EventEmitter(),data:Buffer.alloc(0),
      stdin:Object.assign(new EventEmitter(),{end(data:Buffer){proc.data=Buffer.from(data)}})})
    control.children.push(proc)
    return proc
  }}
})
const rule={id:'safe',scriptName:'not forwarded',disabled:false,markdownOnly:true,promptOnly:false,
  findRegex:'/a/u',replaceString:'b',trimStrings:[],substituteRegex:0,placement:[2],other:'omitted'}
const {definitions}=projectPresetRegex({...literalPreset(),source:{extensions:{regex_scripts:[rule]}}})
const job={input:'a',definitions,profile:'synthetic-display-v1',depth:0,operation:'display',placement:2} as const
const success={text:'b',outcomes:[{reason:'applied',matches:1}]}
const current=()=>control.children.at(-1)!
const send=(value:unknown)=>current().stdout.emit('data',Buffer.from(JSON.stringify(value)))

test('sanitizes startup and asynchronous failures and sends only bounded execution data',async()=>{
  control.fail=true
  const result=await runDisplay(job,nodeRegexSandbox)
  control.fail=false
  expect(result).toEqual({status:'internal-failure',text:'a',trace:[
    {identity:[literalPreset().preset,'safe'],index:0,reason:'internal-failure',matches:0}]})
  const pending=runDisplay(job,nodeRegexSandbox)
  const child=current()
  expect(child.file).toBe(process.execPath)
  expect(child.options.env).toEqual({})
  expect(child.options.shell).toBe(false)
  expect(child.options.stdio).toEqual(['pipe','pipe','ignore'])
  expect(child.args).toContain('--permission')
  expect(child.args.at(-1)).toMatch(/regex-child\.ts$/)
  expect(JSON.parse(child.data.toString())).toEqual({input:'a',rules:[{pattern:'a',flags:'u',parts:['b']}]})
  child.emit('error',Error('synthetic private detail'))
  child.emit('close',1)
  expect(await pending).toEqual(result)
  const malformed=runDisplay(job,nodeRegexSandbox)
  send({text:'partial',outcomes:[{reason:'private detail',matches:1}]})
  current().emit('close',0)
  expect(await malformed).toEqual(result)
  const overflow=runDisplay(job,nodeRegexSandbox)
  current().stdout.emit('data',Buffer.alloc(131073))
  expect(current().kill).toHaveBeenCalledWith('SIGKILL')
  current().emit('close',0)
  expect(await overflow).toEqual(result)
})

test('discards late success, keeps slot until actual exit, and cancels after a result before exit',async()=>{
  const first=runDisplay({...job,deadlineMs:100},nodeRegexSandbox)
  const child=current()
  const controller=new AbortController()
  const second=runDisplay({...job,signal:controller.signal},nodeRegexSandbox)
  await vi.waitFor(()=>expect(child.kill).toHaveBeenCalledTimes(1))
  send(success)
  child.emit('exit',0)
  expect(current()).toBe(child)
  child.emit('close',0)
  expect(await first).toMatchObject({status:'timeout',text:'a'})
  expect(current()).not.toBe(child)
  send(success)
  controller.abort()
  current().emit('close',0)
  expect(await second).toMatchObject({status:'cancelled',text:'a'})
  const third=runDisplay(job,nodeRegexSandbox)
  send(success)
  current().emit('close',0)
  expect(await third).toMatchObject({status:'ok',text:'b'})
})

test('survives an externally killed real child and recovers on a fresh process',async()=>{
  control.real=true
  try{
    // A cold real process can take longer than the 2 s display budget on a CI runner.
    // Warm one outside the deadline first, as the other real-process suites do.
    expect(await warmRegexWorker(30_000,nodeRegexSandbox)).toBe(true)
    control.crash=true
    expect(await runDisplay(job,nodeRegexSandbox)).toMatchObject({status:'internal-failure',text:'a'})
    control.crash=false
    expect(await runDisplay(job,nodeRegexSandbox)).toMatchObject({status:'ok',text:'b'})
  }finally{control.real=false;control.crash=false}
},60_000)

test('rechecks queued display authority before spawning and releases the shared lane',async()=>{
  const first=runDisplay(job,nodeRegexSandbox)
  const child=current()
  const allowed=vi.fn(()=>false)
  const queued=runDisplay({...job,current:allowed},nodeRegexSandbox)
  expect(allowed).not.toHaveBeenCalled()
  send(success)
  child.emit('close',0)
  expect((await first).status).toBe('ok')
  expect((await queued).status).toBe('cancelled')
  expect(allowed).toHaveBeenCalledOnce()
  expect(current()).toBe(child)
})
