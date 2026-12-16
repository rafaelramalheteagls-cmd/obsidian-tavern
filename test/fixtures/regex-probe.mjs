// Test-only experiments. No pattern, text or replacement comes from the caller.
import {parentPort,workerData} from 'node:worker_threads'

if(workerData==='stall'){
  parentPort.postMessage('started')
  const slow=/^(a+)+$/
  slow.test('a'.repeat(64)+'!')
  parentPort.postMessage('completed')
}else{
  function invalid(flags,pattern){
    try{new RegExp(pattern,flags);return false}catch(error){return error instanceof SyntaxError}
  }
  function measure(input,replacement){
    if(input.length>32)return 'input'
    let matches=0,size=0
    for(const _ of input.matchAll(/./gu)){
      if(++matches>8)return 'matches'
      if(replacement.length>16-size)return 'output'
      size+=replacement.length
    }
    return size
  }
  parentPort.postMessage({
    invalid:[invalid('gg','x'),invalid('','(')],
    positions:Array.from('🌙a'.matchAll(/(?:)/gu),m=>m.index),
    limits:[measure('x'.repeat(33),''),measure('x'.repeat(9),''),measure('xxx','y'.repeat(8)),measure('xx','y'.repeat(8))]
  })
}
