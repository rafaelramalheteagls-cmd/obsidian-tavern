import {ompTrackers} from '../packages/core/src/index.ts'
import {activeSlots,conditionOf,nameKey,newWorld,readOmp,stepWorld} from '../packages/world-engine/src/index.ts'
import {defaultTrackers} from './fixtures/world-stories.ts'
import type {HeldStory} from './fixtures/probable-stories.ts'
import {keyAfter,mistakes,repliesWith,sameName} from './probable-trial.ts'

const contract={...defaultTrackers,trackers:ompTrackers.map(row=>row.id)}
/** `before`: told by the engine of rules 2, for which everything that waits, and every new bond, was silent. */
export function countProbable(story:HeldStory,rate:number,seeds:number){
  const count={known:0,before:0,sure:0,sureWrong:0,probable:0,right:0,silent:0,requests:0,fewWrong:0,mostWrong:0}
  for(let seed=1;seed<=(rate?seeds:1);seed++){
    const world=newWorld(),names={shared:new Set<string>(),players:new Set([nameKey(story.player)])}
    for(const [at,text] of repliesWith(story,mistakes(story,rate,seed)).entries()){
      stepWorld(world,{id:'r'+at,place:2*at+2,...readOmp(text,contract)},names)
      const key=keyAfter(story,at)
      let wrong=0
      for(const slot of activeSlots(world)){
        const right=key(slot)
        if(!right)continue
        count.known++
        if(conditionOf(slot)==='conflict')count.silent++
        else if(slot.waits||slot.likely){
          const value=slot.waits?.value??slot.value
          count.probable++
          if(sameName(value,right.value)||sameName(value,right.held))count.right++;else wrong++
        }else{count.sure++;count.before++;if(!sameName(slot.value,right.value))count.sureWrong++}
      }
      count.requests++;if(wrong<=1)count.fewWrong++;count.mostWrong=Math.max(count.mostWrong,wrong)
    }
  }
  return count
}
