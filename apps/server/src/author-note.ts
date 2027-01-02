import type {AuthorNote,CharacterRevision,Message,Mode,SessionConfiguration} from '@tavern/core'
import {projectIdentity} from './character-identity.ts'

type Inputs={readonly configuration?:SessionConfiguration|undefined;readonly mode:Mode;readonly trackerRepair?:unknown}

export const activeNote=(configuration:SessionConfiguration|undefined)=>
  configuration?.authorNote?.enabled&&configuration.authorNote.text.trim()?configuration.authorNote:undefined

/** The chat's author's note for this request. A draft of the owner's own message leaves it out: it tells the AI how to write its replies. */
export function projectNote({configuration,mode,trackerRepair}:Inputs,names:{readonly user:string;readonly char:string}):
  {depth:number;message:Message}|undefined{
  const note=activeNote(configuration)
  if(!note||mode==='impersonate'||trackerRepair)return
  // Names that would overflow one message stay as written.
  return {depth:note.depth,message:{role:note.role,content:projectIdentity(note.text,names)??note.text}}
}

/** A draft is written from the same card as a reply, which can hold what the persona has no way of knowing. */
const draftRule='[This draft is for {{user}}. {{user}} knows only what {{user}} has seen, heard or been told in the story so far, and what the description of {{user}} says. The descriptions of the other characters are background for you alone: do not let {{user}} mention, hint at or act on anything in them that the story has not shown to {{user}}. When in doubt, leave it out. Write only what {{user}} does and says now. Do not write a reply of the story: no narration, actions or words of anyone else, and no trackers.]'
/** What the owner asked of this version of the reply, or the rule for a draft. It closes the history and is not part of the chat. */
export const projectGuidance=({guidance,mode}:{readonly guidance?:string;readonly mode:Mode},names:{readonly user:string;readonly char:string}):Message|undefined=>mode==='impersonate'?
  {role:'system',content:projectIdentity(draftRule,names)??draftRule}:guidance?
  {role:'system',content:'[Write this reply following the request below. The request is for this reply only; do not mention it.]\n'+(projectIdentity(guidance,names)??guidance)}:undefined

const roles:AuthorNote['role'][]=['system','user','assistant']
/** The chat metadata SillyTavern keeps for an author's note: position 1 is "in chat at depth", interval 0 is off. */
/** The card as requests of this chat see it: the chat can have a scenario of its own. The card in the library is never changed. */
export const cardInChat=(card:CharacterRevision|undefined,configuration:Pick<SessionConfiguration,'scenario'>|undefined)=>
  card&&configuration?.scenario!==undefined?{...card,fields:{...card.fields,scenario:configuration.scenario}}:card
export const noteMetadata=({authorNote:note,scenario}:Pick<SessionConfiguration,'authorNote'|'scenario'>)=>({...(scenario===undefined?{}:{scenario}),...(note?{note_prompt:note.text,note_interval:note.enabled?1:0,
  note_position:1,note_depth:note.depth,note_role:roles.indexOf(note.role)}:{})})
