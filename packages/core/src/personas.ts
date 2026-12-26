export type PersonaFields={
  name:string
  avatar:string|null
  description:string
  background:string
  appearance:string
  personality:string
  privateNotes:string
}
export type Persona={
  id:string
  revision:string
  created:number
  archived:boolean
  /** Deleted by the owner, hidden everywhere, and stored only because a chat still uses a revision. */
  deleted?:true
  tags:string[]
  /** A second name that tells personas apart in lists. Prompts never carry it. Empty when the owner cleared an imported one. */
  label?:string
  connectedCharacters?:string[]
}
export type PersonaRevision={
  id:string
  persona:string
  prior:string|null
  number:number
  created:number
  fields:PersonaFields
  placement?:{mode:'disabled'}|{mode:'depth';depth:number;role:'system'|'user'|'assistant'}
  // Only the initial immutable revision carries the original import.
  imported?:{key:string;name:string;descriptor:unknown;defaultPersona:boolean;fingerprint:string}
}
export type PersonaState={
  personas:Record<string,Persona>
  personaRevisions:Record<string,PersonaRevision>
  personaDefaults:Record<string,{id:'global';persona:string|null}>
}
export interface PersonaRepository {
  readPersonas():PersonaState
  writePersonas<T>(change:(state:PersonaState)=>T):T
}
export const personaLabelLimit=100
/** The second name of a persona: the owner's, or else the title it had in SillyTavern. */
export function personaLabel(state:Pick<PersonaState,'personaRevisions'>,persona:Persona):string|undefined{
  if(persona.label!==undefined)return persona.label||undefined
  let first=state.personaRevisions[persona.revision]
  while(first?.prior)first=state.personaRevisions[first.prior]
  const title=(first?.imported?.descriptor as {title?:unknown}|null|undefined)?.title
  return typeof title==='string'?title.replace(/\s+/g,' ').trim().slice(0,personaLabelLimit).trim()||undefined:undefined
}
export const emptyPersonas=():PersonaState=>({personas:{},personaRevisions:{},personaDefaults:{}})

export type PersonaSelection={character?:string|null;sessionOverride?:string|null;campaignDefault?:string|null}
export type PersonaBinding={source:'session'|'campaign'|'global';revision:string}
export type PersonaResolution=PersonaBinding|{source:'none';revision:null}

/** Resolve eligible current heads for a new session. A saved binding is used directly thereafter. */
export function resolvePersona(state:PersonaState,selection:PersonaSelection={}):PersonaResolution {
  const character=selection.character
  const connected=character?Object.values(state.personas).filter(p=>!p.archived&&p.connectedCharacters?.includes(character)):[]
  const candidates=[
    ['session',selection.sessionOverride],
    ['campaign',selection.campaignDefault],
    ['session',connected.length===1?connected[0]!.id:null],
    ['global',state.personaDefaults.global?.persona]
  ] as const
  for(const [source,id] of candidates){
    if(!id||!Object.hasOwn(state.personas,id))continue
    const persona=state.personas[id]!
    if(!persona.archived&&state.personaRevisions[persona.revision]?.persona===id)return {source,revision:persona.revision}
  }
  return {source:'none',revision:null}
}
