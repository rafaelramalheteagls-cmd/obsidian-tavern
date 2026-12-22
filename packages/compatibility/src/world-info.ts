import {ensure,inertEmbeddedLoreField,loreFilter,loreFilterField,lorebookFileLimit,type Json} from '@tavern/core'
import {isObject,object,readJson,safeTree,type JsonObject} from './json.ts'

export type WorldInfoDialect='sillytavern-1.19.1'|'card-v2'|'card-v3'
export type WorldInfoDiagnostic={
  path:string
  reason:'target-default'|'inert-default'|'unsupported-value'|'unmapped-fields'|'private-data-removed'|'scripts-removed'|'no-target-field'|'required-target-field'
}

const standalone='sillytavern-1.19.1'
const entryLimit=1024
const string=(value:unknown):value is string=>typeof value==='string'
const boolean=(value:unknown):value is boolean=>typeof value==='boolean'
const number=(value:unknown):value is number=>typeof value==='number'&&Number.isFinite(value)
const count=(value:unknown):value is number=>number(value)&&Number.isSafeInteger(value)&&value>=0
const strings=(value:unknown):value is string[]=>Array.isArray(value)&&value.length<=entryLimit&&value.every(string)
const nullable=<T>(check:(value:unknown)=>value is T)=>(value:unknown):value is T|null=>value===null||check(value)
const recursionDelay=(value:unknown):value is number|boolean=>count(value)||boolean(value)
const logicValues=[0,1,2,3] as const

// The keys are standalone names. Embedded equivalents use the pinned converter's extensions.
const stFields={
  excludeRecursion:boolean, preventRecursion:boolean, delayUntilRecursion:recursionDelay,
  probability:number, useProbability:boolean, depth:count, group:string, groupOverride:boolean,
  groupWeight:number, scanDepth:nullable(count), caseSensitive:nullable(boolean),
  matchWholeWords:nullable(boolean), useGroupScoring:nullable(boolean),
  sticky:nullable(count), cooldown:nullable(count), delay:nullable(count),
  matchPersonaDescription:boolean, matchCharacterDescription:boolean, matchCharacterPersonality:boolean,
  matchCharacterDepthPrompt:boolean, matchScenario:boolean, matchCreatorNotes:boolean,
  triggers:strings, ignoreBudget:boolean, displayIndex:number
}
type ValidatedFields<T>={ [K in keyof T]?:T[K] extends (value:unknown)=>value is infer V?V:never }
const extensionNames:Record<keyof typeof stFields,string>={
  excludeRecursion:'exclude_recursion', preventRecursion:'prevent_recursion', delayUntilRecursion:'delay_until_recursion',
  probability:'probability', useProbability:'useProbability', depth:'depth', group:'group', groupOverride:'group_override',
  groupWeight:'group_weight', scanDepth:'scan_depth', caseSensitive:'case_sensitive',
  matchWholeWords:'match_whole_words', useGroupScoring:'use_group_scoring',
  sticky:'sticky', cooldown:'cooldown', delay:'delay',
  matchPersonaDescription:'match_persona_description', matchCharacterDescription:'match_character_description',
  matchCharacterPersonality:'match_character_personality', matchCharacterDepthPrompt:'match_character_depth_prompt',
  matchScenario:'match_scenario', matchCreatorNotes:'match_creator_notes',
  triggers:'triggers', ignoreBudget:'ignore_budget', displayIndex:'display_index'
}
const sharedFields={comment:string,constant:boolean,selective:boolean}
const cardEntryFields={name:string,priority:number,case_sensitive:boolean}
const cardBookFields={scan_depth:count,token_budget:count,recursive_scanning:boolean}
const bookFields={name:string,description:string}
const unsupportedStFields={outletName:string,automationId:string,vectorized:boolean}
// Pinned 1.19.1 template defaults with no runtime effect. Other values remain unsupported.
const inertDefaults:Record<keyof typeof unsupportedStFields,Json>={outletName:'',automationId:'',vectorized:false}
const unsupportedExtensions={outletName:'outlet_name',automationId:'automation_id',vectorized:'vectorized'}
const positions=['before-character','after-character','authors-note-start','authors-note-end','at-depth',
  'examples-start','examples-end'] as const
const cardPositions=['before_char','after_char'] as const
const roles=['system','user','assistant'] as const
const triggers=['normal','continue','impersonate','swipe','regenerate','quiet']

type FieldReader=(value:unknown)=>boolean
function take<T extends Json>(source:JsonObject,key:string,check:(value:unknown)=>value is T,path:string):T|undefined {
  const value=source[key]
  ensure(value===undefined||check(value),`world-info-field ${path}/${key}`)
  delete source[key]
  return value as T|undefined
}

function fields<T extends Record<string,FieldReader>>(source:JsonObject,checks:T,path:string,names?:Record<keyof T,string>) {
  const result:JsonObject={}
  for(const key in checks){
    const sourceKey=names?.[key]??key
    const value=take(source,sourceKey,checks[key] as (value:unknown)=>value is Json,path)
    if(value!==undefined)result[key]=value
  }
  return result as ValidatedFields<T>
}

type EntryIdentity=Readonly<{
  bookId:string
  entry:{kind:'uid';value:string}|{kind:'index';value:number}
}>
export type WorldInfoEntry={
  identity:EntryIdentity
  uid?:number|string
  keys:string[]
  content:string
  enabled?:boolean
  order?:number
  secondaryKeys?:string[]
  position?:typeof positions[number]
  cardPosition?:typeof cardPositions[number]
  role?:typeof roles[number]
  useRegex?:boolean
  shared:ValidatedFields<typeof sharedFields>
  card:ValidatedFields<typeof cardEntryFields>
  settings:ValidatedFields<typeof stFields> & {selectiveLogic?:typeof logicValues[number]}
  unmapped:JsonObject
  unmappedExtensions:JsonObject
}
export type WorldInfoBook={
  dialect:WorldInfoDialect
  bookId:string
  executionAllowed:false
  entries:WorldInfoEntry[]
  details:ValidatedFields<typeof bookFields>
  card:ValidatedFields<typeof cardBookFields>
  unmapped:JsonObject
  diagnostics:WorldInfoDiagnostic[]
}

function checkDialect(dialect:WorldInfoDialect) {
  ensure(dialect===standalone||dialect==='card-v2'||dialect==='card-v3','world-info-dialect')
}

function report(diagnostics:WorldInfoDiagnostic[],path:string,reason:WorldInfoDiagnostic['reason']){
  diagnostics.push({path,reason})
}

function reportUnmapped(diagnostics:WorldInfoDiagnostic[],source:JsonObject,path:string){
  if(Object.keys(source).length)report(diagnostics,path,'unmapped-fields')
}

function sanitize(input:Json,diagnostics:WorldInfoDiagnostic[]){
  const cleaned=safeTree(input,true)
  if(cleaned.redacted)report(diagnostics,'/','private-data-removed')
  if(cleaned.scriptOmitted)report(diagnostics,'/','scripts-removed')
  return cleaned.value
}

function enumField<T extends string|number,V extends string|number>(
  source:JsonObject,key:string,check:(value:unknown)=>value is T,lookup:(value:T)=>V|undefined,
  path:string,diagnostics:WorldInfoDiagnostic[]
):V|undefined {
  const value=source[key]
  if(value===undefined)return
  ensure(check(value),`world-info-field ${path}/${key}`)
  const mapped=lookup(value)
  if(mapped===undefined)report(diagnostics,`${path}/${key}`,'unsupported-value')
  else delete source[key]
  return mapped
}

export function keyedCardEntry(value:Json|undefined,key:string){
  const entry=object(value,'card-lorebook')
  if(entry.id===undefined)entry.id=String(Number(key))===key&&Number.isSafeInteger(Number(key))?Number(key):key
  ensure(String(entry.id)===key,'card-lorebook')
  return entry
}

// Keep unknown declarations in the unmapped bag, which blocks runtime projection.
export function normalizePlacement(entry:JsonObject){
  if(entry.position===0||entry.position==='0')entry.position='before_char'
  else if(entry.position===1||entry.position==='1')entry.position='after_char'
  else if(typeof entry.position==='number'&&isObject(entry.extensions)&&
    (entry.extensions.position===undefined||entry.extensions.position===entry.position)){
    entry.extensions.position=entry.position
    delete entry.position
  }else return false
  return true
}

function readEntry(raw:Json,dialect:WorldInfoDialect,bookId:string,index:number,diagnostics:WorldInfoDiagnostic[]):WorldInfoEntry {
  const path=`/entries/${index}`
  const st=dialect===standalone
  const unmapped=object(raw,`world-info-entry ${path}`)
  // Standalone extensions may be independent of the flattened fields.
  if(!st){
    if(unmapped.extensions===undefined)unmapped.extensions={}
    normalizePlacement(unmapped)
  }
  const extensions=st?unmapped:object(take(unmapped,'extensions',isObject,path),`world-info-extensions ${path}`)
  const extensionPath=st?path:`${path}/extensions`
  const uid=take(unmapped,st?'uid':'id',(value):value is number|string=>
    number(value)||((st||dialect==='card-v3')&&string(value)&&value.length>0&&value!=='[redacted]'),path)
  const keys=take(unmapped,st?'key':'keys',strings,path)
  const content=take(unmapped,'content',string,path)
  const order=take(unmapped,st?'order':'insertion_order',number,path)
  const enabled=take(unmapped,st?'disable':'enabled',boolean,path)
  if(dialect==='card-v3'&&unmapped.use_regex===undefined){
    unmapped.use_regex=false
    report(diagnostics,path+'/use_regex','target-default')
  }
  const useRegex=dialect==='card-v3'?take(unmapped,'use_regex',boolean,path):undefined
  ensure(keys!==undefined&&content!==undefined&&(st?uid!==undefined:order!==undefined&&enabled!==undefined)
    &&(dialect!=='card-v3'||useRegex!==undefined),`world-info-required ${path}`)

  const secondaryKeys=take(unmapped,st?'keysecondary':'secondary_keys',strings,path)
  if(typeof extensions.position==='string'&&/^[0-7]$/.test(extensions.position))extensions.position=Number(extensions.position)
  if(extensions.position==='before_char')extensions.position=0
  if(extensions.position==='after_char')extensions.position=1
  const cardPosition=st?undefined:enumField(unmapped,'position',(value):value is string|number=>string(value)||number(value),
    raw=>cardPositions.find(position=>position===raw),path,diagnostics)
  const position=enumField(extensions,'position',(value):value is string|number=>string(value)||number(value),
    raw=>number(raw)?positions[raw]:positions.find(position=>position===raw),extensionPath,diagnostics)
  // Preserve explicit null as metadata. It must never imply a system role; it is inert outside depth placement.
  const relative=position!=='at-depth'&&extensions.position===undefined&&unmapped.position===undefined
  if(extensions.role===null)report(diagnostics,extensionPath+'/role',relative?'inert-default':'unsupported-value')
  const role=extensions.role===null?undefined:enumField(extensions,'role',number,raw=>roles[raw],extensionPath,diagnostics)
  const logic=enumField(extensions,'selectiveLogic',number,raw=>logicValues.find(value=>value===raw),extensionPath,diagnostics)
  const settings:WorldInfoEntry['settings']=fields(extensions,stFields,extensionPath,st?undefined:extensionNames)
  if(logic!==undefined)settings.selectiveLogic=logic
  if(settings.triggers?.some(trigger=>!triggers.includes(trigger)))report(diagnostics,`${extensionPath}/triggers`,'unsupported-value')
  if(useRegex===true)report(diagnostics,`${path}/use_regex`,'unsupported-value')
  for(const key of Object.keys(unsupportedStFields) as (keyof typeof unsupportedStFields)[]){
    const field=st?key:unsupportedExtensions[key]
    if(extensions[field]===undefined)continue
    ensure(unsupportedStFields[key](extensions[field]),`world-info-field ${extensionPath}/${field}`)
    report(diagnostics,`${extensionPath}/${field}`,extensions[field]===inertDefaults[key]?'inert-default':'unsupported-value')
  }
  const shared=fields(unmapped,sharedFields,path)
  const card=st?{}:fields(unmapped,cardEntryFields,path)
  const unmappedExtensions=st?{}:extensions
  if(st)reportUnmapped(diagnostics,unmapped,path)
  else{
    // Report exact, inert fields without moving or discarding their originals.
    if(inertEmbeddedLoreField('card/priority',card.priority,settings))report(diagnostics,path+'/priority','inert-default')
    for(const [bag,values,location] of [['unmapped',unmapped,path],['unmappedExtensions',unmappedExtensions,extensionPath]] as const){
      let unknown=false
      for(const [key,value] of Object.entries(values)){
        if(inertEmbeddedLoreField(bag+'/'+key,value,settings))report(diagnostics,location+'/'+key,'inert-default')
        else unknown=true
      }
      if(unknown)report(diagnostics,location,'unmapped-fields')
    }
  }
  return {identity:{bookId,entry:uid===undefined?{kind:'index',value:index}:{kind:'uid',value:String(uid)}},
    ...(uid===undefined?{}:{uid}),keys,content,...(order===undefined?{}:{order}),
    ...(enabled===undefined?{}:{enabled:st?!enabled:enabled}),...(useRegex===undefined?{}:{useRegex}),
    ...(secondaryKeys===undefined?{}:{secondaryKeys}),...(position===undefined?{}:{position}),
    ...(role===undefined?{}:{role}),...(cardPosition===undefined?{}:{cardPosition}),
    settings,shared,card,unmapped,unmappedExtensions}
}

// The caller supplies an opaque artifact identity and the embedded dialect from its card envelope.
export function decodeWorldInfo(bytes:Uint8Array,dialect:WorldInfoDialect,bookId:string):WorldInfoBook {
  checkDialect(dialect)
  ensure(string(bookId)&&bookId.length>0&&bookId.length<=256&&!safeTree(bookId).redacted,'world-info-book-id')
  let sourceOrder:string[]=[]
  const original=readJson(bytes,lorebookFileLimit,(member,keys)=>{if(member==='entries')sourceOrder=keys})
  const input=object(original,'world-info-book')
  // A card is never read as a world file. Some exporters leave an empty `character_book` beside the entries; that one is inert.
  const book=input.character_book
  const leftover=book===null||isObject(book)&&(Object.keys(book).length===0||Array.isArray(book.entries)&&book.entries.length===0)
  ensure(!('spec' in input)&&!('spec_version' in input)&&(!('character_book' in input)||leftover),'world-info-shape')
  if('character_book' in input)delete input.character_book
  const diagnostics:WorldInfoDiagnostic[]=[]
  const root=object(sanitize(input,diagnostics))
  const raw=root.entries
  delete root.entries
  const st=dialect===standalone
  ensure(isObject(raw)||Array.isArray(raw),'world-info-shape')
  const candidates=isObject(raw)?sourceOrder.map(key=>raw[key]):raw
  ensure(candidates.length<=entryLimit,'world-info-entry-limit')
  if(!st&&isObject(raw))ensure(candidates.every(item=>isObject(item)&&'keys' in item),'world-info-shape')
  const used=new Set<string>()
  const entries=candidates.map((candidate,index)=>{
    ensure(candidate!==undefined,`world-info-entry /entries/${index}`)
    if(!st&&isObject(raw))keyedCardEntry(candidate,sourceOrder[index]!)
    const entry=readEntry(candidate,dialect,bookId,index,diagnostics)
    if(entry.uid!==undefined){
      const key=String(entry.uid)
      ensure(!st||Array.isArray(raw)||sourceOrder[index]===key,`world-info-uid-mismatch /entries/${index}`)
      ensure(!used.has(key),`world-info-duplicate-uid /entries/${index}`)
      used.add(key)
    }
    return entry
  })
  const details=fields(root,bookFields,'')
  const card=st?{}:fields(root,cardBookFields,'')
  if(!st){
    if(root.extensions===undefined)root.extensions={}
    const extensions=object(root.extensions,'world-info-extensions /')
    const {extensions:_,...rest}=root
    reportUnmapped(diagnostics,extensions,'/extensions')
    reportUnmapped(diagnostics,rest,'/')
  }else reportUnmapped(diagnostics,root,'/')
  return {dialect,bookId,executionAllowed:false,entries,details,card,unmapped:root,diagnostics}
}

export type WorldInfoProjection=
  | {ok:true;bytes:Uint8Array;diagnostics:WorldInfoDiagnostic[]}
  | {ok:false;diagnostics:WorldInfoDiagnostic[]}

function writeEntry(entry:WorldInfoEntry,source:WorldInfoDialect,target:WorldInfoDialect,path:string,diagnostics:WorldInfoDiagnostic[]) {
  const same=source===target
  const st=target===standalone
  const item:JsonObject={...(same?entry.unmapped:{}),...entry.shared,content:entry.content}
  const extensions:JsonObject=st?item:{...(same?entry.unmappedExtensions:{})}
  const {selectiveLogic,...settings}=entry.settings
  for(const [name,value] of Object.entries(settings)){
    const field=st?name:extensionNames[name as keyof typeof extensionNames]
    if(value!==undefined)extensions[field]=value
  }
  if(selectiveLogic!==undefined)extensions.selectiveLogic=selectiveLogic
  if(entry.role!==undefined)extensions.role=roles.indexOf(entry.role)
  if(entry.position!==undefined)extensions.position=positions.indexOf(entry.position)

  if(!same){
    // The filter means the same in every format; only its field name changes.
    const {bag,name}=loreFilterField(source),{[name]:filter,...others}=entry[bag]
    const carried=filter!==undefined&&loreFilter(filter)!==null
    if(carried)extensions[loreFilterField(target).name]=filter
    const rest={unmapped:entry.unmapped,unmappedExtensions:entry.unmappedExtensions,...(carried?{[bag]:others}:{})}
    reportUnmapped(diagnostics,rest.unmapped,path)
    reportUnmapped(diagnostics,rest.unmappedExtensions,`${path}/extensions`)
  }
  if(target!=='card-v3'&&entry.useRegex!==undefined)report(diagnostics,`${path}/use_regex`,'no-target-field')
  if(st){
    if(entry.uid===undefined)report(diagnostics,`${path}/uid`,'required-target-field')
    else item.uid=entry.uid
    item.key=entry.keys
    if(entry.enabled!==undefined)item.disable=!entry.enabled
    if(entry.order!==undefined)item.order=entry.order
    if(entry.secondaryKeys!==undefined)item.keysecondary=entry.secondaryKeys
    if(entry.cardPosition!==undefined){
      if(entry.position!==undefined||'position' in entry.unmappedExtensions)
        report(diagnostics,`${path}/position`,'no-target-field')
      else item.position=cardPositions.indexOf(entry.cardPosition)
    }
    for(const key of Object.keys(cardEntryFields) as (keyof typeof cardEntryFields)[]){
      if(entry.card[key]!==undefined)report(diagnostics,`${path}/${key}`,'no-target-field')
    }
  }else{
    Object.assign(item,entry.card,{keys:entry.keys,extensions})
    if(target==='card-v2'&&string(entry.uid))report(diagnostics,`${path}/id`,'no-target-field')
    else if(entry.uid!==undefined)item.id=entry.uid
    if(entry.enabled===undefined)report(diagnostics,`${path}/enabled`,'required-target-field')
    else item.enabled=entry.enabled
    if(entry.order===undefined)report(diagnostics,`${path}/insertion_order`,'required-target-field')
    else item.insertion_order=entry.order
    if(entry.secondaryKeys!==undefined)item.secondary_keys=entry.secondaryKeys
    if(entry.cardPosition!==undefined)item.position=entry.cardPosition
    else if(source===standalone&&(entry.position==='before-character'||entry.position==='after-character')){
      item.position=cardPositions[positions.indexOf(entry.position)]!
      delete extensions.position
    }
    if(target==='card-v3'){
      if(entry.useRegex===undefined)report(diagnostics,`${path}/use_regex`,'required-target-field')
      else item.use_regex=entry.useRegex
    }
  }
  return item
}

// Export the book payload only. Cross-dialect losses require explicit acknowledgment.
export function projectWorldInfo(book:WorldInfoBook,target:WorldInfoDialect,acceptLoss=false):WorldInfoProjection {
  checkDialect(book.dialect)
  checkDialect(target)
  ensure(book.entries.length<=entryLimit,'world-info-entry-limit')
  const diagnostics:WorldInfoDiagnostic[]=[]
  const same=book.dialect===target
  const st=target===standalone
  const root:JsonObject={...(same?book.unmapped:{}),...book.details}
  if(!same){
    const {extensions,...rest}=book.unmapped
    reportUnmapped(diagnostics,rest,'/')
    if(extensions!==undefined&&(!isObject(extensions)||Object.keys(extensions).length))
      report(diagnostics,'/extensions','unmapped-fields')
  }
  if(st){
    for(const key of Object.keys(cardBookFields) as (keyof typeof cardBookFields)[]){
      if(book.card[key]!==undefined)report(diagnostics,`/${key}`,'no-target-field')
    }
  }else{
    root.extensions??={}
    Object.assign(root,book.card)
  }
  root.entries=book.entries.map((entry,index)=>writeEntry(entry,book.dialect,target,`/entries/${index}`,diagnostics))
  const cleaned=object(sanitize(root,diagnostics))
  if(diagnostics.some(item=>item.reason==='required-target-field')||(!same&&diagnostics.length&&!acceptLoss))
    return {ok:false,diagnostics}

  let serialized:string
  if(st){
    const entries=(cleaned.entries as JsonObject[]).map((entry,index)=>{
      // Object serialization would sort integer properties. Keep the entry sequence explicitly.
      const key=String(entry.uid)
      ensure(!safeTree({[key]:null}).redacted&&key!=='[redacted]',`world-info-uid /entries/${index}`)
      return `${JSON.stringify(key)}:${JSON.stringify(entry)}`
    })
    delete cleaned.entries
    const metadata=Object.entries(cleaned).map(([key,value])=>`${JSON.stringify(key)}:${JSON.stringify(value)}`)
    serialized=`{${[...metadata,`"entries":{${entries.join(',')}}`].join(',')}}`
  }else serialized=JSON.stringify(cleaned)
  const bytes=new TextEncoder().encode(serialized)
  // Edits can exceed input bounds or introduce conflicting UIDs. Validate the projected payload too.
  decodeWorldInfo(bytes,target,book.bookId)
  return {ok:true,bytes,diagnostics}
}
