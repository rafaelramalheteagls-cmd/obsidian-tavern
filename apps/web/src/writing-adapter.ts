import {checkInput,locales,validate,type WritingAdapter} from './spelling.ts'

export const localWriting:WritingAdapter={
  languages:locales,
  capabilities:['spelling'],
  async check(input,signal){
    checkInput(input)
    signal.throwIfAborted()
    const worker=new Worker(new URL('./writing.worker.ts',import.meta.url),{type:'module'})
    return new Promise((resolve,reject)=>{
      const timer=setTimeout(()=>fail('timeout'),10000)
      const abort=()=>fail('cancelled')
      function stop(){
        clearTimeout(timer)
        signal.removeEventListener('abort',abort)
        worker.onmessage=null
        worker.terminate()
      }
      function fail(code:string){stop();reject(Error(code))}
      signal.addEventListener('abort',abort,{once:true})
      worker.onerror=worker.onmessageerror=()=>fail('failed')
      worker.onmessage=({data})=>{
        stop()
        if(data==='capacity'){reject(Error('capacity'));return}
        try{resolve(validate(input,data))}catch{reject(Error('failed'))}
      }
      try{worker.postMessage(input)}catch{fail('failed')}
    })
  }
}
