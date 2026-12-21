import {randomUUID} from 'node:crypto'
import {mkdtempSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {expect,test} from 'vitest'
import {SqliteRepository} from '@tavern/database'
import {modelDefaults} from '@tavern/contracts'
import {captureGateway,literalPreset} from '../../test/fixtures/compilation.ts'
import {Narrative} from './src/index.ts'
import {ModelLibrary,modelSettings} from './src/models.ts'
import {PresetLibrary} from './src/presets.ts'
import {gatewaySettings} from './src/bound-planner.ts'
import {prepareGeneration} from './src/prepare-generation.ts'
import {plan} from './src/planner.ts'
import {DesktopDocuments} from './src/desktop-documents.ts'

const choice={longCampaign:{protect:2}}
const owner='review'

for(const bound of [false,true])test((bound?'preset':'standard')+' keeps the opt-in version through reopen, Swipe, fork and rollback',()=>{
  const root=mkdtempSync(join(tmpdir(),'tavern-long-campaign-')),database=join(root,'test.sqlite')
  let repo=new SqliteRepository(database),app=new Narrative(repo,()=>42)
  const rootBranch=app.createSession(owner,{key:'campaign',title:'Harbor',presetFree:true})
  const view=(branch=rootBranch)=>app.view(branch)
  if(bound){
    const lib=new PresetLibrary(repo),preset=literalPreset()
    lib.save('Fixture',preset)
    lib.bindSession(rootBranch,view().configuration!.id,{preset:preset.preset,revision:preset.id,strategy:'native',order:'main'})
  }
  app.execute(owner,{op:'import',key:'history',guard:view().guard,turns:Array.from({length:10},(_,index)=>[
    {role:'user' as const,texts:['User '+index+' '+('Old letter. '.repeat(index<8?100:1))],selected:0,at:2*index},
    {role:'assistant' as const,texts:['Answer '+index+' '+('Old answer. '.repeat(index<8?100:1)),...(index===9?['Selected alternate.']:[])],
      selected:0,at:2*index+1}
  ]).flat()})
  const original=view().configuration!.id
  const lib=new ModelLibrary(new DesktopDocuments(root),app)
  const version=lib.bind({branch:rootBranch,configuration:original,model:choice})
  const initial=view().history
  expect(lib.list().heads).toEqual([])
  expect(()=>lib.bind({branch:rootBranch,configuration:original,model:null})).toThrow('stale')
  repo.close()
  repo=new SqliteRepository(database);app=new Narrative(repo,()=>42)
  try{
    const reopened=new ModelLibrary(new DesktopDocuments(root),app)
    expect(view().configuration).toMatchObject({id:version,prior:original,model:choice})
    expect(view().history).toEqual(initial)
    const calls:Parameters<typeof captureGateway>[0]=[]
    const settings=modelSettings(gatewaySettings(captureGateway(calls,1600)),reopened)
    const preview=(branch=rootBranch)=>prepareGeneration(app,owner,{key:randomUUID(),guard:view(branch).guard,
      configuration:view(branch).configuration!.id,mode:'normal',text:'New question.'},settings)
    const historical=preview()
    expect(historical.inspection.dispatchEligible).toBe(true)
    const ledger='ledger' in historical.inspection?historical.inspection.ledger:undefined
    expect(ledger?.historyTurns).toMatchObject({total:11,minimumRecent:2,removed:expect.any(Number)})
    expect(ledger!.historyTurns!.removed).toBeGreaterThan(0)
    const selected=view().alternatives.find(item=>item.text==='Selected alternate.')!
    app.execute(owner,{op:'select',key:'swipe',target:selected.id,guard:view().guard})
    expect(preview().inspection.messages).toContainEqual({role:'assistant',content:'Selected alternate.'})
    const fork=app.execute(owner,{op:'fork',key:'fork',target:initial[11]!.id,guard:view().guard})
    expect(view(fork).configuration?.id).toBe(version)
    expect(view(fork).history).toHaveLength(12)
    const prior=app.execute(owner,{op:'rollback',key:'rollback',target:initial[7]!.id,guard:view().guard})
    expect(view(prior).configuration?.id).toBe(version)
    expect(view(prior).history).toHaveLength(20)
    expect(view().history).toHaveLength(8)
    reopened.bind({branch:rootBranch,configuration:version,model:null})
    expect(repo.read().sessionConfigurations[version]?.model).toEqual(choice)
    expect(view().configuration?.model).toBeNull()
    expect(plan(historical.context,settings.contextLimit,settings.output,settings.estimator,settings)).toEqual(historical.inspection)
    expect(calls).toEqual([])
  }finally{repo.close()}
})

test('session opt-in still inherits model ceilings, reasoning reservation and provider scope',()=>{
  const root=mkdtempSync(join(tmpdir(),'tavern-long-profile-'))
  const repo=new SqliteRepository(join(root,'test.sqlite')),app=new Narrative(repo,()=>42)
  try{
    const branch=app.createSession(owner,{key:'campaign',title:'Harbor',presetFree:true})
    const library=new ModelLibrary(new DesktopDocuments(root),app)
    const model=library.save({id:randomUUID(),expected:null,fields:{...modelDefaults(),name:'Test',model:'synthetic-model',
      scope:'offline',context:2600,maxOutput:500,margin:128,reasoning:'available',reasoningAccounting:'separate',reasoningReserve:512}})
    const prior={profile:{id:model.id,revision:model.revision},budget:{kind:'strict' as const,protect:7,priorities:[]}}
    library.bind({branch,configuration:app.view(branch).configuration!.id,model:{...prior,...choice}})
    const base={...gatewaySettings(captureGateway([],2000)),inputCeiling:800}
    const settings=modelSettings(base,library)
    const view=app.view(branch)
    const {inspection}=prepareGeneration(app,owner,{mode:'normal',key:randomUUID(),guard:view.guard,configuration:view.configuration!.id,
      text:'Important current input '.repeat(160)},settings)
    expect(inspection.dispatchEligible).toBe(false)
    expect(inspection.budget.contextLimit).toBe(2000)
    const ledger='ledger' in inspection?inspection.ledger:undefined
    expect(ledger).toMatchObject({reasoning:512,inputLimit:800})
    expect(ledger?.policy).toBe('history-priority')
    expect(inspection.diagnostics.map(item=>item.code)).toContain('input-ceiling-overflow')
    expect(inspection.messages).toEqual([])
    library.bind({branch,configuration:view.configuration!.id,model:prior})
    const next=app.view(branch)
    const disabled=prepareGeneration(app,owner,{mode:'normal',key:randomUUID(),guard:next.guard,configuration:next.configuration!.id,
      text:'A short question.'},settings).inspection
    expect('ledger' in disabled&&disabled.ledger?.policy).toBe('strict')
    expect(next.configuration?.model).toEqual(prior)
  }finally{repo.close()}
})
