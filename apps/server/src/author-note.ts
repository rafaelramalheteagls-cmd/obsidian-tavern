import type {AuthorNote,Message,Mode,SessionConfiguration} from '@tavern/core'
import {projectIdentity} from './character-identity.ts'

type Inputs={readonly configuration?:SessionConfiguration|undefined;readonly mode:Mode;readonly trackerRepair?:unknown}

export const activeNote=(configuration:SessionConfiguration|undefined)=>
  configuration?.authorNote?.enabled&&configuration.authorNote.text.trim()?configuration.authorNote:undefined

/** The chat's author's note for this request. A draft of the owner's own message leaves it out, as it does the character card. */
export function projectNote({configuration,mode,trackerRepair}:Inputs,names:{readonly user:string;readonly char:string}):
  {depth:number;message:Message}|undefined{
  const note=activeNote(configuration)
  if(!note||mode==='impersonate'||trackerRepair)return
  // Names that would overflow one message stay as written.
  return {depth:note.depth,message:{role:note.role,content:projectIdentity(note.text,names)??note.text}}
}

const roles:AuthorNote['role'][]=['system','user','assistant']
/** The chat metadata SillyTavern keeps for an author's note: position 1 is "in chat at depth", interval 0 is off. */
export const noteMetadata=(note:AuthorNote|undefined)=>note?{note_prompt:note.text,note_interval:note.enabled?1:0,
  note_position:1,note_depth:note.depth,note_role:roles.indexOf(note.role)}:{}
