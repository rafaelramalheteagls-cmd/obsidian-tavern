import type {Json,LibraryState} from './characters.ts'
import {loreBudgetLimit,modelContextLimit} from './models.ts'

export const lorebookFileLimit=1024*1024
export const lorebookEntryLimit=1024
export const lorebookBindingLimit=32
export const lorebookDialects=['sillytavern-1.19.1','card-v2','card-v3'] as const
export type LorebookDialect=(typeof lorebookDialects)[number]
export type LorebookPin={book:string;revision:string}
// Session runtime settings. The default reproduces the original fixed 512-token budget without recursion.
export type LoreSettings={
  budget:{kind:'tokens';tokens:number}|{kind:'percent';percent:number;cap:number} // cap 0 means none
  scanDepth:number|null // null keeps the built-in default (6); book and entry values take precedence
  recursion:{enabled:boolean;maxSteps:number}
}
export const loreInputLimit=(available:number)=>Math.min(modelContextLimit,Math.max(0,Math.floor(available)))
export const loreRecursionLimit=10
export const defaultLoreSettings:LoreSettings={budget:{kind:'tokens',tokens:512},scanDepth:null,recursion:{enabled:false,maxSteps:3}}
const natural=(value:unknown,max:number):value is number=>Number.isSafeInteger(value)&&(value as number)>=0&&(value as number)<=max
const shaped=(value:unknown,keys:string[]):value is Record<string,unknown>=>!!value&&typeof value==='object'&&!Array.isArray(value)&&
  Object.keys(value).length===keys.length&&keys.every(key=>Object.hasOwn(value,key))
export function validLoreSettings(value:unknown):value is LoreSettings{
  if(!shaped(value,['budget','scanDepth','recursion']))return false
  const {budget,scanDepth,recursion}=value
  return (shaped(budget,['kind','tokens'])&&budget.kind==='tokens'&&natural(budget.tokens,loreBudgetLimit)||
    shaped(budget,['kind','percent','cap'])&&budget.kind==='percent'&&natural(budget.percent,100)&&natural(budget.cap,loreBudgetLimit))&&
    (scanDepth===null||natural(scanDepth,128))&&shaped(recursion,['enabled','maxSteps'])&&typeof recursion.enabled==='boolean'&&
    natural(recursion.maxSteps,loreRecursionLimit)&&(!recursion.enabled||recursion.maxSteps>0)
}
/** Lore budget in tokens for the prompt input that remains after output and margin. Never exceeds that input. */
export function loreBudget(settings:LoreSettings|undefined,available:number){
  const budget=(settings??defaultLoreSettings).budget
  const room=loreInputLimit(available)
  if(budget.kind==='tokens')return Math.min(budget.tokens,room)
  const share=Math.floor(room*budget.percent/100)
  return budget.cap>0?Math.min(share,budget.cap):share
}
// Runtime equivalence for legacy embedded card metadata at the pinned
// SillyTavern converter. Keep the source fields intact for same-dialect export.
export function inertEmbeddedLoreField(path:string,value:unknown,settings:{probability?:unknown;selectiveLogic?:unknown;group?:unknown}){
  switch(path){
    // The converter orders by insertion_order, not the card priority.
    case 'card/priority':return typeof value==='number'&&Number.isFinite(value)
    // The legacy top-level values are safe only when neutral or redundant
    // with the effective extensions the converter actually reads.
    case 'unmapped/probability':return value===100||typeof value==='number'&&Number.isFinite(value)&&value===settings.probability
    case 'unmapped/selectiveLogic':return value===0||typeof value==='number'&&Number.isInteger(value)&&value===settings.selectiveLogic
    case 'unmappedExtensions/weight':return typeof value==='number'&&Number.isFinite(value)&&
      (settings.group===undefined||typeof settings.group==='string'&&!settings.group.trim())
    case 'unmappedExtensions/displayIndex':return typeof value==='number'&&Number.isSafeInteger(value)&&value>=0
    case 'unmappedExtensions/characterFilter':return value===null
    // These spellings are not activation rules in the converter. The
    // recognized snake-case exclude_recursion is still enforced.
    case 'unmappedExtensions/excludeRecursion':case 'unmappedExtensions/linked':case 'unmappedExtensions/embedded':
      return typeof value==='boolean'
    default:return false
  }
}
export type RuntimeLore={
  consent:string;pins:LorebookPin[];budget:number;used:number
  settings?:LoreSettings
  inputLimit?:number // absent only in historical records
  decisions:(LorebookPin & {entry:string;match:string;unsupported:string|null;reason:string;final:string;cost:number|null;order:number
    placement:{position:string;role:string;depth:number|null}|null;position:number|null})[]
}
export type LoreProvenance={digest:string;payload:string;runtime:RuntimeLore}
export type LorebookDiagnostic={
  path:string
  reason:'unsupported-value'|'unmapped-fields'|'private-data-removed'|'scripts-removed'|'no-target-field'|'required-target-field'|'target-default'|'inert-default'
}
export type Lorebook={id:string;revision:string;archived:boolean;epoch:number;deleted?:true}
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
