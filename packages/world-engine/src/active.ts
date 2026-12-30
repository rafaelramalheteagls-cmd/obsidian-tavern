import {evidenceIn,type Claimed} from './evidence.ts'
import {nameKey} from './names.ts'
import type {ActiveReply,EndKind,Observation,PlayerWord,Subject} from './observations.ts'

/** Part of what a kept state depends on: another version reads the messages again. */
export const activeRules=6
/** Names that two cards or personas share, and those of the player, whom a text calls "you". As `nameKey` writes them. */
export type ActiveNames={shared:ReadonlySet<string>;players:ReadonlySet<string>}
export type ActiveKind=Subject['kind']
export type WaitReason='two-values'|'number'|'not-in-text'|'not-done'|'after-its-end'|'shared-name'
export type ActiveSlot={entity:string;kind:ActiveKind;name:string;attribute:string
  /** Without one there is only something waiting, or the player took it away. `since`: the message that set it. `told`: the newest that said so. */
  value?:string;since?:number;told?:number;source?:string;edited?:true
  /** The text of the story tells it. Without this only a source says so. */
  proven?:true
  /** Something that lasts was changed on the word of a source alone, where no text could be expected to tell it. */
  likely?:true
  /** Paid, completed, dead, used up. */
  over?:true
  /** Never for a prompt: over with the next message, or perhaps not for everybody to know. */
  untold?:true
  /**
   * What the player decided, until the story moves on. `wrong`: what the player said is not so, as `nameKey` writes it. A model is
   * likely to repeat it, so saying it again changes nothing unless the text tells that it happened. `again`: the newest message that did.
   * `was`: what was taken away.
   */
  player?:{id:string;said:'confirmed'|'corrected'|'rejected'|'over'|'added';place:number;message:string;wrong:string[];again?:number;was?:string
    /** The newest of what is `wrong`, as it was written. */
    not?:string[]}
  /** Only the player ever said it, so no message has it. */
  added?:true
  /**
   * Another value that may be the right one. Meanwhile neither of them is sure. `told`: the newest message that said so.
   * `likely`: whoever keeps this state says it, and nothing speaks against it.
   */
  waits?:{value:string;place:number;told:number;message:string;why:WaitReason;ends?:true;likely?:true;untold?:true}}
/**
 * How far a value can be relied on. It is worked out each time and never stored, and it is no percentage.
 * `confirmed`: the text tells it. `probable`: a source says it and nothing speaks against it; with something waiting this is
 * about the value that waits, and the older one stays beside it. `conflict`: nothing can be said. What is not in the world at
 * all, or was taken away by the player, is unknown.
 */
export type Condition='confirmed'|'probable'|'conflict'|'unknown'
export const conditionOf=({value,waits,proven}:ActiveSlot):Condition=>value===undefined&&!waits?'unknown':waits?waits.likely?'probable':'conflict':proven?'confirmed':'probable'
export type WorldTransition={id:string;entity:string;kind:ActiveKind;name:string;attribute:string;from?:string;to:string
  message:string;place:number;result:'applied'|'waits';why?:WaitReason;ends?:true
  /** The source that said it and its version, where in the message, and what the message was written with. */
  origin:{by:string;span:Observation['span'];configuration?:string}}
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

/** Whether it may be over: a source says so, and the text has not told it. */
export const mayBeOver=({waits}:ActiveSlot)=>!!waits?.ends
/** What the text would have to tell for this change. */
const claimOf=({name,attribute,about}:Said,value:string,ends:EndKind|undefined):Claimed=>
  attribute==='owner'?{kind:'owner',item:name,to:value}:ends?{kind:'end',name,how:ends}:{kind:'value',name:about[0]!,value}
const wordsOf=(text:string):string[]=>nameKey(text).match(/[\p{L}\p{N}]{3,}/gu)??[]
/** Whether a text names somebody or something, by any longer word of the name. */
const naming=(text:string)=>{
  let words:Set<string>|undefined
  return (name:string)=>{words??=new Set(wordsOf(text));return wordsOf(name).some(word=>words!.has(word))}
}
type Said={entity:string;kind:ActiveKind;name:string;attribute:string;values:{text:string;ends?:EndKind}[]
  /** Everybody it is about. The first one is who or what it is said of. */
  about:string[];first:Observation}
function subjectOf(subject:Subject,several:ReadonlySet<string>):Pick<Said,'entity'|'name'|'about'>{
  if(subject.kind==='scene')return {entity:'scene',name:'',about:[]}
  if(subject.kind==='pair')return {entity:'pair:'+nameKey(subject.from)+'\t'+nameKey(subject.to),name:subject.from+' → '+subject.to,about:[subject.from,subject.to]}
  const {kind,name,owner}=subject,key=nameKey(name)
  return {entity:kind+':'+key+(kind==='item'&&several.has(key)?'@'+nameKey(owner??''):''),name,about:[name,...owner?[owner]:[]]}
}
/** What one reply says of each value, in the order of its source. */
function said(observations:readonly Observation[],several:ReadonlySet<string>):Said[]{
  const rows=new Map<string,Said>()
  for(const now of observations){
    // Said, believed or wanted: not what happened.
    if(now.modality!=='fact')continue
    const {subject,attribute,value,ends,rank}=now,own=subjectOf(subject,several),key=own.entity+'\n'+attribute
    let row=rows.get(key)
    if(row&&row.first.source===now.source&&row.first.rank!==undefined&&rank!==undefined&&row.first.rank!==rank){
      if(row.first.rank<rank)continue
      rows.delete(key);row=undefined
    }
    if(!row)rows.set(key,row={...own,kind:subject.kind,attribute,values:[],first:now})
    if(!row.values.some(other=>nameKey(other.text)===nameKey(value)))row.values.push({text:value,...(ends?{ends}:{})})
  }
  return [...rows.values()]
}

/** What the player decided about the reply just read. `before`: how things stood before that reply. */
function decide(slot:(key:string)=>ActiveSlot|undefined,before:(key:string)=>ActiveSlot|undefined,put:(key:string,slot:ActiveSlot)=>void,
  {id,about,attribute,choice}:PlayerWord,place:number,message:string,several:ReadonlySet<string>,room:boolean){
  const {entity,name}=subjectOf(about,several),key=entity+'\n'+attribute,old=slot(key)
  if(!old){
    // Nobody said anything of it: the player adds it. Rejecting or ending needs something that is there.
    if('value' in choice&&room)put(key,{entity,kind:about.kind,name,attribute,value:choice.value,since:place,told:place,source:message,proven:true,...(choice.ends?{over:true as const}:{}),added:true,
      player:{id,said:'added',place,message,wrong:[]}})
    return
  }
  const base={entity,kind:about.kind,name:old.name||name,attribute,...(old.added?{added:true as const}:{})},{value,waits}=old
  const same=(text:string|undefined,other:string)=>text!==undefined&&nameKey(text)===nameKey(other)
  const wrong=(right:string|undefined,...texts:(string|undefined)[])=>[...new Set([...old.player?.wrong??[],...texts.flatMap(text=>text===undefined?[]:[nameKey(text)])])]
    .filter(text=>right===undefined||text!==nameKey(right))
  const not=(right:string|undefined,...texts:(string|undefined)[])=>{
    const kept=new Map([...old.player?.not??[],...texts].flatMap(text=>text===undefined||right!==undefined&&same(text,right)?[]:[[nameKey(text),text] as const]))
    return kept.size?{not:[...kept.values()].slice(-2)}:{}
  }
  if('value' in choice){
    const settled=same(value,choice.value),known=settled||same(waits?.value,choice.value)
    // What a confirmed value replaces was right until then. What a correction replaces was not.
    put(key,{...base,value:settled?value!:known?waits!.value:choice.value,since:settled?old.since!:place,told:settled?old.told!:place,source:settled?old.source!:message,
      proven:true,...(choice.ends||settled&&old.over?{over:true as const}:{}),
      player:{id,said:old.added?'added':known?'confirmed':'corrected',place,message,wrong:known?wrong(choice.value):wrong(choice.value,value,waits?.value),
        ...(old.added?{}:known?not(choice.value):not(choice.value,value,waits?.value))}})
    return
  }
  const text='not' in choice?choice.not:choice.over,{waits:_,...settled}=old
  if('not' in choice&&same(waits?.value,text)){put(key,{...settled,player:{id,said:'rejected',place,message,wrong:wrong(undefined,text),was:text,...not(undefined,text)}});return}
  if(!same(value,text))return
  const prior='not' in choice?before(key):undefined,{waits:__,...rest}=prior??{waits:undefined}
  const player={id,said:'not' in choice?'rejected' as const:'over' as const,place,message,wrong:wrong(undefined,text),was:text,...('not' in choice?not(undefined,text):{})}
  // What was settled before this reply counts again.
  put(key,prior?.value!==undefined&&!same(prior.value,text)?{...base,...rest,...(waits?{waits}:{}),player}:{...base,...(waits?{waits}:{}),player})
}

/**
 * Takes in the next reply of a path. Clear changes are applied; those in doubt wait beside the value until a later reply
 * settles them. What lasts or ends changes only where a sentence of the story tells that it happened: that the names are in
 * the text proves nothing, and neither does a source that repeats itself, because a model copies its last answer with its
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
    for(const {subject,attribute,value,modality} of reply.observations)if(subject.kind==='item'&&attribute==='owner'&&modality==='fact'&&
      !slots.get('item:'+nameKey(subject.name)+'\nowner')?.player?.wrong.includes(nameKey(value)))
      owners.set(nameKey(subject.name),(owners.get(nameKey(subject.name))??new Set()).add(nameKey(value)))
    const people=():string[]=>known??=[...new Set([...players,...reply.people,
      ...[...slots.values()].flatMap(slot=>slot.kind==='person'?[slot.name]:slot.attribute==='owner'&&slot.value?[slot.value]:[])])]
    let known:string[]|undefined
    const tells=evidenceIn(reply.prose,{players,names:people})
    for(const [item,who] of owners)if(who.size>1&&!several.has(item)){
      // One thing does not become two because a source lists it twice. The text has to tell how the other one got theirs.
      const first=slots.get('item:'+item+'\nowner')?.value
      if(first!==undefined&&![...who].every(name=>name===nameKey(first)||tells({kind:'owner',item,to:name})==='told'))continue
      several.add(item);step.several.push(item)
      // What was known belongs to the one who had it until now.
      const before='item:'+item,entity=before+'@'+nameKey(slots.get(before+'\nowner')?.value??'')
      for(const [key,slot] of [...slots])if(slot.entity===before){put(key,undefined);put(entity+'\n'+slot.attribute,{...slot,entity})}
    }
    const names=naming(reply.prose),{place,id:message}=reply
    // What a record says of a thing whose owner is in doubt may be about another such thing.
    const doubted=new Map<string,WaitReason>(),guessed=new Set<string>()
    for(const row of said(reply.observations,several)){
      const {entity,kind,name,attribute,about,first:{source,number,time,audience,span}}=row
      const key=entity+'\n'+attribute,old=slots.get(key)
      let {values}=row
      if(old?.player?.wrong.length){
        // The model never learns that it was wrong, so it says it again. Only the story can make it so.
        values=values.filter(({text,ends})=>!old.player!.wrong.includes(nameKey(text))||tells(claimOf(row,text,ends))==='told')
        if(!values.length){put(key,{...old,player:{...old.player,again:place}});continue}
      }
      const scene=kind==='scene',{text:value,ends}=values.find(({text})=>nameKey(text)!==nameKey(old?.value??''))??values[0]!
      if(!old&&slots.size>=activeLimits.slots){world.limited=true;continue}
      if(values.length===1&&old?.value!==undefined&&nameKey(old.value)===nameKey(value)){
        // The story is back at what was known: whatever waited was a slip.
        const {waits,added:_,...rest}=old
        if(waits)counts.dropped++
        put(key,{...rest,told:place})
        continue
      }
      const before=old?.value,waited=old?.waits
      const shares=about.some(name=>shared.has(nameKey(name))),{scale,change}=number??{}
      const follows=(from:string)=>!!scale&&change!==undefined&&Math.abs(change)<=scale.step&&Math.min(scale.most,Math.max(scale.least,Number(from)+change))===Number(value)
      const keeper=source.authority==='keeper',proof=scene||number||values.length>1||shares?undefined:tells(claimOf(row,value,ends))
      // What is new, or changes all the time, is taken unless the text says it did not happen. The rest has to be told.
      // A bond is in no text by its name, only with whoever keeps it.
      const kept=keeper&&proof==='silent',bond=kept&&kind==='pair'&&attribute==='bond'&&before!==undefined
      const enough=proof==='told'||bond||kept&&(before===undefined||time!=='lasting'&&!ends)
      const why:WaitReason|undefined=scene?keeper?undefined:'not-in-text':values.length>1?'two-values':shares?'shared-name':
        before!==undefined&&old!.over?'after-its-end':
        number?keeper&&(before===undefined||follows(before))?undefined:'number':
        enough?doubted.get(entity):proof==='denied'?'not-done':'not-in-text'
      const likely=why==='not-in-text'&&kept&&!audience&&time!=='passing'&&(!enough||guessed.has(entity))
      if(why&&attribute==='owner'){doubted.set(entity,why);if(likely)guessed.add(entity)}
      const again=!!waited&&nameKey(waited.value)===nameKey(value)
      const settles=!!waited&&why!=='two-values'&&why!=='shared-name'&&(number?keeper&&(players.has(nameKey(about[0]!))||names(about[0]!))&&(again||follows(waited.value)):again&&proof==='told')
      const applied=!why||settles
      step.log.push({id:[message,entity,attribute].join('\n'),entity,kind,name,attribute,...(before===undefined?{}:{from:before}),to:value,message,place,
        result:applied?'applied':'waits',...(applied?{}:{why:why!}),...(ends?{ends:true as const}:{}),
        origin:{by:source.id+'/'+source.version,span,...(reply.configuration===undefined?{}:{configuration:reply.configuration})}})
      if(!applied){
        if(!again)counts.waited++
        put(key,{...old??{entity,kind,name,attribute},waits:again?{...waited!,told:place}:{value,place,told:place,message,why:why!,...(ends?{ends:true as const}:{}),...(likely?{likely:true as const}:{}),...(time==='passing'||audience?{untold:true as const}:{})}})
        continue
      }
      if(!scene)counts.applied++
      // Who had it was said of the time before it changed hands.
      if(attribute==='owner'&&before!==undefined&&slots.has(entity+'\nholder'))put(entity+'\nholder',undefined)
      if(waited)counts[again||settles?'settled':'dropped']++
      put(key,{entity,kind,name:old?.name??name,attribute,value,since:place,told:place,source:message,...(reply.edited?{edited:true as const}:{}),...(proof==='told'?{proven:true as const}:bond?{likely:true as const}:{}),...(ends?{over:true as const}:{}),
        ...(time==='passing'||audience?{untold:true as const}:{})})
    }
  }
  for(const word of reply.words??[])decide(key=>slots.get(key),key=>touched.has(key)?step.slots.find(([own])=>own===key)![1]:undefined,put,word,reply.place,reply.id,several,slots.size<activeLimits.slots)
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
