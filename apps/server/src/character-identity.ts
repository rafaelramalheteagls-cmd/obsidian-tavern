import type {Narrative} from './index.ts'
import {projectNames} from '@tavern/contracts'
import {namedLine} from '@tavern/chat-engine'
import {requestMessageUnits} from '@tavern/prompt-engine'

type Names={readonly user:string;readonly char:string}
type Inputs=Pick<ReturnType<Narrative['context']>,'configuration'|'character'|'persona'|'group'>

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
  return projectNames(text,names,limit)
}

/** In a group the opening belongs to the character the chat started with, whoever speaks now. */
export function projectOpening({configuration,character,group}:Inputs,names:Names):string|null|undefined {
  const opening=configuration?.opening
  if(opening?.kind==='empty')return
  const text=opening&&'text' in opening?opening.text:(group?group.opener:character)?.fields.firstMessage
  return text?.trim()?projectIdentity(text,group?.opener?{...names,char:group.opener.fields.name}:names):undefined
}
/** The opening as the AI reads it: a group names who said it, like every other reply. */
export function promptOpening(context:Inputs,names:Names){
  const text=projectOpening(context,names),opener=context.group?.opener
  return text&&opener?namedLine(opener.fields.name,text,requestMessageUnits):text
}
