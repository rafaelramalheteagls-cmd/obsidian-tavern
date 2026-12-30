import {randomUUID} from 'node:crypto'
import {describe,expect,test} from 'vitest'
import {MemoryRepository} from '@tavern/database'
import type {Mode} from '@tavern/core'
import {captureGateway,literalPreset} from '../../test/fixtures/compilation.ts'
import {Narrative} from './src/index.ts'
import {ChronicleService} from './src/chronicles.ts'
import {PersonaService} from './src/personas.ts'
import {PresetLibrary} from './src/presets.ts'
import {chatView} from './src/chat-view.ts'
import {gatewaySettings} from './src/bound-planner.ts'
import {prepareGeneration} from './src/prepare-generation.ts'

// The scripted sample chat has a cast of its own. It must stay out of every other chat.
const cast=/Mira|Rowan|ferrymaster|river|lantern marks|traveler mapping/i
const lines=[{user_name:'You',character_name:'Someone',create_date:'2026-1-1',chat_metadata:{}},{name:'You',is_user:true,mes:'I light the lantern.'},{name:'Someone',is_user:false,mes:'The hall is empty.'}]
const modes=['normal','continue','regenerate','alternative','impersonate'] as Mode[]

function start(bound:boolean,sample:boolean,played=false){
  const repo=new MemoryRepository(),app=new Narrative(repo,()=>42),owner='nobody'
  const service=new ChronicleService(app,()=>false,()=>false)
  const persona=played?new PersonaService(repo,()=>false).save({fields:{name:'Lia',description:'A baker.',background:'',appearance:'',personality:'',privateNotes:'',avatar:null},tags:[]}):null
  const branch=sample?app.createSession(owner,{key:'chat',title:'Sample',sample:true},persona?{sessionOverride:persona.persona.id}:{}):
    service.importSillyTavern(owner,{key:'chat',title:'Imported',characterRevision:null,personaRevision:persona?.revision.id??null,text:lines.map(line=>JSON.stringify(line)).join('\n')}).branch
  if(sample)app.execute(owner,{op:'import',key:'turns',guard:app.view(branch).guard,turns:[{role:'user',texts:['I light the lantern.'],selected:0,at:1},{role:'assistant',texts:['The hall is empty.'],selected:0,at:2}]})
  if(bound){
    const presets=new PresetLibrary(repo),preset=literalPreset()
    presets.save('Fixture',preset)
    presets.bindSession(branch,app.view(branch).configuration!.id,{preset:preset.preset,revision:preset.id,strategy:'native',order:'main'})
  }
  const settings=gatewaySettings(captureGateway([],40000))
  const prompt=(mode:Mode)=>{
    const view=app.view(branch)
    const {inspection}=prepareGeneration(app,owner,{key:randomUUID(),mode,guard:view.guard,configuration:view.configuration!.id,text:mode==='normal'?'Onward.':''},settings)
    expect(inspection.dispatchEligible).toBe(true)
    return inspection.messages.map(row=>row.content).join('\n')
  }
  return {app,repo,branch,owner,prompt}
}

describe.each([['with a preset',true],['without a preset',false]] as const)('a chat without a character, %s',(_name,bound)=>{
  test.each(modes)('has nothing of the sample chat in its request: %s',mode=>{
    for(const played of [false,true]){
      const text=start(bound,false,played).prompt(mode)
      expect(text).not.toMatch(cast);expect(text).toContain('I light the lantern.')
      expect(text).not.toMatch(/undefined|Narrator: *(\n|$)/)
      if(played&&mode==='normal')expect(text).toContain('A baker.')
    }
  })
  test('the sample chat keeps its cast, whoever plays it',()=>{
    for(const played of [false,true])expect(start(bound,true,played).prompt('normal')).toContain('Mira: A ferrymaster who knows the hidden crossings.')
  })
})
test('the names of the sample chat do not reach the view of another one',()=>{
  const {app,repo,branch,owner}=start(false,false)
  expect(JSON.stringify(chatView(app,repo,branch,owner))).not.toMatch(cast)
})
