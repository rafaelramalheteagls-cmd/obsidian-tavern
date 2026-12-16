import {ensure,type Json,type PresetRevision} from '@tavern/core'
import {isObject,safeTree,type JsonObject} from './json.ts'

/** Sanitized source fields stay together for same-dialect inspection, never activation. */
type Fields=JsonObject & {
  id:string;scriptName:string;findRegex:string;replaceString:string
  trimStrings?:string[];placement:number[]
  disabled?:boolean;markdownOnly?:boolean;promptOnly?:boolean;runOnEdit?:boolean
  substituteRegex?:number;minDepth?:number|null;maxDepth?:number|null
}
export type RegexDefinition={
  identity:readonly [preset:string,id:string]
  index:number
  source:Fields
  pattern:string
  flags:string|undefined
  enabledIntent:boolean|undefined
  executable:false
}
type Issue='filtered-source'|'invalid-container'|'invalid-id'|'duplicate-id'|'invalid-fields'|
  'ambiguous-pattern'|'unsupported-flags'|'unsupported-placement'|'unsupported-substitution'|
  'unsupported-depth'|'dual-scope'
export type RegexDiagnostic={index:number|null;code:Issue}

function validId(id:Json|undefined):id is string {
  return typeof id==='string'&&id.length>0&&id.length<=256&&id.trim()===id&&!/[\u0000-\u001f\u007f]/u.test(id)
}
function validFields(item:JsonObject):item is Fields {
  return validId(item.id)&&typeof item.scriptName==='string'&&
    typeof item.findRegex==='string'&&item.findRegex.length>0&&typeof item.replaceString==='string'&&
    Array.isArray(item.placement)&&item.placement.every(Number.isSafeInteger)&&
    (item.trimStrings===undefined||Array.isArray(item.trimStrings)&&item.trimStrings.every(v=>typeof v==='string'))&&
    ['disabled','markdownOnly','promptOnly','runOnEdit'].every(k=>item[k]===undefined||typeof item[k]==='boolean')&&
    (item.substituteRegex===undefined||Number.isSafeInteger(item.substituteRegex))&&
    ['minDepth','maxDepth'].every(k=>item[k]==null||Number.isSafeInteger(item[k]))
}

/** Only for validated preset revisions. The decoder already bounds bytes, depth and nodes. */
export function projectPresetRegex(revision:PresetRevision){
  const definitions:RegexDefinition[]=[],diagnostics:RegexDiagnostic[]=[]
  const result={definitions,diagnostics}
  const extensions=revision.source.extensions
  if(revision.provenance?.warnings.includes('private-material-filtered'))
    diagnostics.push({index:null,code:'filtered-source'})
  if(extensions===undefined)return result
  if(!isObject(extensions)||extensions.regex_scripts!==undefined&&!Array.isArray(extensions.regex_scripts)){
    diagnostics.push({index:null,code:'invalid-container'})
    return result
  }
  const scripts=extensions.regex_scripts??[]
  ensure(scripts.length<=1024,'regex-count')
  // Exclude every colliding identity, even when one sibling has malformed fields.
  const counts=new Map<string,number>()
  for(const item of scripts)if(isObject(item)&&validId(item.id))
    counts.set(item.id,(counts.get(item.id)??0)+1)

  scripts.forEach((raw,index)=>{
    const warn=(code:Issue)=>{diagnostics.push({index,code})}
    if(!isObject(raw)||!validId(raw.id))return warn('invalid-id')
    if(counts.get(raw.id)!==1)return warn('duplicate-id')
    // Detach all nested metadata from the stored revision.
    const copy=safeTree(raw)
    if(copy.redacted)warn('filtered-source')
    const source=copy.value
    if(!isObject(source)||!validFields(source))return warn('invalid-fields')
    const {findRegex,placement,substituteRegex,minDepth,maxDepth}=source
    let pattern=findRegex,flags:string|undefined
    if(/[\r\n\u2028\u2029]/u.test(findRegex))return warn('ambiguous-pattern')
    if(findRegex.startsWith('/')){
      const end=findRegex.lastIndexOf('/')
      let escapes=0
      while(findRegex[end-1-escapes]==='\\')escapes++
      if(end<=1||escapes%2!==0)return warn('ambiguous-pattern')
      pattern=findRegex.slice(1,end)
      flags=findRegex.slice(end+1)
      if(/[^gimsu]/u.test(flags)||new Set(flags).size!==flags.length)warn('unsupported-flags')
    }
    if(!placement.length||placement.some(value=>![1,2,3,5,6].includes(value)))warn('unsupported-placement')
    if(substituteRegex!==undefined&&![0,1,2].includes(substituteRegex))warn('unsupported-substitution')
    if((minDepth!=null&&minDepth< -1)||(maxDepth!=null&&maxDepth<0)||
      (minDepth!=null&&maxDepth!=null&&minDepth>maxDepth))warn('unsupported-depth')
    if(source.markdownOnly&&source.promptOnly)warn('dual-scope')
    definitions.push({identity:[revision.preset,source.id],index,source,pattern,flags,
      enabledIntent:source.disabled===undefined?undefined:!source.disabled,executable:false})
  })
  return result
}
