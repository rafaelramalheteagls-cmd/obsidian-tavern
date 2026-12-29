import {ompTrackers} from '@tavern/core'
import {nameKey,type StateClaim,type StateTracker} from './claims.ts'
import {evidenceIn,type Claimed} from './evidence.ts'
import type {WorldMessage} from './world.ts'

/** Part of what a kept state depends on: another version reads the messages again. */
export const activeRules=2
/** An accepted reply. `prose` is its text without trackers. `cut`: it was accepted before its end, so its trackers prove nothing. */
export type ActiveReply=WorldMessage&{prose:string;cut?:true}
/** Names that two cards or personas share, and those of the player, whom a text calls "you". As `nameKey` writes them. */
export type ActiveNames={shared:ReadonlySet<string>;players:ReadonlySet<string>}
export type ActiveKind=StateClaim['kind']|'pair'|'scene'
export type WaitReason='two-values'|'number'|'not-in-text'|'not-done'|'after-its-end'|'shared-name'
export type ActiveSlot={entity:string;kind:ActiveKind;name:string;attribute:string
  /** Without one there is only something waiting. `since`: the message that set it. `told`: the newest that said so. */
  value?:string;since?:number;told?:number;source?:string;edited?:true
  /** Paid, completed, dead, used up. */
  over?:true
  /** Another value that may be the right one. Meanwhile neither of them is sure. */
  waits?:{value:string;place:number;message:string;why:WaitReason}}
export type WorldTransition={id:string;entity:string;kind:ActiveKind;name:string;attribute:string;from?:string;to:string
  message:string;place:number;result:'applied'|'waits';why?:WaitReason;ends?:true}
/** Of everything but the scene, which changes with nearly every reply. `settled`: something that waited was taken, `dropped`: it was a slip. */
export type ActiveCounts={applied:number;waited:number;settled:number;dropped:number}
type Step={slots:[key:string,before:ActiveSlot|undefined][];several:string[];counts:ActiveCounts;limited:boolean;log:WorldTransition[]}
/** Changed only by `stepWorld` and `undoWorld`. A slot is never changed in place, so that a copy can share it. */
export type ActiveWorld={slots:Map<string,ActiveSlot>
  /** Things that more than one person had at once, such as two ropes. Each owner has their own from then on. */
  several:Set<string>
  counts:ActiveCounts;limited:boolean
  /** The newest replies, to take them back. */
  steps:Step[]}
export const activeLimits={slots:2000,steps:64}

export const newWorld=():ActiveWorld=>({slots:new Map(),several:new Set(),counts:{applied:0,waited:0,settled:0,dropped:0},limited:false,steps:[]})
export const copyWorld=(world:ActiveWorld):ActiveWorld=>({...world,slots:new Map(world.slots),several:new Set(world.several),steps:[...world.steps]})

const tags=ompTrackers.flatMap(schema=>schema.id==='obs-T01'?[schema.tag,schema.tag+'_end']:[schema.tag])
const trackerBlock=new RegExp('<(obs_nexus|'+tags.join('|')+')>[\\s\\S]*?(?:</\\1>|$)','g')
/** The text of the story, without the trackers and thoughts. A block that never ends takes the rest with it. */
export const proseOf=(text:string)=>text.replace(trackerBlock,' ')

/** Changes all the time, so the newest reply counts. */
const moving=new Set(['location','condition','activity','availability','objective','progress','notes','hp','mp','stamina','xp'])
const ending=/^(?:completed?|failed|closed|abandoned|paid|dead|lost|destroyed|used up|0|conclu[ií]d[oa]|complet(?:a|o|ad[oa])|falhou|fracassad[oa]|encerrad[oa]|abandonad[oa]|pag[oa]|mort[oa]|perdid[oa]|destru[ií]d[oa])$/iu
const endable=new Set(['state','condition','quantity'])
/** Whether it may be over: a tracker says so, and the text has not told it. */
export const mayBeOver=({attribute,waits}:ActiveSlot)=>!!waits&&endable.has(attribute)&&ending.test(waits.value.trim())
const failing=/^(?:failed|abandoned|lost|falhou|fracassad[oa]|abandonad[oa]|perdid[oa])$/iu
/** What the text would have to tell for this change. */
const claimOf=({kind,name,attribute,about}:Said,value:string,ends:boolean):Claimed=>
  attribute==='owner'?{kind:'owner',item:name,to:value}:
  ends?{kind:'end',name,how:kind==='quest'?failing.test(value.trim())?'failed':'done':kind==='item'?'gone':'dead'}:
  {kind:'value',name:about[0]!,value}
/** The largest step the preset allows for a relationship. */
const largestStep=20
const wordsOf=(text:string):string[]=>nameKey(text).match(/[\p{L}\p{N}]{3,}/gu)??[]
/** Whether a text names somebody or something, by any longer word of the name. */
const naming=(text:string)=>{
  let words:Set<string>|undefined
  return (name:string)=>{words??=new Set(wordsOf(text));return wordsOf(name).some(word=>words!.has(word))}
}
/** Two of these trackers can speak of one person in one reply, in other words. The first one here counts. */
const trackerOrder:readonly StateTracker[]=['T04','T15','T12','T05','T06']

type Said={entity:string;kind:ActiveKind;name:string;attribute:string;values:string[]
  /** Everybody it is about, and those the text has to name. */
  about:string[];witnesses:string[];step?:{by:number;to:number}}
function said({claims}:ActiveReply,several:ReadonlySet<string>):Said[]{
  const rows=new Map<string,Said&{by?:StateTracker}>()
  const add=(row:Omit<Said,'values'>&{by?:StateTracker},value:string)=>{
    const key=row.entity+'\n'+row.attribute,old=rows.get(key)
    if(old?.by&&row.by&&old.by!==row.by){
      if(trackerOrder.indexOf(old.by)<trackerOrder.indexOf(row.by))return
      rows.delete(key)
    }
    const now=rows.get(key)??{...row,values:[]}
    if(!now.values.some(other=>nameKey(other)===nameKey(value)))now.values.push(value)
    rows.set(key,now)
  }
  // The newest scene of a reply is where it ends.
  for(const [attribute,of] of [['location',row=>row.location],['date',row=>row.date],['time',row=>row.time],
    ['present',row=>row.present?.map(person=>person.name).join('; ')]] as const satisfies readonly (readonly [string,(row:typeof claims.scenes[number])=>string|undefined])[]){
    const value=claims.scenes.map(of).findLast(value=>value!==undefined)
    if(value!==undefined)add({entity:'scene',kind:'scene',name:'',attribute,about:[],witnesses:[]},value)
  }
  for(const {kind,by,name,owner,values} of claims.states){
    const key=nameKey(name),entity=kind+':'+key+(kind==='item'&&several.has(key)?'@'+nameKey(owner??''):'')
    const about=[name,...owner?[owner]:[]]
    if(owner)add({entity,kind,by,name,attribute:'owner',about,witnesses:about},owner)
    for(const [field,value] of Object.entries(values))
      // A role in a party is not a role in life.
      add({entity,kind,by,name,attribute:by==='T12'&&field==='role'?'party role':field,about,witnesses:[name]},value)
  }
  for(const {from,to,affinity,trust,affinityChange,trustChange,bond} of claims.relations){
    const name=from+' → '+to,row={entity:'pair:'+nameKey(from)+'\t'+nameKey(to),kind:'pair' as const,name,about:[from,to],witnesses:[from]}
    for(const [attribute,value,change] of [['affinity',affinity,affinityChange],['trust',trust,trustChange]] as const)
      if(value!==undefined)add({...row,attribute,...(change===undefined?{}:{step:{by:change,to:value}})},String(value))
    if(bond)add({...row,attribute:'bond'},bond)
  }
  return [...rows.values()]
}

/**
 * Takes in the next reply of a path. Clear changes are applied; those in doubt wait beside the value until a later reply
 * settles them. What lasts or ends changes only where a sentence of the story tells that it happened: that the names are in
 * the text proves nothing, and neither does a tracker that repeats itself, because a model copies its last one with its
 * mistakes. What a reply leaves out stays as it was, and one that was cut says nothing.
 */
export function stepWorld(world:ActiveWorld,reply:ActiveReply,{shared,players}:ActiveNames):void{
  const {slots,several}=world,counts={...world.counts},step:Step={slots:[],several:[],counts:world.counts,limited:world.limited,log:[]},touched=new Set<string>()
  const put=(key:string,slot:ActiveSlot|undefined)=>{
    if(!touched.has(key)){touched.add(key);step.slots.push([key,slots.get(key)])}
    if(slot)slots.set(key,slot)
    else slots.delete(key)
  }
  if(!reply.cut){
    const owners=new Map<string,Set<string>>()
    for(const {kind,name,owner} of reply.claims.states)if(kind==='item'&&owner)owners.set(nameKey(name),(owners.get(nameKey(name))??new Set()).add(nameKey(owner)))
    const people=():string[]=>known??=[...new Set([...players,...reply.claims.scenes.flatMap(scene=>scene.present?.map(person=>person.name)??[]),
      ...reply.claims.states.flatMap(row=>row.kind==='person'?[row.name]:row.owner?[row.owner]:[]),
      ...[...slots.values()].flatMap(slot=>slot.kind==='person'?[slot.name]:slot.attribute==='owner'&&slot.value?[slot.value]:[])])]
    let known:string[]|undefined
    const tells=evidenceIn(reply.prose,{players,names:people})
    for(const [item,who] of owners)if(who.size>1&&!several.has(item)){
      // One thing does not become two because a tracker lists it twice. The text has to tell how the other one got theirs.
      const first=slots.get('item:'+item+'\nowner')?.value
      if(first!==undefined&&![...who].every(name=>name===nameKey(first)||tells({kind:'owner',item,to:name})==='told'))continue
      several.add(item);step.several.push(item)
      // What was known belongs to the one who had it until now.
      const before='item:'+item,entity=before+'@'+nameKey(slots.get(before+'\nowner')?.value??'')
      for(const [key,slot] of [...slots])if(slot.entity===before){put(key,undefined);put(entity+'\n'+slot.attribute,{...slot,entity})}
    }
    const names=naming(reply.prose),{place,id:message}=reply
    // What a record says of a thing whose owner is in doubt may be about another such thing.
    const doubted=new Map<string,WaitReason>()
    for(const row of said(reply,several)){
      const {entity,kind,name,attribute,values,about,witnesses,step:change}=row
      const key=entity+'\n'+attribute,old=slots.get(key),scene=kind==='scene',value=values.find(value=>nameKey(value)!==nameKey(old?.value??''))??values[0]!
      if(!old&&slots.size>=activeLimits.slots){world.limited=true;continue}
      if(values.length===1&&old?.value!==undefined&&nameKey(old.value)===nameKey(value)){
        // The story is back at what was known: whatever waited was a slip.
        const {waits,...rest}=old
        if(waits)counts.dropped++
        put(key,{...rest,told:place})
        continue
      }
      const before=old?.value,waited=old?.waits
      const ends=endable.has(attribute)&&ending.test(value.trim()),shares=about.some(name=>shared.has(nameKey(name)))
      const follows=(from:string)=>!!change&&Math.abs(change.by)<=largestStep&&Math.min(100,Math.max(0,Number(from)+change.by))===change.to
      const number=kind==='pair'&&attribute!=='bond',proof=scene||number||values.length>1||shares?undefined:tells(claimOf(row,value,ends))
      // What is new, or changes all the time, is taken unless the text says it did not happen. The rest has to be told.
      const enough=proof==='told'||proof==='silent'&&(before===undefined||moving.has(attribute)&&!ends)
      const why:WaitReason|undefined=scene?undefined:values.length>1?'two-values':shares?'shared-name':
        before!==undefined&&old!.over?'after-its-end':
        number?before===undefined||change&&follows(before)?undefined:'number':
        enough?doubted.get(entity):proof==='denied'?'not-done':'not-in-text'
      if(why&&attribute==='owner')doubted.set(entity,why)
      const again=!!waited&&nameKey(waited.value)===nameKey(value)
      const settles=!!waited&&why!=='two-values'&&why!=='shared-name'&&(number?witnesses.every(name=>players.has(nameKey(name))||names(name))&&(again||follows(waited.value)):again&&proof==='told')
      const applied=!why||settles
      step.log.push({id:[message,entity,attribute].join('\n'),entity,kind,name,attribute,...(before===undefined?{}:{from:before}),to:value,message,place,
        result:applied?'applied':'waits',...(applied?{}:{why:why!}),...(ends?{ends:true as const}:{})})
      if(!applied){
        if(!again)counts.waited++
        put(key,{...old??{entity,kind,name,attribute},waits:again?waited!:{value,place,message,why:why!}})
        continue
      }
      if(!scene)counts.applied++
      if(waited)counts[again||settles?'settled':'dropped']++
      put(key,{entity,kind,name:old?.name??name,attribute,value,since:place,told:place,source:message,...(reply.edited?{edited:true as const}:{}),...(ends?{over:true as const}:{})})
    }
  }
  world.counts=counts
  world.steps.push(step)
  if(world.steps.length>activeLimits.steps)world.steps.shift()
}

/** Takes the newest reply back. False when it is too long ago: then the path has to be read again. */
export function undoWorld(world:ActiveWorld):boolean{
  const step=world.steps.pop()
  if(!step)return false
  for(const [key,before] of step.slots)if(before)world.slots.set(key,before);else world.slots.delete(key)
  for(const item of step.several)world.several.delete(item)
  world.counts=step.counts;world.limited=step.limited
  return true
}

/** In an order that depends only on the state, not on how it was reached. */
export const activeSlots=({slots}:ActiveWorld)=>[...slots].sort(([a],[b])=>a<b?-1:1).map(([,slot])=>slot)
/** The newest changes, the oldest first. */
export const recentTransitions=({steps}:ActiveWorld)=>steps.flatMap(step=>step.log)
/** What is certain and still holds, but was last said before this message. A request that starts there does not have it. */
export const saidBefore=(world:ActiveWorld,place:number)=>activeSlots(world).filter(slot=>slot.value!==undefined&&!slot.waits&&!slot.over&&slot.told!<place)
