import {ensure,lorebookBindingLimit,lorebookEntryLimit,lorebookFileLimit,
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

const neutral:Fields={
  probability:100,group:'',groupOverride:false,groupWeight:100,ignoreBudget:false,
  excludeRecursion:false,preventRecursion:false,delayUntilRecursion:0,
  matchPersonaDescription:false,matchCharacterDescription:false,matchCharacterPersonality:false,
  matchCharacterDepthPrompt:false,matchScenario:false,matchCreatorNotes:false
}
function supportedSetting(name:string,value:unknown,settings:Fields){
  if(['depth','scanDepth','caseSensitive','matchWholeWords','selectiveLogic','displayIndex'].includes(name))return true
  if(name==='triggers'){
    valid(Array.isArray(value)&&value.every(item=>typeof item==='string'))
    return value.length===0
  }
  if(name==='useProbability'){
    flag(value)
    return true
  }
  // Pinned reference: zero timed effects are inactive, and the roll is skipped when probability is off.
  if(['sticky','cooldown','delay'].includes(name)){
    if(value!==null)count(value)
    return !value
  }
  if(name==='probability'&&settings.useProbability===false){
    valid(typeof value==='number'&&Number.isFinite(value))
    return true
  }
  // Group scoring only applies inside an inclusion group.
  if(name==='useGroupScoring'){
    if(value!==null)flag(value)
    return value===null||settings.group===undefined||settings.group===''
  }
  if(name==='delayUntilRecursion'){
    if(typeof value==='boolean')return !value
    return count(value)===0
  }
  if(!Object.hasOwn(neutral,name))return false
  valid(typeof value===typeof neutral[name])
  return value===neutral[name]
}

// Metadata that the pinned reference ignores at runtime. It is preserved, never interpreted.
// Any other value, including unknown fields, keeps blocking the entry.
function inertMetadata(name:string,value:unknown,depthPlacement:boolean,standaloneBag:boolean){
  switch(name){
    case 'addMemo':case 'add_memo':return typeof value==='boolean'
    case 'vectorized':return value===false
    case 'automationId':case 'automation_id':case 'outletName':case 'outlet_name':return value===''
    case 'role':return value===null&&!depthPlacement
    case 'characterFilter':case 'character_filter':{
      if(value===null||typeof value!=='object'||Array.isArray(value))return false
      const filter=value as Fields
      return known(filter,['isExclude','names','tags'])&&(filter.isExclude===undefined||typeof filter.isExclude==='boolean')&&
        [filter.names,filter.tags].every(list=>list===undefined||Array.isArray(list)&&list.length===0)
    }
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
  if(position!=='before-character'&&position!=='after-character'&&position!=='at-depth')return null
  if(position==='at-depth'&&depth>128)return null
  return {position,role,depth:position==='at-depth'?depth:null} as const
}

function project(value:unknown,bookBlocking:string[],bookDepth:number,chargeKeys:(n:number)=>void,standaloneBag:boolean){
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
  const primary=keys(v.keys),secondary=keys(v.secondaryKeys===undefined?[]:v.secondaryKeys)
  const scanDepth=count(settings.scanDepth??bookDepth)
  limit(scanDepth<=128)
  const caseSensitive=flag(settings.caseSensitive??undefined,flag(card.case_sensitive))
  const whole=flag(settings.matchWholeWords??undefined)
  const logic=count(settings.selectiveLogic===undefined?0:settings.selectiveLogic)
  const target=placement(v,settings)
  const regex=flag(v.useRegex)||[...primary,...secondary].some(key=>key.startsWith('/')&&key.lastIndexOf('/')>0)
  const depthPlacement=target?.position==='at-depth'||target===null
  const blocking=[...bookBlocking,
    ...Object.keys(v).filter(name=>!entryFields.includes(name)),
    ...Object.keys(shared).filter(name=>!['comment','constant','selective'].includes(name)).map(name=>'shared/'+name),
    ...Object.keys(card).filter(name=>!['name','case_sensitive'].includes(name)).map(name=>'card/'+name),
    ...Object.entries(unmapped).filter(([name,item])=>!inertMetadata(name,item,depthPlacement,standaloneBag)).map(([name])=>'unmapped/'+name),
    ...Object.entries(extensions).filter(([name,item])=>!inertMetadata(name,item,depthPlacement,false)).map(([name])=>'unmappedExtensions/'+name)]
  const unknown=blocking.length>0
  const rules=Object.entries(settings).filter(([key,item])=>!supportedSetting(key,item,settings)).map(([key])=>'settings/'+key)
  if(logic>3&&!rules.includes('settings/selectiveLogic'))rules.push('settings/selectiveLogic')
  const unsupported=!target?'placement':regex?'regex':unknown?'metadata':rules.length?'rule':null
  // Every blocking path, not only the reported category, so one edit pass can address them all.
  const placementFields=target?[]:['position','cardPosition','role','settings/depth','unmapped/position','unmapped/role']
    .filter(path=>path.split('/').reduce<unknown>((item,key)=>(item as Fields|undefined)?.[key],v)!==undefined)
  const regexFields=!regex?[]:flag(v.useRegex)?['useRegex']:['keys']
  const fields=[...new Set([...placementFields,...regexFields,...blocking,...rules])]
  return {content:v.content,enabled:flag(v.enabled,true),constant:flag(shared.constant),selective:flag(shared.selective,true),
    primary,secondary,order,scanDepth,caseSensitive,whole,logic,target,unsupported,blocking:fields} as const
}

const entryFields=['uid','keys','secondaryKeys','content','enabled','order','position',
  'cardPosition','role','useRegex','shared','card','settings','unmapped','unmappedExtensions']

export function resolve(snapshot:LorebookState,pins:readonly LorebookPin[],measure:ReturnType<typeof meter>){
  valid(Array.isArray(pins))
  limit(pins.length<=lorebookBindingLimit)
  measure(pins)
  const books=new Set<string>(),entries=new Set<string>()
  let keys=0
  const chargeKeys=(n:number)=>limit((keys+=n)<=4096)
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
    const bookDepth=count(card.scan_depth===undefined?6:card.scan_depth)
    // Card spec book budget: a cap on this book's entries inside the selection budget, never an increase.
    const bookBudget=card.token_budget===undefined?null:count(card.token_budget)
    const recursive=flag(card.recursive_scanning)
    limit(bookDepth<=128)
    const standaloneBag=selected.dialect==='sillytavern-1.19.1'
    // originalData is the reference's round-trip copy of a converted card book; it is never read for activation.
    const bookBlocking=[...Object.keys(card).filter(name=>name!=='scan_depth'&&name!=='token_budget'&&(name!=='recursive_scanning'||recursive)).map(name=>'card/'+name),
      ...Object.keys(record(unmapped)).filter(name=>!(standaloneBag?['extensions','originalData']:['extensions']).includes(name))
        .map(name=>'unmapped/'+name),
      ...Object.keys(record(unmapped.extensions===undefined?{}:unmapped.extensions)).map(name=>'unmapped/extensions/'+name)]
      .map(path=>'book/'+path)
    return selected.entries.map(item=>{
      valid(known(record(item),['id','value']))
      const entry=id(item.id)
      valid(!entries.has(entry))
      entries.add(entry)
      const rule=project(item.value,bookBlocking,bookDepth,chargeKeys,standaloneBag)
      return {book,revision,entry,index,bookBudget,...rule}
    })
  })
}
