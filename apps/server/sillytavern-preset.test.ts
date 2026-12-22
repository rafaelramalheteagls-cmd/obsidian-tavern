import {expect,test} from 'vitest'
import {MemoryRepository} from '@tavern/database'
import {compileBound,type ContextProjection,type ContextSlot} from '@tavern/prompt-engine'
import {classifySillyTavernPath,sillyTavernGlobalRules} from '@tavern/contracts'
import type {Mode} from '@tavern/core'
import {EngineManager} from './src/engine.ts'
import {savedProjection} from './src/regex-studio.ts'
import {runDisplay} from './src/regex-service.ts'
import {nodeRegexSandbox} from './src/regex-sandbox.ts'

// Synthetic file with the field names and shapes of a SillyTavern 1.19.1 export.
const marker=(identifier:string)=>({identifier,name:identifier,system_prompt:true,marker:true})
const rule=(id:string,extra:object={})=>({id,scriptName:id,findRegex:'/rain/g',replaceString:'snow',trimStrings:[],placement:[2],
  disabled:false,markdownOnly:true,promptOnly:false,runOnEdit:false,substituteRegex:0,minDepth:null,maxDepth:null,...extra})
const slots=['worldInfoBefore','personaDescription','charDescription','charPersonality','scenario','worldInfoAfter','dialogueExamples','chatHistory']
const file={
  temperature:0.9,openai_max_context:32000,reverse_proxy:'',proxy_password:'',custom_url:'https://private.example',custom_include_headers:'',
  assistant_prefill:'Sure:',continue_prefill:true,continue_postfix:' ',
  continue_nudge_prompt:'[Continue: {{lastChatMessage}}]',impersonation_prompt:'[Write as {{user}}.]',
  prompts:[
    {identifier:'main',name:'Main Prompt',system_prompt:true,role:'system',content:'{{// note}}Tell the story of {{char}}.{{newline}}Stay calm.'},
    ...slots.map(marker),
    {identifier:'jailbreak',name:'Post-History',system_prompt:true,role:'system',content:'Close to {{user}}.'},
    {identifier:'5e4a1c52-0000-4000-8000-000000000001',name:'Depth note',role:'user',content:'{{addvar::mood::soft}}Keep it {{getvar::mood}}.',
      injection_position:1,injection_depth:0},
    {identifier:'dice',name:'Dice',content:'Roll {{random::a::b}}',injection_position:null,injection_trigger:[]},
    {identifier:'quiet',name:'Quiet',content:'Background only.',injection_trigger:['quiet']},
    {identifier:'extension slot',name:'Vectors',marker:true},
    {identifier:'loose',name:'Loose',content:'Never listed.'}
  ],
  prompt_order:[
    {character_id:100000,order:[{identifier:'main',enabled:true}]},
    {character_id:100001,order:[...['main',...slots,'jailbreak','5e4a1c52-0000-4000-8000-000000000001','dice','quiet','extension slot','gone']
      .map(identifier=>({identifier,enabled:true}))]}
  ],
  extensions:{regex_scripts:[rule('show'),rule('both',{promptOnly:true}),rule('prompt',{markdownOnly:false,promptOnly:true}),
    rule('off',{markdownOnly:false,disabled:true}),{scriptName:'empty',findRegex:''}]}
}
const text=JSON.stringify(file)
const engine=()=>{const repo=new MemoryRepository();return {repo,manager:new EngineManager(repo,Date.now,nodeRegexSandbox)}}
const empty:ContextProjection={state:'empty',messages:[]}
function compile(revision:ReturnType<MemoryRepository['readPresets']>['presetRevisions'][string],mode:Mode){
  const markers=Object.fromEntries(slots.map(slot=>[slot,empty])) as Record<ContextSlot,ContextProjection>
  return compileBound({revision,binding:{preset:revision.preset,revision:revision.id,order:'100001',strategy:'native'},mode,
    markers:{...markers,charDescription:{state:'available',messages:[{role:'system',content:'A ferry pilot.'}]},
      chatHistory:{state:'available',messages:[{role:'user',content:'Hello.'}]}},
    prefix:mode==='continue'?'The river':'',contextLimit:8192,output:128,margin:128,identity:{user:'Ansel',char:'Ilsa'}})
}

test('a SillyTavern preset compiles in every mode, with unsupported parts off and reported',()=>{
  const {repo,manager}=engine()
  const result=manager.importSillyTavern({name:'Harbor',text,rules:[]})
  expect(result).toMatchObject({repeated:false,sameName:false,filtered:false,rules:4,off:{
    modules:[{name:'Vectors',macros:[]},{name:'Dice',macros:['random']}],
    controls:['assistant_prefill','continue_prefill','continue_nudge_prompt']}})
  const state=repo.readPresets(),revision=Object.values(state.presetRevisions)[0]!
  // SillyTavern uses scope 100001, so it is the one offered first.
  expect(revision.orders.map(order=>order.id)).toEqual(['100001','100000'])
  const normal=compile(revision,'normal')
  expect(normal.diagnostics).toEqual([])
  expect(normal.messages.map(({role,content})=>[role,content])).toEqual([
    ['system','Tell the story of Ilsa.\nStay calm.'],['system','A ferry pilot.'],['user','Hello.'],
    ['user','Keep it soft.'],['system','Close to Ansel.']])
  for(const mode of ['continue','impersonate','alternative'] as const)expect(compile(revision,mode).status).toBe('compiled')
  // The originals stay stored; connection data does not.
  expect(revision.source.imported_inactive).toMatchObject({controls:{assistant_prefill:'Sure:',continue_prefill:true}})
  expect(revision.modules.find(module=>module.name==='Dice')?.template).toBe('Roll {{random::a::b}}')
  expect(JSON.stringify(revision)).not.toMatch(/private\.example|proxy_password/)
})

test('global rules run first, and a rule for both display and prompt still displays',async()=>{
  const {repo,manager}=engine()
  const rules=sillyTavernGlobalRules(JSON.stringify({extension_settings:{regex:[
    rule('show',{findRegex:'/snow/g',replaceString:'ice'}),{scriptName:'No ID',findRegex:'cloud',replaceString:'',placement:[1],markdownOnly:true}]}}))
  expect(manager.importSillyTavern({name:'Harbor',text,rules}).rules).toBe(6)
  const revision=Object.values(repo.readPresets().presetRevisions)[0]!
  const {definitions,diagnostics}=savedProjection(revision)
  expect(diagnostics).toEqual([{index:3,code:'dual-scope'}])
  expect(definitions.map(item=>[item.identity[1],item.enabledIntent])).toEqual([
    ['show-2',true],['rule',true],['show',true],['both',true],['prompt',true],['off',false]])
  // Which text a rule changes is kept as the file has it.
  expect(definitions.map(item=>[item.source.markdownOnly,item.source.promptOnly])).toEqual([
    [true,false],[true,false],[true,false],[true,true],[false,true],[false,false]])
  const shown=await runDisplay({profile:'synthetic-display-v2',definitions,input:'snow and rain',placement:2,depth:0,operation:'display'},nodeRegexSandbox)
  expect(shown).toMatchObject({status:'ok',text:'ice and snow'})
})

test('importing again adds nothing; changed content and deleted presets import as new',()=>{
  const {repo,manager}=engine()
  manager.importSillyTavern({name:'Harbor',text,rules:[]})
  const [item]=manager.list(),editor=manager.read({preset:item!.id,revision:item!.revision})
  manager.save({base:editor.base,draft:{...editor.draft,name:'My harbor'}})
  expect(manager.importSillyTavern({name:'Harbor',text,rules:[]}).repeated).toBe(true)
  expect(manager.list()).toHaveLength(1)
  expect(manager.importSillyTavern({name:'My harbor',text,rules:[rule('new')]})).toMatchObject({repeated:false,sameName:true})
  expect(Object.keys(repo.readPresets().presets)).toHaveLength(2)
})

test('older presets without a prompt list or order still import; other files are refused',()=>{
  const {repo,manager}=engine()
  expect(manager.importSillyTavern({name:'Old',text:JSON.stringify({temperature:1,main_prompt:'Write.',jailbreak_prompt:'End.'}),rules:[]}).modules).toBe(10)
  const revision=Object.values(repo.readPresets().presetRevisions)[0]!
  expect(compile(revision,'normal').messages.map(message=>message.content)).toEqual(['Write.','A ferry pilot.','Hello.','End.'])
  for(const [value,code] of [['{"temperature":1}','preset-source-shape'],['[]','preset-source-shape'],['{','card-json'],
    ['{"prompts":[],"prompts":[]}','card-json-duplicate']] as const)
    expect(()=>manager.importSillyTavern({name:'Bad',text:value,rules:[]})).toThrow(code)
  // The same file through the manual preview reports the same parts.
  expect(manager.stage('owner',new TextEncoder().encode(text))).toMatchObject({format:'SillyTavern 1.19.1',off:{modules:[{name:'Vectors'},{name:'Dice'}]}})
  expect(classifySillyTavernPath('default-user/OpenAI Settings/Harbor.json')).toEqual({kind:'preset',name:'Harbor'})
  expect(classifySillyTavernPath('default-user/TextGen Settings/Harbor.json')).toEqual({kind:'ignored'})
})
