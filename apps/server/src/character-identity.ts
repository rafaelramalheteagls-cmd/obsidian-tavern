import type {Narrative} from './index.ts'
import {withoutTrackers} from '@tavern/core'
import {projectNames} from '@tavern/contracts'
import {narrator,project,type Cast} from '@tavern/character-engine'
import {namedLine} from '@tavern/chat-engine'
import {requestMessageUnits} from '@tavern/prompt-engine'

type Names={readonly user:string;readonly char:string}
type Inputs=Pick<ReturnType<Narrative['context']>,'configuration'|'character'|'persona'|'group'>&{mode?:string}

/**
 * The scripted sample chat, whose cast no other chat may get. It has no character and the opening that comes with the app:
 * every other chat without a character has an opening of its own, or none, also when its character was taken out.
 */
export const isSample=({configuration,character}:Pick<Inputs,'configuration'|'character'>)=>!character&&
  (!configuration||!configuration.characterRevision&&configuration.opening.kind==='original')
/** The names and texts used where the chat has no character or persona of its own. */
export const castOf=(inputs:Pick<Inputs,'configuration'|'character'>,actor='guide'):Cast=>
  inputs.character||isSample(inputs)?project(actor):narrator(actor)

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
  const said=projectOpening(context,names),opener=context.group?.opener,text=said&&context.mode==='impersonate'?withoutTrackers(said)||said:said
  return text&&opener?namedLine(opener.fields.name,text,requestMessageUnits):text
}
