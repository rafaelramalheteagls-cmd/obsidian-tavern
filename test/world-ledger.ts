import {nameKey} from '../packages/world-engine/src/index.ts'

// A PROTOTYPE for docs/plans/PHASE_5_WORLD_STATE.md. The app does not use it, and nothing in the app writes such records.
// It exists to try the rules of the plan against real mistakes of the memory, before anything is built.

/** Text, a number, or somebody or something by name. Names are kept as written and resolved while reading. */
export type Value=string|number|{name:string}
export type Kind='person'|'place'|'item'|'group'|'matter'
export type Change=
  /** Somebody or something new. `apart`: not the one who already has this name. */
  |{op:'meet';name:string;kind:Kind;apart?:true;source:string}
  |{op:'set';name:string;attribute:string;to:Value
    /** What it was before, as the writer saw it. */
    from?:Value
    /** Whose belief this is. Without one it is how things are in the story. */
    believer?:string
    /** It was so all along, and what stood here before was never true. */
    always?:true
    /** Concluded, not told. */
    inferred?:true
    source:string;quote?:string}
  |{op:'end';name:string;attribute:string;how:string;source:string;quote?:string}
export type WorldRecord={id:string;version:4;kind:'world';story:string;sources:string[];origin:'model'|'owner';changes:Change[];created:number}
export type Choice='confirm'|'reject'|'release'|{is:string}|{same:string}
/** `target` is a change ("record:0"), or a name for `same`. The newest choice about a target counts. */
export type WorldChoice={id:string;version:4;kind:'world-choice';story:string;sources:[string];target:string;choice:Choice;created:number}
export type Row=WorldRecord|WorldChoice

export type Why='ambiguous'|'inferred'|'unsupported'|'owner said otherwise'|'before does not match'|'two values at once'
export type Entry={change:string;place:number;source:string;value:Value;origin:'model'|'owner';confirmed?:true;corrects?:true}
export type Slot={entity:string;attribute:string;believer?:string
  status:'stated'|'confirmed'|'contradictory'|'ended'
  now:Entry;before:Entry[]
  /** Another value that may be the right one instead. */
  rivals:(Entry&{why:Why})[]
  ended?:{how:string;place:number;change:string}}
export type Ledger={entities:{id:string;kind:Kind;names:string[];place:number}[];slots:Slot[]
  /** Waiting for the owner. They change nothing. */
  proposals:{change:string;place:number;why:Why[];row:Change;maybe?:string[]}[]}

export const limits={changes:200,sources:4096,name:120,text:500,rows:10_000}
const line=(value:unknown,most:number):value is string=>typeof value==='string'&&!!value.trim()&&value.length<=most&&!/[\p{Surrogate}\p{Cc}]/u.test(value)
const value=(row:unknown)=>typeof row==='number'?Number.isSafeInteger(row):typeof row==='string'?line(row,limits.text):
  !!row&&typeof row==='object'&&Object.keys(row).length===1&&line((row as {name:unknown}).name,limits.name)
/** A row this version can read. Others are left alone: an older app keeps them without looking, so a reader must look. */
export function readable(row:unknown):row is Row{
  const it=row as Row
  if(!it||it.version!==4||!Array.isArray(it.sources)||!it.sources.length||it.sources.length>limits.sources||!Number.isSafeInteger(it.created))return false
  if(it.kind==='world-choice'){
    const {choice}=it
    return it.sources.length===1&&line(it.target,limits.name)&&(choice==='confirm'||choice==='reject'||choice==='release'||
      !!choice&&typeof choice==='object'&&Object.keys(choice).length===1&&['is','same'].includes(Object.keys(choice)[0]!)&&line(Object.values(choice)[0],limits.name))
  }
  return it.kind==='world'&&(it.origin==='model'||it.origin==='owner')&&Array.isArray(it.changes)&&it.changes.length<=limits.changes&&it.changes.every(change=>
    !!change&&line(change.name,limits.name)&&it.sources.includes(change.source)&&(change.op==='meet'?['person','place','item','group','matter'].includes(change.kind):
      line(change.attribute,60)&&(change.op==='end'?line(change.how,limits.text):change.op==='set'&&value(change.to)&&(change.from===undefined||value(change.from))&&
        (change.believer===undefined||line(change.believer,limits.name)))))
}
const flat=(text:string)=>nameKey(text).replace(/[^\p{L}\p{N}]+/gu,' ').trim()

/**
 * The world after these messages: a function of the path, of what the owner hides on it, and of the records. Nothing is
 * kept in step with anything, so edits, swipes, branches and restores need no repair.
 */
export function ledger(rows:readonly unknown[],story:string,path:readonly {id:string;text:string}[],{hidden=new Set<string>(),end=path.length}:{hidden?:ReadonlySet<string>;end?:number}={}):Ledger{
  const place=new Map(path.slice(0,end).map((row,index)=>[row.id,index])),text=new Map(path.map(row=>[row.id,row.text]))
  const seen=(id:string)=>place.has(id)&&!hidden.has(id)
  const mine=rows.filter(readable).filter(row=>row.story===story),newest=new Map<string,WorldRecord>()
  for(const row of mine)if(row.kind==='world'){
    const from=place.get(row.sources[0]!)
    // Every message it was read from is still there. Of two readings of the same messages the later one counts.
    if(from===undefined||!row.sources.every((id,index)=>path[from+index]?.id===id))continue
    const key=row.origin==='owner'?row.id:row.sources.join(),old=newest.get(key)
    if(!old||old.created<row.created||old.created===row.created&&old.id<row.id)newest.set(key,row)
  }
  const choices=new Map<string,WorldChoice>()
  for(const row of mine)if(row.kind==='world-choice'&&seen(row.sources[0])){
    const old=choices.get(row.target)
    if(!old||old.created<row.created||old.created===row.created&&old.id<row.id)choices.set(row.target,row)
  }
  const steps=[...newest.values()].flatMap(row=>row.changes.map((change,index)=>({change,id:row.id+':'+index,row,index,at:place.get(change.source)??-1})))
    .filter(({change})=>seen(change.source)).sort((a,b)=>a.at-b.at||Number(a.row.origin==='owner')-Number(b.row.origin==='owner')||a.row.created-b.row.created||(a.row.id<b.row.id?-1:a.row.id>b.row.id?1:a.index-b.index))

  const world:Ledger={entities:[],slots:[],proposals:[]},byName=new Map<string,string[]>(),slots=new Map<string,Slot>()
  const joined=(name:string)=>{
    const seen=new Set<string>()
    for(let key=nameKey(name);;){
      const choice=choices.get(key)?.choice
      if(seen.has(key)||typeof choice!=='object'||!('same' in choice))return key
      seen.add(key);key=nameKey(choice.same)
    }
  }
  const add=(name:string,kind:Kind,at:number)=>{
    const id='e'+(world.entities.length+1),key=joined(name)
    world.entities.push({id,kind,names:[name],place:at});byName.set(key,[...byName.get(key)??[],id])
    return id
  }
  /** One entity, or those it may be. A name nobody met is somebody new. */
  const who=(name:string,kind:Kind,at:number,change:string):string|string[]=>{
    const chosen=choices.get(change)?.choice
    if(typeof chosen==='object'&&'is' in chosen&&world.entities.some(row=>row.id===chosen.is))return chosen.is
    const found=byName.get(joined(name))??[]
    if(found.length>1)return found
    const id=found[0]??add(name,kind,at),entity=world.entities.find(row=>row.id===id)!
    if(!entity.names.some(other=>nameKey(other)===nameKey(name)))entity.names.push(name)
    return id
  }
  const same=(a:Value,b:Value)=>{
    if(typeof a==='number'||typeof b==='number')return a===b
    const [left,right]=[a,b].map(row=>typeof row==='string'?nameKey(row):joined(row.name))
    return left===right
  }
  for(const {change,id,row,at} of steps){
    const choice=choices.get(id)?.choice
    if(choice==='reject')continue
    if(change.op==='meet'){if(change.apart||!byName.has(joined(change.name)))add(change.name,change.kind,at);continue}
    const confirmed=choice==='confirm'||row.origin==='owner',why:Why[]=[]
    const entity=who(change.name,'matter',at,id),believer=change.op==='set'&&change.believer?who(change.believer,'person',at,id):undefined
    const several=[entity,believer].find(Array.isArray) as string[]|undefined
    if(several)why.push('ambiguous')
    if(change.op==='set'&&change.inferred&&!confirmed)why.push('inferred')
    // The words must stand in the message. That proves that it was said, not that it was understood.
    if(!confirmed&&(!change.quote||!flat(text.get(change.source)!).includes(flat(change.quote))))why.push('unsupported')
    if(why.length){world.proposals.push({change:id,place:at,why,row:change,...(several?{maybe:several}:{})});continue}
    const key=[entity,change.attribute,believer??''].join('\n'),slot=slots.get(key)
    if(change.op==='end'){
      // The last value stays: that it is over does not make it unknown.
      if(slot){slot.status='ended';slot.ended={how:change.how,place:at,change:id}}
      else world.proposals.push({change:id,place:at,why:['before does not match'],row:change})
      continue
    }
    const entry:Entry={change:id,place:at,source:change.source,value:change.to,origin:row.origin,...(confirmed?{confirmed:true as const}:{}),...(change.always?{corrects:true as const}:{})}
    if(!slot){slots.set(key,{entity:entity as string,attribute:change.attribute,...(believer?{believer:believer as string}:{}),status:confirmed?'confirmed':'stated',now:entry,before:[],rivals:[]});continue}
    const told=same(slot.now.value,change.to)
    if(told&&slot.status!=='ended'){if(confirmed&&!slot.now.confirmed){slot.now=entry;slot.status='confirmed';slot.rivals=[]}continue}
    const known=[slot.now,...slot.rivals].some(row=>change.from!==undefined&&same(row.value,change.from))
    const doubt:Why|undefined=confirmed?undefined:
      slot.now.place===at&&!known?'two values at once':
      change.from!==undefined&&!known?'before does not match':
      slot.now.confirmed&&!known?'owner said otherwise':
      // Without a word on what it was before, a later value may be a change or a mistake. The story decides only when it says so.
      change.from===undefined&&!change.always&&slot.status!=='ended'?'before does not match':undefined
    if(doubt){slot.rivals.push({...entry,why:doubt});slot.status='contradictory';continue}
    slot.before.push(slot.now);slot.now=entry;slot.rivals=[];slot.status=confirmed?'confirmed':'stated';delete slot.ended
  }
  world.slots=[...slots.values()]
  return world
}
/** One line for each value, for tests and for reading. */
export function told(world:Ledger){
  const name=(id:string)=>world.entities.find(row=>row.id===id)!.names[0]!,show=(value:Value)=>typeof value==='object'?value.name:String(value)
  return world.slots.map(row=>(row.believer?name(row.believer)+' believes: ':'')+name(row.entity)+' | '+row.attribute+' | '+show(row.now.value)+' | '+row.status+
    (row.ended?' ('+row.ended.how+')':'')+(row.before.length?' | was '+row.before.map(old=>show(old.value)).join(', '):'')+(row.rivals.length?' | or '+row.rivals.map(old=>show(old.value)).join(', '):''))
}
