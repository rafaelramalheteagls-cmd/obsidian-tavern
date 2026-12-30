// Step 1 of docs/plans/PRAGMATIC_STATE.md against its goals. The stories and rules were frozen before: test/probable-trial.ts.
// Usage: node --import tsx scripts/measure-probable-state.mts    Invented stories. Sends nothing to a provider.
import {probableStories} from '../test/fixtures/probable-stories.ts'
import {countProbable} from '../test/probable-count.ts'
import {goals,mistakeRates,mistakeSeeds} from '../test/probable-trial.ts'

const part=(a:number,b:number)=>(100*a/b).toFixed(1)+'%',met=(yes:boolean)=>yes?'met':'MISSED'
for(const story of probableStories)for(const rate of [0,...mistakeRates]){
  const {known,before,sure,sureWrong,probable,right,silent,requests,fewWrong,mostWrong}=countProbable(story,rate,mistakeSeeds)
  console.log(`${story.id}, ${100*rate}% of changes false: told before ${part(before,known)}, with what is probable, which only the list shows, ${part(sure+probable,known)}, silent ${part(silent,known)}. Sure and wrong ${sureWrong} of ${sure}. `+
    `Probable and right ${part(right,probable)} of ${probable}. At most one wrong in a request: ${part(fewWrong,requests)}, most ${mostWrong}`)
  if(rate===.05)console.log('  goals: probable '+met(right/probable>=goals.probableRight)+', more told '+met((sure+probable-before)/known>=goals.moreTold)+', one wrong '+met(fewWrong/requests>=goals.oneWrong))
}
