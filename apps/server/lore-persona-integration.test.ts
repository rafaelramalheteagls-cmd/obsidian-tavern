import {expect,test} from 'vitest'
import {randomUUID} from 'node:crypto'
import {MemoryRepository} from '@tavern/database'
import type {Mode,ModuleRevision} from '@tavern/core'
import {Narrative} from './src/index.ts'
import {ChronicleService} from './src/chronicles.ts'
import {LorebookStudio} from './src/lorebooks.ts'
import {PersonaService} from './src/personas.ts'
import {PresetLibrary} from './src/presets.ts'
import {prepareGeneration} from './src/prepare-generation.ts'
import {gatewaySettings} from './src/bound-planner.ts'
import {captureGateway,literalPreset} from '../../test/fixtures/compilation.ts'

import {ompPreset,opening} from '../../test/fixtures/omp.ts'

const owner='integration',personaText='PERSONA_DEPTH_MARK',manual='MANUAL_MARK',lore1='LORE_FIRST_MARK',lore2='LORE_SECOND_MARK'
function fixture(bound:boolean,{depth=1,role='system',disabled=false,explicit=false,noPersona=false}={}){
  const repo=new MemoryRepository(),app=new Narrative(repo,()=>12,true)
  const studio=new LorebookStudio(repo)
  new PersonaService(repo,()=>false).importSillyTavern({key:'tester.png',name:'Tester',avatar:null,defaultPersona:true,
    descriptor:JSON.stringify({description:personaText,position:disabled?9:4,depth,role:0})})
  const id=app.createSession(owner,{key:'tavern',title:'Synthetic',presetFree:true})
  if(noPersona){
    const view=app.view(id)
    new ChronicleService(app,()=>false,()=>false).update({id,expectedConfiguration:view.configuration!.id,
      title:'Synthetic',campaign:'unfiled',provider:null,characterRevision:null,personaRevision:null})
  }
  if(bound){
    const source=literalPreset(explicit?'Explicit {{persona}}':undefined)
    const preset={...source,modules:source.modules.map<ModuleRevision>(m=>m.id==='clamp'?{...m,template:'PRESET_TIE_MARK',placement:{position:'depth',depth,order:100}}:
      m.id==='depth-a'?{...m,template:'PRESET_AFTER_MARK',placement:{position:'depth',depth,order:110}}:
      m.id==='depth-b'?{...m,template:'PRESET_BEFORE_MARK',placement:{position:'depth',depth,order:90}}:m)}
    const library=new PresetLibrary(repo)
    library.save('Synthetic',preset)
    library.bindSession(id,app.view(id).configuration!.id,{preset:preset.preset,revision:preset.id,strategy:'native',order:'main'})
  }
  const editor=studio.save({name:'Integration lore',entries:[
    {keys:[],constant:true,content:lore1,order:10,position:'at-depth',depth},
    {keys:[],constant:true,content:lore2,order:20,position:'at-depth',depth,role:role==='user'?'user':'system'},
    {keys:[],constant:true,content:'EXAMPLE_BEFORE_MARK',position:'examples-start'},
    {keys:[],constant:true,content:'EXAMPLE_AFTER_MARK',position:'examples-end'},
    {keys:[],constant:true,content:'WORLD_BEFORE_MARK',position:'before-character'},
    {keys:[],constant:true,content:'WORLD_AFTER_MARK',position:'after-character'},
    {keys:['CHOSEN_ORIGINAL_MARK'],content:'FROM_ORIGINAL_MARK'},
    {keys:['CHOSEN_ALTERNATIVE_MARK'],content:'FROM_ALTERNATIVE_MARK'}
  ]})
  const target={id,kind:'session'}
  const pins=[{book:editor.summary.id,revision:editor.revision}]
  studio.bind({...target,pins,expectedRevision:studio.binding(target).revision})
  studio.bind({...target,pins,expectedRevision:studio.binding(target).revision,runtime:true})
  const guard=()=>app.view(id).guard, config=()=>app.view(id).configuration!.id
  new ChronicleService(app,()=>false,()=>false).saveMemory({session:id,guard:guard(),expectedConfiguration:config(),text:manual,enabled:true})
  const preview=(mode:Mode='normal',text='')=>prepareGeneration(app,owner,{key:randomUUID(),mode,text,
    configuration:config(),guard:guard()},gatewaySettings(captureGateway([])))
  function accept(mode:Mode,response:string,text=''){
    const prepared=preview(mode,text)
    const attempt=app.execute(owner,prepared.command)
    app.finish(owner,attempt,response,'stop')
    const revision=app.execute(owner,{op:'accept',key:randomUUID(),attempt})
    return {revision,inspection:prepared.inspection}
  }
  return {repo,app,id,guard,preview,accept}
}
const occurrences=(inspection:ReturnType<ReturnType<typeof fixture>['preview']>['inspection'],text:string)=>
  inspection.messages.filter(m=>m.content.includes(text))
test.each([true,false])('integrated planners keep depth, examples, memory and selected alternatives (bound=%s)',bound=>{
  const f=fixture(bound,{role:'user'})
  const original=f.accept('normal','CHOSEN_ORIGINAL_MARK','FIRST_HISTORY_MARK')
  const plan=original.inspection
  const messages=plan.messages.map(x=>x.content)
  for(const value of [personaText,manual,lore1,lore2,'EXAMPLE_BEFORE_MARK','EXAMPLE_AFTER_MARK','WORLD_BEFORE_MARK','WORLD_AFTER_MARK'])
    expect(occurrences(plan,value)).toHaveLength(1)
  expect(plan.messages[messages.indexOf(lore2)]?.role).toBe('user')
  expect(messages.slice(messages.indexOf(lore1),messages.indexOf(personaText)+1)).toEqual([lore1,lore2,personaText])
  expect(messages.indexOf(personaText)).toBe(messages.indexOf('FIRST_HISTORY_MARK')-(bound?2:1))
  if(bound){
    expect(messages.indexOf('PRESET_BEFORE_MARK')).toBeLessThan(messages.indexOf('PRESET_TIE_MARK'))
    expect(messages.indexOf('PRESET_TIE_MARK')).toBe(messages.indexOf(lore1)-1)
    expect(messages.indexOf('PRESET_AFTER_MARK')).toBe(messages.indexOf(personaText)+1)
    const stored=Object.values(f.repo.read().attempts)[0]!
    expect(stored.lorePlan?.digest).toBe(stored.manualMemoryPlan?.digest)
    expect(stored.lorePlan?.digest).toBe(stored.compilation?.planDigest)
  }
  const continued=f.preview('continue').inspection
  expect(occurrences(continued,'CHOSEN_ORIGINAL_MARK')).toContainEqual({role:'assistant',content:'CHOSEN_ORIGINAL_MARK'})
  expect(occurrences(continued,'FROM_ORIGINAL_MARK')).toHaveLength(1)
  expect(occurrences(continued,manual)).toHaveLength(1)
  expect(occurrences(f.preview('regenerate').inspection,'FROM_ORIGINAL_MARK')).toHaveLength(0)
  const alternative=f.accept('alternative','CHOSEN_ALTERNATIVE_MARK')
  expect(occurrences(alternative.inspection,'FROM_ORIGINAL_MARK')).toHaveLength(0)
  expect(occurrences(f.preview('normal','NEXT_HISTORY_MARK').inspection,'FROM_ALTERNATIVE_MARK')).toHaveLength(1)
  f.app.execute(owner,{op:'select',key:randomUUID(),guard:f.guard(),target:original.revision})
  const selected=f.preview('normal','NEXT_HISTORY_MARK').inspection
  expect(occurrences(selected,'FROM_ORIGINAL_MARK')).toHaveLength(1)
  expect(occurrences(selected,'FROM_ALTERNATIVE_MARK')).toHaveLength(0)
  const impersonate=f.preview('impersonate').inspection
  expect(impersonate.runtimeLore?.decisions.some(row=>row.final==='included')).toBe(true)
  expect(occurrences(impersonate,personaText)).toHaveLength(1)
  for(const value of [lore1,lore2,manual])expect(occurrences(impersonate,value)).toHaveLength(1)
})

test.each([true,false])('same-role depths beyond history clamp and keep component order (bound=%s)',bound=>{
  const {preview}=fixture(bound,{depth:9})
  const plan=preview('normal','CLAMPED_HISTORY_MARK').inspection
  const messages=plan.messages.map(x=>x.content)
  expect(messages.slice(messages.indexOf(lore1),messages.indexOf(personaText)+1)).toEqual([lore1,lore2,personaText])
  expect(occurrences(plan,personaText)).toHaveLength(1)
  if(bound)expect(messages.indexOf('PRESET_TIE_MARK')).toBe(messages.indexOf(lore1)-1)
  for(const value of [lore1,personaText]){
    const index=messages.indexOf(value)
    expect(plan.trace.some(row=>row.position===index&&row.reason==='clamped')).toBe(true)
  }
})

test('explicit persona macro survives disabled automatic placement without hiding lore',()=>{
  const {preview}=fixture(true,{disabled:true,explicit:true})
  const plan=preview('normal','MACRO_HISTORY_MARK').inspection
  expect(occurrences(plan,personaText)).toEqual([{role:'system',content:'Explicit '+personaText}])
  expect(occurrences(plan,lore1)).toHaveLength(1)
})
test.each([true,false])('explicitly absent persona does not fall back to the imported default (bound=%s)',bound=>{
  const {preview}=fixture(bound,{noPersona:true,explicit:bound})
  const plan=preview('normal','NO_PERSONA_HISTORY_MARK').inspection
  expect(occurrences(plan,personaText)).toHaveLength(0)
  expect(occurrences(plan,lore1)).toHaveLength(1)
})



test('bound Continue uses only verified prose when an accepted OMP prefix is missing its Nexus',()=>{
  const f=fixture(false)
  const preset=ompPreset(),library=new PresetLibrary(f.repo)
  library.save('Synthetic OMP',preset)
  library.bindSession(f.id,f.app.view(f.id).configuration!.id,{preset:preset.preset,revision:preset.id,strategy:'native',order:preset.orders[0]!.id})
  const partial=opening.replace('Rainwane 18','CHOSEN_ALTERNATIVE_MARK')+'\n\nCHOSEN_ORIGINAL_MARK narration.'
  f.accept('normal',partial,'Opening history.')
  const next=f.preview('continue').inspection
  expect(next.status).toBe('compiled')
  expect(occurrences(next,'CHOSEN_ORIGINAL_MARK narration.')).toHaveLength(1)
  expect(occurrences(next,'FROM_ORIGINAL_MARK')).toHaveLength(1)
  expect(occurrences(next,'FROM_ALTERNATIVE_MARK')).toHaveLength(0)
})
