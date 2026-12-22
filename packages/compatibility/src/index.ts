import {characterKinds,ensure,type CardSource,type CharacterFields,type Json} from '@tavern/core'
import {isObject,object,readJson,safeTree,type JsonObject} from './json.ts'
import {decodeWorldInfo,keyedCardEntry,normalizePlacement} from './world-info.ts'
import {cardJsonLimit,type Inflate,isPng,cardFileLimit,rasterPng,scanPng,strictBase64} from './png.ts'

export {attachCard,cardFileLimit,prefetchInflate,type AsyncInflate} from './png.ts'
export type CardFormat=CardSource['format']
export type CardTarget='native'|'v2-json'|'v2-png'|'v3-json'|'v3-png'
const nativeSpec='obsidian_tavern_character'
const fieldMap={
  name:'name',description:'description',personality:'personality',scenario:'scenario',
  firstMessage:'first_mes',exampleDialogue:'mes_example',creatorNotes:'creator_notes',
  systemPrompt:'system_prompt',postHistoryInstructions:'post_history_instructions',
  creator:'creator',characterVersion:'character_version'
} as const
const dataKeys=new Set([...Object.values(fieldMap),'alternate_greetings','tags','extensions','character_book'])
const v3Keys=new Set(['group_only_greetings','nickname','creator_notes_multilingual','source','creation_date','modification_date','assets'])
const rootKeys=new Set(['spec','spec_version','data'])
const ignoredMirrors={creatorcomment:'creator_notes',first_mes:'first_mes',mes_example:'mes_example'} as Record<string,string>
const mirrorKeys=new Set([...dataKeys,...Object.keys(ignoredMirrors)])
const string=(value:unknown):string=>{ensure(typeof value==='string','card-shape');return value}
function strings(value:unknown,max=1024):string[]{
  ensure(Array.isArray(value)&&value.length<=max&&value.every(item=>typeof item==='string'),'card-shape')
  return value
}
function optional(value:unknown,kind:'string'|'number'|'boolean'){
  ensure(value===undefined||typeof value===kind,'card-shape')
}
function entriesOf(value:JsonObject,include:(key:string)=>boolean):JsonObject {
  return Object.fromEntries(Object.entries(value).filter(([key])=>include(key)))
}
function checkedV3(extra:JsonObject){
  strings(extra.group_only_greetings)
  optional(extra.nickname,'string')
  optional(extra.creation_date,'number')
  optional(extra.modification_date,'number')
  if(extra.source!==undefined)strings(extra.source)
  if(extra.creator_notes_multilingual!==undefined){
    const notes=object(extra.creator_notes_multilingual)
    ensure(Object.entries(notes).every(([key,note])=>/^[a-z]{2}$/.test(key)&&typeof note==='string'),'card-shape')
  }
  if(extra.assets!==undefined){
    ensure(Array.isArray(extra.assets)&&extra.assets.length<=128,'card-shape')
    for(const asset of extra.assets){
      const item=object(asset)
      for(const key of ['type','uri','name','ext'])string(item[key])
      ensure(/^[a-z0-9]+$/.test(String(item.ext))&&String(item.uri).length>0,'card-shape')
    }
  }
}
function lorebook(value:Json,format:'v2'|'v3'){
  const book=object(value,'card-lorebook')
  const entries=book.entries
  ensure(isObject(book.extensions)&&Array.isArray(entries)&&entries.length<=1024,'card-lorebook')
  for(const key of ['name','description'])optional(book[key],'string')
  for(const key of ['scan_depth','token_budget'])optional(book[key],'number')
  optional(book.recursive_scanning,'boolean')
  for(const candidate of entries){
    const entry=object(candidate,'card-lorebook')
    strings(entry.keys)
    string(entry.content)
    ensure(isObject(entry.extensions)&&typeof entry.enabled==='boolean'&&typeof entry.insertion_order==='number','card-lorebook')
    if(format==='v3')ensure(typeof entry.use_regex==='boolean','card-lorebook')
    if(entry.id!==undefined)ensure(typeof entry.id==='number'||(format==='v3'&&typeof entry.id==='string'),'card-lorebook')
    for(const key of ['name','comment'])optional(entry[key],'string')
    for(const key of ['case_sensitive','selective','constant'])optional(entry[key],'boolean')
    optional(entry.priority,'number')
    if(entry.secondary_keys!==undefined)strings(entry.secondary_keys)
    ensure(entry.position===undefined||typeof entry.position==='string'||typeof entry.position==='number','card-lorebook')
  }
  return book
}

type ParsedCard={fields:CharacterFields;tags:string[];origin:CardSource['origin'];outer:JsonObject;extra:JsonObject;warnings:string[];format:CardFormat}
function normalizeExternal(root:JsonObject,warnings:string[],entryOrder?:string[]){
  if(root.spec===nativeSpec)return root
  if(root.spec===undefined&&root.data===undefined&&root.spec_version===undefined&&
    typeof root.name==='string'&&typeof root.description==='string'&&
    ('first_mes' in root||'mes_example' in root||'personality' in root)&&!('entries' in root)){
    root={spec:'chara_card_v2',spec_version:'2.0',data:root}
    warnings.push('v1-upgrade')
  }
  ensure(root.spec==='chara_card_v2'||root.spec==='chara_card_v3','card-format')
  const data=object(root.data)
  const v3=root.spec==='chara_card_v3'
  let changed=false
  function supply(target:JsonObject,key:string,value:Json){
    if(target[key]===undefined){target[key]=value;changed=true}
  }
  supply(root,'spec_version',v3?'3.0':'2.0')
  for(const key of Object.values(fieldMap)){
    const mirror=root[key]??(key==='creator_notes'?data.creatorcomment??root.creatorcomment:undefined)
    if(key!=='name'||typeof mirror==='string')supply(data,key,mirror??'')
  }
  for(const key of ['tags','alternate_greetings'])supply(data,key,root[key]??[])
  if(v3)supply(data,'group_only_greetings',[])
  supply(data,'extensions',{})
  if(data.character_book===null)delete data.character_book
  if(data.character_book!==undefined){
    const book=object(data.character_book,'card-lorebook')
    supply(book,'extensions',{})
    if(isObject(book.entries)){
      const keyed=book.entries
      book.entries=(entryOrder??Object.keys(keyed)).map(key=>keyedCardEntry(keyed[key],key))
      changed=true
    }
    ensure(Array.isArray(book.entries)&&book.entries.length<=1024,'card-lorebook')
    for(const item of book.entries){
      const entry=object(item,'card-lorebook')
      supply(entry,'extensions',{})
      if(v3)supply(entry,'use_regex',false)
      if(normalizePlacement(entry))changed=true
    }
    try{
      const decoded=decodeWorldInfo(new TextEncoder().encode(JSON.stringify(book)),v3?'card-v3':'card-v2','embedded')
      if(decoded.diagnostics.some(item=>item.reason==='unsupported-value'))warnings.push('lore-unsupported')
    }catch{throw Error('card-lorebook')}
  }
  if(changed)warnings.push('community-defaults')
  return root
}
function parse(bytes:Uint8Array):ParsedCard {
  let entryOrder:string[]|undefined
  const input=readJson(bytes,cardJsonLimit,(member,keys)=>{
    if(member==='entries')entryOrder=keys
  },['data','character_book'])
  const sanitized=safeTree(input)
  const warnings:string[]=[]
  const root=normalizeExternal(object(sanitized.value),warnings,entryOrder)
  const data=object(root.data)
  if(sanitized.redacted)warnings.push('privacy-filtered')
  const text=Object.fromEntries(Object.entries(fieldMap).map(([internal,wire])=>[internal,
    string(data[root.spec===nativeSpec?internal:wire])])) as Pick<CharacterFields,keyof typeof fieldMap>
  const base={...text,privateNotes:'',avatar:null,cover:null}
  if(root.spec===nativeSpec){
    ensure(root.spec_version==='1.0','card-version')
    ensure(characterKinds.some(kind=>kind===data.kind),'card-shape')
    const nativeKeys=new Set([...Object.keys(fieldMap),'kind','tags','alternateGreetings','lorebook','extensions','avatar','cover'])
    let origin:CardSource['origin']=null
    let outer=entriesOf(root,key=>!rootKeys.has(key)&&key!=='compatibility')
    let extra=entriesOf(data,key=>!nativeKeys.has(key))
    if(root.compatibility!==undefined){
      const preserved=object(root.compatibility)
      ensure(preserved.origin===null||preserved.origin==='v2'||preserved.origin==='v3','card-version')
      origin=preserved.origin
      outer={...outer,...entriesOf(object(preserved.outer),key=>!rootKeys.has(key)&&key!=='compatibility')}
      extra={...extra,...entriesOf(object(preserved.extra),key=>!dataKeys.has(key))}
      if(origin==='v3')checkedV3(extra)
    }
    return {format:'native',fields:{...base,kind:data.kind as CharacterFields['kind'],
      alternateGreetings:strings(data.alternateGreetings,128),lorebook:data.lorebook===null?null:object(data.lorebook),
      extensions:object(data.extensions)},tags:strings(data.tags,128),origin,outer,extra,warnings}
  }
  ensure(root.spec==='chara_card_v2'||root.spec==='chara_card_v3','card-format')
  const format=root.spec==='chara_card_v2'?'v2':'v3'
  ensure(root.spec_version===(format==='v2'?'2.0':'3.0'),'card-version')
  const outer=entriesOf(root,key=>!rootKeys.has(key))
  const extra=entriesOf(data,key=>!dataKeys.has(key))
  if(format==='v3'){
    checkedV3(extra)
    if(Object.keys(extra).some(key=>v3Keys.has(key)))warnings.push('v3-inert')
  }
  if(Object.keys(outer).some(key=>mirrorKeys.has(key)&&
      JSON.stringify(outer[key])!==JSON.stringify(data[ignoredMirrors[key]??key])))warnings.push('legacy-conflict')
  return {format,origin:format,outer,extra,warnings,tags:strings(data.tags,128),
    fields:{...base,kind:'character',alternateGreetings:strings(data.alternate_greetings,128),
      lorebook:data.character_book===undefined?null:lorebook(data.character_book,format),extensions:object(data.extensions)}}
}

export type DecodedCard=ParsedCard & {container:'json'|'png';image?:Uint8Array}
export function decodeCard(bytes:Uint8Array,useV2Fallback=false,inflate?:Inflate):DecodedCard {
  ensure(bytes.length>0&&bytes.length<=cardFileLimit,'card-file-size')
  if(!isPng(bytes)){
    ensure(!useV2Fallback,'card-format')
    return {...parse(bytes),container:'json'}
  }
  const png=scanPng(bytes,inflate)
  const {ccv3,chara}=png.payloads
  ensure(ccv3!==undefined||chara!==undefined,'card-png-missing')
  function payload(value:string,format:'v2'|'v3'){
    const failure=png.invalid[format==='v3'?'ccv3':'chara']
    if(failure)throw Error(failure)
    const card=parse(strictBase64(value))
    if(format==='v2'&&card.format==='v3'&&ccv3===undefined)card.warnings.push('v3-chara')
    else ensure(card.format===format,'card-format')
    return card
  }
  let card:ParsedCard
  if(ccv3!==undefined&&!useV2Fallback){
    try{card=payload(ccv3,'v3')}catch(error){
      if(chara!==undefined){
        try{payload(chara,'v2')}catch{throw error}
        throw Error('card-v2-recovery')
      }
      throw error
    }
    if(chara!==undefined){
      try{
        const fallback=payload(chara,'v2')
        card.warnings.push(JSON.stringify(card.fields)===JSON.stringify(fallback.fields)&&
          JSON.stringify(card.tags)===JSON.stringify(fallback.tags)?'dual-card':'dual-conflict')
      }catch{card.warnings.push('ignored-fallback')}
    }
  }else{
    ensure(chara!==undefined,'card-png-missing')
    card=payload(chara,'v2')
    if(useV2Fallback){
      ensure(ccv3!==undefined,'card-format')
      let preferredValid=false
      try{payload(ccv3,'v3');preferredValid=true}catch{/* Explicit recovery requires a broken preferred payload. */}
      ensure(!preferredValid,'card-format')
      card.warnings.push('explicit-v2-fallback')
    }
  }
  if(png.duplicate)card.warnings.push('duplicate-payload')
  card.warnings.push('normalized-image')
  return {...card,container:'png',image:rasterPng(bytes,png.imageRanges)}
}

function compatibleBook(book:JsonObject,target:'v2'|'v3',warnings:string[]){
  const entries=book.entries
  if(!Array.isArray(entries))return undefined
  const changed=entries.map(entry=>{
    const item=object(entry,'card-lorebook')
    if(target==='v3'){
      if(item.use_regex===undefined){warnings.push('lore-v3-regex-default');return {...item,use_regex:false}}
      return item
    }
    const {use_regex,id,...rest}=item
    if(typeof id==='string')warnings.push('lore-v2-string-id')
    if(use_regex!==undefined)warnings.push('lore-v2-regex')
    return {...rest,...(typeof id==='number'?{id}:{}),...(use_regex===true?{enabled:false}:{})}
  })
  return lorebook({...book,entries:changed},target)
}

export function projectCard(fields:CharacterFields,tags:string[],source:CardSource|undefined,target:CardTarget){
  const warnings=['local-data-excluded']
  const sanitizedOuter=safeTree(source?.outer??{},true)
  const sanitizedExtra=safeTree(source?.extra??{},true)
  const safeFields=safeTree({
    ...Object.fromEntries(Object.keys(fieldMap).map(key=>[key,fields[key as keyof typeof fieldMap]])),
    alternateGreetings:fields.alternateGreetings, extensions:fields.extensions,
    lorebook:fields.lorebook, tags
  },true)
  const values=object(safeFields.value),outer=object(sanitizedOuter.value),extra=object(sanitizedExtra.value)
  if([safeFields,sanitizedExtra,sanitizedOuter].some(v=>v.redacted))warnings.push('privacy-filtered')
  if([safeFields,sanitizedExtra,sanitizedOuter].some(v=>v.scriptOmitted))warnings.push('scripts-excluded')
  if(Array.isArray(extra.assets)){
    const permitted=extra.assets.filter(asset=>{
      const uri=isObject(asset)&&asset.uri
      return typeof uri==='string'&&(/^(?:https?:\/\/|ccdefault:$|embeded:\/\/|__asset:)/i.test(uri))
    })
    if(permitted.length!==extra.assets.length)warnings.push('asset-descriptors-excluded')
    extra.assets=permitted
    if(permitted.length)warnings.push('asset-references-only')
  }
  const png=target.endsWith('-png')
  if(fields.cover||(fields.avatar&&!png))warnings.push('images-omitted')
  if(png)warnings.push(fields.avatar?'normalized-image':'placeholder-image')
  let card:JsonObject
  if(target==='native'){
    card={spec:nativeSpec,spec_version:'1.0',data:{...values,kind:fields.kind},
      ...(source?{compatibility:{origin:source.origin,outer,extra}}:{})}
  }else{
    const format=target.startsWith('v2')?'v2':'v3'
    if(fields.kind!=='character')warnings.push('kind-omitted')
    const plain=entriesOf(extra,key=>!dataKeys.has(key)&&(format==='v3'||!v3Keys.has(key)))
    if(format==='v2')for(const key of v3Keys)if(Object.hasOwn(extra,key))warnings.push('omit:'+key)
    const data:JsonObject={...plain,
      ...Object.fromEntries(Object.entries(fieldMap).map(([internal,wire])=>[wire,values[internal]!])),
      alternate_greetings:values.alternateGreetings!,tags:values.tags!,extensions:values.extensions!}
    if(format==='v3'){
      if(data.group_only_greetings===undefined)data.group_only_greetings=[]
      checkedV3(data)
    }
    if(values.lorebook&&isObject(values.lorebook)){
      const bookWarnings:string[]=[]
      try{
        const book=compatibleBook(values.lorebook,format,bookWarnings)
        if(book){data.character_book=book;warnings.push(...bookWarnings)}
        else warnings.push('lorebook-omitted')
      }catch{warnings.push('lorebook-omitted')}
    }
    const headers=entriesOf(outer,key=>!rootKeys.has(key))
    for(const key of Object.keys(headers))if(mirrorKeys.has(key)){
      const nested=data[ignoredMirrors[key]??key]
      if(JSON.stringify(headers[key])!==JSON.stringify(nested))warnings.push('legacy-refreshed')
      if(nested===undefined)delete headers[key]
      else headers[key]=nested
    }
    card={...headers,spec:'chara_card_'+format,spec_version:format==='v2'?'2.0':'3.0',data}
  }
  const encoder=new TextEncoder()
  const pretty=JSON.stringify(card,null,2)
  const text=encoder.encode(pretty).length<=cardJsonLimit?pretty:JSON.stringify(card)
  // Re-use the importer to certify the projected wire object, including JSON bounds.
  parse(encoder.encode(text))
  return {text,warnings:[...new Set(warnings)]}
}


export {decodeObsidianPreset,obsidianSourceCategories} from './obsidian-preset.ts'
export {cardRegexRules,decodeSillyTavernPreset,inactiveImport,withGlobalRules,withInactive,type InactiveImport} from './sillytavern-preset.ts'
export {projectPresetRegex,type RegexDefinition,type RegexDiagnostic} from './regex.ts'

export {readJson,safeTree} from './json.ts'
export {decodeWorldInfo,projectWorldInfo} from './world-info.ts'
export type {WorldInfoBook,WorldInfoDiagnostic,WorldInfoDialect,WorldInfoEntry,WorldInfoProjection} from './world-info.ts'
export {decodeSillyTavernChat,chatFileLimit} from './sillytavern-chat.ts'
export type {ImportedChat,ImportedChatTurn,ImportedChatWarning} from './sillytavern-chat.ts'
