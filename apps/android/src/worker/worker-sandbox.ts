import type {RegexSandbox,SandboxFailure} from '@tavern/server/platform'

/**
 * Android regex sandbox: a fresh dedicated worker per batch. It always settles: at the deadline, on cancel,
 * on a crash or on a reply, and the worker is terminated in every case before the promise resolves.
 */
export function workerSandbox(start:()=>Worker):RegexSandbox{
  return {
    run(payload,{deadline,maxReplyBytes,signal}){
      return new Promise(resolve=>{
        if(signal?.aborted)return resolve('cancelled')
        let worker:Worker
        try{worker=start()}catch{return resolve('internal-failure')}
        let settled=false
        const timer=setTimeout(()=>finish('timeout'),Math.max(1,Math.ceil(deadline-performance.now())))
        const cancel=()=>finish('cancelled')
        signal?.addEventListener('abort',cancel,{once:true})
        function finish(result:{text:string}|SandboxFailure){
          if(settled)return
          settled=true
          clearTimeout(timer)
          signal?.removeEventListener('abort',cancel)
          worker.terminate()
          resolve(result)
        }
        worker.onmessage=({data})=>{
          if(performance.now()>=deadline)return finish('timeout')
          if(typeof data!=='string'||new TextEncoder().encode(data).length>maxReplyBytes)return finish('internal-failure')
          finish({text:data})
        }
        worker.onerror=()=>finish('internal-failure')
        worker.onmessageerror=()=>finish('internal-failure')
        worker.postMessage(payload)
      })
    }
  }
}
