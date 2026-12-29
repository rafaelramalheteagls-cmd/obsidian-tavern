import {knowersStated,unstatedKnowers,type OwnerFact,type Revision,type State,type StoryFact} from '@tavern/core'
import {correctedFrom,factRows,visibleChanges} from './facts.ts'
import {fold} from './passages.ts'

/**
 * `place` counts messages from 1. With `from` nobody said which message it was: one from there to `place`. Who learned it is
 * there only when the text stayed the same.
 */
export type FactEvent={place:number;from?:number;owner?:true}&(
  |{kind:'new'|'changed';title:string;text:string}
  |{kind:'known';people:string[]|'everybody'}
  /** From `from` to `place`: the messages the memory had read, or the one it named. */
  |{kind:'ended';from:number})
export type FactTimeline={id:string;kind:StoryFact['kind'];title:string
  /** The last text, also of a fact that is over. */
  text:string
  over:boolean;events:FactEvent[]}

/**
 * What happened to each fact up to message `end`, from the records that exist. Only facts that changed or are over:
 * the others are in the list of facts as they are. It writes nothing and asks nobody.
 */
export function factTimeline(state:State,story:string,history:readonly Pick<Revision,'id'>[],{hidden=new Set(),end=history.length}:{hidden?:ReadonlySet<string>;end?:number}={}):FactTimeline[]{
  const places=new Map(history.map((row,index)=>[row.id,index+1])),place=(id:string)=>places.get(id)??0
  const where=({source,among}:StoryFact)=>({place:place(source),...(among?{from:place(among[0]!)}:{})})
  const written=new Map<string,{fact:StoryFact;over:boolean;events:FactEvent[]}>()
  for(const {row,change,at:named} of visibleChanges(state,story,history,hidden,end)){
    if('end' in change){
      const old=written.get(change.end)
      if(old&&!old.over){old.over=true;old.events.push({kind:'ended',from:place(named??row.sources[0]!),place:place(named??row.sources.at(-1)!)})}
      continue
    }
    const fact=change.set,old=written.get(fact.id),at=where(fact)
    if(!old){written.set(fact.id,{fact,over:false,events:[{kind:'new',...at,title:fact.title,text:fact.text}]});continue}
    if(old.over||old.fact.text!==fact.text||old.fact.title!==fact.title)old.events.push({kind:'changed',...at,title:fact.title,text:fact.text})
    else{
      const people=learned(old.fact,fact)
      if(people)old.events.push({kind:'known',...at,people})
    }
    old.fact=fact;old.over=false
  }
  const rows=new Map(factRows(state,story,history,hidden,end).map(row=>[row.fact.id,row]))
  const corrected=correctedOutOfSight(state,story,history,end,hidden)
  return [...written].flatMap(([id,{fact,over,events}])=>{
    const row=rows.get(id)
    // The owner corrected it in a message that is hidden now. What the correction replaced must not come back.
    if(!row&&(!over||corrected.has(id)))return []
    if(row?.owner){
      const at=where(row.fact),next=events.findIndex(event=>event.place>at.place)
      events.splice(next<0?events.length:next,0,{kind:'changed',...at,title:row.fact.title,text:row.fact.text,owner:true})
    }
    if(row?.ended)events.push({kind:'ended',from:place(row.seen),place:place(row.seen),owner:true})
    const {title,text}=row?.fact??fact
    return events.length>1?[{id,kind:fact.kind,title,text,over:!row||row.ended,events}]:[]
  }).sort((a,b)=>b.events.at(-1)!.place-a.events.at(-1)!.place)
}
function learned(before:StoryFact,after:StoryFact):string[]|'everybody'|undefined{
  if(after.knows==='*')return before.knows==='*'?undefined:'everybody'
  if(before.knows==='*'||!knowersStated(after.knows))return
  const known=new Set(before.knows.map(fold)),people=after.knows.filter(name=>name!==unstatedKnowers&&!known.has(fold(name)))
  return people.length?people:undefined
}
/** Facts whose newest text of the owner belongs to a hidden message. */
function correctedOutOfSight(state:State,story:string,history:readonly Pick<Revision,'id'>[],end:number,hidden:ReadonlySet<string>):Set<string>{
  const path=new Set(history.slice(0,end).map(row=>row.id)),from=correctedFrom(state,story,history)
  const newest=new Map<string,OwnerFact>()
  for(const row of Object.values(state.memories))if(row.version===3&&row.kind==='fact-choice'&&row.story===story&&path.has(row.sources[0]!)&&(typeof row.choice==='object'||row.choice==='release')){
    const old=newest.get(row.fact)
    if(!old||old.created<row.created)newest.set(row.fact,row)
  }
  return new Set([...newest].filter(([,row])=>typeof row.choice==='object'&&from(row).some(id=>hidden.has(id))).map(([id])=>id))
}
