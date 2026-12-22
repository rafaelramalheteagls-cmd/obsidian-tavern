import type {ModuleRevision,PresetRevision} from '@tavern/core'
import {macroRuntime} from './macros.ts'

const supported=/^(setvar|addvar|getvar|trim|user|char|persona|newline|noop|comment)$/

/** Whether the compiler could expand a text, checked with the compiler's own macro runtime. */
function unsupported(template:string,identityOnly=false){
  try{
    macroRuntime({user:'User',char:'Character',persona:''}).expand('check',template,identityOnly)
    return null
  }catch{
    return [...new Set([...template.matchAll(/\{\{\s*([a-z_]+)/gi)].map(match=>match[1]!.toLowerCase()).filter(name=>!supported.test(name)))].slice(0,20)
  }
}

/** Enabled prompts and mode instructions that would block generation because of a macro the compiler does not support. */
export function unsupportedTemplates(revision:PresetRevision){
  const enabled=new Set(revision.orders.flatMap(order=>order.entries.filter(entry=>entry.enabled).map(entry=>entry.module)))
  const modules:{module:ModuleRevision;macros:string[]}[]=[]
  for(const module of revision.modules){
    const macros=module.kind==='template'&&enabled.has(module.id)&&module.template?unsupported(module.template):null
    if(macros)modules.push({module,macros})
  }
  const controls=['continue_nudge_prompt','impersonation_prompt'].filter(key=>{
    const value=revision.source[key]
    return value!==undefined&&(typeof value!=='string'||!!unsupported(value,true))
  })
  return {modules,controls}
}
