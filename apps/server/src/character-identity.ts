import type {Narrative} from './index.ts'
import {requestMessageUnits} from '@tavern/prompt-engine'

type Names={readonly user:string;readonly char:string}
type Inputs=Pick<ReturnType<Narrative['context']>,'configuration'|'character'|'persona'>

/** Use the revisions selected for this compilation, not current library defaults. */
// Without a persona the name is "User", as in SillyTavern: cards use it where a name goes, in any language.
export function identityNames({character,persona}:Inputs,legacy:Names):Names {
  return {
    user:persona?.revision.fields.name??(persona===undefined?legacy.user:'User'),
    char:character?.fields.name??legacy.char
  }
}

/** Flat identity tokens in imported prose; never invoke the preset macro runtime. */
export function projectIdentity(text:string,names:Names,limit=requestMessageUnits):string|null {
  const braces=/\{\{|\}\}/g
  let depth=0,start=0,copied=0,units=0
  const parts:string[]=[]
  for(let match=braces.exec(text);match;match=braces.exec(text)){
    if(match[0]==='{{'){
      if(depth++===0)start=match.index
      continue
    }
    if(depth===0||--depth!==0)continue
    if(text[start-1]==='\\')continue
    const key=/^\s*(user|char)\s*$/i.exec(text.slice(start+2,match.index))?.[1]?.toLowerCase()
    if(key!=='user'&&key!=='char')continue
    units+=start-copied+names[key].length
    if(units>limit)return null
    parts.push(text.slice(copied,start),names[key])
    copied=braces.lastIndex
  }
  if(units+text.length-copied>limit)return null
  return parts.length?parts.join('')+text.slice(copied):text
}

export function projectOpening({configuration,character}:Inputs,names:Names):string|null|undefined {
  const opening=configuration?.opening
  if(opening?.kind==='empty')return
  const text=opening&&'text' in opening?opening.text:character?.fields.firstMessage
  return text?.trim()?projectIdentity(text,names):undefined
}
