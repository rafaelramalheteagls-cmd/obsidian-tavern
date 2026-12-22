import {expanded,limits,promptLimits,type Outcome,type PromptReply,type PromptWork,type Reply,type Work} from './regex-profile.ts'

/** Runs whichever batch arrived. Every sandbox entry calls this. */
export function transform(work:Work|PromptWork):Reply|PromptReply {
  return 'texts' in work?transformPrompt(work):transformText(work)
}

/** The same rules over each text, with one budget for all of them. A rule the engine cannot compile is skipped. */
function transformPrompt({texts,rules}:PromptWork):PromptReply {
  const spent={matches:0,output:0,scan:0,trimWork:0}
  let invalid=false
  const results:string[]=[]
  for(const input of texts){
    const reply=transformText({input,rules},spent)
    if('failure' in reply)return reply
    invalid||=reply.outcomes.some(outcome=>outcome.reason==='unsupported-syntax')
    results.push(reply.text)
  }
  return {texts:results,invalid}
}

/**
 * Applies one batch of vetted display rules. Pure and synchronous: it must only run inside a regex sandbox
 * (a restricted child process on desktop, a deadline-bound worker on Android), never on the host thread.
 */
function transformText({input,rules,expanded:v2}:Work,prompt?:{matches:number;output:number;scan:number;trimWork:number}):Reply {
  const budget=prompt?promptLimits:v2?expanded:limits
  const {scan:maxScan,trimWork:maxTrim}=prompt?promptLimits:expanded
  const outcomes:Outcome[]=[]
  let text=input,{matches:totalMatches,output:totalOutput,scan,trimWork}=prompt??{matches:0,output:0,scan:0,trimWork:0}
  nextRule: for(const rule of rules){
    scan+=text.length
    if(scan>maxScan)return {failure:'budget-exceeded'}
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
      if(++totalMatches>budget.matches||!append(text,cursor,match.index))return {failure:'budget-exceeded'}
      matches++
      for(const part of rule.parts){
        let value:string
        if(typeof part==='string')value=part
        else{
          if(!prompt&&(typeof part==='number'?part>=match.length:!match.groups||!Object.hasOwn(match.groups,part.name))){
            outcomes.push({reason:'unsupported-replacement',matches:0})
            continue nextRule
          }
          value=(typeof part==='number'?match[part]:match.groups&&Object.hasOwn(match.groups,part.name)?match.groups[part.name]:undefined)??''
          for(const literal of rule.trim??[]){
            // Literal deletion cannot grow the capture. Charge its full size before slicing.
            trimWork+=value.length
            if(trimWork>maxTrim)return {failure:'budget-exceeded'}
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
  if(prompt)Object.assign(prompt,{matches:totalMatches,output:totalOutput,scan,trimWork})
  return {text,outcomes}
}
