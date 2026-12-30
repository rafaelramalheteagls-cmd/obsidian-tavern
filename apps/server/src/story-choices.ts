import {decidable,ensure,omittedIds,storyChoiceLimits,storyChoices,type State,type StoryChoice} from '@tavern/core'
import type {StoryChoiceSave} from '@tavern/contracts'
import {activeSlots,endOf,nameKey,type ActiveSlot,type ActiveWorld,type PlayerWord} from '@tavern/world-engine'
import type {Narrative} from './index.ts'

type ChatView=ReturnType<Narrative['view']>
/** The version of the text a decision belongs to: editing the message drops it, and going back to the old text brings it back. */
const versionOf=({id,edited}:ChatView['history'][number])=>edited??id

/** The replies the state is read from. */
export function repliesOf(view:ChatView){
  const hidden=new Set(omittedIds(view.sent))
  return view.history.flatMap((row,index)=>row.role==='assistant'&&!hidden.has(row.id)?[{id:row.id,place:index+1}]:[])
}
/** The decisions of the player about each version of a message, for the world engine. */
export function wordsOf(state:State,story:string):ReadonlyMap<string,PlayerWord[]>{
  const words=new Map<string,PlayerWord[]>()
  for(const {id,sources,about:{attribute,...about},choice} of storyChoices(state,story)){
    const ends='value' in choice&&about.kind!=='pair'?endOf(about.kind,attribute,choice.value):undefined
    const row:PlayerWord={id,about,attribute,choice:{...choice as Exclude<StoryChoice['choice'],{undo:string}>,...(ends?{ends}:{})}}
    words.set(sources[0]!,[...words.get(sources[0]!)??[],row])
  }
  return words
}
/** Whether the player can decide about a value. Two owners of such a thing are two entries, and who has which is not for one of them to say. */
export const canDecide=(world:ActiveWorld,{kind,name,attribute}:Pick<ActiveSlot,'kind'|'name'|'attribute'>)=>decidable(kind,attribute)&&
  !(attribute==='owner'&&world.several.has(nameKey(name)))

function aboutOf(world:ActiveWorld,{entity,kind,name}:ActiveSlot,attribute:string):StoryChoice['about']{
  if(kind==='pair'){
    const names=name.split(' → '),keys=entity.slice('pair:'.length).split('\t'),[from,to]=names.length===2?names:keys
    return {kind,from:from!,to:to!,attribute}
  }
  ensure(kind!=='scene','stale')
  const own='item:'+nameKey(name)+'@'
  return {kind,name,...(kind==='item'&&world.several.has(nameKey(name))&&entity.startsWith(own)&&entity.length>own.length?{owner:entity.slice(own.length)}:{}),attribute}
}
/** Whether the list has an entry of that name already. */
const exists=(slots:readonly ActiveSlot[],about:StoryChoice['about'])=>about.kind==='pair'?slots.some(row=>row.entity==='pair:'+nameKey(about.from)+'\t'+nameKey(about.to)):
  slots.some(row=>row.kind===about.kind&&nameKey(row.name)===nameKey(about.name))
/** The records for what the player chose on screen. They are refused when the story has moved on since the screen was drawn. */
export function choicesOf(state:State,view:ChatView,world:ActiveWorld,input:StoryChoiceSave):Pick<StoryChoice,'about'|'sources'|'choice'>[]{
  const at=(id:string|undefined)=>{const message=view.history.find(row=>row.id===id);ensure(message,'stale');return [versionOf(message)]}
  if('undo' in input){
    const row=storyChoices(state,view.story).find(row=>row.id===input.undo)
    ensure(row&&view.history.some(message=>versionOf(message)===row.sources[0]),'stale')
    return [{about:row.about,sources:row.sources,choice:{undo:row.id}}]
  }
  // What holds from now on belongs to the reply before the newest one, so that writing the newest again does not take it away.
  const replies=repliesOf(view)
  const fromNow=(since=0)=>{const rows=replies.filter(row=>row.place>=since);return (rows.at(-2)??rows.at(-1))?.id}
  if('add' in input){
    const {add,values}=input,slots=activeSlots(world),known='entity' in add?slots.find(row=>row.entity===add.entity):undefined
    ensure(known||!('entity' in add),'stale')
    const sources=at(fromNow())
    return values.map(({attribute,value},index)=>{
      const about=known?aboutOf(world,known,attribute):{...add as Exclude<typeof add,{entity:string}>,attribute}
      const name=about.kind==='pair'?'':about.name
      // Something that is in the list already is corrected there, where the player sees what it was.
      ensure(canDecide(world,{kind:about.kind,name,attribute})&&!(known?slots.some(row=>row.entity===known.entity&&row.attribute===attribute):exists(slots,about))&&
        !values.slice(0,index).some(row=>row.attribute===attribute),'stale')
      return {about,sources,choice:{value}}
    })
  }
  const {entity,attribute,value,maybe,choice}=input,slot=activeSlots(world).find(row=>row.entity===entity&&row.attribute===attribute)
  ensure(slot&&slot.value===value&&slot.waits?.value===maybe&&canDecide(world,slot),'stale')
  const about=aboutOf(world,slot,attribute)
  if('over' in choice){
    ensure(value!==undefined,'stale')
    return [{about,sources:at(fromNow(slot.since)),choice:{over:value}}]
  }
  if('not' in choice){
    ensure(choice.not===value||choice.not===maybe,'stale')
    return [{about,sources:at(choice.not===maybe?slot.waits!.message:slot.source),choice}]
  }
  ensure(choice.value.length<=storyChoiceLimits.text||choice.value===value||choice.value===maybe,'stale')
  return [{about,sources:at(slot.waits?.message??slot.source??slot.player?.message),choice}]
}
/** Decisions that count no more because the player changed the text of their message. */
export function droppedChoices(state:State,view:ChatView):number{
  const root=(id:string)=>{
    let row=state.revisions[id]
    while(row?.kind==='edit'&&row.derived)row=state.revisions[row.derived]
    return row?.id??id
  }
  const versions=new Set(view.history.map(versionOf)),roots=new Set(view.history.map(row=>root(versionOf(row))))
  return storyChoices(state,view.story).filter(({sources:[id]})=>!versions.has(id!)&&roots.has(root(id!))).length
}
