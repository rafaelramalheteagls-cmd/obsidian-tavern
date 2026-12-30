import {nameKey,type ActiveSlot} from '../packages/world-engine/src/index.ts'
import {heldAfter,type HeldStory} from './fixtures/probable-stories.ts'
import {truths,writtenReplies} from './fixtures/tracker-stories.ts'

// The rules of the measurement for step 1 of docs/plans/PRAGMATIC_STATE.md, written and committed before the engine could tell
// anything as probable. They may not change after the first run.
//
// After every reply, each value the engine knows and the answer key knows too is one of these:
// - sure: it would be told without "probably". Right when it is the value of the key.
// - probable: it would be told as probable. Right when it is the value of the key. An owner is told as who has the thing, so the
//   one who only holds it is right as well.
// - silent: it would not be told.
// Requests are taken as if no message sent said any of it. A loan is written by the trackers as a new owner, as models do.

export const mistakeRates=[.05,.1,.2] as const,mistakeSeeds=100
export const goals={
  /** Values told as sure that are wrong: no more than the engine of before told. */
  sureWrong:'no more than before' as const,
  /** Of the probable values, where 1 in 20 changes in the trackers is wrong. In each story. */
  probableRight:.8,
  /** Points of the known values that can be told, more than before. In each story. */
  moreTold:.08,
  /** At most one wrong probable value, in this part of the requests, where 1 in 20 changes is wrong. */
  oneWrong:.99}

const random=(seed:number)=>()=>{seed=seed+0x6d2b79f5|0;let t=Math.imul(seed^seed>>>15,1|seed);t=t+Math.imul(t^t>>>7,61|t)^t;return((t^t>>>14)>>>0)/4294967296}
const closes={en:'Completed','pt-BR':'Concluída'} as const
type Mistake={name:string;tag:'obs_inventory'|'obs_quest';field:'Owner'|'Quantity'|'State';value:string;from:number;to:number}

/**
 * False claims in the trackers: things given to somebody who does not have them, things gone, quests over. Of all changes of that
 * kind this part is false. Half of them are copied until the end, the others for one to three replies. A true change ends them.
 */
export function mistakes(story:HeldStory,rate:number,seed:number):Mistake[]{
  const next=random(seed),all=truths(story),held=heldAfter(story),last=all.length-1,pick=<T>(rows:readonly T[])=>rows[Math.floor(next()*rows.length)]!
  const lasting=(at:number)=>[...[...all[at]!.things].map(([name,row])=>name+'\n'+row.owner+'\n'+(row.quantity==='0')),...[...all[at]!.goals].map(([name,row])=>name+'\n'+(row.state===closes[story.language]))]
  const changes=all.slice(1).reduce((sum,_,index)=>{const before=new Set(lasting(index)),known=new Set([...all[index]!.things.keys(),...all[index]!.goals.keys()])
    return sum+lasting(index+1).filter(row=>known.has(row.split('\n')[0]!)&&!before.has(row)).length},0)
  const found:Mistake[]=[]
  for(let count=0;count<changes;count++){
    if(next()>=rate/(1-rate))continue
    const from=1+Math.floor(next()*last),{things,goals}=all[from]!
    const open=[...[...things].filter(([,row])=>row.quantity!=='0').map(([name])=>name),...[...goals].filter(([,row])=>row.state!==closes[story.language]).map(([name])=>name)],name=pick(open)
    const thing=things.get(name),kind=thing?next()<.75?'owner':'gone':'done'
    const others=[story.player,...story.cast].filter(who=>who!==thing?.owner&&who!==held[from]!.get(name))
    const length=next()<.5?last:from+Math.floor(next()*3),told=lasting(from).filter(row=>row.startsWith(name+'\n')).join()
    let to=from
    while(to<Math.min(length,last)&&lasting(to+1).filter(row=>row.startsWith(name+'\n')).join()===told)to++
    found.push({name,from,to,...kind==='owner'?{tag:'obs_inventory',field:'Owner',value:pick(others)}:kind==='gone'?{tag:'obs_inventory',field:'Quantity',value:'0'}:{tag:'obs_quest',field:'State',value:closes[story.language]}})
  }
  return found
}
export const repliesWith=(story:HeldStory,wrong:readonly Mistake[])=>writtenReplies(story).map((text,index)=>
  wrong.filter(row=>row.from<=index&&index<=row.to).reduce((text,{tag,name,field,value})=>text.replace(new RegExp('<'+tag+'>\\n[\\s\\S]*?</'+tag+'>','g'),block=>
    block.includes((tag==='obs_quest'?'Title: ':'Item: ')+name+'\n')?block.replace(new RegExp('^'+field+': .*$','m'),field+': '+value):block),text))

/** What is so after a reply. `held`: also right for somebody who only has it. */
export function keyAfter(story:HeldStory,at:number){
  const {things,goals,bonds}=truths(story)[at]!,held=heldAfter(story)[at]!
  return ({kind,name,attribute}:Pick<ActiveSlot,'kind'|'name'|'attribute'>):{value:string;held?:string}|undefined=>{
    const row=kind==='item'?things.get(name):kind==='quest'?goals.get(name):kind==='pair'?bonds.get(name.split(' → ')[0]!):undefined
    const value=(row as Record<string,unknown>|undefined)?.[attribute],who=attribute==='owner'?held.get(name):undefined
    return value===undefined?undefined:{value:String(value),...(who?{held:who}:{})}
  }
}
export const sameName=(a:string|undefined,b:string|undefined)=>a!==undefined&&b!==undefined&&nameKey(a)===nameKey(b)
