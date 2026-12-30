import type {StoryListView} from '@tavern/contracts'
import {canDecide} from './story-choices.ts'
import {activeSlots,conditionOf,type ActiveWorld} from '@tavern/world-engine'

export const storyListLimit=300

/**
 * What the app holds to be so, for the player. Left out: the scene, which changes with every reply, and what never goes into a prompt
 * because it may be a secret or is over with the next message. The entries that changed last come first.
 */
export function storyList(world:ActiveWorld,limit=storyListLimit,dropped=0):StoryListView{
  const entries=new Map<string,StoryListView['entries'][number]&{newest:number}>()
  for(const slot of activeSlots(world)){
    const {entity,kind,name,attribute,since,source,untold,player}=slot,value=untold?undefined:slot.value,waits=slot.waits?.untold?undefined:slot.waits
    if(kind==='scene'||value===undefined&&!waits&&!player)continue
    const row=entries.get(entity)??{id:entity,kind,name,values:[],newest:0}
    // Somebody dead stays among the people. A thing used up or a quest done is over.
    if(slot.over&&kind!=='person'&&kind!=='pair')row.over=true
    row.values.push({attribute,...(canDecide(world,slot)?{open:true as const}:{}),
      ...(player?{player:{said:player.said,undo:player.id,source:player.message,place:player.place,...(player.was===undefined?{}:{was:player.was}),...(player.again===undefined?{}:{again:player.again})}}:{}),...(value===undefined?{}:{value,source:source!,place:since!}),...(value!==undefined&&slot.likely?{likely:true as const}:{}),
      ...(waits?{maybe:{value:waits.value,source:waits.message,place:waits.place,why:waits.why,...(conditionOf(slot)==='probable'?{probable:true as const}:{})}}:{})})
    row.newest=Math.max(row.newest,value===undefined?0:since!,waits?.place??0,player?.place??0)
    entries.set(entity,row)
  }
  const all=[...entries.values()].sort((a,b)=>b.newest-a.newest||(a.name<b.name?-1:a.name>b.name?1:0))
  return {...(dropped?{dropped}:{}),entries:all.slice(0,limit).map(({newest:_,...row})=>row),more:Math.max(0,all.length-limit)}
}
