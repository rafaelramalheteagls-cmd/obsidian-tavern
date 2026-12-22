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
