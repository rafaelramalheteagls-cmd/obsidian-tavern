import {decidable,ensure,omittedIds,storyChoiceLimits,storyChoices,type State,type StoryChoice} from '@tavern/core'
import type {StoryChoiceSave} from '@tavern/contracts'
import {activeSlots,endOf,nameKey,type ActiveSlot,type ActiveWorld,type PlayerWord} from '@tavern/world-engine'
import type {Narrative} from './index.ts'

type ChatView=ReturnType<Narrative['view']>
/** The version of the text a decision belongs to: editing the message drops it, and going back to the old text brings it back. */
const versionOf=({id,edited}:ChatView['history'][number])=>edited??id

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
export const canDecide=(world:ActiveWorld,{kind,name,attribute}:ActiveSlot)=>decidable(kind,attribute)&&
  !(attribute==='owner'&&world.several.has(nameKey(name)))

function aboutOf(world:ActiveWorld,{entity,kind,name,attribute}:ActiveSlot):StoryChoice['about']{
  if(kind==='pair'){
    const names=name.split(' → '),keys=entity.slice('pair:'.length).split('\t'),[from,to]=names.length===2?names:keys
    return {kind,from:from!,to:to!,attribute}
  }
  ensure(kind!=='scene','stale')
  const own='item:'+nameKey(name)+'@'
  return {kind,name,...(kind==='item'&&world.several.has(nameKey(name))&&entity.startsWith(own)&&entity.length>own.length?{owner:entity.slice(own.length)}:{}),attribute}
}
/** The record for what the player chose on screen. It is refused when the story has moved on since the screen was drawn. */
export function choiceOf(state:State,view:ChatView,world:ActiveWorld,input:StoryChoiceSave):Pick<StoryChoice,'about'|'sources'|'choice'>{
  if('undo' in input){
    const row=storyChoices(state,view.story).find(row=>row.id===input.undo)
    ensure(row&&view.history.some(message=>versionOf(message)===row.sources[0]),'stale')
    return {about:row.about,sources:row.sources,choice:{undo:row.id}}
  }
  const {entity,attribute,value,maybe,choice}=input,slot=activeSlots(world).find(row=>row.entity===entity&&row.attribute===attribute)
  ensure(slot&&slot.value===value&&slot.waits?.value===maybe&&canDecide(world,slot),'stale')
  const at=(id:string|undefined)=>{const message=view.history.find(row=>row.id===id);ensure(message,'stale');return [versionOf(message)]}
  const about=aboutOf(world,slot)
  if('over' in choice){
    ensure(value!==undefined,'stale')
    // Over from now on. It belongs to the reply before the newest one, so that writing the newest again does not bring it back.
    const hidden=new Set(omittedIds(view.sent)),replies=view.history.filter((row,index)=>row.role==='assistant'&&!hidden.has(row.id)&&index+1>=slot.since!)
    return {about,sources:at((replies.at(-2)??replies.at(-1))?.id),choice:{over:value}}
  }
  if('not' in choice){
    ensure(choice.not===value||choice.not===maybe,'stale')
    return {about,sources:at(choice.not===maybe?slot.waits!.message:slot.source),choice}
  }
  ensure(choice.value.length<=storyChoiceLimits.text||choice.value===value||choice.value===maybe,'stale')
  return {about,sources:at(slot.waits?.message??slot.source??slot.player?.message),choice}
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
