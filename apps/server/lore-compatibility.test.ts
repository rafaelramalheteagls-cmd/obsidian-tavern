import {expect,test} from 'vitest'
import {randomUUID} from 'node:crypto'
import {MemoryRepository} from '@tavern/database'
import {type Message} from '@tavern/core'
import {embeddedLore,LorebookStudio} from './src/lorebooks.ts'
import {Narrative} from './src/index.ts'
import {prepareGeneration,requireDispatchable} from './src/prepare-generation.ts'
import {generate} from './src/generation.ts'
import {gatewaySettings} from './src/bound-planner.ts'
import {captureGateway} from '../../test/fixtures/compilation.ts'

// Synthetic shape of a standalone SillyTavern 1.19.1 file: every template field at its default.
const template={keysecondary:[],comment:'',constant:false,vectorized:false,selective:true,selectiveLogic:0,addMemo:true,
  order:100,position:0,disable:false,ignoreBudget:false,excludeRecursion:false,preventRecursion:false,
  matchPersonaDescription:false,matchCharacterDescription:false,matchCharacterPersonality:false,matchCharacterDepthPrompt:false,
  matchScenario:false,matchCreatorNotes:false,delayUntilRecursion:0,probability:100,useProbability:true,depth:4,outletName:'',
  group:'',groupOverride:false,groupWeight:100,scanDepth:null,caseSensitive:null,matchWholeWords:null,useGroupScoring:null,
  automationId:'',role:null,sticky:null,cooldown:null,delay:null,triggers:[],
  characterFilter:{isExclude:false,names:[],tags:[]}}
const words=['harbor','lantern','ferry','tide','gull']
const book=(patch:(index:number)=>object=()=>({}))=>({name:'Synthetic Coast',entries:Object.fromEntries(words.map((word,uid)=>
  [uid,{...template,uid,key:[word],comment:'Entry '+word,displayIndex:uid,order:100-uid,
    content:('The '+word+' is a synthetic fixture. ').repeat(30),...patch(uid)}]))})
const dialect='sillytavern-1.19.1'
const owner='tester'

function imported(raw:object=book()){
  const repo=new MemoryRepository(),studio=new LorebookStudio(repo)
  const preview=studio.stage(owner,{dialect,text:JSON.stringify(raw)})
  const editor=studio.confirm(owner,{ticket:preview.ticket,accept:true})
  const pins=[{book:editor.summary.id,revision:editor.revision}]
  const simulate=(budget:number,text=words.join(' '))=>studio.simulate({mode:'synthetic',budget,pins,text})
  return {repo,studio,preview,editor,pins,simulate}
}

test('reported five-entry default shape matches keywords instead of failing as unknown metadata',()=>{
  const {preview,simulate}=imported()
  // Twenty inert defaults (four per entry) plus one retained display/filter bag per entry; nothing unsupported.
  expect(preview.diagnostics.filter(item=>item.reason==='inert-default')).toHaveLength(20)
  expect(preview.diagnostics.filter(item=>item.reason!=='inert-default')).toEqual(words.map((_,index)=>
    ({path:'/entries/'+index,reason:'unmapped-fields'})))
  expect(preview.diagnostics.filter(item=>item.reason==='inert-default').map(item=>item.path.split('/').pop()).sort())
    .toEqual(words.flatMap(()=>['automationId','outletName','role','vectorized']).sort())
  const wide=simulate(4096)
  expect(wide.trace.map(item=>[item.reason,item.unsupported,item.blocking])).toEqual(words.map(()=>['included',null,[]]))
  expect(wide.included).toBe(5)
  const narrow=simulate(512)
  expect(narrow.used).toBeLessThanOrEqual(512)
  expect(narrow.included).toBeGreaterThan(0)
  expect(narrow.trace.map(item=>item.reason)).toEqual(words.map((_,index)=>index<narrow.included?'included':'budget-excluded'))
  expect(simulate(4096,'nothing relevant').trace.every(item=>item.reason==='no-match')).toBe(true)
})

test('SillyTavern 1.20 filter lists: an empty list is no filter, others apply and unknown tag ids still block',()=>{
  const filters=[[],[{type:'character',name:'Mira',state:'oneOf'}],[{type:'persona',name:'Rowan',state:'excluded'}],
    [{type:'tag',name:'1345561466591',state:'excluded'}]]
  const {simulate}=imported(book(index=>index<filters.length?{characterFilter:filters[index]}:{}))
  expect(simulate(4096).trace.map(item=>[item.reason,item.unsupported,item.blocking])).toEqual([
    ['included',null,[]],
    ['filtered',null,[]],
    ['included',null,[]],
    ['unsupported','metadata',['unmapped/characterFilter']],
    ['included',null,[]]])
  // A card book saved by 1.20 carries the list as extensions.character_filter.
  const entry={id:1,keys:['beacon'],secondary_keys:[],content:'A river signal.',name:'Fixture',enabled:true,
    insertion_order:10,position:'before_char',extensions:{depth:4,character_filter:[]}}
  const staged=embeddedLore({entries:[entry,{...entry,id:2,keys:['mast'],
    extensions:{depth:4,character_filter:[{type:'tag',name:'sea',state:'required'}]}},
    {...entry,id:3,keys:['oar'],extensions:{depth:4,character_filter:[{type:'guild',name:'sea',state:'required'}]}}]},'card-v3')!
  expect(new LorebookStudio(new MemoryRepository()).associationStatus(staged)).toEqual({eligible:2,disabled:0,blocked:1})
})
test('genuinely unsupported semantics stay excluded and name their exact blocking fields',()=>{
  const active:object[]=[{vectorized:true},{automationId:'run-1'},{characterFilter:{isExclude:true,names:['someone'],tags:[],groups:[]}},
    {position:4,role:null},{sticky:2,outletName:'elsewhere'}]
  const {simulate,preview}=imported(book(index=>active[index]!))
  expect(preview.diagnostics).toContainEqual({path:'/entries/0/vectorized',reason:'unsupported-value'})
  expect(preview.diagnostics).toContainEqual({path:'/entries/3/role',reason:'unsupported-value'})
  expect(simulate(4096).trace.map(item=>[item.reason,item.unsupported,item.blocking])).toEqual([
    ['unsupported','metadata',['unmapped/vectorized']],
    ['unsupported','metadata',['unmapped/automationId']],
    ['unsupported','metadata',['unmapped/characterFilter']],
    ['unsupported','metadata',['unmapped/role']],
    ['unsupported','metadata',['unmapped/outletName']]])
  const neutral={sticky:0,cooldown:0,delay:0,useProbability:false,probability:5,useGroupScoring:false,
    extensions:{position:0,depth:4}}
  expect(imported(book(()=>neutral)).simulate(4096).included).toBe(5)
  // Probability, groups and timed effects are runtime rules now, not blockers.
  expect(imported(book(()=>({useProbability:true,probability:5}))).simulate(4096).trace.map(item=>[item.reason,item.blocking]))
    .toContainEqual(['probability',[]])
  expect(imported(book(()=>({group:'g',useGroupScoring:false}))).simulate(4096).trace.map(item=>item.reason).sort())
    .toEqual(['group-lost','group-lost','group-lost','group-lost','included'])
})

test('imported defaults survive edit and export round trip unchanged',()=>{
  const raw=book(),{studio,editor}=imported(raw)
  const first=JSON.parse(studio.export({book:editor.summary.id,revision:editor.revision,dialect}).text!)
  expect(first).toEqual(raw)
  const edited=studio.save({target:{book:editor.summary.id,expectedRevision:editor.revision,epoch:editor.summary.epoch},
    name:'Synthetic Coast',entries:editor.entries.map(({advanced:_,...entry},index)=>index?entry:{...entry,content:'changed'})})
  const second=JSON.parse(studio.export({book:edited.summary.id,revision:edited.revision,dialect}).text!)
  expect(second).toEqual({...raw,entries:{...raw.entries,0:{...raw.entries[0],content:'changed'}}})
  expect(edited.diagnostics.filter(item=>item.reason==='inert-default')).toHaveLength(20)
})

test('runtime prompt includes each admitted imported entry exactly once through the synthetic gateway',async()=>{
  const {repo,studio,pins}=imported(book(uid=>({content:'fixture-'+words[uid]})))
  const app=new Narrative(repo,Date.now,true),id=app.createSession(owner,{key:'coast',title:'Coast',presetFree:true})
  const target={kind:'session' as const,id}
  studio.bind({...target,pins,expectedRevision:studio.binding(target).revision})
  studio.bind({...target,pins,expectedRevision:studio.binding(target).revision,runtime:true})
  const captured:{content:readonly Message[]}[]=[],gateway=captureGateway(captured)
  const prepared=prepareGeneration(app,owner,{key:randomUUID(),guard:app.view(id).guard,mode:'normal',text:'harbor ferry gull',
    configuration:studio.binding(target).revision},gatewaySettings(gateway))
  const plan=prepared.inspection
  expect(plan.runtimeLore?.decisions.map(row=>row.final)).toEqual(['included','no-match','included','no-match','included'])
  requireDispatchable(plan,plan.digest)
  const attempt=app.execute(owner,prepared.command)
  await generate(app,gateway,owner,attempt,new AbortController().signal,async()=>{},false,undefined,plan)
  expect(captured).toHaveLength(1)
  const text=captured[0]!.content.map(row=>row.content).join('\n')
  for(const [index,word] of words.entries())
    expect(text.split('fixture-'+word).length-1).toBe(index%2?0:1)
})


test('legacy embedded defaults round-trip without activating unsupported rules or changing the book cap',()=>{
  const repo=new MemoryRepository(),studio=new LorebookStudio(repo)
  const entry={id:1,keys:['beacon'],secondary_keys:[],content:'A river signal.',name:'Fixture',enabled:true,
    insertion_order:10,priority:99,position:'before_char',case_sensitive:false,selective:true,probability:100,selectiveLogic:0,
    extensions:{depth:4,weight:10,displayIndex:1,useProbability:true,characterFilter:null,excludeRecursion:true,linked:true,embedded:false}}
  const entries=[entry,{...entry,id:2,keys:['mast'],enabled:false},
    {...entry,id:3,keys:['plank'],probability:23},
    {...entry,id:4,keys:['reef'],extensions:{...entry.extensions,group:'ships'}},
    {...entry,id:5,keys:['stern'],extensions:{...entry.extensions,automation_id:'fixture-only'}}]
  const book={entries,scan_depth:50,token_budget:500}
  const staged=embeddedLore(book,'card-v3')!
  expect(studio.associationStatus(staged)).toEqual({eligible:1,disabled:1,blocked:3})
  expect(staged.source.diagnostics).toContainEqual({path:'/entries/0/priority',reason:'inert-default'})
  const {pins}=repo.writeLorebooks(state=>studio.attach(state,staged,[]))
  const plan=studio.simulate({mode:'synthetic',pins,budget:4096,text:'beacon mast plank reef stern'})
  expect(plan.trace.map(x=>x.reason).sort()).toEqual(['disabled','included','unsupported','unsupported','unsupported'])
  expect(plan.trace.find(x=>x.reason==='included')?.order).toBe(10)
  const output=studio.export({book:pins[0]!.book,revision:pins[0]!.revision,dialect:'card-v3'})
  expect(JSON.parse(output.text!).entries[0]).toMatchObject(entry)
})
