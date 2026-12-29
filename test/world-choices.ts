import {nameKey,projectStates,type Sourced,type StatedEntity,type StatedText,type StatedValue,type WorldMessage} from '../packages/world-engine/src/index.ts'

// A PROTOTYPE for docs/plans/PHASE_5_VERSION_4_REVIEW.md. The app does not use it, and nothing in the app writes such records.

/** What a decision is about, by the names the trackers use. Never the ID of a card: a deleted card would be kept because of it. */
export type About={kind:StatedEntity['kind'];name:string;owner?:string
  /** Without one the decision is about who or what this is. */
  attribute?:string}
/**
 * `value`: it was so at that message, whether the tracker said it (confirmed) or not (corrected). It ends when the story moves on.
 * `hold`: it stays so, whatever the trackers say, until the owner lets go. `not`: what was said is wrong.
 * `same`: this name means that one. `release`: the newest decision about the same thing no longer holds.
 */
export type WorldChoiceValue={value:string}|{hold:string}|{not:string}|{same:{name:string;owner?:string}}|'release'
/** One decision of the owner. It applies where the history has its one source message, and that is not hidden. */
export type WorldChoice={id:string;version:4;kind:'world-choice';story:string;sources:[string];about:About;choice:WorldChoiceValue;created:number}

export const choiceLimits={name:120,text:500}
/** Our own words, not the fields of a tracker, so that records outlive a change of the trackers. `role` is of the Status tracker. */
export const attributes={person:['role','party role','rank','level','condition','location','activity','availability'],
  item:['quantity','condition','category','rarity','notes'],quest:['state','objective','progress','reward']} as const
/** What a story changes all the time. Holding one of these would only collect conflicts, so it is refused. */
export const moving=['condition','location','activity','availability','quantity','state','objective','progress']
/** They change with nearly every reply. A decision about them would be out of date at once, so none is offered. */
export const passing=['hp','mp','stamina','xp']

const line=(value:unknown,most:number):value is string=>typeof value==='string'&&!!value.trim()&&value.length<=most&&!/[\p{Surrogate}\p{Cc}]/u.test(value)
const plain=(value:unknown):value is Record<string,unknown>=>!!value&&typeof value==='object'&&!Array.isArray(value)
const only=(value:Record<string,unknown>,...keys:string[])=>Object.keys(value).every(key=>keys.includes(key))
const named=(value:unknown,item:boolean)=>plain(value)&&line(value.name,choiceLimits.name)&&(value.owner===undefined||item&&line(value.owner,choiceLimits.name))
/** Whether this version can read a row. A reader must ask: other releases keep rows without looking at them. */
export function readableChoice(row:unknown):row is WorldChoice{
  if(!plain(row)||row.version!==4||row.kind!=='world-choice'||!only(row,'id','version','kind','story','sources','about','choice','created'))return false
  const {id,story,sources,about,choice,created}=row
  if(!line(id,200)||!line(story,200)||!Array.isArray(sources)||sources.length!==1||!line(sources[0],200)||!Number.isSafeInteger(created))return false
  if(!plain(about)||!only(about,'kind','name','owner','attribute')||!Object.hasOwn(attributes,String(about.kind)))return false
  const kind=about.kind as About['kind'],item=kind==='item',value=about.attribute!==undefined
  if(!named(about,item)||value&&!(attributes[kind] as readonly string[]).includes(String(about.attribute)))return false
  if(choice==='release')return true
  if(!plain(choice)||Object.keys(choice).length!==1)return false
  if('hold' in choice&&moving.includes(String(about.attribute)))return false
  return value?line(choice.value??choice.hold??choice.not,choiceLimits.text):plain(choice.same)&&only(choice.same,'name','owner')&&named(choice.same,item)
}

const thing=({kind,name,owner}:{kind:string;name:string;owner?:string})=>[kind,nameKey(name),nameKey(owner??'')].join('\n')
export type Decided=StatedValue&{
  /** The owner's word, which counts now. `again`: what it corrected was said once more. `later`: something else was said while it is held. */
  owner?:{value:string;place:number;said:'confirmed'|'corrected'|'held';again?:true;later?:Sourced<StatedText>}
  /** The owner's word was right then, and the story has moved on since. */
  was?:{value:string;place:number;said:'confirmed'|'corrected'}
  /** The owner called what the tracker says now wrong. `again`: it was said once more after that. */
  rejected?:{place:number;again?:true}}
export type DecidedEntity=Omit<StatedEntity,'values'>&{names:string[];values:Decided[]}
/** `unread`: rows of a newer app. `elsewhere`: decisions whose message is not in this branch, or is hidden. */
export type DecidedWorld={entities:DecidedEntity[];unread:number;elsewhere:number}

/** What the trackers say with the owner's decisions over it. A function of its input alone, like everything else about the world. */
export function decide(messages:readonly WorldMessage[],rows:readonly unknown[],story:string,path:readonly string[],{hidden=new Set<string>(),end=path.length}:{hidden?:ReadonlySet<string>;end?:number}={}):DecidedWorld{
  const places=new Map(path.slice(0,end).map((id,index)=>[id,index+1])),newest=new Map<string,WorldChoice>()
  let unread=0,elsewhere=0
  for(const row of rows){
    if(!plain(row)||row.version!==4||row.story!==story)continue
    if(!readableChoice(row)){unread++;continue}
    if(!places.has(row.sources[0])||hidden.has(row.sources[0])){elsewhere++;continue}
    const key=thing(row.about)+'\n'+(row.about.attribute??''),old=newest.get(key)
    if(!old||old.created<row.created||old.created===row.created&&old.id<row.id)newest.set(key,row)
  }
  const joins=new Map<string,{name:string;owner?:string}>(),values=new Map<string,WorldChoice>()
  for(const row of newest.values()){
    if(row.choice==='release')continue
    if('same' in row.choice)joins.set(thing(row.about),row.choice.same)
    else values.set(thing(row.about)+'\n'+row.about.attribute,row)
  }
  const target=(claim:{kind:About['kind'];name:string;owner?:string})=>{
    let now=claim
    // Two names that point at each other must not turn for ever.
    for(const seen=new Set([thing(now)]);;){
      const next=joins.get(thing(now))
      if(!next)return now
      now={kind:claim.kind,...next}
      if(seen.has(thing(now)))return claim
      seen.add(thing(now))
    }
  }
  const names=new Map<string,string[]>()
  const joined=messages.filter(row=>places.has(row.id)&&!hidden.has(row.id)).map(row=>({...row,claims:{...row.claims,states:row.claims.states.map(claim=>{
    const {owner:_owner,...rest}=claim,to=target(claim),key=thing(to),own=names.get(key)??[to.name]
    if(!own.some(name=>nameKey(name)===nameKey(claim.name)))own.push(claim.name)
    names.set(key,own)
    return {...rest,name:to.name,...(to.owner?{owner:to.owner}:{})}
  })}}))
  const entities=projectStates(joined).entities.map((entity):DecidedEntity=>{
    const mine=names.get(thing(entity))!
    return {...entity,names:mine,values:entity.values.map((value):Decided=>{
      const attribute=value.by==='T12'&&value.attribute==='role'?'party role':value.attribute
      // A decision about a name holds for whoever that name is now.
      const row=[entity,...mine.map(name=>({...entity,name}))].map(who=>values.get(thing(who)+'\n'+attribute)).filter(row=>!!row).sort((a,b)=>b.created-a.created)[0]
      if(!row||row.choice==='release'||'same' in row.choice)return value
      const place=places.get(row.sources[0])!,said=[value.now.value.text,...value.now.value.or??[]].map(nameKey)
      if('not' in row.choice)return said.length===1&&said[0]===nameKey(row.choice.not)?{...value,rejected:{place,...(value.last>place?{again:true as const}:{})}}:value
      const spoken=(old:Sourced<StatedText>)=>[old.value.text,...old.value.or??[]].map(nameKey),all=[...value.before,value.now]
      if('hold' in row.choice){
        const word=nameKey(row.choice.hold)
        return {...value,owner:{value:row.choice.hold,place,said:'held',...(value.now.place>place&&(said.length>1||said[0]!==word)?{later:value.now}:{})}}
      }
      const word=nameKey(row.choice.value),at=all.findLast(old=>old.place<=place),then=at?spoken(at):[]
      const kept={value:row.choice.value,place,said:then.includes(word)?'confirmed' as const:'corrected' as const}
      // The AI does not know of a correction, so the same mistake again is no news. Anything new is the story going on.
      const wrong=then.filter(text=>text!==word),known=[word,...wrong]
      if(all.some(old=>old.place>place&&spoken(old).some(text=>!known.includes(text))))return {...value,was:kept}
      return {...value,owner:{...kept,...(wrong.length&&value.last>place&&said.some(text=>wrong.includes(text))?{again:true as const}:{})}}
    })}
  })
  return {entities,unread,elsewhere}
}
