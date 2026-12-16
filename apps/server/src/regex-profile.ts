import type {RegexDefinition} from '@tavern/compatibility'

export const limits=Object.freeze({
  scripts:32,input:16384,pattern:512,replacement:2048,output:16384,totalOutput:65536,
  matches:1024,tokens:64,groups:16,pending:3,deadlineMs:2000
})
export type Context={placement:1|2;depth:number;operation:'display'|'edit'}
export type Exclusion='disabled'|'unknown-intent'|'unsupported-scope'|'prompt-only'|'dual-scope'|
  'unsupported-placement'|'other-placement'|'unsupported-flags'|'unsupported-syntax'|
  'unsupported-substitution'|'unsupported-trim'|'unsupported-replacement'|'depth'|'edit'
export type Failure='budget-exceeded'|'cancelled'|'timeout'|'internal-failure'|'queue-full'|'invalid-request'
export type Rule={pattern:string;flags:string;parts:(string|number)[]}
export type Outcome={reason:'applied'|'no-match'|'unsupported-syntax';matches:number}
export type Reply={text:string;outcomes:Outcome[]}|{failure:'budget-exceeded'|'internal-failure'}
export type Work={input:string;rules:Rule[]}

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

/** Pure metadata audit. Never compile or match a supplied expression here. */
export function inspectVisual(definition:RegexDefinition,context:Context):Rule|Exclusion|'budget-exceeded' {
  const {source:s,pattern,flags,enabledIntent}=definition
  if(s.disabled===true||enabledIntent===false)return 'disabled'
  if(enabledIntent!==true||s.disabled!==false)return 'unknown-intent'
  if(s.promptOnly)return s.markdownOnly?'dual-scope':'prompt-only'
  if(s.markdownOnly!==true||s.promptOnly!==false)return 'unsupported-scope'
  if(!s.placement.length||s.placement.length>2||s.placement.some(p=>p!==1&&p!==2)||
    new Set(s.placement).size!==s.placement.length)return 'unsupported-placement'
  if(!s.placement.includes(context.placement))return 'other-placement'
  if(s.substituteRegex!==0)return 'unsupported-substitution'
  if(s.trimStrings?.length!==0)return 'unsupported-trim'
  if((s.minDepth!=null&&s.minDepth<0)||(s.maxDepth!=null&&s.maxDepth<0)||
    (s.minDepth!=null&&s.maxDepth!=null&&s.minDepth>s.maxDepth))return 'unsupported-scope'
  if((s.minDepth!=null&&context.depth<s.minDepth)||(s.maxDepth!=null&&context.depth>s.maxDepth))return 'depth'
  if(context.operation==='edit'&&s.runOnEdit!==true)return 'edit'
  if(pattern.length>limits.pattern||s.replaceString.length>limits.replacement)return 'budget-exceeded'
  if(!flags||flags.length>5||!flags.includes('u')||/[^gimsu]/u.test(flags)||new Set(flags).size!==flags.length)
    return 'unsupported-flags'
  if(!pattern||s.findRegex!=='/'+pattern+'/'+flags||pattern.includes('{{')||pattern.includes('}}'))return 'unsupported-syntax'
  const captures=captureCount(pattern)
  if(captures<0)return 'unsupported-syntax'
  const parts=tokenize(s.replaceString,captures)
  return parts?{pattern,flags,parts}:'unsupported-replacement'
}
