import {expect,test} from 'vitest'
import type {EngineDraft,EngineEditor,EngineModule} from '@tavern/contracts'
import {headingTitle,idleReason,presetSections,pressSwitch} from './src/preset-switches.ts'

const module=(id:string,changes:Partial<EngineModule>={}):EngineModule=>({id,name:id,category:'uncategorized',kind:'template',role:'system',
  template:'Text of '+id,dependencies:[],...changes})
const draft=(modules:EngineModule[],conflicts:EngineDraft['conflicts']=[]):EngineDraft=>({name:'Harbor',modules,conflicts,
  orders:[{id:'100001',entries:modules.map(item=>({module:item.id,enabled:false}))}]})
const on=(...ids:string[])=>new Map(['short','long','winner','loser','base','extra'].map(id=>[id,ids.includes(id)]))
const rules=draft(['short','long','winner','loser','base'].map(id=>module(id)).concat(module('extra',{dependencies:[{kind:'requires',module:'base'}]})),[
  {id:'length',kind:'rank',shortestFirst:['short','long']},
  {id:'prefer',kind:'prefer',winner:'winner',suppress:['loser']},
  {id:'needs',kind:'requires-active',required:'winner',suppress:['short']}
])

test('one press never leaves two modules on that exclude each other',()=>{
  expect(pressSwitch(rules,on('short','winner'),'long',true)).toEqual([{module:'short',enabled:false},{module:'long',enabled:true}])
  expect(pressSwitch(rules,on('winner'),'loser',true)).toEqual([{module:'winner',enabled:false},{module:'loser',enabled:true}])
  expect(pressSwitch(rules,on('loser'),'winner',true)).toEqual([{module:'winner',enabled:true},{module:'loser',enabled:false}])
  // The other strategy ignores the rules, so both can stay.
  expect(pressSwitch(rules,on('short'),'long',true,false)).toEqual([{module:'long',enabled:true}])
})
test('a module turns on what it needs, and one that is on without effect says why',()=>{
  expect(pressSwitch(rules,on(),'extra',true)).toEqual([{module:'base',enabled:true},{module:'extra',enabled:true}])
  expect(pressSwitch(rules,on('loser'),'short',true)).toEqual([{module:'short',enabled:true},{module:'winner',enabled:true},{module:'loser',enabled:false}])
  expect(pressSwitch(rules,on('base','extra'),'base',false)).toEqual([{module:'base',enabled:false}])
  const find=(id:string)=>rules.modules.find(item=>item.id===id)!
  expect(idleReason(rules,on('extra'),find('extra'))).toEqual({kind:'needs',module:'base'})
  expect(idleReason(rules,on('short','long','winner'),find('long'))).toEqual({kind:'loses',module:'short'})
  expect(idleReason(rules,on('extra','base'),find('extra'))).toBeUndefined()
  expect(idleReason(rules,on(),find('extra'))).toBeUndefined()
})
test('the headings of a SillyTavern preset become sections, and the chat itself has no switch',()=>{
  const modules=[module('main',{category:'foundation'}),module('h1',{name:'━━━ 🎭 Style ━━━',template:''}),module('noir'),
    module('empty',{name:'Left empty',template:''}),module('chatHistory',{kind:'marker',marker:{slot:'chatHistory'}})]
  const editor={draft:draft(modules),verified:{}} as unknown as EngineEditor
  const {sections,fixed}=presetSections(editor,'100001')
  expect(sections.map(section=>[section.title,section.modules.map(item=>item.id)])).toEqual([[null,['main']],['Style',['noir','empty']]])
  expect(fixed.map(item=>item.id)).toEqual(['chatHistory'])
  expect(headingTitle('━━ 03 · NARRATIVE STYLE ━━')).toBe('Narrative style')
  expect(headingTitle('━━ 07A · MATURE CONTENT ━━')).toBe('Mature content')
  expect(headingTitle('=====')).toBe('=====')
})
