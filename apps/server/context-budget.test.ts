import {randomUUID} from 'node:crypto'
import {expect,test} from 'vitest'
import {MemoryRepository} from '@tavern/database'
import {strictBudget} from '@tavern/prompt-engine'
import {Narrative} from './src/index.ts'
import {CharacterLibraryService} from './src/characters.ts'
import {PersonaService} from './src/personas.ts'
import {ChronicleService} from './src/chronicles.ts'
import {PresetLibrary} from './src/presets.ts'
import {gatewaySettings} from './src/bound-planner.ts'
import {prepareGeneration,requireDispatchable} from './src/prepare-generation.ts'
import {generate} from './src/generation.ts'
import {captureGateway,literalPreset} from '../../test/fixtures/compilation.ts'

const textOf=(n:number,tail:string)=>'🧭'.repeat(Math.floor((n-tail.length)/2))+'x'.repeat((n-tail.length)%2)+tail
function fixture(description:string,bound:boolean){
  const repo=new MemoryRepository(),app=new Narrative(repo,()=>42),owner='audit'
  const card=new CharacterLibraryService(repo,()=>false).save({fields:{name:'Long Card',kind:'character',description,
    personality:'',scenario:'',firstMessage:'',alternateGreetings:[],exampleDialogue:'',systemPrompt:'',postHistoryInstructions:'',
    creatorNotes:'',privateNotes:'',creator:'',characterVersion:'',lorebook:null,extensions:{},avatar:null,cover:null},tags:[],collections:[]})
  const persona=textOf(10121,'\r\nKAEL-END')
  const who=new PersonaService(repo,()=>false).save({fields:{name:'Kael',description:persona,background:'',appearance:'',personality:'',privateNotes:'',avatar:null},tags:[]})
  const branch=app.createSession(owner,{key:randomUUID(),title:'Budget study',characterRevision:card.revision.id,
    presetFree:true},{sessionOverride:who.persona.id})
  const view=()=>app.view(branch)
  if(bound){
    const presets=new PresetLibrary(repo),p=literalPreset()
    presets.save('Fixture',p)
    presets.bindSession(branch,view().configuration!.id,{preset:p.preset,revision:p.id,strategy:'native',order:'main'})
  }
  const service=new ChronicleService(app,()=>false,()=>false)
  function memory(text:string,enabled=true){service.saveMemory({session:branch,guard:view().guard,
    expectedConfiguration:view().configuration!.id,text,enabled})}
  const calls:Parameters<typeof captureGateway>[0]=[],gateway=captureGateway(calls,40000)
  const command=(text='The current question')=>({key:randomUUID(),mode:'normal' as const,guard:view().guard,configuration:view().configuration!.id,text})
  const settings=gatewaySettings(gateway)
  return {repo,app,owner,view,branch,persona,description,memory,calls,gateway,settings,command}
}

for(const bound of [false,true])for(const n of [8191,8192,8193,12942]){
  test((bound?'preset':'standard')+' keeps literal card '+n+' and persona 10121 units intact',()=>{
    const original=textOf(n,'\r\n{{user}} CARD-END'),h=fixture(original,bound)
    const p=prepareGeneration(h.app,h.owner,h.command(),h.settings).inspection
    expect(p.dispatchEligible).toBe(true)
    expect(p.messages.filter(message=>message.content.includes(original))).toHaveLength(1)
    expect(p.messages.filter(message=>message.content.includes(h.persona))).toHaveLength(1)
    expect(p.messages.some(message=>message.content.includes('{{user}} CARD-END'))).toBe(true)
    expect(p.messages.every(message=>message.content.length<=32000)).toBe(true)
  })
}
test('keeps the independent message limit even for an imported literal description',()=>{
  const h=fixture(textOf(32001,' END'),false)
  expect(()=>prepareGeneration(h.app,h.owner,h.command(),h.settings)).toThrow('message-limit')
})

for(const bound of [false,true]){
  test((bound?'preset':'standard')+' identifies the limiting reservation and uses a real note counterfactual',async()=>{
    const h=fixture('Synthetic card',bound),base={...h.settings,contextLimit:40000}
    const before=prepareGeneration(h.app,h.owner,h.command(),base).inspection.budget.input
    const run=(extra:Partial<typeof base>={})=>prepareGeneration(h.app,h.owner,h.command(),{...base,...extra})
    const assessment=(p:ReturnType<typeof run>['inspection'])=>'ledger' in p?p.ledger?.assessment:p.budgetAssessment
    let lo=0,hi=before
    while(lo<hi){
      const mid=Math.floor((lo+hi)/2)
      if(run({contextLimit:mid+base.output+128}).inspection.dispatchEligible)hi=mid
      else lo=mid+1
    }
    const floor=lo
    h.memory('The parcel stays sealed.')
    const included=run().inspection.budget.input
    expect(included).toBeGreaterThan(before)
    const withNote=run({contextLimit:before+base.output+128})
    expect(withNote.inspection.diagnostics).toContainEqual({code:'manual-memory-overflow',severity:'blocked'})
    expect(assessment(withNote.inspection)).toMatchObject({blocker:'context-overflow',withoutManualMemory:{input:before,fits:true}})
    const stillBlocked=run({contextLimit:floor+base.output+127})
    expect(stillBlocked.inspection.diagnostics.map(x=>x.code)).toContain('context-overflow')
    expect(stillBlocked.inspection.diagnostics.map(x=>x.code)).not.toContain('manual-memory-overflow')
    expect(assessment(stillBlocked.inspection)).toMatchObject({withoutManualMemory:{fits:false},manualMemoryTokens:expect.any(Number)})
    const ceiling=run({inputCeiling:floor-1})
    expect(ceiling.inspection.diagnostics.map(x=>x.code)).toContain('input-ceiling-overflow')
    expect(assessment(ceiling.inspection)).toMatchObject({configuredInputCeiling:floor-1,withoutManualMemory:{fits:false}})
    const invalidOutput=run({maxOutput:base.output-1})
    expect(invalidOutput.inspection.diagnostics.map(x=>x.code)).toContain('output-reservation-overflow')
    expect(assessment(invalidOutput.inspection)).not.toHaveProperty('withoutManualMemory')
    expect(invalidOutput.inspection.messages).toEqual([])
    const op=h.app.execute(h.owner,stillBlocked.command)
    await expect(generate(h.app,h.gateway,h.owner,op,new AbortController().signal,async()=>{},false,undefined,stillBlocked.inspection)).rejects.toThrow('compilation-blocked')
    expect(h.calls).toEqual([])
    h.memory('The parcel stays sealed.',false)
    expect(assessment(run({inputCeiling:floor-1}).inspection)).toMatchObject({manualMemoryTokens:0,blocker:'input-ceiling-overflow'})
  })
}

for(const turns of [10,50,100,500])test('whole-turn pruning for '+turns+' pairs at 24k/32k/40k',()=>{
  const h=fixture(textOf(12942,' Card end'),true)
  h.app.execute(h.owner,{op:'import',key:randomUUID(),guard:h.view().guard,
    turns:Array.from({length:turns},(_,n)=>[
      {role:'user' as const,texts:['U'+n+' '+'A question by the lantern. '.repeat(10)],selected:0,at:n*2},
      {role:'assistant' as const,texts:['A'+n+' '+'The ferry keeper watches the tide and stays close. '.repeat(27)],selected:0,at:n*2+1}
    ]).flat()})
  h.memory('The parcel stays sealed.')
  const before=h.repo.read()
  for(const contextLimit of [24000,32000,40000]){
    const settings={...h.settings,contextLimit,output:8192,maxOutput:8192,budgetConfig:{...strictBudget,
      policy:{kind:'history-priority' as const,protect:2,priorities:[]}}}
    const fit=prepareGeneration(h.app,h.owner,h.command(),settings).inspection
    expect('ledger' in fit&&fit.ledger?.assessment?.retainedBlocks).toBeGreaterThan(0)
    if(!fit.dispatchEligible)expect(fit.messages).toEqual([])
    else{
      expect(fit.budget.input+fit.budget.output+fit.budget.margin).toBeLessThanOrEqual(contextLimit)
      for(let n=0;n<turns;n++)expect(fit.messages.some(m=>m.content.startsWith('U'+n+' '))).toBe(fit.messages.some(m=>m.content.startsWith('A'+n+' ')))
      expect(fit.messages.some(m=>m.content.includes(h.description))).toBe(true)
      expect(fit.messages.some(m=>m.content.includes(h.persona))).toBe(true)
      expect(fit.messages.filter(m=>m.content.includes('The parcel stays sealed.'))).toHaveLength(1)
    }
    if(!fit.dispatchEligible)expect(()=>requireDispatchable(fit)).toThrow('compilation-blocked')
  }
  expect(h.repo.read()).toEqual(before)
  expect(h.calls).toEqual([])
})