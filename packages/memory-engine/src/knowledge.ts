import {knowersStated,unstatedKnowers,type Revision,type State,type StoryFact} from '@tavern/core'
import {factRows,visibleChanges} from './facts.ts'
import {fold} from './passages.ts'

/** Where something was noted, from 1. With `from` nobody said which message it was: one from there to `place`. */
type Noted={place:number;from?:number}
/** Who a scene listed as present. `place` counts messages from 1. */
export type KnowledgeScene={place:number;present:readonly string[]}
export type KnownFact=Pick<StoryFact,'id'|'kind'|'title'|'text'|'source'>&Noted&{owner:boolean;unsure:boolean
  /** `everybody` also covers records made before the app could say `unstated`. */
  known:'everybody'|'names'|'unstated'}
export type Knower={name:string
  /** Recorded as knowing it. `place` is where the record first names them, not proof of when they learned it. `owner`: the owner wrote that. */
  knows:(Noted&{fact:string;owner?:true})[]
  /** Named by an earlier version and not by this one. `text` is that version, when it says something else than now. */
  before:(Noted&{fact:string;text?:string})[]
  /** Listed as present where the fact was written, but not recorded as knowing it. Being there proves nothing. Without its message nobody can tell which scene that is. `text` as above. */
  maybe:{fact:string;place:number;text?:string}[]}
export type Knowledge={facts:KnownFact[];people:Knower[]}

/**
 * Who knows each fact after the first `end` messages, and since when, from the records that exist. It writes nothing and
 * asks nobody. Somebody without a record is only that: it never says that a character does not know.
 * `nameOf` gives a name the spelling the app uses for that person.
 */
export function projectKnowledge(state:State,story:string,history:readonly Pick<Revision,'id'>[],{hidden=new Set(),end=history.length,scenes=[],nameOf=name=>name}:{
  hidden?:ReadonlySet<string>;end?:number;scenes?:readonly KnowledgeScene[];nameOf?:(name:string)=>string}={}):Knowledge{
  const places=new Map(history.map((row,index)=>[row.id,index+1])),place=(source:string)=>places.get(source)??0
  const where=({source,among}:StoryFact):Noted=>({place:place(source),...(among?{from:place(among[0]!)}:{})})
  const written=new Map<string,StoryFact[]>()
  for(const {change} of visibleChanges(state,story,history,hidden,end))if('set' in change)written.set(change.set.id,[...written.get(change.set.id)??[],change.set])
  const present=new Map(scenes.map(scene=>[scene.place,scene.present]))
  const people=new Map<string,Knower>(),facts:KnownFact[]=[]
  const person=(raw:string)=>{
    const name=nameOf(raw),key=fold(name),found=people.get(key)??{name,knows:[],before:[],maybe:[]}
    people.set(key,found)
    return found
  }
  const named=(fact:StoryFact)=>new Map(fact.knows==='*'?[]:fact.knows.filter(name=>name!==unstatedKnowers).map(name=>[fold(nameOf(name)),name]))
  const older=(old:StoryFact,text:string)=>old.text===text?{}:{text:old.text}
  for(const {fact,owner,ended} of factRows(state,story,history,hidden,end)){
    if(ended)continue
    const {id,kind,title,text,source}=fact,all=written.get(id)??[]
    // The owner's text took the place of what the AI had written up to its message.
    const versions=owner?[...all.filter(row=>place(row.source)<=place(source)),fact]:all,sets=versions.map(named)
    const known=fact.knows==='*'?'everybody':knowersStated(fact.knows)?'names':'unstated'
    facts.push({id,kind,title,text,source,...where(fact),owner,unsure:!!fact.unsure,known})
    if(known!=='names')continue
    const now=sets.at(-1)!
    for(const [key,name] of now){
      let first=sets.length-1
      while(first&&sets[first-1]!.has(key))first--
      person(name).knows.push({fact:id,...where(versions[first]!),...(owner&&first===sets.length-1?{owner:true as const}:{})})
    }
    const seen=new Set(now.keys())
    for(let at=versions.length-2;at>=0;at--)for(const [key,name] of sets[at]!)if(!seen.has(key)){
      seen.add(key)
      const old=versions[at]!
      person(name).before.push({fact:id,...where(old),...older(old,text)})
    }
    for(const row of [...versions].reverse()){
      if(row.among)continue
      // The scene of a message of the user is the one the reply before it left.
      const at=place(row.source),scene=present.has(at)?at:at-1
      for(const name of present.get(scene)??[]){
        const key=fold(nameOf(name))
        if(!seen.has(key)){seen.add(key);person(name).maybe.push({fact:id,place:scene,...older(row,text)})}
      }
    }
  }
  return {facts,people:[...people.values()]}
}
