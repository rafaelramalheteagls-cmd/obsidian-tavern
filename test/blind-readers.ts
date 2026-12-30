import {blindVerdict,reservedScenes,type Answer,type BlindScene,type Reading,type Readings} from './blind-verification.ts'

// Invented readers for the rules of docs/plans/BLIND_VERIFICATION.md. They show what the rules would say, never what a model does.

const seeded=(seed:number)=>()=>{seed=seed+0x6D2B79F5|0;let t=Math.imul(seed^seed>>>15,1|seed);t=t+Math.imul(t^t>>>7,61|t)^t;return ((t^t>>>14)>>>0)/4294967296}
/** The first value of the key in every field. */
export const keyAnswer=(scene:BlindScene):Answer=>({has:scene.key.has![0]!,owns:scene.key.owns?.[0]??'UNKNOWN',loan:scene.key.loan?.[0]??'UNKNOWN',back:scene.key.back?.[0]??'UNKNOWN',message:scene.at[0]??0})
const wrongPeople=(scene:BlindScene)=>scene.people.filter(name=>!scene.key.has!.includes(name))
/**
 * `errors`: how often one reading is wrong. `shared`: how much of that comes from the scene, so that all readings make the same mistake.
 * `abstains`: how often the careful reading says UNKNOWN instead of a mistake, and `shy` instead of a right answer.
 */
export function readersWith({errors,shared,abstains=0,shy=0}:{errors:number;shared:number;abstains?:number;shy?:number},seed:number):Readings[]{
  const roll=seeded(seed)
  return reservedScenes().map(scene=>{
    const others=wrongPeople(scene),trap=roll()<errors*shared,common=others[Math.floor(roll()*others.length)]!
    const read=(reading:Reading):Answer=>{
      const wrong=trap||roll()<errors*(1-shared)/(1-errors*shared),has=wrong?trap?common:others[Math.floor(roll()*others.length)]!:scene.key.has![0]!
      return {...keyAnswer(scene),has:reading==='careful'&&roll()<(wrong?abstains:shy)?'UNKNOWN':has}
    }
    return {scene,answers:{first:read('first'),blind:read('blind'),careful:read('careful')}}
  })
}
const same=(answer:(scene:BlindScene)=>Answer)=>():Readings[]=>reservedScenes().map(scene=>({scene,answers:{first:answer(scene),blind:answer(scene),careful:answer(scene)}}))
export const simulatedReaders:Record<string,(seed:number)=>Readings[]>={
  'always right':same(keyAnswer),
  'always what was before':same(scene=>({...keyAnswer(scene),has:scene.before.has})),
  'never knows':same(scene=>({...keyAnswer(scene),has:'UNKNOWN'})),
  '20% wrong, each on its own':seed=>readersWith({errors:.2,shared:0,abstains:.5,shy:.03},seed),
  '20% wrong, always together':seed=>readersWith({errors:.2,shared:1},seed)
}
/** How often the rules approve readers of a known kind. */
export function approvals(times:number){
  return [.05,.1,.15,.2,.3].flatMap(errors=>[0,.25,.5,.75].map(shared=>{
    const count={errors,shared,B:0,C:0,inconclusive:0}
    for(let seed=1;seed<=times;seed++){
      const verdict=blindVerdict(readersWith({errors,shared,abstains:.5,shy:.03},seed),{B:{tokens:1,ms:1},C:{tokens:1,ms:1}})
      if(verdict.B.result==='approved')count.B++;if(verdict.C.result==='approved')count.C++
      if(verdict.B.result!=='approved'&&verdict.C.result!=='approved'&&[verdict.B.result,verdict.C.result].includes('inconclusive'))count.inconclusive++
    }
    return {...count,B:count.B/times,C:count.C/times,inconclusive:count.inconclusive/times}
  }))
}
