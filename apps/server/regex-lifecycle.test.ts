import {EventEmitter} from 'node:events'
import type {WorkerOptions} from 'node:worker_threads'
import {expect,test,vi} from 'vitest'
import {projectPresetRegex} from '@tavern/compatibility'
import {literalPreset} from '../../test/fixtures/compilation.ts'
import {runDisplay} from './src/regex-service.ts'

const control=vi.hoisted(()=>({fail:false,workers:[] as (EventEmitter & {
  options:WorkerOptions;terminate:()=>Promise<number>
})[]}))
vi.mock('node:worker_threads',async()=>{
  const {EventEmitter}=await import('node:events')
  return {Worker:class extends EventEmitter{
    options:WorkerOptions
    terminate=vi.fn(async()=>1)
    constructor(_url:URL,options:WorkerOptions){
      super()
      if(control.fail)throw Error('synthetic private startup detail')
      this.options=options
      control.workers.push(this)
    }
  }}
})
const rule={id:'safe',scriptName:'not forwarded',disabled:false,markdownOnly:true,promptOnly:false,
  findRegex:'/a/u',replaceString:'b',trimStrings:[],substituteRegex:0,placement:[2],other:'omitted'}
const {definitions}=projectPresetRegex({...literalPreset(),source:{extensions:{regex_scripts:[rule]}}})
const job={input:'a',definitions,profile:'synthetic-display-v1',depth:0,operation:'display',placement:2} as const
const success={text:'b',outcomes:[{reason:'applied',matches:1}]}
const current=()=>control.workers.at(-1)!

test('sanitizes startup and asynchronous failures and sends only bounded execution data',async()=>{
  control.fail=true
  const result=await runDisplay(job)
  control.fail=false
  expect(result).toEqual({status:'internal-failure',text:'a',trace:[
    {identity:[literalPreset().preset,'safe'],index:0,reason:'internal-failure',matches:0}]})
  const pending=runDisplay(job)
  const worker=current()
  expect(worker.options.env).toEqual({})
  expect(worker.options.execArgv).toEqual([])
  expect(worker.options.stdout&&worker.options.stderr).toBe(true)
  expect(worker.options.workerData).toEqual({input:'a',rules:[{pattern:'a',flags:'u',parts:['b']}]})
  worker.emit('error',Error('synthetic private detail'))
  worker.emit('exit',1)
  expect(await pending).toEqual(result)
  const malformed=runDisplay(job)
  current().emit('message',{text:'partial',outcomes:[{reason:'private detail',matches:1}]})
  current().emit('exit',0)
  expect(await malformed).toEqual(result)
})

test('discards late success, keeps slot until actual exit, and cancels after a result before exit',async()=>{
  const first=runDisplay({...job,deadlineMs:100})
  const worker=current()
  const controller=new AbortController()
  const second=runDisplay({...job,signal:controller.signal})
  await vi.waitFor(()=>expect(worker.terminate).toHaveBeenCalledTimes(1))
  worker.emit('message',success)
  expect(current()).toBe(worker)
  worker.emit('exit',0)
  expect(await first).toMatchObject({status:'timeout',text:'a'})
  expect(current()).not.toBe(worker)
  current().emit('message',success)
  controller.abort()
  current().emit('exit',0)
  expect(await second).toMatchObject({status:'cancelled',text:'a'})
  const third=runDisplay(job)
  current().emit('message',success)
  current().emit('exit',0)
  expect(await third).toMatchObject({status:'ok',text:'b'})
})
