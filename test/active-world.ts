import {nameKey,type StateClaim,type WorldMessage} from '../packages/world-engine/src/index.ts'

// A PROTOTYPE for docs/plans/WORLD_ENGINE_ACTIVE.md. The app does not use it.
// It tries which changes a tracker may make by itself, which ones wait, and what a prompt would be told.

/** An accepted reply. `prose` is its text without trackers. `cut`: it was accepted before its end. */
export type Reply=WorldMessage&{prose:string;cut?:true}
export type Why='two values'|'number does not follow'|'not in the story text'|'back after its end'|'shared name'
export type Transition={id:string;entity:string;kind:StateClaim['kind']|'pair';name:string;attribute:string;from?:string;to:string
  message:string;place:number;result:'applied'|'waits';why?:Why;ends?:true}
export type Slot={entity:string;kind:Transition['kind'];name:string;attribute:string
  /** `told`: the newest reply that said so. A slot that only has something waiting has no value yet. */
  value?:string;since?:number;told?:number;source?:string;over?:true
  /** Another value that may be the right one. While it waits, a prompt is told neither. */
  waits?:{value:string;place:number;why:Why}}
export type ActiveWorld={slots:Slot[];log:Transition[]}

/** Changes all the time, so the newest reply counts. */
const moving=new Set(['location','condition','activity','availability','objective','progress'])
const ending=/^(?:complete[d]?|failed|closed|abandoned|paid|dead|lost|destroyed|used up|0|conclu[ií]d[oa]|completa|completad[oa]|falhou|fracassad[oa]|encerrad[oa]|abandonad[oa]|pag[oa]|mort[oa]|perdid[oa]|destru[ií]d[oa])$/iu
const endable=new Set(['state','condition','quantity'])
/** The largest step the preset allows for a relationship. */
const largestStep=20
const words=(name:string)=>nameKey(name).match(/[\p{L}\p{N}]{3,}/gu)??[]
/** Whether the story text itself names somebody or something. A tracker may repeat its own mistake for ever; the text is a second witness. */
export const named=(prose:string,name:string)=>{const text=new Set(words(prose));return words(name).some(word=>text.has(word))}

type Said={entity:string;kind:Transition['kind'];name:string;attribute:string;values:string[];step?:{by:number;to:number};names:string[]}
/** `several`: things that more than one person had at once, such as two ropes. Each owner then has their own, and none changes hands. */
function said({claims}:Reply,several:ReadonlySet<string>):Said[]{
  const rows=new Map<string,Said>()
  const add=(kind:Said['kind'],name:string,attribute:string,value:string,names:string[],step?:Said['step'],owner='')=>{
    const entity=kind+':'+nameKey(name)+(kind==='item'&&several.has(nameKey(name))?'@'+nameKey(owner):'')
    const key=entity+'\n'+attribute,row=rows.get(key)??{entity,kind,name,attribute,values:[],names,...(step?{step}:{})}
    if(!row.values.some(other=>nameKey(other)===nameKey(value)))row.values.push(value)
    rows.set(key,row)
  }
  for(const {kind,name,owner,values} of claims.states){
    if(owner)add(kind,name,'owner',owner,[name,owner],undefined,owner)
    for(const [attribute,value] of Object.entries(values))add(kind,name,attribute,value,[name],undefined,owner)
  }
  for(const {from,to,affinity,trust,affinityChange,trustChange,bond} of claims.relations){
    const pair=from+' → '+to
    for(const [attribute,value,change] of [['affinity',affinity,affinityChange],['trust',trust,trustChange]] as const)
      if(value!==undefined)add('pair',pair,attribute,String(value),[from],change===undefined?undefined:{by:change,to:value})
    if(bond)add('pair',pair,'bond',bond,[from])
  }
  return [...rows.values()]
}

/**
 * The world after these replies. A function of its input alone, so that a swipe, an edit or a branch only means another
 * list of replies. A reply that was cut says nothing. The text calls the player "you", so that name is not looked for. What a reply leaves out stays as it was.
 */
export function advance(replies:readonly Reply[],shared:(name:string)=>boolean=()=>false,player=''):ActiveWorld{
  const slots=new Map<string,Slot>(),log:Transition[]=[],several=new Set<string>()
  for(const reply of replies){
    if(reply.cut)continue
    const owners=new Map<string,Set<string>>()
    for(const row of reply.claims.states)if(row.kind==='item'&&row.owner)owners.set(nameKey(row.name),(owners.get(nameKey(row.name))??new Set()).add(nameKey(row.owner)))
    for(const [item,who] of owners)if(who.size>1&&!several.has(item)){
      several.add(item)
      // What was known belongs to the one who had it until now.
      const before='item:'+item,owner=slots.get(before+'\nowner')?.value??''
      for(const [key,slot] of [...slots])if(slot.entity===before){slots.delete(key);slot.entity=before+'@'+nameKey(owner);slots.set(slot.entity+'\n'+slot.attribute,slot)}
    }
    for(const {entity,kind,name,attribute,values,step,names} of said(reply,several)){
      const key=entity+'\n'+attribute,value=values[0]!,old=slots.get(key)
      const slot:Slot=old??{entity,kind,name,attribute}
      if(!old)slots.set(key,slot)
      if(values.length===1&&slot.value!==undefined&&nameKey(slot.value)===nameKey(value)){
        // The story is back at what was known: whatever waited was a slip.
        slot.told=reply.place;delete slot.waits
        continue
      }
      const ends=endable.has(attribute)&&ending.test(value.trim()),witness=names.every(row=>!!player&&nameKey(row)===nameKey(player)||named(reply.prose,row))
      const why:Why|undefined=values.length>1?'two values':kind==='person'&&shared(name)?'shared name':
        slot.value===undefined?undefined:
        slot.over?'back after its end':
        step?Math.abs(step.by)<=largestStep&&Math.min(100,Math.max(0,Number(slot.value)+step.by))===step.to?undefined:'number does not follow':
        ends||!moving.has(attribute)?witness?undefined:'not in the story text':undefined
      // What waited is taken once a later reply says it again, and its own text names it. A repeated tracker alone is no proof.
      const again=slot.waits&&nameKey(slot.waits.value)===nameKey(value)&&slot.waits.place<reply.place&&witness&&values.length===1&&why!=='shared name'
      const applied=!why||!!again
      log.push({id:[reply.id,entity,attribute].join('/'),entity,kind,name,attribute,...(slot.value===undefined?{}:{from:slot.value}),to:value,
        message:reply.id,place:reply.place,result:applied?'applied':'waits',...(applied?{}:{why:why!}),...(ends?{ends:true as const}:{})})
      if(!applied){slot.waits={value,place:slot.waits&&nameKey(slot.waits.value)===nameKey(value)?slot.waits.place:reply.place,why:why!};continue}
      Object.assign(slot,{value,since:reply.place,told:reply.place,source:reply.id})
      delete slot.waits;delete slot.over
      if(ends)slot.over=true
    }
  }
  return {slots:[...slots.values()],log}
}

export type Need={
  /** The first message that goes into the prompt word for word. What is told from there on needs no second telling. */
  visible:number
  /** Who is there now, and what the player just wrote. */
  present:readonly string[];asked:string
  room:number;cost:(text:string)=>number}
/** The lines of a prompt: what matters now and can no longer be read in the messages sent. Nothing uncertain, and nothing over but its end. */
export function tell({slots}:ActiveWorld,{visible,present,asked,room,cost}:Need){
  const here=new Set(present.map(nameKey)),about=(name:string)=>here.has(nameKey(name))||named(asked,name)
  const owners=new Map(slots.filter(row=>row.attribute==='owner'&&row.value).map(row=>[row.entity,row.value!]))
  const rank=(slot:Slot)=>named(asked,slot.name)?0:
    slot.kind==='pair'?slot.name.split(' → ').every(about)?1:9:
    slot.kind==='item'?about(owners.get(slot.entity)??'')?2:9:
    slot.kind==='quest'?slots.some(row=>row.entity===slot.entity&&row.over)?9:3:about(slot.name)?1:9
  const rows=new Map<string,{name:string;rank:number;since:number;parts:string[]}>()
  for(const slot of slots){
    if(slot.value===undefined||slot.waits||slot.told!>=visible||rank(slot)===9)continue
    const row=rows.get(slot.entity)??{name:slot.name,rank:rank(slot),since:0,parts:[]}
    row.parts.push(slot.attribute+' '+slot.value);row.since=Math.max(row.since,slot.since!);rows.set(slot.entity,row)
  }
  const lines:string[]=[]
  for(const {name,since,parts} of [...rows.values()].sort((a,b)=>a.rank-b.rank||b.since-a.since)){
    const line='[message '+since+'] '+name+': '+parts.join('; ')
    if(cost([...lines,line].join('\n'))<=room)lines.push(line)
  }
  return lines
}
