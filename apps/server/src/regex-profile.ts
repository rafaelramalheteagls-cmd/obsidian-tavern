import type {RegexDefinition} from '@tavern/compatibility'

export const limits=Object.freeze({
  scripts:32,input:16384,pattern:512,replacement:2048,output:16384,totalOutput:65536,
  matches:1024,tokens:64,groups:16,pending:3,deadlineMs:2000
})
// The input is the longest message a chat can hold.
export const expanded=Object.freeze({...limits,input:32000,scripts:256,pattern:4608,replacement:11264,
  output:131072,totalOutput:8388608,patterns:65536,replacements:262144,scan:12582912,
  trimWork:1048576,requestBytes:786432,replyBytes:819200})
export type Context={placement:1|2;depth:number;operation:'display'|'edit'}
export type Exclusion='disabled'|'unknown-intent'|'unsupported-scope'|'prompt-only'|'dual-scope'|
  'unsupported-placement'|'other-placement'|'unsupported-flags'|'unsupported-syntax'|
  'unsupported-substitution'|'unsupported-trim'|'unsupported-replacement'|'depth'|'edit'
export type Failure='budget-exceeded'|'cancelled'|'timeout'|'internal-failure'|'queue-full'|'invalid-request'
type Part=string|number|{name:string}
export type Rule={pattern:string;flags:string;parts:Part[];trim?:string[]}
/** One prompt batch: the same rules over many texts. The reply keeps their order. */
export type PromptWork={rules:Rule[];texts:string[]}
export type PromptReply={texts:string[];invalid:boolean}|{failure:'budget-exceeded'|'internal-failure'}
/** Prompt texts are whole messages and entries, so they get more room than one displayed reply. */
export const promptLimits=Object.freeze({matches:65536,output:524288,totalOutput:33554432,scan:67108864,trimWork:8388608,texts:4096,deadlineMs:5000})
export type Outcome={reason:'applied'|'no-match'|'unsupported-syntax'|'unsupported-replacement';matches:number}
export type Reply={text:string;outcomes:Outcome[]}|{failure:'budget-exceeded'|'internal-failure'}
export type Work={input:string;rules:Rule[];expanded?:true}

// Conservative structural screen only. Native syntax validation belongs in the worker.
function captureCount(pattern:string){
  let inClass=false,groups=0,captures=0
  for(let i=0;i<pattern.length;i++){
    const char=pattern[i]
    if(char==='\\'){
      if(/[0-9kpP]/u.test(pattern[++i]??''))return -1
    }else if(inClass){
      if(char===']')inClass=false
    }else if(char==='[')inClass=true
    else if(char==='{'||char==='}')return -1
    else if(char==='('){
      if(++groups>limits.groups)return -1
      if(pattern[i+1]!=='?')captures++
      else if(pattern[i+2]!==':')return -1
    }
  }
  return captures
}

function tokenize(value:string,captures:number){
  if(value.includes('{{')||value.includes('}}'))return
  const parts:(string|number)[]=[]
  let start=0
  for(let i=0;i<value.length;i++){
    if(value[i]!=='$')continue
    if(i>start)parts.push(value.slice(start,i))
    const next=value[++i]
    if(next==='$')parts.push('$')
    else if(next&&/[1-9]/u.test(next)&&Number(next)<=captures&&!/[0-9]/u.test(value[i+1]??''))parts.push(Number(next))
    else return
    start=i+1
  }
  if(start<value.length)parts.push(value.slice(start))
  if(parts.length<=limits.tokens)return parts
}

function expandedParts(value:string){
  const parts:Part[]=[]
  let start=0
  for(let i=0;i<value.length;){
    if(value[i]!=='$'&&!value.startsWith('{{',i)){i++;continue}
    if(i>start)parts.push(value.slice(start,i))
    if(value.startsWith('$$',i)){parts.push('$');i+=2}
    else if(value.slice(i,i+9).toLowerCase()==='{{match}}'){parts.push(0);i+=9}
    else if(value.startsWith('$<',i)){
      const end=value.indexOf('>',i+2)
      if(end<=i+2||end-i>66)return
      parts.push({name:value.slice(i+2,end)})
      i=end+1
    }else{
      if(value[i]!=='$')return
      const digits=/^[0-9]+/u.exec(value.slice(i+1,i+5))?.[0]
      if(!digits||digits.length>2)return
      parts.push(Number(digits))
      i+=digits.length+1
    }
    if(parts.length>limits.tokens)return
    start=i
  }
  if(start<value.length)parts.push(value.slice(start))
  if(parts.length<=limits.tokens)return parts
}

/**
 * Replacement text for a prompt rule: only whole match, numbered and named groups, and the two names are special.
 * Any other macro would reach the model unexpanded, so the rule is left out instead.
 */
export function promptParts(value:string,names:{user:string;char:string}){
  const parts:Part[]=[]
  let start=0
  for(const match of value.matchAll(/\{\{match\}\}|\$(\d{1,4})|\$<([^>]{1,64})>|\{\{(user|char)\}\}/gi)){
    if(match.index>start)parts.push(value.slice(start,match.index))
    parts.push(match[1]!==undefined?Number(match[1]):match[2]!==undefined?{name:match[2]}:
      match[3]!==undefined?names[match[3].toLowerCase() as 'user'|'char']:0)
    start=match.index+match[0].length
  }
  if(start<value.length)parts.push(value.slice(start))
  let rest=value.replace(/\{\{(?:match|user|char)\}\}/gi,'')
  return parts.length<=256&&!rest.includes('{{')?parts:undefined
}

/** Pure metadata audit. Never compile or match a supplied expression here. */
export function inspectVisual(definition:RegexDefinition,context:Context,v2=false):Rule|Exclusion|'budget-exceeded' {
  const {source:s,pattern,flags,enabledIntent}=definition
  if(s.disabled===true||enabledIntent===false)return 'disabled'
  if(enabledIntent!==true||s.disabled!==false)return 'unknown-intent'
  if(s.promptOnly&&!(v2&&s.markdownOnly))return s.markdownOnly?'dual-scope':'prompt-only'
  // SillyTavern applies a rule for neither display nor prompt alone to the message itself, at any depth.
  const everywhere=v2&&!s.markdownOnly&&!s.promptOnly
  if(!v2&&(s.markdownOnly!==true||s.promptOnly!==false))return 'unsupported-scope'
  if(!s.placement.length||!v2&&(s.placement.length>2||s.placement.some(p=>p!==1&&p!==2))||
    new Set(s.placement).size!==s.placement.length)return 'unsupported-placement'
  if(!s.placement.includes(context.placement))return 'other-placement'
  if(s.substituteRegex!==0)return 'unsupported-substitution'
  if(!s.trimStrings||s.trimStrings.length>(v2?8:0)||
    s.trimStrings.some(t=>!t||t.length>128||t.includes('{{')))return 'unsupported-trim'
  if((s.minDepth!=null&&s.minDepth<(v2?-1:0))||(s.maxDepth!=null&&s.maxDepth<0)||
    (s.minDepth!=null&&s.maxDepth!=null&&s.minDepth>s.maxDepth))return 'unsupported-scope'
  if(!everywhere&&((s.minDepth!=null&&context.depth<s.minDepth)||(s.maxDepth!=null&&context.depth>s.maxDepth)))return 'depth'
  if(context.operation==='edit'&&s.runOnEdit!==true)return 'edit'
  const budget=v2?expanded:limits
  if(pattern.length>budget.pattern||s.replaceString.length>budget.replacement)return 'budget-exceeded'
  if(v2){
    // Conservative ceiling on capture slots, including literal and noncapturing openers.
    let openers=0
    for(const char of pattern)if(char==='('&&++openers>96)return 'budget-exceeded'
    const declared=flags??''
    if(declared.length>5||/[^gimsu]/u.test(declared)||new Set(declared).size!==declared.length)return 'unsupported-flags'
    if(!pattern||pattern.includes('{{')||s.findRegex!==(flags===undefined?pattern:'/'+pattern+'/'+flags))
      return 'unsupported-syntax'
    const parts=expandedParts(s.replaceString)
    return parts?{pattern,flags:declared,parts,trim:[...s.trimStrings]}:'unsupported-replacement'
  }
  if(!flags||flags.length>5||!flags.includes('u')||/[^gimsu]/u.test(flags)||new Set(flags).size!==flags.length)
    return 'unsupported-flags'
  if(!pattern||s.findRegex!=='/'+pattern+'/'+flags||pattern.includes('{{')||pattern.includes('}}'))return 'unsupported-syntax'
  const captures=captureCount(pattern)
  if(captures<0)return 'unsupported-syntax'
  const parts=tokenize(s.replaceString,captures)
  return parts?{pattern,flags,parts}:'unsupported-replacement'
}
