import type {StateClaim,StateTracker} from './claims.ts'
import {nameKey} from './names.ts'
import type {Sourced,WorldMessage} from './world.ts'

/** What a reply said. `or`: the same reply also said this, so neither of them counts more. */
export type StatedText={text:string;or?:string[]}
export type StatedValue={attribute:string;by:StateTracker
  now:Sourced<StatedText>
  /** The newest message that said so again. */
  last:number
  /** Earlier values, the oldest first: at most `stateLimits.before` of `changes`. */
  before:Sourced<StatedText>[];changes:number
  /** Another tracker of the same message says something else here. It may be only other words. */
  differs?:true}
/** Something the trackers name. The same name may still be somebody else, so `shared` and `others` say what speaks for that. */
export type StatedEntity={id:string;kind:StateClaim['kind'];name:string;owner?:string;first:number;last:number
  /** Two cards or personas have this name. */
  shared?:true
  /** Owners of an item with the same name: another one, or the same after it changed hands. */
  others?:string[]
  values:StatedValue[]}
export type StatedWorld={entities:StatedEntity[];limited?:true}
export const stateLimits={entities:500,before:20}

const textKey=({text,or=[]}:StatedText)=>[text,...or].map(nameKey).sort().join('\n')
const sameText=(a:StatedText,b:StatedText)=>textKey(a)===textKey(b)

/**
 * What the trackers of people, items and quests last said, as said by them and confirmed by nobody. The newest reply
 * that speaks of a value counts. What a reply leaves out, or calls unknown, stays as it was: silence never removes an
 * item, a person or a quest. An owner is not whoever carries the item, so another owner makes another entry.
 */
export function projectStates(messages:readonly WorldMessage[],shared:(name:string)=>boolean=()=>false):StatedWorld{
  const entities=new Map<string,StatedEntity>(),values=new Map<string,StatedValue>()
  let limited=false
  for(const {id:message,place,edited,claims} of messages){
    const told=new Map<string,{entity:StatedEntity;attribute:string;by:StateTracker;texts:string[]}>()
    for(const claim of claims.states){
      const key=[claim.kind,nameKey(claim.name),nameKey(claim.owner??'')].join('\n')
      let entity=entities.get(key)
      if(!entity){
        if(entities.size>=stateLimits.entities){limited=true;continue}
        entity={id:'s'+(entities.size+1),kind:claim.kind,name:claim.name,...(claim.owner?{owner:claim.owner}:{}),first:place,last:place,
          ...(claim.kind==='person'&&shared(claim.name)?{shared:true as const}:{}),values:[]}
        entities.set(key,entity)
      }
      entity.last=place
      for(const [attribute,text] of Object.entries(claim.values)){
        const slot=[entity.id,claim.by,attribute].join('\n'),row=told.get(slot)??{entity,attribute,by:claim.by,texts:[]}
        if(!row.texts.some(other=>nameKey(other)===nameKey(text)))row.texts.push(text)
        told.set(slot,row)
      }
    }
    for(const [slot,{entity,attribute,by,texts}] of told){
      const [text,...or]=texts,now:Sourced<StatedText>={value:{text:text!,...(or.length?{or}:{})},message,place,...(edited?{edited}:{})},old=values.get(slot)
      if(!old){
        const value:StatedValue={attribute,by,now,last:place,before:[],changes:0}
        values.set(slot,value);entity.values.push(value)
        continue
      }
      old.last=place
      if(sameText(old.now.value,now.value))continue
      old.before.push(old.now);old.changes++;old.now=now
      if(old.before.length>stateLimits.before)old.before.shift()
    }
  }
  const items=new Map<string,StatedEntity[]>()
  for(const entity of entities.values()){
    if(entity.kind==='item')items.set(nameKey(entity.name),[...items.get(nameKey(entity.name))??[],entity])
    // A role in a party is not a role in life, so only what both trackers mean the same way is compared.
    for(const value of entity.values)if(['condition','location'].includes(value.attribute)&&entity.values.some(other=>
      other!==value&&other.attribute===value.attribute&&other.last===value.last&&!sameText(other.now.value,value.now.value)))value.differs=true
  }
  for(const rows of items.values())if(rows.length>1)for(const row of rows)row.others=rows.filter(other=>other!==row).map(other=>other.owner??'')
  return {entities:[...entities.values()],...(limited?{limited}:{})}
}
