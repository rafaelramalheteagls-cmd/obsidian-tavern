import {nameKey} from './claims.ts'
import {activeSlots,mayBeOver,type ActiveSlot,type ActiveWorld} from './active.ts'

export type TellingNeed={
  /** Whether the message at this place goes into the prompt word for word. What it says needs no second telling. */
  sent:(place:number)=>boolean
  /** What the player just wrote, and who the player is, as `nameKey` writes it. */
  asked:string;players:ReadonlySet<string>
  room:number;cost:(texts:readonly string[])=>number}
/** One line of a prompt, with every message that set one of its values. */
export type ToldLine={text:string;sources:string[]}

const words=(name:string)=>nameKey(name).match(/[\p{L}\p{N}]{3,}/gu)??[]
/** Notes can hold what only one character knows, and the rest of these is over with the next message. */
const unsaid=new Set(['notes','activity','availability'])
const longest=400

/**
 * What matters now and can no longer be read in the messages sent, the most useful first. Nothing that waits, nothing that is
 * over or may be, and nothing of a thing whose owner is in doubt.
 */
export function tellState(world:ActiveWorld,{sent,asked,players,room,cost}:TellingNeed):ToldLine[]{
  if(room<=0)return []
  const all=activeSlots(world),slots=all.filter(row=>row.kind!=='scene'),heard=new Set(words(asked))
  const named=(name:string)=>words(name).some(word=>heard.has(word))
  const here=new Set([...players,...(all.find(row=>row.kind==='scene'&&row.attribute==='present')?.value??'').split('; ').filter(Boolean).map(nameKey)])
  const about=(name:string)=>here.has(nameKey(name))||named(name)
  const owners=new Map(slots.filter(row=>row.attribute==='owner').map(row=>[row.entity,row]))
  const closed=new Set(slots.filter(row=>mayBeOver(row)||row.over&&row.attribute!=='condition'||row.kind==='item'&&row.over).map(row=>row.entity))
  const rank=(slot:ActiveSlot):number|undefined=>{
    const owner=owners.get(slot.entity)
    if(closed.has(slot.entity)||owner?.waits)return
    if(slot.kind==='pair')return slot.name.split(' → ').every(about)?1:undefined
    if(named(slot.name))return 0
    if(slot.kind==='item')return owner?.value&&about(owner.value)?2:undefined
    return slot.kind==='quest'?3:about(slot.name)?1:undefined
  }
  const rows=new Map<string,{name:string;rank:number;since:number;parts:string[];sources:Set<string>}>()
  for(const slot of slots){
    // Somebody dead is told on purpose: that is what a story must not forget.
    if(slot.value===undefined||slot.waits||unsaid.has(slot.attribute)||sent(slot.told!))continue
    const own=rank(slot)
    if(own===undefined)continue
    const row=rows.get(slot.entity)??{name:slot.name,rank:own,since:0,parts:[],sources:new Set<string>()}
    row.parts.push(slot.attribute+' '+slot.value);row.since=Math.max(row.since,slot.since!);row.sources.add(slot.source!)
    rows.set(slot.entity,row)
  }
  const lines:ToldLine[]=[]
  for(const {name,since,parts,sources} of [...rows.values()].sort((a,b)=>a.rank-b.rank||b.since-a.since)){
    const text='[message '+since+'] '+name+': '+parts.join('; ')
    if(text.length<=longest&&cost([...lines.map(row=>row.text),text])<=room)lines.push({text,sources:[...sources]})
  }
  return lines
}
