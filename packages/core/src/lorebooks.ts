import type {Json,LibraryState} from './characters.ts'
import {loreBudgetLimit,modelContextLimit} from './models.ts'

export const lorebookFileLimit=1024*1024
export const lorebookEntryLimit=1024
export const lorebookBindingLimit=32
export const lorebookDialects=['sillytavern-1.19.1','card-v2','card-v3'] as const
export type LorebookDialect=(typeof lorebookDialects)[number]
export type LorebookPin={book:string;revision:string}
// Session runtime settings. A chat without its own settings follows the default: a tenth of the input space, so that a
// scene with several characters keeps their entries while a small context is not filled with lore. It was 512 tokens.
export type LoreSettings={
  budget:{kind:'tokens';tokens:number}|{kind:'percent';percent:number;cap:number} // cap 0 means none
  scanDepth:number|null // null keeps the built-in default (6); book and entry values take precedence
  recursion:{enabled:boolean;maxSteps:number}
}
export const loreInputLimit=(available:number)=>Math.min(modelContextLimit,Math.max(0,Math.floor(available)))
export const loreRecursionLimit=10
export const defaultLoreSettings:LoreSettings={budget:{kind:'percent',percent:10,cap:4096},scanDepth:null,recursion:{enabled:false,maxSteps:3}}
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
/** Who an entry applies to. The names are the ones SillyTavern 1.20 writes: a character's file name, a tag id or a persona's avatar file. */
export const loreFilterKinds=['character','tag','persona'] as const
export const loreFilterStates=['oneOf','required','excluded'] as const
export type LoreFilterItem={type:(typeof loreFilterKinds)[number];name:string;state:(typeof loreFilterStates)[number]}
export const loreFilterLimit=256
/** The names that stand for the active character, its tags and the active persona. */
export type LoreIdentity={readonly character:readonly string[];readonly tag:readonly string[];readonly persona:readonly string[]}
/** Where each format keeps the filter. It stays in the preserved metadata, so an untouched entry exports unchanged. */
export const loreFilterField=(dialect:LorebookDialect)=>dialect==='sillytavern-1.19.1'?
  {bag:'unmapped',name:'characterFilter'} as const:{bag:'unmappedExtensions',name:'character_filter'} as const
/** Reads the 1.20 list or the earlier {isExclude,names,tags} form. Null means a filter that cannot be understood. */
export function loreFilter(value:unknown):LoreFilterItem[]|null{
  if(value===undefined||value===null)return []
  const items:LoreFilterItem[]=[]
  const add=(type:unknown,name:unknown,state:LoreFilterItem['state'])=>{
    const kind=loreFilterKinds.find(item=>item===type)
    if(!kind||typeof name!=='string'||!name||name.length>512||items.length>=loreFilterLimit)return false
    items.push({type:kind,name,state})
    return true
  }
  if(Array.isArray(value))return value.every(item=>!!item&&typeof item==='object'&&add(item.type,item.name,
    loreFilterStates.find(state=>state===item.state)??(item.exclude===true?'excluded':'oneOf')))?items:null
  if(typeof value!=='object')return null
  const {isExclude,names,tags,...rest}=value as Record<string,unknown>
  if(Object.keys(rest).length||isExclude!==undefined&&typeof isExclude!=='boolean'||
    [names,tags].some(list=>list!==undefined&&!Array.isArray(list)))return null
  const characters=(names??[]) as unknown[],labels=(tags??[]) as unknown[]
  // Names together with tags meant "one of these characters, and also tagged"; each kind alone meant "any of these".
  const tagged=isExclude?'excluded':characters.length?'required':'oneOf'
  return characters.every(name=>add('character',name,isExclude?'excluded':'oneOf'))&&labels.every(name=>add('tag',name,tagged))?items:null
}
/** SillyTavern names tags by an internal id, which says nothing here. Whether the character has that tag cannot be known. */
export const unknownFilterTag=({type,name}:LoreFilterItem)=>type==='tag'&&
  /^(?:\d{10,}|[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12})$/i.test(name)
// A SillyTavern file name is the character's name without the characters a file cannot have.
const filterName=(name:string)=>name.normalize('NFKC').replace(/[\/\\?<>:*|"\p{Cc}]/gu,'').replace(/\s+/g,' ').trim().toLowerCase()
export function passesLoreFilter(items:readonly LoreFilterItem[],identity:LoreIdentity|undefined){
  const active=Object.fromEntries(loreFilterKinds.map(kind=>[kind,new Set((identity?.[kind]??[]).map(filterName).filter(Boolean))]))
  const matches=(item:LoreFilterItem)=>active[item.type]!.has(filterName(item.name))
  const of=(state:LoreFilterItem['state'])=>items.filter(item=>item.state===state)
  const any=of('oneOf')
  return !of('excluded').some(matches)&&of('required').every(matches)&&(!any.length||any.some(matches))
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
