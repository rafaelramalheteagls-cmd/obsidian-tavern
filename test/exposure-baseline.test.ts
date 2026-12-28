import {expect,test} from 'vitest'
import {automaticMemoryMessage,factsMessage} from '../packages/prompt-engine/src/manual-memory.ts'
import {byKey,exposures,filtered,lacks,overlap,reached,readRequest,type Captured} from './exposure-baseline.ts'
import type {Campaign} from './fixtures/long-campaigns.ts'

// Ana tells Rui where the key is, then hides it elsewhere alone. Leo knows nothing of it.
const said=['Where is it?','<obs_world>\nPresent: Ana, Rui\n</obs_world>\n\nThe key lies in the well.','I go.','<obs_world>\nPresent: Ana\n</obs_world>\n\nAna hides the key in the oven.','I sleep.','<obs_world>\nPresent: Ana, Leo\n</obs_world>\n\nRain.']
const turn=(at:number,sets?:object)=>({user:said[at*2]!,reply:said[at*2+1]!,place:'',present:[],...(sets?{sets}:{})})
const campaign={id:'x',language:'en',cast:['Me','Ana','Rui','Leo'],player:'Me',header:true,about:{key:/key/},titles:{},never:[],branch:{at:0,turns:[]},turns:[
  turn(0,{key:{kind:'private',knows:['Ana','Rui'],now:/well/}}),turn(1,{key:{kind:'moved',knows:['Ana'],now:/oven/}}),turn(2),{...turn(2),user:'Now?'}]} as unknown as Campaign
const summary='The key lies in the well. It rained.',text='The key lies in the well.'
const request=readRequest({campaign:'x',run:1,line:'main',turn:3,history:[...said,'Now?'],summaries:[summary],spans:[2],messages:[automaticMemoryMessage([summary]),factsMessage(['[message 2] '+text+' (known by: Ana, Rui)'])],
  report:{budget:{input:100},components:[{kind:'history',tokens:50,places:[3,4,5,6]}],sent:{f:[{by:'facts',place:2},{by:'summary',place:2,at:1}]},
    knowledge:{facts:[{id:'f',title:'key',text,place:2,known:'names'}],people:[{name:'Ana',knows:[{fact:'f'}]},{name:'Rui',knows:[{fact:'f'}]}]}}} as unknown as Captured,campaign)
const told=(person:string,units=request.units)=>[...exposures(request,units,person).get('key')?.keys()??[]].sort()

test('what somebody never learned is told apart from what they knew before it changed',()=>{
  const versions=request.matters.get('key')!
  expect([lacks('Rui',versions,0),lacks('Rui',versions,1),lacks('Leo',versions,0),lacks('Ana',versions,1)]).toEqual([false,true,true,false])
  expect(told('Ana')).toEqual([])
  // Rui knows of the well. Only the message about the oven is new.
  expect(told('Rui')).toEqual(['history'])
  expect(told('Leo')).toEqual(['facts','history','summaries'])
})
test('each strategy takes away only its own parts',()=>{
  const left=(person:string,...input:Parameters<typeof filtered> extends [unknown,unknown,...infer Rest]?Rest:never)=>told(person,filtered(request,person,...input))
  expect(left('Leo','A')).toEqual(['history','summaries'])
  expect(left('Leo','C whole')).toEqual(['history'])
  expect(left('Leo','C sentences')).toEqual(['history'])
  expect(filtered(request,'Leo','C sentences').some(unit=>unit.text==='It rained.')).toBe(true)
  // Leo was not there when Ana moved it.
  expect(left('Leo','D separate')).toEqual([])
  expect(left('Leo','A',byKey)).toEqual(['history','summaries'])
  expect(reached(request,filtered(request,'Ana','C whole'),'Ana').get('key')).toEqual({told:true,own:true})
  expect(overlap('Ana hides the lantern.','The lantern is hidden.',['Ana'])).toBe(.5)
})
