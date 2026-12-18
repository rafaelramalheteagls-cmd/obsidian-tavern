import {readJson,safeTree} from '@tavern/compatibility'
import {personaFields,sillyTavernPersonaImport} from '@tavern/contracts'
import {ensure,type PersonaRevision} from '@tavern/core'
import {hash} from './index.ts'

export function decodePersona(input:unknown){
  const {key,name,descriptor,defaultPersona,avatar,characters}=sillyTavernPersonaImport.parse(input)
  const clean=safeTree(readJson(new TextEncoder().encode(descriptor)),true)
  const data=clean.value
  ensure(data&&typeof data==='object'&&!Array.isArray(data),'persona-format')
  const fields=personaFields.parse({name,avatar,description:data.description??'',
    background:'',appearance:'',personality:'',privateNotes:''})
  const warnings:string[]=[]
  if(clean.redacted||clean.scriptOmitted)warnings.push('filtered')
  if(data.lorebook)warnings.push('lorebook')
  const known=['description','position','role','depth','title','lorebook','connections']
  if(Object.keys(data).some(key=>!known.includes(key)))warnings.push('metadata')
  let placement:PersonaRevision['placement']
  // SillyTavern normalizes deprecated AFTER_CHAR (1) to IN_PROMPT.
  const position=data.position??0
  if(position===9)placement={mode:'disabled'}
  else if(position===4){
    const role=data.role??0,depth=data.depth??2
    if(typeof depth==='number'&&Number.isSafeInteger(depth)&&depth>=0&&(role===0||role===1||role===2))
      placement={mode:'depth',depth,role:(['system','user','assistant'] as const)[role]}
    else warnings.push('position')
  }else if(position!==0&&position!==1)warnings.push('position')
  const fingerprint=hash([key,name,avatar,JSON.stringify(data,(_,value)=>
    value&&typeof value==='object'&&!Array.isArray(value)?
      Object.fromEntries(Object.keys(value).sort().map(k=>[k,value[k]])):value)])
  return {fields,placement,warnings,characters,imported:{key,name,descriptor:data,defaultPersona,fingerprint}}
}
