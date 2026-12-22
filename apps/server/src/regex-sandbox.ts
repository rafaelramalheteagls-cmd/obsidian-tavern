import {spawn,type ChildProcessByStdio} from 'node:child_process'
import {fileURLToPath} from 'node:url'
import type {Readable,Writable} from 'node:stream'
import {addAbortListener} from 'node:events'
import type {RegexSandbox,SandboxFailure} from './platform.ts'

// The packaged app ships the worker as one self-contained file beside the bundled server.
const files=import.meta.url.endsWith('.mjs')?['./regex-child.mjs']:['./regex-child.ts','./regex-profile.ts','./regex-transform.ts']
const allowed=files.map(file=>fileURLToPath(new URL(file,import.meta.url)))
const entry=allowed[0]!

/** Desktop sandbox: a fresh Node process per batch, with the permission model, small heaps and no environment. */
export const nodeRegexSandbox:RegexSandbox={
  run(payload,{deadline,maxReplyBytes,signal}){
    return new Promise(resolve=>{
      let child:ChildProcessByStdio<Writable,Readable,null>|undefined,stopped:SandboxFailure|undefined
      const timer=setTimeout(()=>stop('timeout'),Math.max(1,Math.ceil(deadline-performance.now())))
      const listener=signal&&addAbortListener(signal,()=>stop('cancelled'))
      function finish(result:{text:string}|SandboxFailure){
        clearTimeout(timer)
        listener?.[Symbol.dispose]()
        resolve(result)
      }
      function stop(reason:SandboxFailure){
        if(stopped)return
        stopped=reason
        // A signal request cannot release capacity. Wait for process and pipes to close.
        if(child?.pid&&child.exitCode===null&&child.signalCode===null)child.kill('SIGKILL')
        else if(!child)finish(reason)
      }
      if(signal?.aborted)return stop('cancelled')
      try{
        child=spawn(process.execPath,['--permission',...allowed.map(file=>'--allow-fs-read='+file),
          '--max-old-space-size=64','--max-semi-space-size=4','--regexp-interpret-all',
          '--disallow-code-generation-from-strings',entry],{
          env:{},shell:false,windowsHide:true,stdio:['pipe','pipe','ignore']
        })
      }catch{return finish('internal-failure')}
      const chunks:Buffer[]=[]
      let bytes=0
      const failed=()=>stop('internal-failure')
      child.on('error',failed)
      child.stdin.on('error',failed)
      child.stdout.on('error',failed)
      child.stdout.on('data',(chunk:Buffer)=>{
        if(stopped)return
        if(performance.now()>=deadline)return stop('timeout')
        bytes+=chunk.length
        if(bytes>maxReplyBytes)return stop('internal-failure')
        chunks.push(chunk)
      })
      child.once('close',code=>{
        if(stopped)return finish(stopped)
        if(performance.now()>=deadline)return finish('timeout')
        if(code!==0)return finish('internal-failure')
        try{finish({text:new TextDecoder('utf8',{fatal:true}).decode(Buffer.concat(chunks))})}
        catch{finish('internal-failure')}
      })
      child.stdin.end(payload)
    })
  }
}
