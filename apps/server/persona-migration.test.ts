import {expect,test} from 'vitest'
import {randomUUID} from 'node:crypto'
import {resolvePersona} from '@tavern/core'
import {MemoryRepository} from '@tavern/database'
import {PersonaService} from './src/personas.ts'
import {Narrative} from './src/index.ts'
import {plan} from './src/planner.ts'
import {ChronicleService} from './src/chronicles.ts'
import {literalPreset} from '../../test/fixtures/compilation.ts'

const data={description:'Keeper of the keys',position:4,role:1,depth:1,title:'Local title',lorebook:'Forest',
  connections:[{type:'character',id:'Fox.png'}],extra:{color:'blue'}}
const input={key:'fern.png',name:'Fern',descriptor:JSON.stringify(data),defaultPersona:true,avatar:'a'.repeat(64)}
function setup(){
  const repo=new MemoryRepository(),app=new Narrative(repo,()=>12)
  const service=new PersonaService(repo,id=>id===input.avatar)
  return {repo,service,app,chronicles:new ChronicleService(app,()=>false,()=>false)}
}
test('preserves source, skips identical imports after local edits and separates conflicting identities',()=>{
  const {service,repo}=setup()
  const result=service.importSillyTavern(input)
  expect(result.warnings).toEqual(expect.arrayContaining(['metadata','lorebook']))
  const revision=repo.readPersonas().personaRevisions[result.revision!]!
  expect(revision.imported?.descriptor).toEqual(data)
  expect(revision.fields.avatar).toBe(input.avatar)
  const edited=service.save({id:revision.persona,expectedRevision:revision.id,fields:{...revision.fields,name:'Local'},tags:[]})
  expect(service.importSillyTavern({...input,descriptor:JSON.stringify(Object.fromEntries(Object.entries(data).reverse()))}))
    .toMatchObject({repeated:true,revision:edited.revision.id})
  expect(service.importSillyTavern({...input,descriptor:'{}'})).toMatchObject({collision:true,warnings:['default-kept']})
  expect(service.list()).toMatchObject({defaultId:revision.persona,personas:[{name:'Local'},{name:'Fern'}]})
  service.act({id:revision.persona,action:'archive'})
  expect(service.importSillyTavern(input)).toMatchObject({repeated:true,revision:null})
  expect(service.list().defaultId).toBeNull()
})
test('uses only unambiguous character links and respects explicit choices and campaign defaults',()=>{
  const {repo,service}=setup()
  const character=randomUUID()
  const global=service.importSillyTavern(input)
  const linked=service.importSillyTavern({...input,key:'other.png',defaultPersona:false,characters:[character]})
  const state=repo.readPersonas()
  expect(resolvePersona(state,{character}).revision).toBe(linked.revision)
  expect(resolvePersona(state,{character,campaignDefault:service.list().defaultId}).revision).toBe(global.revision)
  expect(resolvePersona(state,{character,sessionOverride:service.list().defaultId}).revision).toBe(global.revision)
  service.importSillyTavern({...input,key:'third.png',defaultPersona:false,characters:[character]})
  expect(resolvePersona(repo.readPersonas(),{character}).revision).toBe(global.revision)
})

test('rejects malformed, excessive and unsafe data without partial writes',()=>{
  const {service}=setup()
  for(const patch of [{avatar:'b'.repeat(64)},{name:' '},{key:'../a'},{descriptor:'[]'},{descriptor:'{"__proto__":1}'},
    {descriptor:JSON.stringify({description:'d'.repeat(6001)})},{descriptor:'['.repeat(50)+']'.repeat(50)}])
    expect(()=>service.importSillyTavern({...input,...patch})).toThrow()
  expect(service.list().personas).toHaveLength(0)
  expect(service.importSillyTavern({...input,descriptor:'{"position":2,"script":"bad"}'}).warnings).toEqual(['filtered','position'])
})
test.each([0,1,4,9])('projects position %i into pinned sessions without leaking metadata',position=>{
  const {service,app}=setup()
  service.importSillyTavern({...input,descriptor:JSON.stringify({...data,position})})
  const id=app.createSession('owner',{key:'new',title:'Walk'})
  const attempt=app.execute('owner',{key:'begin',op:'begin',mode:'normal',guard:app.view(id).guard,text:'Where?'})
  const context=app.context('owner',attempt)
  const preset=literalPreset()
  const binding={preset:preset.preset,revision:preset.id,order:'main',strategy:'native'} as const
  for(const mode of ['normal','alternative','continue','impersonate'] as const){
    const messages=plan({...context,mode}).messages
    expect(JSON.stringify(messages)).toContain('Fern')
    expect(JSON.stringify(messages)).not.toMatch(/Forest|Local title|Fox.png/)
    expect(messages.filter(m=>m.content.includes(data.description))).toHaveLength(position===9?0:1)
    if(position===4){
      expect(messages).toContainEqual({role:'user',content:data.description})
      const bound=plan({...context,mode,prefix:mode==='continue'?'The path':'',preset,configuration:{...context.configuration!,preset:binding}})
      expect(bound.messages.filter(m=>m.content===data.description),mode+JSON.stringify(bound.diagnostics)).toEqual([{role:'user',content:data.description}])
    }
  }
})
test('links an initially unbound imported session once and never replaces a pinned revision or history',()=>{
  const {service,app,chronicles}=setup()
  const request={key:'chat',title:'Walk',characterRevision:null,text:'{"chat_metadata":{"persona":"fern.png"}}\n{"mes":"Hi"}'}
  const {branch}=chronicles.importSillyTavern('owner',request)
  const initial=app.view(branch)
  const a=service.importSillyTavern(input),b=service.importSillyTavern({...input,name:'Other'})
  for(const personaRevision of [a.revision,b.revision]){
    chronicles.importSillyTavern('owner',{...request,personaRevision})
    expect(app.view(branch).persona?.revision.id).toBe(a.revision)
    expect(app.view(branch).history).toEqual(initial.history)
  }
})
