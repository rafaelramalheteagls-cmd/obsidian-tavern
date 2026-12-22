import {randomUUID} from 'node:crypto'
import {beforeAll,expect,test} from 'vitest'
import {decodeSillyTavernPreset} from '@tavern/compatibility'
import type {ExperimentalDecision} from '@tavern/contracts'
import type {Json,JsonRecord} from '@tavern/core'
import {MemoryRepository} from '@tavern/database'
import {exampleDialogues,strictBudget} from '@tavern/prompt-engine'
import {captureGateway} from '../../test/fixtures/compilation.ts'
import {gatewaySettings,type PlanSettings} from './src/bound-planner.ts'
import {CharacterLibraryService} from './src/characters.ts'
import {DisplayPermissions} from './src/display-permissions.ts'
import {Narrative} from './src/index.ts'
import {LocalDisplay} from './src/local-display.ts'
import {prepareGeneration,primeGeneration} from './src/prepare-generation.ts'
import {PresetLibrary} from './src/presets.ts'
import {RegexConsent} from './src/regex-consent.ts'
import {nodeRegexSandbox} from './src/regex-sandbox.ts'
import {warmRegexWorker} from './src/regex-service.ts'

beforeAll(async()=>{expect(await warmRegexWorker(30_000,nodeRegexSandbox)).toBe(true)},60_000)

const owner='tester'
const rule=(extra:object)=>({id:'same',scriptName:'Rule',findRegex:'/lamp/g',replaceString:'star',placement:[2],markdownOnly:true,...extra})
type Card={systemPrompt?:string;postHistoryInstructions?:string;exampleDialogue?:string;extensions?:JsonRecord}
function setup(card:Card,preset:Record<string,unknown>={},prompts:Record<string,object>={}){
  const names=['main','charDescription','dialogueExamples','chatHistory','jailbreak']
  const file={prompts:names.map(identifier=>({identifier,name:identifier,role:'system',...(['main','jailbreak'].includes(identifier)?
    {content:'Preset '+identifier+' for {{char}}.'}:{marker:true}),...prompts[identifier]})),
    prompt_order:[{character_id:100001,order:names.map(identifier=>({identifier,enabled:true,...prompts[identifier]}))}],...preset}
  const revision=decodeSillyTavernPreset(new TextEncoder().encode(JSON.stringify(file)),{preset:'card-test',revision:'card-test-1',sha256:'0'.repeat(64)})
  const repo=new MemoryRepository(),permissions=new DisplayPermissions()
  const app=new Narrative(repo,Date.now,true,undefined,permissions),library=new PresetLibrary(repo)
  library.save('Synthetic',revision)
  const character=new CharacterLibraryService(repo,()=>false).save({fields:{kind:'character',name:'Vera',description:'Tends the quay.',personality:'',
    scenario:'',firstMessage:'',alternateGreetings:[],exampleDialogue:'',systemPrompt:'',postHistoryInstructions:'',creatorNotes:'',privateNotes:'',
    creator:'',characterVersion:'',lorebook:null,extensions:{},avatar:null,cover:null,...card},tags:[],collections:[]})
  const branch=app.createSession(owner,{key:'chat',title:'Harbor',presetFree:true,characterRevision:character.revision.id})
  library.bindSession(branch,app.view(branch).configuration!.id,{preset:revision.preset,revision:revision.id,strategy:'native',order:'100001'})
  const prepare=async(text='Hello.',settings:PlanSettings=gatewaySettings(captureGateway([])))=>{
    const view=app.view(branch)
    const input=[owner,{key:randomUUID(),mode:'normal' as const,text,guard:view.guard,configuration:view.configuration!.id},settings] as const
    await primeGeneration(nodeRegexSandbox,app,...input)
    return prepareGeneration(app,...input)
  }
  const texts=async()=>(await prepare()).inspection.messages.map(message=>message.content)
  const say=async(text:string,answer:string)=>{
    const id=app.execute(owner,(await prepare(text)).command)
    app.finish(owner,id,answer,'stop')
    app.execute(owner,{op:'accept',key:randomUUID(),attempt:id})
    return app.view(branch).guard
  }
  const display=new LocalDisplay(repo,new RegexConsent(repo),nodeRegexSandbox,permissions)
  const ask=(body:unknown)=>display.request(body,new AbortController().signal,()=>true)
  const inspect=()=>ask({action:'inspect',branch}) as Promise<ExperimentalDecision>
  const grant=async(allow:object={})=>{
    const {scope,version}=await inspect()
    return await ask({action:'grant',scope,expected:version,guard:app.view(branch).guard,...allow}) as ExperimentalDecision
  }
  const shown=async(message:string)=>{
    const {scope,version}=await inspect()
    return ask({action:'display',scope,expected:version,guard:app.view(branch).guard,message})
  }
  return {app,branch,prepare,texts,say,ask,inspect,grant,shown,permissions}
}

test('card instructions take the place of the preset prompts that allow it',async()=>{
  const card={systemPrompt:'Play {{char}} for {{user}}.',postHistoryInstructions:'{{original}} Stay by the quay. {{original}}'}
  const texts=await setup(card).texts()
  expect(texts[0]).toBe('Play Vera for User.')
  expect(texts.at(-1)).toBe('Preset jailbreak for Vera. Stay by the quay.')
  expect(texts.join()).not.toContain('Preset main')
  // An empty prompt is still a place for them, which is how most presets leave it.
  expect((await setup(card,{},{jailbreak:{content:''}}).texts()).at(-1)).toBe('Stay by the quay.')
  // A locked or disabled prompt keeps them out.
  const locked=await setup(card,{},{main:{forbid_overrides:true},jailbreak:{enabled:false}}).texts()
  expect(locked[0]).toBe('Preset main for Vera.')
  expect(locked.join()).not.toContain('Stay by the quay')
  expect((await setup({}).texts()).at(-1)).toBe('Preset jailbreak for Vera.')
})

test('an instruction that is too long blocks with an explanation',async()=>{
  const {inspection}=await setup({postHistoryInstructions:'x'.repeat(33_000)}).prepare()
  expect(inspection.diagnostics).toContainEqual({code:'message-limit',severity:'blocked',module:'jailbreak'})
})

test('example dialogue is sent as separate messages for each block, like SillyTavern',async()=>{
  const exampleDialogue='<START>\n{{user}}: Hi.\n{{char}}: Hello.\n*She waves.*\n<start>\r\n{{char}}: Mind the step.'
  const messages=(await setup({exampleDialogue}).prepare()).inspection.messages
  const at=messages.findIndex(message=>message.content==='[Example Chat]')
  expect(messages.slice(at,at+5)).toEqual(['[Example Chat]','User: Hi.','Vera: Hello.\n*She waves.*','[Example Chat]','Vera: Mind the step.']
    .map(content=>({role:'system',content})))
  expect(await setup({exampleDialogue},{new_example_chat_prompt:'Example of {{char}}'}).texts()).toContain('Example of Vera')
  expect(await setup({exampleDialogue},{new_example_chat_prompt:''}).texts()).not.toContain('[Example Chat]')
})

test('text without speakers is kept, and empty blocks send nothing',()=>{
  const names={user:'Rowan',char:'Vera'},read=(text:string)=>exampleDialogues(text,names,'#').map(block=>block.map(message=>message.content))
  expect(read('Just a mood.')).toEqual([['#','Just a mood.']])
  expect(read('<START>\n<START>\n  ')).toEqual([])
  expect(read('A quiet night.\nVera: Hm.\nRowan: Yes?\nStill here?')).toEqual([['#','A quiet night.\nVera: Hm.','Rowan: Yes?\nStill here?']])
})

test('when space runs out whole example dialogues leave, the last one first',async()=>{
  const chat=setup({exampleDialogue:'<START>\n{{char}}: First.\n<START>\n{{user}}: Second?\n{{char}}: Second.'})
  const base=gatewaySettings(captureGateway([]))
  const budgetConfig={...strictBudget,policy:{kind:'adaptive' as const,protect:2,priorities:['examples' as const]}}
  const full=(await chat.prepare('Hello.',{...base,budgetConfig})).inspection
  const cut=(await chat.prepare('Hello.',{...base,budgetConfig,inputCeiling:full.budget.input-1})).inspection
  const texts=cut.messages.map(message=>message.content)
  expect(texts).toEqual(expect.arrayContaining(['[Example Chat]','Vera: First.']))
  expect(texts.filter(text=>text==='[Example Chat]')).toHaveLength(1)
  expect(texts.join()).not.toContain('Second')
})

const cardRules={regex_scripts:[rule({}),rule({findRegex:'/bell/g',replaceString:'gong',markdownOnly:false,promptOnly:true}),
  rule({findRegex:'/quay/g',replaceString:'OFF',disabled:true})] as unknown as Json}

test('rules inside a card run only once allowed, for display and prompt, and follow the rules themselves',async()=>{
  const chat=setup({extensions:cardRules})
  const {head}=await chat.say('Look.','A lamp and a bell.')
  expect(await chat.inspect()).toMatchObject({granted:false,sources:['card'],allowed:[]})
  expect(await chat.texts()).toContain('A lamp and a bell.')
  await expect(chat.shown(head)).rejects.toThrow('stale')
  expect(await chat.grant({card:true})).toMatchObject({granted:true,lasting:true,allowed:['card']})
  expect(await chat.shown(head)).toEqual({status:'ok',text:'A star and a bell.'})
  expect(await chat.texts()).toContain('A lamp and a gong.')
  expect(chat.app.view(chat.branch).history.at(-1)!.text).toBe('A lamp and a bell.')
  const {scope,version}=await chat.inspect()
  expect(await chat.ask({action:'revoke',scope,expected:version})).toMatchObject({granted:false,allowed:[]})
  expect(await chat.texts()).toContain('A lamp and a bell.')

  // Another card with the same rules is covered; changed rules ask again.
  chat.permissions.setCard('other',true)
  await chat.grant({card:true})
  const has=(extensions:JsonRecord)=>{
    const other=setup({extensions})
    return other.app.allowedCardRegex.call({repo:other.app.repo,cardPermissions:chat.permissions} as never,other.app.view(other.branch).configuration)
  }
  expect(has(cardRules)).toHaveProperty('cardRegex')
  expect(has({regex_scripts:[rule({replaceString:'sun'})] as unknown as Json})).toEqual({})
})

test('preset and card rules are allowed separately, and the card runs after the preset',async()=>{
  const chat=setup({extensions:{regex_scripts:[rule({findRegex:'/star/g',replaceString:'sun'}),
    rule({findRegex:'/x/g',substituteRegex:9})] as unknown as Json}},{extensions:{regex_scripts:[rule({})]}})
  const {head}=await chat.say('Look.','lamp star')
  expect(await chat.grant()).toMatchObject({granted:true,sources:['preset','card'],allowed:['preset']})
  expect(await chat.shown(head)).toEqual({status:'ok',text:'star star'})
  expect(await chat.grant({lasting:true,card:true})).toMatchObject({allowed:['preset','card']})
  expect(await chat.shown(head)).toEqual({status:'ok',text:'sun sun'})
  const {scope,version}=await chat.inspect()
  await chat.ask({action:'revoke',scope,expected:version})
  expect(await chat.grant({card:true})).toMatchObject({allowed:['card']})
  expect(await chat.shown(head)).toEqual({status:'ok',text:'lamp sun'})
})

test('a card without rules cannot be allowed',async()=>{
  const chat=setup({extensions:{regex_scripts:[rule({disabled:true})] as unknown as Json}})
  expect(await chat.inspect()).toMatchObject({sources:[]})
  await expect(chat.grant({card:true})).rejects.toThrow('invalid-request')
})
