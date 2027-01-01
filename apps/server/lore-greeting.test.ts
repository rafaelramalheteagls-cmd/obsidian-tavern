import {randomUUID} from 'node:crypto'
import {expect,test} from 'vitest'
import {MemoryRepository} from '@tavern/database'
import {ensureUnfiled,unfiledCampaign,type CardSource,type Mode} from '@tavern/core'
import {captureGateway,literalPreset} from '../../test/fixtures/compilation.ts'
import {Narrative} from './src/index.ts'
import {ChronicleService} from './src/chronicles.ts'
import {CharacterLibraryService} from './src/characters.ts'
import {LorebookStudio} from './src/lorebooks.ts'
import {PresetLibrary} from './src/presets.ts'
import {gatewaySettings} from './src/bound-planner.ts'
import {prepareGeneration} from './src/prepare-generation.ts'

const source:CardSource={format:'v2',container:'json',origin:'v2',digest:'fixture',outer:{},extra:{},warnings:[]}
function open(bound:boolean,greeting:string,entry:Record<string,unknown>={},greetings=[greeting]){
  const repo=new MemoryRepository(),app=new Narrative(repo,()=>42),owner='lore'
  repo.write(state=>{ensureUnfiled(state,0)})
  const cards=new CharacterLibraryService(repo,()=>false)
  const made=greetings.map((firstMessage,index)=>cards.save({fields:{name:index?'Rui':'Mira',kind:'character',description:'',personality:'',scenario:'',firstMessage,alternateGreetings:[],
    exampleDialogue:'',systemPrompt:'',postHistoryInstructions:'',creatorNotes:'',privateNotes:'',creator:'',characterVersion:'',lorebook:null,extensions:{},avatar:null,cover:null},tags:[],collections:[]},source))
  const {branch}=new ChronicleService(app,()=>false,()=>false).create(owner,{key:'s',title:'T',campaign:unfiledCampaign,provider:null,characterRevision:made[0]!.revision.id,personaRevision:null,presetFree:true,opening:{kind:greeting?'first':'empty'}})
  const view=()=>app.view(branch)
  if(bound){const preset=literalPreset(),library=new PresetLibrary(repo);library.save('P',preset);library.bindSession(branch,view().configuration!.id,{preset:preset.preset,revision:preset.id,strategy:'native',order:'main'})}
  const studio=new LorebookStudio(repo),saved=studio.save({entries:[{keys:['cage'],enabled:true,order:1,content:'Owls sing at lies.',...entry}]}),target={kind:'session' as const,id:branch}
  const pins=[{book:saved.summary.id,revision:saved.revision}]
  studio.bind({...target,pins,expectedRevision:studio.binding(target).revision})
  studio.bind({...target,pins,expectedRevision:studio.binding(target).revision,runtime:true})
  const preview=(mode:Mode='normal',text='Hello.')=>prepareGeneration(app,owner,{key:randomUUID(),mode,guard:view().guard,configuration:view().configuration!.id,text:mode==='normal'?text:''},gatewaySettings(captureGateway([],40000)))
  const active=(mode:Mode='normal')=>{
    const {inspection}=preview(mode)
    expect(inspection.dispatchEligible).toBe(true)
    return inspection.messages.some(row=>row.content.includes('Owls sing at lies.'))
  }
  const say=(text:string)=>{const attempt=app.execute(owner,preview('normal',text).command);app.finish(owner,attempt,'Rain.','stop');app.execute(owner,{op:'accept',key:randomUUID(),attempt})}
  const simulated=()=>studio.simulate({mode:'branch',session:target.id,expectedConfiguration:view().configuration!.id,guard:view().guard,budget:4096}).included
  return {active,say,simulated,preview}
}

test.each([true,false])('a word that only the greeting has activates an entry, while the scan reaches it (preset %s)',bound=>{
  const chat=open(bound,'Mira points at the cage of {{user}}.')
  expect(chat.active()).toBe(true)
  expect(chat.active('impersonate')).toBe(true)
  expect(chat.simulated()).toBe(1)
  expect(open(bound,'Mira waits.').active()).toBe(false)
  // The scan reads the last six messages.
  for(const line of ['One.','Two.'])chat.say(line)
  expect(chat.active()).toBe(true)
  expect(chat.active('regenerate')).toBe(true)
  chat.say('Three.')
  expect(chat.active()).toBe(false)
  expect(chat.simulated()).toBe(0)
})

test.each([true,false])('the greeting counts for the delay, and a sticky entry lasts as long as before (preset %s)',bound=>{
  const rules={caseSensitive:null,matchWholeWords:null,selectiveLogic:0,scanDepth:1,useProbability:true,probability:100,group:'',groupOverride:false,groupWeight:100,useGroupScoring:null,
    sticky:null,cooldown:null,delay:null,excludeRecursion:false,preventRecursion:false,delayUntilRecursion:false,ignoreBudget:false,triggers:[],
    matchPersonaDescription:false,matchCharacterDescription:false,matchCharacterPersonality:false,matchCharacterDepthPrompt:false,matchScenario:false,matchCreatorNotes:false}
  // Greeting and message: two messages.
  expect(open(bound,'Mira waits.',{constant:true,rules:{...rules,delay:2}}).active()).toBe(true)
  expect(open(bound,'Mira waits.',{constant:true,rules:{...rules,delay:3}}).active()).toBe(false)
  const lasts=(greeting:string)=>{const chat=open(bound,greeting,{rules:{...rules,sticky:4}});chat.say('The cage.');const seen=[chat.active()];chat.say('One.');seen.push(chat.active());chat.say('Two.');seen.push(chat.active());return seen}
  expect(lasts('Mira waits.')).toEqual(lasts(''))
  expect(lasts('')).toContain(true)
  expect(lasts('')).toContain(false)
})

test.each([true,false])('a greeting that can not be searched keeps its place and never costs a reply (preset %s)',bound=>{
  expect(open(bound,'The cage. '+'x'.repeat(9000)).active()).toBe(false)
  expect(open(bound,'<obs_mind>\nThe cage.\n</obs_mind>').active()).toBe(false)
})
