import {once} from 'node:events'
import {Worker} from 'node:worker_threads'
import {expect,test} from 'vitest'

async function probe(mode:'stall'|'finite'){
  const worker=new Worker(new URL('./fixtures/regex-probe.mjs',import.meta.url),{
    workerData:mode,resourceLimits:{maxOldGenerationSizeMb:32},env:{},execArgv:[]
  })
  const signal=AbortSignal.timeout(3000)
  try{
    const [result]=await once(worker,'message',{signal})
    if(mode==='finite')return result
    expect(result).toBe('started')
    const events:unknown[]=[]
    worker.on('message',message=>events.push(message))
    // Parent remains responsive while the worker is inside synchronous matching.
    await new Promise(resolve=>setTimeout(resolve,50))
    return events
  }finally{
    const exit=await worker.terminate()
    if(mode==='stall')expect(exit).toBe(1)
    expect(worker.threadId).toBe(-1)
  }
}

test('terminates synthetic backtracking twice and recovers in fresh isolated workers',async()=>{
  for(let i=0;i<2;i++){
    expect(await probe('stall')).toEqual([])
    expect(await probe('finite')).toEqual({invalid:[true,true],positions:[0,2,3],limits:['input','matches','output',16]})
  }
})
