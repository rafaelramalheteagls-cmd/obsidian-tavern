import {expanded,limits,type Outcome,type Reply,type Work} from './regex-profile.ts'

// One private message in each direction. Never import this entry on the host.
function transform({input,rules,expanded:v2}:Work):Reply {
  const budget=v2?expanded:limits
  const outcomes:Outcome[]=[]
  let text=input,totalMatches=0,totalOutput=0,scan=0,trimWork=0
  nextRule: for(const rule of rules){
    scan+=text.length
    if(scan>expanded.scan)return {failure:'budget-exceeded'}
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
      if(size+length>budget.output||totalOutput+length>budget.totalOutput)return false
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
        let value:string
        if(typeof part==='string')value=part
        else{
          if(typeof part==='number'?part>=match.length:!match.groups||!Object.hasOwn(match.groups,part.name)){
            outcomes.push({reason:'unsupported-replacement',matches:0})
            continue nextRule
          }
          value=(typeof part==='number'?match[part]:match.groups![part.name])??''
          for(const literal of rule.trim??[]){
            // Literal deletion cannot grow the capture. Charge its full size before slicing.
            trimWork+=value.length
            if(trimWork>expanded.trimWork)return {failure:'budget-exceeded'}
            let from=0,at:number
            const kept:string[]=[]
            while((at=value.indexOf(literal,from))!==-1){
              if(at>from)kept.push(value.slice(from,at))
              from=at+literal.length
            }
            if(from){kept.push(value.slice(from));value=kept.join('')}
          }
        }
        if(!append(value))return {failure:'budget-exceeded'}
      }
      cursor=match.index+match[0].length
      if(!expression.global)break
      if(!match[0].length){
        expression.lastIndex=cursor+(expression.unicode&&(text.codePointAt(cursor)??0)>0xffff?2:1)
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

async function readBatch():Promise<Reply>{
  const chunks:Buffer[]=[]
  let bytes=0
  for await(const chunk of process.stdin){
    bytes+=chunk.length
    if(bytes>expanded.requestBytes)return {failure:'budget-exceeded'}
    chunks.push(chunk)
  }
  return transform(JSON.parse(Buffer.concat(chunks).toString('utf8')))
}

try{
  const data=JSON.stringify(await readBatch())
  process.stdout.write(Buffer.byteLength(data)<=expanded.replyBytes?data:'{"failure":"budget-exceeded"}')
}catch{process.stdout.write('{"failure":"internal-failure"}')}
