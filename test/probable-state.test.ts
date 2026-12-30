import {expect,test} from 'vitest'
import {probableStories} from './fixtures/probable-stories.ts'
import {countProbable} from './probable-count.ts'
import {goals} from './probable-trial.ts'

// The goals of step 1 of docs/plans/PRAGMATIC_STATE.md, with fewer runs than scripts/measure-probable-state.mts.
test.each(probableStories.map(story=>[story.id,story] as const))('what the list shows as probable is mostly right, and what is sure is not worse than before: %s',(id,story)=>{
  const {known,before,sure,probable,right,requests,fewWrong}=countProbable(story,.05,20)
  expect(right/probable).toBeGreaterThanOrEqual(goals.probableRight)
  expect((sure+probable-before)/known).toBeGreaterThanOrEqual(goals.moreTold)
  expect(fewWrong/requests).toBeGreaterThanOrEqual(goals.oneWrong)
  // The engine of rules 2 had these wrong as well: a thing first seen with somebody who only holds it.
  expect(countProbable(story,0,1).sureWrong).toBe({mill:2,circus:3}[id])
})
