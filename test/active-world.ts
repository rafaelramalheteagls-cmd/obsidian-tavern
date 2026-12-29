import {activeSlots,nameKey,type ActiveSlot,type ActiveWorld} from '../packages/world-engine/src/index.ts'

// A PROTOTYPE for step 3 of docs/plans/WORLD_ENGINE_ACTIVE.md: what a prompt would be told. The app does not use it.
// The rules of what changes the state are in packages/world-engine/src/active.ts.

const words=(name:string)=>nameKey(name).match(/[\p{L}\p{N}]{3,}/gu)??[]
const named=(text:string,name:string)=>{const found=new Set(words(text));return words(name).some(word=>found.has(word))}
export type Need={
  /** The first message that goes into the prompt word for word. What is told from there on needs no second telling. */
  visible:number
  /** Who is there now, and what the player just wrote. */
  present:readonly string[];asked:string
  room:number;cost:(text:string)=>number}
/** The lines of a prompt: what matters now and can no longer be read in the messages sent. Nothing uncertain, and nothing over but its end. */
export function tell(world:ActiveWorld,{visible,present,asked,room,cost}:Need){
  const slots=activeSlots(world).filter(row=>row.kind!=='scene'),here=new Set(present.map(nameKey)),about=(name:string)=>here.has(nameKey(name))||named(asked,name)
  const owners=new Map(slots.filter(row=>row.attribute==='owner'&&row.value).map(row=>[row.entity,row.value!]))
  const rank=(slot:ActiveSlot)=>named(asked,slot.name)?0:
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
