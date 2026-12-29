import type {RelationClaim,WorldClaims} from './claims.ts'
import {looseKey,nameKey} from './names.ts'

/** A person the app already knows by a card or a persona. One `ref` with two names is one person who was renamed. */
export type KnownPerson={ref:string;kind:'character'|'persona';name:string}
/** One message of the path, from the first. `place` is its number for the owner. */
export type WorldMessage={id:string;place:number;edited?:true;claims:WorldClaims}
export type Sourced<T>={value:T;message:string;place:number;edited?:true}
export type WorldPerson={id:string;name:string;names:string[];known:KnownPerson['kind'][]
  /** Two cards or personas share this name, so a tracker cannot tell which one it means. */
  shared?:true
  first?:Sourced<string>;last?:Sourced<string>
  /** The newest scene that listed this person, with its place. */
  seen?:Sourced<{location?:string;note?:string}>
  /** Others who may be the same person. The owner decides; nothing is joined. */
  similar:string[]}
export type RelationValue={affinity?:number;trust?:number;bond?:string;dynamic?:string;reason?:string}
export type WorldRelation={id:string;from:string;to:string;now:Sourced<RelationValue>;history:Sourced<RelationValue>[]
  /** `values`: one reply gave this pair two different records. `change`: the change it wrote does not lead to its number. */
  conflicts:{kind:'values'|'change';message:string;place:number;values:RelationValue[]}[]}
export type WorldState={
  scene:{date?:Sourced<string>;time?:Sourced<string>;location?:Sourced<string>;present?:Sourced<{person:string;note?:string}[]>}
  people:WorldPerson[];relations:WorldRelation[]
  /** More names or pairs than the limit. The rest was not listed. */
  limited?:true}
export const worldLimits={people:300,relations:300}

const words=(name:string):string[]=>looseKey(name).match(/[\p{L}\p{N}]+/gu)??[]
function oneLetter(a:string,b:string){
  if(Math.abs(a.length-b.length)>1||Math.min(a.length,b.length)<5)return false
  let start=0,end=0
  while(start<Math.min(a.length,b.length)&&a[start]===b[start])start++
  while(end<Math.min(a.length,b.length)-start&&a.at(-1-end)===b.at(-1-end))end++
  return Math.max(a.length,b.length)-start-end<=1
}
/** The name a description begins with: "Hent" in "Hent crossing the river". */
const lead=(name:string)=>/^(\p{Lu}[\p{L}\p{M}\p{N}'’-]{2,}(?:\s+\p{Lu}[\p{L}\p{M}\p{N}'’-]*)*)\s+\p{Ll}/u.exec(name)?.[1]
/** Worth asking the owner about: one name has every word of the other, they begin with the same name, or they differ by one letter. */
export function similarNames(a:string,b:string){
  const first=lead(a),second=lead(b)
  if(looseKey(first??a)===looseKey(second??b))return true
  const left=words(a),right=words(b),[few,many]=left.length<=right.length?[left,right]:[right,left]
  if(few.some(word=>word.length>=3)&&few.every(word=>many.includes(word)))return true
  return left.length===right.length&&left.filter((word,index)=>word!==right[index]).length===1&&
    left.every((word,index)=>word===right[index]||oneLetter(word,right[index]!))
}

const valueOf=({affinity,trust,bond,dynamic,reason}:RelationClaim):RelationValue=>({...(affinity===undefined?{}:{affinity}),...(trust===undefined?{}:{trust}),
  ...(bond?{bond}:{}),...(dynamic?{dynamic}:{}),...(reason?{reason}:{})})
/** The reason explains a change, so another reason alone is not one. */
const sameValue=(a:RelationValue,b:RelationValue)=>a.affinity===b.affinity&&a.trust===b.trust&&a.bond===b.bond&&a.dynamic===b.dynamic
const wrongStep=(before:number|undefined,step:number|undefined,after:number|undefined)=>
  before!==undefined&&step!==undefined&&after!==undefined&&Math.min(100,Math.max(0,before+step))!==after

/**
 * The world after these messages. A function of its input alone: the same path always gives the same world, and what a
 * reply leaves out stays as it was. Messages the owner keeps from the AI must not be passed.
 */
export function projectWorld(messages:readonly WorldMessage[],known:readonly KnownPerson[]):WorldState{
  const people:WorldPerson[]=[],byName=new Map<string,WorldPerson>(),byRef=new Map<string,WorldPerson>()
  const relations=new Map<string,WorldRelation>(),scene:WorldState['scene']={}
  const refs=new Map<WorldPerson,Set<string>>()
  /** Relationships that a damaged block may have changed: the next step cannot be checked against the last value read. */
  const unsure=new Set<string>()
  let limited=false
  const add=(name:string)=>{
    const person:WorldPerson={id:'p'+(people.length+1),name,names:[name],known:[],similar:[]}
    people.push(person);byName.set(nameKey(name),person)
    return person
  }
  for(const {ref,kind,name} of known){
    if(!nameKey(name))continue
    const person=byName.get(nameKey(name))??byRef.get(ref)??add(name)
    if(!byName.has(nameKey(name))){person.names.push(name);byName.set(nameKey(name),person)}
    if(!person.known.includes(kind))person.known.push(kind)
    const own=refs.get(person)??new Set<string>()
    own.add(ref);refs.set(person,own)
    if(own.size>1)person.shared=true
    if(!byRef.has(ref))byRef.set(ref,person)
  }
  const find=(name:string)=>{
    const found=byName.get(nameKey(name))
    if(found)return found
    if(people.length>=worldLimits.people){limited=true;return}
    return add(name)
  }
  for(const {id:message,place,edited,claims} of messages){
    const from=<T>(value:T):Sourced<T>=>({value,message,place,...(edited?{edited}:{})})
    const mention=(name:string)=>{
      const person=find(name)
      if(person){person.first??=from(name);person.last=from(name)}
      return person
    }
    for(const claim of claims.scenes){
      if(claim.date)scene.date=from(claim.date)
      if(claim.time)scene.time=from(claim.time)
      if(claim.location)scene.location=from(claim.location)
      if(!claim.present)continue
      const present:{person:string;note?:string}[]=[]
      for(const {name,note} of claim.present){
        const person=mention(name)
        if(!person||present.some(row=>row.person===person.id))continue
        present.push({person:person.id,...(note?{note}:{})})
        // Only the place written beside the list: an older one may no longer hold.
        person.seen=from({...(claim.location?{location:claim.location}:{}),...(note?{note}:{})})
      }
      scene.present=from(present)
    }
    const told=new Map<string,RelationClaim[]>()
    for(const claim of claims.relations){
      const left=mention(claim.from),right=mention(claim.to)
      if(!left||!right||left===right)continue
      const key=left.id+'>'+right.id
      told.set(key,[...told.get(key)??[],claim])
    }
    for(const [key,claims] of told){
      const now=from(valueOf(claims.at(-1)!)),old=relations.get(key),distinct=claims.map(valueOf).filter((value,index,all)=>all.findIndex(other=>sameValue(other,value))===index)
      if(!old&&relations.size>=worldLimits.relations){limited=true;continue}
      const [left,right]=key.split('>') as [string,string]
      const row=old??{id:key,from:left,to:right,now,history:[],conflicts:[]}
      if(distinct.length>1)row.conflicts.push({kind:'values',message,place,values:distinct})
      else if(old&&!unsure.has(key)){
        const claim=claims.at(-1)!,before=old.now.value
        if(wrongStep(before.affinity,claim.affinityChange,claim.affinity)||wrongStep(before.trust,claim.trustChange,claim.trust))
          row.conflicts.push({kind:'change',message,place,values:[before,now.value]})
      }
      // A value the reply calls unknown does not erase the one before it.
      now.value={...old?.now.value,...now.value}
      if(!old||!sameValue(old.now.value,now.value)){row.history.push(now);row.now=now}
      relations.set(key,row);unsure.delete(key)
    }
    if(claims.status==='partial'||claims.status==='unreadable')for(const key of relations.keys())if(!told.has(key))unsure.add(key)
  }
  for(const [index,person] of people.entries())for(const other of people.slice(index+1))
    if(person.names.some(a=>other.names.some(b=>similarNames(a,b)))){person.similar.push(other.id);other.similar.push(person.id)}
  return {scene,people,relations:[...relations.values()],...(limited?{limited}:{})}
}

export type WorldChange=
  | {kind:'date'|'time'|'location';before?:string;after?:string}
  | {kind:'arrived'|'left'|'met'|'unmet';person:string}
  | {kind:'relation';from:string;to:string;before?:RelationValue;after?:RelationValue}
/** What differs from one world to another, by name, because each world numbers its people by itself. */
export function compareWorlds(before:WorldState,after:WorldState):WorldChange[]{
  const changes:WorldChange[]=[]
  for(const kind of ['date','time','location'] as const){
    const a=before.scene[kind]?.value,b=after.scene[kind]?.value
    if(a===undefined&&b===undefined||a!==undefined&&b!==undefined&&nameKey(a)===nameKey(b))continue
    changes.push({kind,...(a===undefined?{}:{before:a}),...(b===undefined?{}:{after:b})})
  }
  const index=(world:WorldState)=>{
    const name=new Map(world.people.map(person=>[person.id,person.name])),of=(id:string)=>name.get(id)!
    return {met:new Map(world.people.filter(person=>person.first).map(person=>[nameKey(person.name),person.name])),
      present:new Map((world.scene.present?.value??[]).map(row=>[nameKey(of(row.person)),of(row.person)])),
      relations:new Map(world.relations.map(row=>[nameKey(of(row.from))+'\n'+nameKey(of(row.to)),{from:of(row.from),to:of(row.to),value:row.now.value}]))}
  }
  const a=index(before),b=index(after)
  const only=(left:Map<string,string>,right:Map<string,string>,kind:'arrived'|'left'|'met'|'unmet')=>{
    for(const [key,person] of left)if(!right.has(key))changes.push({kind,person})
  }
  only(b.present,a.present,'arrived');only(a.present,b.present,'left')
  only(b.met,a.met,'met');only(a.met,b.met,'unmet')
  for(const key of new Set([...a.relations.keys(),...b.relations.keys()])){
    const old=a.relations.get(key),now=b.relations.get(key)
    if(old&&now&&sameValue(old.value,now.value))continue
    const {from,to}=(now??old)!
    changes.push({kind:'relation',from,to,...(old?{before:old.value}:{}),...(now?{after:now.value}:{})})
  }
  return changes
}
