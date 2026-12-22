import {compileRegex,regexKey,regexScope,UnsupportedRegex,type LoreRegex} from './regex.ts'
import {ensure,inertEmbeddedLoreField,loreFilter,loreFilterField,unknownFilterTag,lorebookBindingLimit,lorebookEntryLimit,lorebookFileLimit,
  type LorebookPin,type LorebookState} from '@tavern/core'

export function valid(condition:unknown):asserts condition {
  ensure(condition,'invalid-lore-input')
}
export function limit(condition:unknown):asserts condition {
  ensure(condition,'lore-plan-limit')
}

type Fields=Record<string,unknown>
function record(value:unknown):Fields {
  valid(value!==null&&typeof value==='object'&&!Array.isArray(value))
  return value as Fields
}
function id(value:unknown){
  valid(typeof value==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(value))
  return value
}
function flag(value:unknown,defaultValue=false){
  if(value===undefined)return defaultValue
  valid(typeof value==='boolean')
  return value
}
export function count(value:unknown){
  valid(typeof value==='number'&&Number.isSafeInteger(value)&&value>=0)
  return value
}
function known(fields:Fields,names:string[]){
  return Object.keys(fields).every(name=>names.includes(name))
}

// Trusted snapshots are plain JSON. Bound traversal before serialization, including unknown metadata.
export function meter(){
  let units=0,nodes=0,bytes=0
  function visit(value:unknown,depth:number){
    limit(++nodes<=64000&&depth<=40)
    if(typeof value==='string')units+=value.length
    else if(value!==null&&typeof value==='object'){
      const array=Array.isArray(value)
      valid(array||Object.getPrototypeOf(value)===Object.prototype||Object.getPrototypeOf(value)===null)
      const keys=Object.keys(value)
      if(array)valid(keys.length===value.length)
      for(const key of keys){
        units+=key.length
        const property=Object.getOwnPropertyDescriptor(value,key)!
        valid('value' in property)
        visit(property.value,depth+1)
      }
    }else valid(value===null||typeof value==='boolean'||Number.isFinite(value))
    limit(units<=1048576)
  }
  return (value:unknown)=>{
    visit(value,0)
    const size=new TextEncoder().encode(JSON.stringify(value)).length
    bytes+=size
    limit(bytes<=1048576)
    return size
  }
}

export const triggerNames=['normal','continue','impersonate','swipe','regenerate','quiet'] as const
export const sourceNames=['matchPersonaDescription','matchCharacterDescription','matchCharacterPersonality',
  'matchCharacterDepthPrompt','matchScenario','matchCreatorNotes'] as const
export type SourceName=typeof sourceNames[number]
const nullableCount=(value:unknown)=>value===null||value===undefined?0:count(value)
const nullableFlag=(value:unknown)=>value===null||value===undefined?null:flag(value)
function finite(value:unknown,defaultValue:number){
  if(value===undefined)return defaultValue
  valid(typeof value==='number'&&Number.isFinite(value))
  return value
}
const handled=['depth','scanDepth','caseSensitive','matchWholeWords','selectiveLogic','displayIndex','triggers','useProbability',
  'probability','group','groupOverride','groupWeight','useGroupScoring','sticky','cooldown','delay','excludeRecursion',
  'preventRecursion','delayUntilRecursion','ignoreBudget',...sourceNames]

// Runtime semantics of the SillyTavern settings bag. Types are validated; unknown settings keep blocking the entry.
function settingRules(settings:Fields){
  const triggers=settings.triggers===undefined?[]:settings.triggers
  valid(Array.isArray(triggers)&&triggers.every(item=>typeof item==='string'))
  limit(triggers.length<=16)
  const useProbability=flag(settings.useProbability)
  const probability=finite(settings.probability,100)
  const group=settings.group===undefined?'':settings.group
  valid(typeof group==='string')
  limit(group.length<=1024)
  const delayUntil=settings.delayUntilRecursion
  const recursionLevel=typeof delayUntil==='boolean'?Number(delayUntil):nullableCount(delayUntil)
  const sources=sourceNames.filter(name=>flag(settings[name]))
  const sticky=nullableCount(settings.sticky),cooldown=nullableCount(settings.cooldown),delay=nullableCount(settings.delay)
  limit(sticky<=100000&&cooldown<=100000&&delay<=100000&&recursionLevel<=100000)
  return {
    triggers:triggers.length?triggers:null,
    // Rolled only when enabled and below certainty, as the reference does.
    probability:useProbability&&probability<100?Math.max(0,probability):null,
    groups:[...new Set(group.split(/,\s*/).map(name=>name.trim()).filter(Boolean))],
    groupOverride:flag(settings.groupOverride),groupWeight:Math.max(0,finite(settings.groupWeight,100)),
    groupScoring:nullableFlag(settings.useGroupScoring),
    sticky,cooldown,delay,recursionLevel,
    excludeRecursion:flag(settings.excludeRecursion),preventRecursion:flag(settings.preventRecursion),
    ignoreBudget:flag(settings.ignoreBudget),sources,
    blocking:Object.keys(settings).filter(name=>!handled.includes(name)).map(name=>'settings/'+name)
  }
}

// Metadata that the pinned reference ignores at runtime. It is preserved, never interpreted.
// Any other value, including unknown fields, keeps blocking the entry.
function inertMetadata(name:string,value:unknown,depthPlacement:boolean,standaloneBag:boolean){
  switch(name){
    case 'addMemo':case 'add_memo':return typeof value==='boolean'
    case 'vectorized':return value===false
    case 'automationId':case 'automation_id':case 'outletName':case 'outlet_name':return value===''
    case 'role':return value===null&&!depthPlacement
    // An empty filter in the spelling this format does not read. The one it reads is a rule, handled in project().
    case 'characterFilter':case 'character_filter':return value!==null&&loreFilter(value)?.length===0
    // Standalone round-trip copy of card extensions; the reference reads only the flattened fields.
    case 'extensions':return standaloneBag&&value!==null&&typeof value==='object'&&!Array.isArray(value)
    default:return false
  }
}

function placement(v:Fields,settings:Fields){
  const card=v.cardPosition
  valid(card===undefined||typeof card==='string')
  valid(v.position===undefined||typeof v.position==='string')
  valid(v.role===undefined||typeof v.role==='string')
  const mapped=card==='before_char'?'before-character':card==='after_char'?'after-character':undefined
  const position=v.position===undefined?mapped??'before-character':v.position
  const role=v.role===undefined?'system':v.role
  const depth=count(settings.depth===undefined?4:settings.depth)
  if(card!==undefined&&(!mapped||mapped!==position))return null
  if(role!=='system'&&role!=='assistant'&&role!=='user')return null
  if(!['before-character','after-character','at-depth','examples-start','examples-end','authors-note-start','authors-note-end'].includes(position))return null
  if(position==='at-depth'&&depth>128)return null
  return {position:position as Placement,role,depth:position==='at-depth'?depth:null} as const
}
// The author's-note positions have no depth of their own: the host puts them beside the chat's note.
export type Placement='before-character'|'after-character'|'at-depth'|'examples-start'|'examples-end'|'authors-note-start'|'authors-note-end'
export type Matcher={readonly key:string}&({readonly regex:LoreRegex}|{readonly regex:null})

// Literal keys stay literal unless they use the reference's `/pattern/flags` form, or the V3 card flag marks
// every key as a raw pattern. A pattern the linear matcher cannot run keeps the whole entry unsupported.
function matchers(keys:string[],useRegex:boolean,caseSensitive:boolean,compile:(source:string,flags:string)=>LoreRegex):Matcher[]|null{
  try{
    return keys.map(key=>{
      const parsed=useRegex?{source:key,flags:caseSensitive?'':'i'}:regexKey(key)
      if(!parsed)return {key,regex:null}
      return {key,regex:compile(parsed.source,parsed.flags)}
    })
  }catch(error){
    if(error instanceof UnsupportedRegex)return null
    throw error
  }
}

function project(value:unknown,bookBlocking:string[],bookDepth:number,chargeKeys:(n:number)=>void,
  compile:(source:string,flags:string)=>LoreRegex,standaloneBag:boolean){
  const v=record(value),shared=record(v.shared),card=record(v.card),settings=record(v.settings)
  const unmapped=record(v.unmapped),extensions=record(v.unmappedExtensions)
  valid(typeof v.content==='string')
  valid(v.uid===undefined||typeof v.uid==='number'||typeof v.uid==='string'&&v.uid.length>0)
  valid(shared.comment===undefined||typeof shared.comment==='string')
  valid(card.name===undefined||typeof card.name==='string')
  valid(card.priority===undefined||typeof card.priority==='number')
  valid(settings.displayIndex===undefined||typeof settings.displayIndex==='number')
  const order=v.order===undefined?100:v.order
  valid(typeof order==='number'&&Number.isFinite(order))
  const keys=(items:unknown)=>{
    valid(Array.isArray(items))
    limit(items.length<=128)
    chargeKeys(items.length)
    return items.map((key:unknown)=>{
      valid(typeof key==='string')
      limit(key.length<=256)
      return key.trim()
    }).filter(Boolean)
  }
  const primaryKeys=keys(v.keys),secondaryKeys=keys(v.secondaryKeys===undefined?[]:v.secondaryKeys)
  const scanDepth=count(settings.scanDepth??bookDepth)
  limit(scanDepth<=128)
  const caseSensitive=flag(settings.caseSensitive??undefined,flag(card.case_sensitive))
  const whole=flag(settings.matchWholeWords??undefined)
  const logic=count(settings.selectiveLogic===undefined?0:settings.selectiveLogic)
  const target=placement(v,settings)
  const useRegex=flag(v.useRegex)
  const primary=matchers(primaryKeys,useRegex,caseSensitive,compile)
  const secondary=matchers(secondaryKeys,useRegex,caseSensitive,compile)
  const regex=!primary||!secondary
  const depthPlacement=target?.position==='at-depth'||target===null
  const field=loreFilterField(standaloneBag?'sillytavern-1.19.1':'card-v3')
  const filter=loreFilter((standaloneBag?unmapped:extensions)[field.name])
  const understood=!!filter&&!filter.some(unknownFilterTag)
  const filterRule=(bag:string,name:string)=>understood&&bag===field.bag&&name===field.name
  const inertEmbedded=(path:string,item:unknown)=>!standaloneBag&&inertEmbeddedLoreField(path,item,settings)
  const blocking=[...bookBlocking,
    ...Object.keys(v).filter(name=>!entryFields.includes(name)),
    ...Object.keys(shared).filter(name=>!['comment','constant','selective'].includes(name)).map(name=>'shared/'+name),
    ...Object.keys(card).filter(name=>!['name','case_sensitive'].includes(name)&&!inertEmbedded('card/'+name,card[name])).map(name=>'card/'+name),
    ...Object.entries(unmapped).filter(([name,item])=>!filterRule('unmapped',name)&&!inertMetadata(name,item,depthPlacement,standaloneBag)&&!inertEmbedded('unmapped/'+name,item)).map(([name])=>'unmapped/'+name),
    ...Object.entries(extensions).filter(([name,item])=>!filterRule('unmappedExtensions',name)&&!inertMetadata(name,item,depthPlacement,false)&&!inertEmbedded('unmappedExtensions/'+name,item)).map(([name])=>'unmappedExtensions/'+name)]
  const unknown=blocking.length>0
  const {blocking:rules,...advanced}=settingRules(settings)
  if(logic>3&&!rules.includes('settings/selectiveLogic'))rules.push('settings/selectiveLogic')
  const unsupported=!target?'placement':regex?'regex':unknown?'metadata':rules.length?'rule':null
  // Every blocking path, not only the reported category, so one edit pass can address them all.
  const placementFields=target?[]:['position','cardPosition','role','settings/depth','unmapped/position','unmapped/role']
    .filter(path=>path.split('/').reduce<unknown>((item,key)=>(item as Fields|undefined)?.[key],v)!==undefined)
  const regexFields=!regex?[]:[...(useRegex?['useRegex']:[]),...(!primary?['keys']:[]),...(!secondary?['secondaryKeys']:[])]
  const fields=[...new Set([...placementFields,...regexFields,...blocking,...rules])]
  return {content:v.content,enabled:flag(v.enabled,true),constant:flag(shared.constant),selective:flag(shared.selective,true),
    primary:primary??[],secondary:secondary??[],order,scanDepth,caseSensitive,whole,logic,target,unsupported,blocking:fields,
    filter:understood?filter:[],
    ...advanced} as const
}

const entryFields=['uid','keys','secondaryKeys','content','enabled','order','position',
  'cardPosition','role','useRegex','shared','card','settings','unmapped','unmappedExtensions']

export function resolve(snapshot:LorebookState,pins:readonly LorebookPin[],measure:ReturnType<typeof meter>,defaultDepth=6){
  valid(Array.isArray(pins))
  limit(pins.length<=lorebookBindingLimit)
  measure(pins)
  const books=new Set<string>(),entries=new Set<string>()
  let keys=0
  const chargeKeys=(n:number)=>limit((keys+=n)<=4096)
  let patterns=0
  const scope=regexScope()
  let expansion=0
  const compile=(source:string,flags:string)=>{
    limit((patterns+=source.length)<=65536)
    return compileRegex(source,flags,scope,n=>limit((expansion+=n)<=262144))
  }
  return pins.flatMap((pin:LorebookPin,index)=>{
    valid(known(record(pin),['book','revision']))
    const book=id(pin.book),revision=id(pin.revision)
    valid(!books.has(book)&&snapshot.lorebooks[book]?.id===book)
    books.add(book)
    const selected=snapshot.lorebookRevisions[revision]
    valid(selected?.id===revision&&selected.book===book&&Array.isArray(selected.entries))
    limit(entries.size+selected.entries.length<=lorebookEntryLimit)
    const {card,unmapped}=selected
    limit(measure({card,unmapped,entries:selected.entries})<=2*lorebookFileLimit)
    record(card)
    const bookDepth=count(card.scan_depth===undefined?defaultDepth:card.scan_depth)
    // Card spec book budget: a cap on this book's entries inside the selection budget, never an increase.
    const bookBudget=card.token_budget===undefined?null:count(card.token_budget)
    // Card spec flag: false keeps this book out of recursive scanning; true follows the session setting.
    const recursive=flag(card.recursive_scanning,true)
    limit(bookDepth<=128)
    const standaloneBag=selected.dialect==='sillytavern-1.19.1'
    // originalData is the reference's round-trip copy of a converted card book; it is never read for activation.
    const bookBlocking=[...Object.keys(card).filter(name=>name!=='scan_depth'&&name!=='token_budget'&&name!=='recursive_scanning').map(name=>'card/'+name),
      ...Object.keys(record(unmapped)).filter(name=>!(standaloneBag?['extensions','originalData']:['extensions']).includes(name))
        .map(name=>'unmapped/'+name),
      ...Object.keys(record(unmapped.extensions===undefined?{}:unmapped.extensions)).map(name=>'unmapped/extensions/'+name)]
      .map(path=>'book/'+path)
    return selected.entries.map(item=>{
      valid(known(record(item),['id','value']))
      const entry=id(item.id)
      valid(!entries.has(entry))
      entries.add(entry)
      const rule=project(item.value,bookBlocking,bookDepth,chargeKeys,compile,standaloneBag)
      return {book,revision,entry,index,bookBudget,recursive,...rule}
    })
  })
}
