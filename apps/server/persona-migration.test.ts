import {expect,test} from 'vitest'
import {randomUUID} from 'node:crypto'
import {CharacterLibraryService} from './src/characters.ts'
import {groupLink,groupLinks,PersonaLinks,profileSettings,readPersonas} from '../web/src/PersonaImport.tsx'
import {resolvePersona} from '@tavern/core'
import {MemoryRepository} from '@tavern/database'
import {PersonaService} from './src/personas.ts'
import {Narrative} from './src/index.ts'
import {plan} from './src/planner.ts'
import {ChronicleService} from './src/chronicles.ts'
import {chatView} from './src/chat-view.ts'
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
  const {repo,service,app,chronicles}=setup()
  const character=new CharacterLibraryService(repo,()=>true).save({fields:{
    name:'Fox',kind:'character',description:'',personality:'',scenario:'',firstMessage:'',alternateGreetings:[],
    exampleDialogue:'',systemPrompt:'',postHistoryInstructions:'',creatorNotes:'',privateNotes:'',creator:'',characterVersion:'',
    lorebook:null,extensions:{},avatar:null,cover:null},tags:[],collections:[]}).character.id
  const global=service.importSillyTavern(input)
  const missing=randomUUID()
  const pending=service.importSillyTavern({...input,key:'other.png',defaultPersona:false,characters:[missing]})
  expect(pending.warnings).toContain('missing-character')
  const prior=repo.readPersonas().personaRevisions[pending.revision!]!
  expect(prior.imported?.descriptor).toEqual(data)
  expect(repo.readPersonas().personas[prior.persona]!.connectedCharacters).toEqual([])
  const linked=service.importSillyTavern({...input,key:'other.png',defaultPersona:false,characters:[character]})
  expect(linked.revision).toBe(pending.revision)
  const state=repo.readPersonas()
  expect(resolvePersona(state,{character}).revision).toBe(linked.revision)
  const request={title:'Camp',characterRevision:repo.readLibrary().characters[character]!.revision,text:'{"mes":"Hi"}'}
  const first=chronicles.importSillyTavern('owner',{...request,key:'connected'})
  expect(app.view(first.branch).persona?.revision.id).toBe(linked.revision)
  repo.write(s=>{s.campaigns.unfiled!.defaultPersonaRevision=global.revision})
  const campaign=chronicles.importSillyTavern('owner',{...request,key:'campaign'})
  expect(app.view(campaign.branch).persona).toMatchObject({source:'campaign',revision:{id:global.revision}})
  chronicles.update({id:first.branch,expectedConfiguration:first.branch,title:'Camp',campaign:'unfiled',
    provider:null,characterRevision:request.characterRevision,personaRevision:null})
  expect(chronicles.importSillyTavern('owner',{...request,key:'connected',personaRevision:linked.revision}).warnings).toContain('persona-kept')
  expect(app.view(first.branch).persona).toBeNull()
  expect(resolvePersona(state,{character,campaignDefault:service.list().defaultId}).revision).toBe(global.revision)
  expect(resolvePersona(state,{character,sessionOverride:service.list().defaultId}).revision).toBe(global.revision)
  service.importSillyTavern({...input,key:'third.png',defaultPersona:false,characters:[character]})
  expect(resolvePersona(repo.readPersonas(),{character}).revision).toBe(global.revision)
})

test('rejects malformed, excessive and unsafe data without partial writes',()=>{
  const {service}=setup()
  for(const patch of [{avatar:'b'.repeat(64)},{name:' '},{key:'../a'},{descriptor:'[]'},{descriptor:'{"__proto__":1}'},
    {descriptor:JSON.stringify({description:'d'.repeat(32_769)})},{descriptor:'['.repeat(50)+']'.repeat(50)}])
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
  for(const mode of ['normal','alternative','regenerate','continue','impersonate'] as const){
    const prefix=mode==='continue'?'The path':''
    const messages=plan({...context,mode,prefix}).messages
    expect(JSON.stringify(messages)).toContain('Fern')
    expect(JSON.stringify(messages)).not.toMatch(/Forest|Local title|Fox.png/)
    expect(messages.filter(m=>m.content.includes(data.description))).toHaveLength(position===9?0:1)
    const bound=plan({...context,mode,prefix,preset,configuration:{...context.configuration!,preset:binding}})
    expect(bound.messages.length).toBeGreaterThan(0)
    expect(bound.messages.filter(m=>m.content.includes(data.description))).toHaveLength(position===9?0:1)
    if(position===4||position===9)expect(bound.messages.some(m=>m.content.split('\n').includes('Fern'))).toBe(false)
    if(position===4){
      expect(messages).toContainEqual({role:'user',content:data.description})
      expect(bound.messages.filter(m=>m.content===data.description),mode+JSON.stringify(bound.diagnostics)).toEqual([{role:'user',content:data.description}])
    }
  }
})
test('fills a late avatar once, keeps local edits, old pins and intentional avatar removal',()=>{
  const {service,repo,app}=setup()
  const original=service.importSillyTavern({...input,avatar:null})
  const branch=app.createSession('owner',{key:'before',title:'Earlier'})
  const first=repo.readPersonas().personaRevisions[original.revision!]!
  service.save({id:first.persona,expectedRevision:first.id,fields:{...first.fields,name:'Local',privateNotes:'Notes'},tags:['Tag']})
  const added=service.importSillyTavern(input)
  expect(added.warnings).toContain('avatar-added')
  expect(service.importSillyTavern(input).revision).toBe(added.revision)
  expect(service.importSillyTavern({...input,avatar:null}).revision).toBe(added.revision)
  expect(service.list().personas).toHaveLength(1)
  const editor=service.editor(first.persona)
  expect(editor.history).toHaveLength(3)
  expect(editor.persona.tags).toEqual(['Tag'])
  expect(editor.revision).toMatchObject({fields:{name:'Local',privateNotes:'Notes',avatar:input.avatar},placement:first.placement})
  expect(app.view(branch).persona?.revision).toEqual(first)
  const removed=service.save({id:first.persona,expectedRevision:added.revision,fields:{...editor.revision.fields,avatar:null},tags:[]})
  expect(service.importSillyTavern(input)).toMatchObject({revision:removed.revision.id,warnings:expect.arrayContaining(['avatar-kept'])})
  expect(service.importSillyTavern({...input,key:'different.png'}).revision).not.toBe(first.id)
  expect(service.list().personas).toHaveLength(2)
})

test('recognizes legacy fingerprints and reports earlier duplicates without merging histories',()=>{
  const {repo,service}=setup()
  const first=service.importSillyTavern({...input,avatar:null}).revision!
  const id=randomUUID(),persona=randomUUID()
  repo.writePersonas(state=>{
    const row=state.personaRevisions[first]!
    state.personas[persona]={...state.personas[row.persona]!,id:persona,revision:id}
    state.personaRevisions[id]={...row,id,persona,fields:{...row.fields,avatar:input.avatar},
      imported:{...row.imported!,fingerprint:'old-image-dependent-fingerprint'}}
  })
  const snapshot=repo.readPersonas()
  expect(service.importSillyTavern(input)).toMatchObject({revision:id,warnings:expect.arrayContaining(['legacy-duplicates'])})
  expect(service.importSillyTavern({...input,avatar:null}).revision).toBe(first)
  expect(repo.readPersonas()).toEqual(snapshot)
})

test('preserves surrounding text while filtering credentials and rejecting excess length',()=>{
  const {service,repo}=setup()
  const description='Ranger. Guild site https://ann:pw@guild.example lists rank. Bearer abcdefghijk End.'
  const result=service.importSillyTavern({...input,descriptor:JSON.stringify({description,extra:{token:'private'}})})
  const revision=repo.readPersonas().personaRevisions[result.revision!]!
  expect(revision.fields.description).toMatch(/^Ranger.*\[redacted\].*lists rank.*\[redacted\] End\.$/)
  expect(JSON.stringify(revision)).not.toMatch(/ann:pw|abcdefghijk|private"/)
  expect(result.warnings).toContain('filtered')
  const long='x'.repeat(6000)
  const ok=service.importSillyTavern({...input,name:'N'.repeat(100),descriptor:JSON.stringify({description:long})})
  expect(repo.readPersonas().personaRevisions[ok.revision!]!.fields.description).toBe(long)
  expect(()=>service.importSillyTavern({...input,name:'N'.repeat(101)})).toThrow()
})

test('distinguishes locks, ambiguous and failed links, defaults, opt-out and missing selection',async()=>{
  const {service,app,chronicles}=setup()
  const global=service.importSillyTavern(input).revision!
  const links=new PersonaLinks()
  const entries=await readPersonas(new File([JSON.stringify({personas:{'a.png':'A','b.png':'B'},
    persona_descriptions:{'a.png':data,'b.png':data},default_persona:'a.png'})],'personas_20261218.json'))
  const text=(persona?:string)=>JSON.stringify({chat_metadata:{persona}})+'\n{"mes":"Hi"}'
  const request={title:'Walk',characterRevision:null,text:text()}
  expect(links.resolve(request.text,'Fox')).toEqual({warnings:[]})
  links.add(entries[1]!,null,['Wolf.png'])
  expect(links.resolve(text(),'Wolf')).toEqual({warnings:['unavailable']})
  links.add(entries[0]!,global,['Fox.png'])
  expect(links.resolve(text('gone.png'),'Fox')).toEqual({personaRevision:global,warnings:['missing-lock']})
  expect(links.resolve(text(),'Other')).toEqual({personaRevision:global,warnings:[]})
  links.add(entries[1]!,'another',['Fox.png'])
  expect(links.resolve(text('b.png'),'Fox')).toEqual({personaRevision:'another',warnings:[]})
  const {warnings,...selection}=links.resolve(text(),'Fox')
  expect(warnings).toContain('ambiguous')
  expect(selection).toEqual({})
  const auto=chronicles.importSillyTavern('owner',{...request,key:'auto',...selection})
  expect(app.view(auto.branch).persona?.revision.id).toBe(global)
  const none=chronicles.importSillyTavern('owner',{...request,key:'none',personaRevision:null})
  expect(chronicles.importSillyTavern('owner',{...request,key:'none',personaRevision:global}).warnings).toContain('persona-kept')
  expect(app.view(none.branch).persona).toBeNull()
})

test('ignores unrelated settings and keeps explicit persona macros separate from the automatic marker',()=>{
  expect(profileSettings('data/me/extensions/foo/settings.json',new Set())).toBe(false)
  expect(profileSettings('data/me/cache/settings.json',new Set())).toBe(false)
  expect(profileSettings('data/me/settings.json',new Set())).toBe(true)
  const {service,app}=setup()
  service.importSillyTavern({...input,descriptor:JSON.stringify({...data,position:9})})
  const id=app.createSession('owner',{key:'new',title:'Walk'})
  const attempt=app.execute('owner',{key:'begin',op:'begin',mode:'normal',guard:app.view(id).guard,text:'Where?'})
  const context=app.context('owner',attempt),preset=literalPreset('Explicit {{persona}}')
  const binding={preset:preset.preset,revision:preset.id,order:'main',strategy:'native'} as const
  const result=plan({...context,preset,configuration:{...context.configuration!,preset:binding}})
  expect(result.messages.filter(m=>m.content.includes(data.description))).toEqual([{role:'system',content:'Explicit '+data.description}])
  const depth=service.importSillyTavern({...input,descriptor:JSON.stringify({...data,position:4,depth:99,role:0})})
  const revision=app.repo.readPersonas!().personaRevisions[depth.revision!]!
  const placed=plan({...context,persona:{revision,source:'session'},preset:literalPreset(),
    configuration:{...context.configuration!,preset:binding}})
  const sameDepth=placed.messages.map(m=>m.content)
  expect(sameDepth.indexOf('The tide table is posted.')).toBeGreaterThanOrEqual(0)
  expect(sameDepth.indexOf(data.description)).toBe(sameDepth.indexOf('The tide table is posted.')+1)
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


test('long persona import preserves exact Unicode, line endings and older revisions; wire budgets still apply',()=>{
  const {service,repo,app}=setup()
  const text='VFI persona 🌙\r\n'+'Cartógrafa do cais.\r\n'.repeat(550)
  expect(text.length).toBeGreaterThan(10_121)
  const source={...input,descriptor:JSON.stringify({description:text}),avatar:null}
  const first=service.importSillyTavern(source)
  const revision=repo.readPersonas().personaRevisions[first.revision!]!
  expect(revision.fields.description).toBe(text)
  const branch=app.createSession('owner',{key:'long-vfi',title:'Long VFI',presetFree:true})
  const attempt=app.execute('owner',{op:'begin',key:'long-begin',mode:'normal',guard:app.view(branch).guard,text:'Look around.'})
  const context=app.context('owner',attempt)
  const native=plan(context,80_000,128)
  expect(native.messages.filter(x=>x.content.includes(text))).toHaveLength(1)
  expect(plan(context,512,128)).toMatchObject({dispatchEligible:false,messages:[],
    diagnostics:[{code:'context-overflow',severity:'blocked'}]})
  const preset=literalPreset(),binding={preset:preset.preset,revision:preset.id,order:'main',strategy:'native'} as const
  const bound=plan({...context,preset,configuration:{...context.configuration!,preset:binding}},80_000,128)
  expect(bound.messages.filter(x=>x.content.includes(text))).toHaveLength(1)
  const atLimit='x'.repeat(32_768)
  const latest=service.save({id:revision.persona,expectedRevision:revision.id,fields:{...revision.fields,description:atLimit},tags:[]})
  expect(latest.revision.fields.description).toBe(atLimit)
  expect(service.importSillyTavern(source).revision).toBe(latest.revision.id)
  expect(repo.readPersonas().personaRevisions[revision.id]?.fields.description).toBe(text)
  expect(()=>service.importSillyTavern({...source,key:'oversize.txt',descriptor:JSON.stringify({description:atLimit+'x'})}))
    .toThrow('persona-description-limit')
  const long={...context,persona:{revision:latest.revision,source:'session' as const}}
  expect(()=>plan(long,80_000,128)).toThrow('message-limit')
  const oversized=plan({...long,preset,configuration:{...context.configuration!,preset:binding}},80_000,128)
  expect(oversized.diagnostics).toContainEqual({code:'message-limit',severity:'blocked'})
})

test('a second name tells personas apart, comes from SillyTavern and stays out of prompts and revisions',()=>{
  const {service,repo,app,chronicles}=setup()
  const {revision}=service.importSillyTavern(input),id=repo.readPersonas().personaRevisions[revision!]!.persona
  const card=(key=id)=>service.list().personas.find(item=>item.id===key)!
  const save=(label?:string)=>{
    const {persona,revision}=service.editor(id)
    return service.save({id,expectedRevision:persona.revision,fields:revision.fields,tags:[],...(label===undefined?{}:{label})})
  }
  expect(card().label).toBe('Local title')
  save()
  expect(card().label).toBe('Local title')
  expect(save('  Vampire version ').revision.number).toBe(1)
  expect(card()).toMatchObject({name:'Fern',label:'Vampire version',number:1})
  expect(chronicles.list().personas).toMatchObject([{name:'Fern',label:'Vampire version'}])
  const copy=service.act({id,action:'duplicate'}).id
  expect(card(copy).label).toBe('Vampire version')
  // Clearing an imported title is a choice, so importing the same file again does not bring it back.
  save('')
  service.importSillyTavern(input)
  expect(card().label).toBeUndefined()
  expect(()=>save('x'.repeat(101))).toThrow()

  save('Vampire version')
  const branch=app.createSession('owner',{key:'fern',title:'Fern'}),view=app.view(branch)
  expect(view.persona?.revision.persona).toBe(id)
  expect(chatView(app,repo,branch,'owner').persona).toMatchObject({name:'Fern',label:'Vampire version'})
  const attempt=app.execute('owner',{key:'say',op:'begin',mode:'normal',guard:view.guard,text:'Hello.'})
  const prompt=plan({...app.context('owner',attempt),mode:'normal',prefix:''}).messages
  expect(JSON.stringify(prompt)).toContain('Keeper of the keys')
  expect(JSON.stringify(prompt)).not.toContain('Vampire')
})

test('a persona linked to a group plays in its chats, and one linked to a member does not',()=>{
  const links=new PersonaLinks(),entry=(key:string)=>({key,defaultPersona:false}) as Parameters<PersonaLinks['add']>[0],text='{"chat_metadata":{}}\n{"mes":"Hi"}'
  links.add(entry('a.png'),'member',['Fox.png'])
  expect(links.resolve(text,'',groupLink('100'))).toEqual({warnings:[]})
  links.add(entry('b.png'),'group',groupLinks({connections:[{type:'group',id:'100'},{type:'character',id:'Fox.png'},{type:'group'}]}))
  expect(links.resolve(text,'',groupLink('100'))).toEqual({personaRevision:'group',warnings:[]})
  expect(links.resolve(text,'Fox')).toEqual({personaRevision:'member',warnings:[]})
})
