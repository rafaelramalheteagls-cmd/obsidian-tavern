import {randomUUID,byteLength,utf8} from './web.ts'
import {projectPresetRegex,readJson} from '@tavern/compatibility'
import type {RegexInspection,regexSave} from '@tavern/contracts'
import {ensure,privateJsonText,type Json,type PresetRevision} from '@tavern/core'

type Patch=ReturnType<typeof regexSave.parse>
type Rule=RegexInspection['rules'][number]
const invalid='invalid-regex-patch'

export function scriptsOf(item:PresetRevision){
  if(item.regexStudio)return item.regexStudio.scripts
  const ext=item.source.extensions
  return ext&&typeof ext==='object'&&!Array.isArray(ext)&&Array.isArray(ext.regex_scripts)?ext.regex_scripts:[]
}

export function savedProjection(item:PresetRevision){
  return projectPresetRegex(item.regexStudio?
    {...item,source:{extensions:{regex_scripts:item.regexStudio.scripts}}}:item)
}

export function inspectRules(item:PresetRevision):RegexInspection{
  const projection=savedProjection(item),{definitions}=projection
  // A rule for both display and prompt runs in both places, so it is not a warning.
  const diagnostics=projection.diagnostics.filter(d=>d.code!=='dual-scope')
  const authored=new Set(item.regexStudio?.authored)
  const warnings=new Set(diagnostics.map(d=>d.index))
  return {diagnostics,rules:definitions.map(({index,pattern,flags,enabledIntent,source:s})=>({
    index,id:s.id,authored:authored.has(s.id),
    protected:warnings.has(index)||s.placement.some(p=>p!==1&&p!==2)||new Set(s.placement).size!==s.placement.length||
      !!s.substituteRegex||!!s.trimStrings?.length,
    switchable:!warnings.has(index),scope:s.markdownOnly?s.promptOnly?'both':'display':s.promptOnly?'prompt':'message',
    name:s.scriptName,pattern,flags:flags??null,replacement:s.replaceString,
    enabled:enabledIntent??null,placement:s.placement,min:s.minDepth??null,max:s.maxDepth??null,
    edit:s.runOnEdit??null,literal:s.substituteRegex===0,trims:s.trimStrings?.length??0
  }))}
}

type Changes=NonNullable<Extract<Patch['rows'][number],{id:string}>['changes']>
function update(original:Json,changes:Changes,old?:Rule):Json{
  ensure(original&&typeof original==='object'&&!Array.isArray(original),invalid)
  const row={...original}
  const {name,pattern,flags,replacement,enabled,edit,placement,min,max}=changes
  for(const text of [name,pattern,replacement])if(text!==undefined)ensure(!privateJsonText(text),invalid)
  if(name!==undefined)row.scriptName=name
  if(replacement!==undefined)row.replaceString=replacement
  if(pattern!==undefined||flags!==undefined){
    const body=pattern??old?.pattern
    const options=flags===undefined?old?.flags:flags
    ensure(body&&options!==undefined&&!/[\r\n\u2028\u2029]/u.test(body),invalid)
    if(options===null)ensure(!body.startsWith('/'),invalid)
    else ensure(!/[^gimsu]/u.test(options)&&new Set(options).size===options.length,invalid)
    row.findRegex=options===null?body:'/'+body+'/'+options
    ensure(!privateJsonText(row.findRegex),invalid)
  }
  if(enabled===null)delete row.disabled
  else if(enabled!==undefined)row.disabled=!enabled
  if(edit===null)delete row.runOnEdit
  else if(edit!==undefined)row.runOnEdit=edit
  if(placement!==undefined){
    ensure(new Set(placement).size===placement.length,invalid)
    row.placement=placement
  }
  if(min!==undefined)row.minDepth=min
  if(max!==undefined)row.maxDepth=max
  return row
}

export function patchRules(item:PresetRevision,patch:Patch){
  const original=scriptsOf(item)
  const {rules,diagnostics}=inspectRules(item)
  ensure(!diagnostics.some(d=>d.code==='invalid-container'),invalid)
  const remaining=new Map(rules.map(rule=>[rule.id,rule]))
  const sources=new Map(remaining)
  const removed=new Set<number>()
  for(const id of patch.remove){
    const rule=remaining.get(id)
    ensure(rule&&remaining.delete(id),invalid)
    removed.add(rule.index)
  }
  const authored:string[]=[]
  const ids:string[]=[]
  const limit=1024*1024
  let copyBytes=0
  const ordered=patch.rows.map(entry=>{
    if('create' in entry||'copy' in entry){
      const id=randomUUID()
      authored.push(id);ids.push(id)
      if('copy' in entry){
        const rule=sources.get(entry.copy)
        ensure(rule&&!rule.protected,invalid)
        const raw=original[rule.index]!
        ensure(raw&&typeof raw==='object'&&!Array.isArray(raw),invalid)
        // Repeated copies must not amplify a single large unknown field without bound.
        copyBytes+=byteLength(JSON.stringify(raw))
        ensure(copyBytes<=limit,invalid)
        return {value:update({...raw,id},entry.changes,rule)}
      }
      return {value:update({id,markdownOnly:true,promptOnly:false,substituteRegex:0,trimStrings:[]},entry.create)}
    }
    const rule=remaining.get(entry.id)
    ensure(rule&&remaining.delete(entry.id),invalid)
    const raw=original[rule.index]!
    if(rule.authored)authored.push(rule.id)
    ids.push(rule.id)
    if(entry.changes)ensure(!rule.protected||rule.switchable&&Object.keys(entry.changes).every(key=>key==='enabled'),invalid)
    return {value:entry.changes?update(raw,entry.changes,rule):raw,anchor:rule.protected?rule.index:undefined}
  })
  ensure(!remaining.size,invalid)
  // Keep opaque rows between the same protected neighbors. Reordering editable
  // rows can change the number of visible slots in each such interval.
  const visible=new Set(rules.map(r=>r.index))
  const scripts:Json[]=[]
  let cursor=0
  const anchors=new Set(rules.filter(r=>r.protected).map(r=>r.index))
  original.forEach((raw,index)=>{
    if(removed.has(index))return
    if(!visible.has(index)){scripts.push(raw);return}
    if(anchors.has(index)){
      while(cursor<ordered.length&&ordered[cursor]!.anchor===undefined)scripts.push(ordered[cursor++]!.value)
      ensure(ordered[cursor]?.anchor===index,invalid)
      scripts.push(ordered[cursor++]!.value)
    }else if(cursor<ordered.length&&ordered[cursor]!.anchor===undefined)scripts.push(ordered[cursor++]!.value)
  })
  for(const row of ordered.slice(cursor))scripts.push(row.value)
  ensure(scripts.length<=1024,invalid)
  // Duplicates must still fit the aggregate import byte, node and depth budgets.
  readJson(utf8(JSON.stringify({extensions:{regex_scripts:scripts}})),limit)
  const regexStudio={scripts,authored}
  const after=inspectRules({...item,regexStudio})
  ensure(after.rules.length===ids.length&&after.rules.every((rule,i)=>rule.id===ids[i]),invalid)
  const priorProtected=new Set(rules.filter(rule=>rule.protected).map(rule=>rule.id))
  ensure(after.rules.every(rule=>!rule.protected||priorProtected.has(rule.id)),invalid)
  return regexStudio
}
