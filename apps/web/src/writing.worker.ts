import {checkInput,type Check} from './spelling.ts'
import {checkSpelling} from './spelling-engine.ts'

self.onmessage=async({data}:MessageEvent<Check>)=>{
  try{
    checkInput(data)
    const read=async(ext:'aff'|'dic')=>{
      const response=await fetch('/spelling/'+data.locale+'.'+ext,{credentials:'omit',redirect:'error',mode:'same-origin'})
      const size=Number(response.headers.get('content-length'))
      if(!response.ok||!Number.isInteger(size)||size<=0||size>4500000)throw Error('asset')
      const bytes=await response.arrayBuffer()
      if(bytes.byteLength!==size)throw Error('asset')
      return new TextDecoder('utf-8',{fatal:true}).decode(bytes)
    }
    const [aff,dic]=await Promise.all([read('aff'),read('dic')])
    self.postMessage(checkSpelling(data,aff,dic))
  }catch(error){self.postMessage(error instanceof Error&&error.message==='capacity'?'capacity':'failed')}
}
