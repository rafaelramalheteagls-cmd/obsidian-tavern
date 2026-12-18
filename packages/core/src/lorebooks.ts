import type {Json,LibraryState} from './characters.ts'

export const lorebookFileLimit=1024*1024
export const lorebookEntryLimit=1024
export const lorebookBindingLimit=32
export const lorebookDialects=['sillytavern-1.19.1','card-v2','card-v3'] as const
export type LorebookDialect=(typeof lorebookDialects)[number]
export type LorebookPin={book:string;revision:string}
export type RuntimeLore={
  consent:string;pins:LorebookPin[];budget:number;used:number
  decisions:(LorebookPin & {entry:string;match:string;unsupported:string|null;reason:string;final:string;cost:number|null;order:number
    placement:{position:string;role:string;depth:number|null}|null;position:number|null})[]
}
export type LoreProvenance={digest:string;payload:string;runtime:RuntimeLore}
export type LorebookDiagnostic={
  path:string
  reason:'unsupported-value'|'unmapped-fields'|'private-data-removed'|'scripts-removed'|'no-target-field'|'required-target-field'|'target-default'|'inert-default'
}
export type Lorebook={id:string;revision:string;archived:boolean;epoch:number}
export type LorebookRevision={
  id:string;book:string;prior:string|null;number:number;created:number
  dialect:LorebookDialect
  details:{name?:string;description?:string}
  card:Record<string,Json>
  unmapped:Record<string,Json>
  entries:{id:string;value:Record<string,Json>}[]
  source:{kind:'native'|'json'|'character';digest?:string;diagnostics:LorebookDiagnostic[]}
}
export type LorebookState={lorebooks:Record<string,Lorebook>;lorebookRevisions:Record<string,LorebookRevision>}
export const emptyLorebooks=():LorebookState=>({lorebooks:{},lorebookRevisions:{}})
export interface LorebookRepository {
  readLorebooks():LorebookState
  writeLorebooks<T>(change:(state:LorebookState)=>T):T
  // One commit for changes that create a book and pin it to a character revision.
  writeLibraryLorebooks?<T>(change:(library:LibraryState,lorebooks:LorebookState)=>T):T
}
