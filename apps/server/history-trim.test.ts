import {randomUUID} from 'node:crypto'
import {mkdtempSync} from 'node:fs'
import {join} from 'node:path'
import {expect,test} from 'vitest'
import {MemoryRepository} from '@tavern/database'
import {modelDefaults} from '@tavern/contracts'
import {ensureUnfiled} from '@tavern/core'
import {captureGateway,literalPreset} from '../../test/fixtures/compilation.ts'
import {gatewaySettings} from './src/bound-planner.ts'
import {DesktopDocuments} from './src/desktop-documents.ts'
import {Narrative} from './src/index.ts'
import {ModelLibrary,modelSettings} from './src/models.ts'
import {prepareGeneration} from './src/prepare-generation.ts'
import {PresetLibrary} from './src/presets.ts'

const owner='owner',auto={longCampaign:{protect:2,auto:true}}
function setup(standard=true){
  const repo=new MemoryRepository(),app=new Narrative(repo,()=>42),presets=new PresetLibrary(repo),preset=literalPreset()
  presets.save('Fixture',preset)
  const binding={preset:preset.preset,revision:preset.id,strategy:'native' as const,order:'main'}
  if(standard)repo.write(state=>{ensureUnfiled(state,1).defaultPreset=binding})
  return {repo,app,presets,binding,config:(branch:string)=>app.view(branch).configuration!}
}
function fill(app:Narrative,branch:string){
  app.execute(owner,{op:'import',key:'history',guard:app.view(branch).guard,turns:Array.from({length:20},(_,index)=>
    ({role:index%2?'assistant' as const:'user' as const,texts:['Letter '+index+' '+'Old text. '.repeat(100)],selected:0,at:index}))})
}
const preview=(app:Narrative,branch:string,settings:ReturnType<typeof gatewaySettings>)=>prepareGeneration(app,owner,{key:randomUUID(),
  guard:app.view(branch).guard,configuration:app.view(branch).configuration!.id,mode:'normal',text:'New question.'},settings).inspection

test('a new chat with a preset drops its oldest turns instead of blocking the reply',()=>{
  const {app,config}=setup(),branch=app.createSession(owner,{key:'a',title:'Harbor'})
  expect(config(branch).model).toEqual(auto)
  fill(app,branch)
  const plan=preview(app,branch,gatewaySettings(captureGateway([],2400)))
  expect(plan.dispatchEligible).toBe(true)
  const text=plan.messages.map(message=>message.content).join('\n')
  expect(text).not.toContain('Letter 0 ')
  expect(text).toContain('Letter 19 ')
  expect(text).toContain('New question.')
  expect(app.view(branch).history).toHaveLength(20)
})

test('the first preset of a chat turns trimming on, and a chat where it was turned off keeps it off',()=>{
  const {app,repo,presets,binding,config}=setup(false),branch=app.createSession(owner,{key:'a',title:'Harbor',presetFree:true})
  expect(config(branch).model).toBeUndefined()
  presets.bindSession(branch,config(branch).id,binding)
  expect(config(branch).model).toEqual(auto)
  const models=new ModelLibrary(new DesktopDocuments(mkdtempSync(join(process.env.TAVERN_TEST_ROOT!,'trim-'))),app)
  models.bind({branch,configuration:config(branch).id,model:null})
  presets.bindSession(branch,config(branch).id,null)
  presets.bindSession(branch,config(branch).id,binding)
  expect(config(branch).model).toBeNull()
  expect(repo.read().sessionConfigurations[config(branch).id]!.preset).toEqual(binding)
})

test('a model profile with its own budget policy keeps it, and a strict one is trimmed',()=>{
  const {app,config}=setup(),branch=app.createSession(owner,{key:'a',title:'Harbor'})
  const models=new ModelLibrary(new DesktopDocuments(mkdtempSync(join(process.env.TAVERN_TEST_ROOT!,'trim-'))),app)
  fill(app,branch)
  for(const [kind,protect,recent] of [['strict',7,2],['history-priority',3,undefined]] as const){
    const profile=models.save({id:randomUUID(),expected:null,fields:{...modelDefaults(),name:kind,model:'synthetic-model',scope:'offline',
      context:2400,maxOutput:256,budget:{kind,protect,priorities:[]}}})
    models.bind({branch,configuration:config(branch).id,model:{profile:{id:profile.id,revision:profile.revision},...auto}})
    const plan=preview(app,branch,modelSettings(gatewaySettings(captureGateway([],2400)),models))
    expect(plan.dispatchEligible).toBe(true)
    const ledger='ledger' in plan?plan.ledger:undefined
    expect(ledger?.policy).toBe('history-priority')
    // Only the app's own trimming reports its turns.
    expect(ledger?.historyTurns?.minimumRecent).toBe(recent)
  }
})

test('a budget the owner saved with the default model is left alone',()=>{
  const {app,repo,config}=setup(),saved={budget:{kind:'strict' as const,protect:4,priorities:[]}}
  repo.write(state=>{ensureUnfiled(state,1).defaultModel=saved})
  expect(config(app.createSession(owner,{key:'a',title:'Harbor'})).model).toEqual(saved)
})
