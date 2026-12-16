import {parentPort,workerData} from 'node:worker_threads'
import {limits,type Outcome,type Reply,type Work} from './regex-profile.ts'

// One private message in each direction. Never import this entry on the host.
function transform({input,rules}:Work):Reply {
  const outcomes:Outcome[]=[]
  let text=input,totalMatches=0,totalOutput=0
  for(const rule of rules){
    let expression:RegExp
    try{expression=new RegExp(rule.pattern,rule.flags)}
    catch(error){
      if(!(error instanceof SyntaxError))throw error
      outcomes.push({reason:'unsupported-syntax',matches:0})
      continue
    }

    let cursor=0,size=0,matches=0
    const chunks:string[]=[]
    function append(value:string,start=0,end=value.length){
      const length=end-start
      if(size+length>limits.output||totalOutput+length>limits.totalOutput)return false
      size+=length
      totalOutput+=length
      if(length)chunks.push(value.slice(start,end))
      return true
    }
    for(;;){
      const match=expression.exec(text)
      if(!match)break
      if(++totalMatches>limits.matches||!append(text,cursor,match.index))return {failure:'budget-exceeded'}
      matches++
      for(const part of rule.parts){
        if(!append(typeof part==='number'?match[part]??'':part))return {failure:'budget-exceeded'}
      }
      cursor=match.index+match[0].length
      if(!expression.global)break
      if(!match[0].length){
        // All accepted rules use u. Also advance past a terminal empty match.
        expression.lastIndex=cursor+((text.codePointAt(cursor)??0)>0xffff?2:1)
      }
    }
    if(matches){
      if(!append(text,cursor))return {failure:'budget-exceeded'}
      text=chunks.join('')
    }
    outcomes.push({reason:matches?'applied':'no-match',matches})
  }
  return {text,outcomes}
}

if(!parentPort)throw Error('worker-only')
try{parentPort.postMessage(transform(workerData))}
catch{parentPort.postMessage({failure:'internal-failure'})}
