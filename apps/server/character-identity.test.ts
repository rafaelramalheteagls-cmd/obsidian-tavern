import {randomUUID} from 'node:crypto'
import {expect,test} from 'vitest'
import {MemoryRepository} from '@tavern/database'
import {ensureUnfiled,unfiledCampaign,type CardSource,type Mode} from '@tavern/core'
import {captureGateway,literalPreset} from '../../test/fixtures/compilation.ts'
import {Narrative} from './src/index.ts'
import {ChronicleService} from './src/chronicles.ts'
import {CharacterLibraryService} from './src/characters.ts'
import {PersonaService} from './src/personas.ts'
import {PresetLibrary} from './src/presets.ts'
import {gatewaySettings} from './src/bound-planner.ts'
import {prepareGeneration,requireDispatchable} from './src/prepare-generation.ts'
import {plan} from './src/planner.ts'
import {projectIdentity} from './src/character-identity.ts'

const personaName='Lía 🦊 {{char}}', cardName='Éon {$&} {{user}}'
const names={user:personaName,char:cardName}
const source:CardSource={format:'v2',container:'json',origin:'v2',digest:'fixture',outer:{},extra:{},warnings:[]}
const first='FIRST {{user}} / {{char}}', alternate='ALT {{ USER }} / {{ChAr}}'
const prefix='PREFIX {{char}} literally', player='PLAYER {{user}} literally'
const locked='{{setvar::x::{{user}}}} {{getvar::x}} {{persona}} {{{char}}} \\{{user}} \\{\\{char\\}\\}'

test('only flat standalone identity tokens are substituted, exactly once',()=>{
  expect(projectIdentity('{{user}} {{ChAr}} {{ \nuser\t }}',names)).toBe(personaName+' '+cardName+' '+personaName)
  expect(projectIdentity(locked+' {{time}} {text}',names)).toBe(locked+' {{time}} {text}')
  expect(projectIdentity('{{unknown::{{user}}}} then {{char}}',names)).toBe('{{unknown::{{user}}}} then '+cardName)
  expect(projectIdentity('{{unknown::{{user}}',names)).toBe('{{unknown::{{user}}')
  expect(projectIdentity('$ {{user}}{{char}}',names)).toBe('$ '+personaName+cardName)
})

function fixture(bound:boolean,opening:'original'|'first'|'alternate'|'empty'='original',
  description='CARD {{user}} / {{char}} '+locked,user:string|null=personaName,greeting?:string){
  const repo=new MemoryRepository(),app=new Narrative(repo,()=>42),owner='identity'
  repo.write(state=>{ensureUnfiled(state,0)})
  const service=new ChronicleService(app,()=>false,()=>false)
  const cards=new CharacterLibraryService(repo,()=>false),personas=new PersonaService(repo,()=>false)
  const createCard=(name:string,desc:string)=>cards.save({fields:{name,kind:'character',description:desc,
    personality:'PERSONALITY {{user}}',scenario:'SCENARIO {{char}}',firstMessage:greeting??first,alternateGreetings:[greeting??alternate],
    exampleDialogue:'EXAMPLE {{user}}',systemPrompt:'SYSTEM-CARD {{original}}{{user}}',postHistoryInstructions:'POST-CARD {{char}}',
    creatorNotes:'CREATOR-PRIVATE {{user}}',privateNotes:'PRIVATE {{user}}',creator:'',characterVersion:'',lorebook:null,
    extensions:{private:'EXTENSION-PRIVATE {{char}}'},avatar:null,cover:null},tags:[],collections:[]},source)
  const createPersona=(name:string)=>personas.save({fields:{name,description:'PERSONA-ONCE {{char}}',background:'',
    appearance:'',personality:'',privateNotes:'PERSONA-PRIVATE {{user}}',avatar:null},tags:[]})
  const card=createCard(cardName,description),who=user?createPersona(user):null
  const branch=opening==='original'?
    app.createSession(owner,{key:'session',title:'Identity',characterRevision:card.revision.id,presetFree:true},
      who?{sessionOverride:who.persona.id}:{}):
    service.create(owner,{key:'session',title:'Identity',campaign:unfiledCampaign,provider:null,
      characterRevision:card.revision.id,personaRevision:who?.revision.id??null,presetFree:true,
      opening:opening==='alternate'?{kind:opening,index:0}:{kind:opening}}).branch
  const view=()=>app.view(branch)
  if(bound){
    const lib=new PresetLibrary(repo),preset=literalPreset()
    lib.save('Fixture',preset)
    lib.bindSession(branch,view().configuration!.id,{preset:preset.preset,revision:preset.id,strategy:'native',order:'main'})
  }
  const calls:Parameters<typeof captureGateway>[0]=[],settings=gatewaySettings(captureGateway(calls,40000))
  const preview=(mode:Mode='normal',limits:Partial<typeof settings>={})=>prepareGeneration(app,owner,
    {key:randomUUID(),mode,guard:view().guard,configuration:view().configuration!.id,text:mode==='normal'?player:''},
    {...settings,...limits})
  return {repo,app,owner,service,card,createCard,createPersona,branch,view,settings,preview,calls}
}

for(const bound of [false,true]){
  for(const opening of ['original','first','alternate','empty'] as const)test.each<Mode>(['normal','continue','regenerate','alternative','impersonate'])(
    (bound?'preset':'standard')+' '+opening+' %s projects only eligible sources',mode=>{
      const h=fixture(bound,opening)
      h.app.execute(h.owner,{op:'import',key:'history',guard:h.view().guard,turns:[
        {role:'user',texts:[player],selected:0,at:1},{role:'assistant',texts:[prefix,'Alt {{user}}'],selected:0,at:2}]})
      h.service.saveMemory({session:h.branch,guard:h.view().guard,expectedConfiguration:h.view().configuration!.id,
        text:'MANUAL {{user}} {{char}}',enabled:true})
      const canonical=h.repo.read(),library=h.repo.readLibrary(),personas=h.repo.readPersonas()
      const {inspection,context}=h.preview(mode)
      expect(inspection.dispatchEligible).toBe(true)
      const {messages}=inspection
      const projected=(value:string,role:string)=>messages.filter(m=>m.role===role&&m.content.includes(value))
      expect(projected('CARD '+personaName+' / '+cardName+' '+locked,'system')).toHaveLength(1)
      expect(projected('SCENARIO '+cardName,'system')).toHaveLength(1)
      expect(projected('PERSONALITY '+personaName,'system')).toHaveLength(1)
      expect(projected('EXAMPLE '+personaName,'system')).toHaveLength(1)
      // This preset has neither of the two prompts that card instructions replace.
      expect(projected('SYSTEM-CARD '+personaName,'system')).toHaveLength(Number(!bound))
      expect(projected('POST-CARD '+cardName,'system')).toHaveLength(Number(!bound))
      expect(projected('PERSONA-ONCE {{char}}','system')).toHaveLength(1)
      // The greeting is part of the story, so a drafted user turn reads it too.
      expect(projected(opening==='alternate'?'ALT '+personaName+' / '+cardName:'FIRST '+personaName+' / '+cardName,'assistant'))
        .toHaveLength(Number(opening!=='empty'))
      expect(messages.every(m=>!m.content.includes('-PRIVATE')&&!m.content.includes('PRIVATE {{user}}'))).toBe(true)
      if(mode==='continue'){
        expect(context.prefix).toBe(prefix)
        expect(projected(prefix,'assistant')).toHaveLength(1)
      }
      if(mode==='normal'||mode==='impersonate')expect(projected('MANUAL {{user}} {{char}}','system')).toHaveLength(1)
      if(mode!=='impersonate')expect(projected(player,'user').length).toBeGreaterThan(0)
      expect(h.repo.read()).toEqual(canonical)
      expect(h.repo.readLibrary()).toEqual(library)
      expect(h.repo.readPersonas()).toEqual(personas)
      expect(h.calls).toEqual([])
    })

  test((bound?'preset':'standard')+' uses historical pins and does not recreate a removed persona',()=>{
    const h=fixture(bound,'original')
    const preview=h.preview()
    const old=h.app.execute(h.owner,preview.command)
    const historical=h.app.context(h.owner,old)
    h.app.cancel(h.owner,old)
    const card=h.createCard('New NPC','NEW {{user}} / {{char}}'),persona=h.createPersona('New Player')
    const update={id:h.branch,title:'Identity',campaign:unfiledCampaign,provider:null,characterRevision:card.revision.id}
    h.service.update({...update,expectedConfiguration:h.view().configuration!.id,personaRevision:persona.revision.id})
    expect(h.preview().inspection.messages.map(m=>m.content).join('\n')).toContain('NEW New Player / New NPC')
    expect(h.preview().inspection.messages).toContainEqual({role:'assistant',content:'FIRST New Player / New NPC'})
    h.service.update({...update,expectedConfiguration:h.view().configuration!.id,personaRevision:null})
    const current=h.preview()
    expect(current.context.persona).toBeNull()
    expect(current.inspection.messages.map(m=>m.content).join('\n')).toContain('NEW User / New NPC')
    expect(current.inspection.messages.map(m=>m.content).join('\n')).not.toContain('PERSONA-ONCE')
    const settings=h.settings
    const compile=(c:typeof historical)=>plan(c,settings.contextLimit,settings.output,settings.estimator,settings)
    expect(compile(historical).messages).toEqual(preview.inspection.messages)
    expect(compile({...historical,persona:undefined}).messages.map(m=>m.content).join('\n')).toContain('CARD Rowan / '+cardName)
  })

  test((bound?'preset':'standard')+' counts the projected text and retains the message limit',()=>{
    const user='Z'.repeat(100)
    const sample=fixture(bound,'empty','A {{user}}',user)
    const plain=fixture(bound,'empty','A '+user,user)
    const expanded=sample.preview().inspection
    expect(expanded.budget.input).toBe(plain.preview().inspection.budget.input)
    const raw=fixture(bound,'empty','A {{unknown}}',user).preview().inspection
    expect(expanded.budget.input).toBeGreaterThan(raw.budget.input)
    const limited={inputCeiling:raw.budget.input,contextLimit:40000}
    const blocked=sample.preview('normal',limited).inspection
    expect(()=>requireDispatchable(blocked)).toThrow('compilation-blocked')
    expect(sample.calls).toEqual([])
    // Include the name and separator prepended by the preset marker.
    const adjustment=bound?cardName.length+2:0
    const edge=(n:number)=>fixture(bound,'empty','x'.repeat(n-adjustment-user.length)+'{{user}}',user)
    expect(edge(32000).preview().inspection.messages.some(m=>m.content.length===32000)).toBe(true)
    const tooLarge=edge(32001).preview().inspection
    expect(tooLarge.dispatchEligible).toBe(false)
    expect(tooLarge.diagnostics.map(d=>d.code)).toContain(bound?'message-length-limit':'message-limit')
  })

  for(const opening of ['original','alternate'] as const)
    test.each([8192,8193,32000,32001])((bound?'preset':'standard')+' '+opening+' projected greeting of %i units',units=>{
      const user='Z'.repeat(100),greeting='x'.repeat(units-user.length)+'{{user}}'
      const h=fixture(bound,opening,'Card',user,greeting)
      const before=h.repo.read()
      const out=h.preview().inspection
      expect(out.dispatchEligible).toBe(units<=32000)
      if(units<=32000)expect(out.messages).toContainEqual({role:'assistant',content:'x'.repeat(units-user.length)+user})
      else{
        expect(out.messages).toEqual([])
        expect(out.diagnostics.map(d=>d.code)).toContain(bound?'message-length-limit':'message-limit')
        expect(h.preview('impersonate').inspection.dispatchEligible).toBe(false)
      }
      expect(h.repo.read()).toEqual(before)
      expect(h.calls).toEqual([])
    })
}

test('uses the expanded size, not the raw size, and rejects large expansion without a truncated result',()=>{
  expect(projectIdentity('{{user}}'.repeat(4100),{user:'Z',char:'C'})).toBe('Z'.repeat(4100))
  expect(projectIdentity('{{user}}'.repeat(16384),{user:'Z'.repeat(100),char:'C'})).toBeNull()
})

test('a turn drafted right after the greeting reads the greeting, and ends with the instruction',()=>{
  const h=fixture(true,'first'),{inspection}=h.preview('impersonate'),{messages}=inspection
  expect(inspection.dispatchEligible).toBe(true)
  const at=messages.findIndex(m=>m.role==='assistant'&&m.content.includes('FIRST '+personaName+' / '+cardName))
  expect(at).toBeGreaterThanOrEqual(0)
  expect(messages.filter(m=>m.content.includes('FIRST '))).toHaveLength(1)
  expect(messages.slice(at+1).some(m=>m.content.includes('Draft only the next message'))).toBe(true)
})

test.each([true,false])('only a draft carries the rule that the persona does not know what the card says (preset %s)',bound=>{
  const h=fixture(bound,'first'),rule=(mode:Mode)=>h.preview(mode).inspection.messages.filter(m=>m.role==='system'&&m.content.startsWith('[This draft is for '+personaName+'.'))
  expect(rule('impersonate')).toHaveLength(1)
  expect(rule('normal')).toHaveLength(0)
  // After the story, where the AI reads it last but for the instructions of the preset.
  const {messages}=h.preview('impersonate').inspection
  expect(messages.findIndex(m=>m.content.startsWith('[This draft is for'))).toBeGreaterThan(messages.findIndex(m=>m.content.includes('FIRST ')))
})

const nexus='<obs_nexus>\n<obs_internal>\n<obs_mind>\nName: Rui\nThought: I hid the SECRET-KEY.\n</obs_mind>\n</obs_internal>\n</obs_nexus>'
const header='<obs_world>\nDate: Unknown\nLocation: SECRET-PLACE\n</obs_world>'
test.each([true,false])('a draft reads the story without its trackers, and a reply reads them as before (preset %s)',bound=>{
  const h=fixture(bound,'first',undefined,personaName,header+'\n\nRui waves from the pier.')
  const turns=[{role:'user' as const,texts:['I wave back.'],selected:0,at:1},{role:'assistant' as const,texts:[header+'\n\nRui smiles.\n\n'+nexus],selected:0,at:2},
    // Nothing but a tracker stays as it is: an empty message would be worse.
    {role:'user' as const,texts:['I sit down.'],selected:0,at:3},{role:'assistant' as const,texts:['<obs_memory>\nFact: ALONE\n</obs_memory>'],selected:0,at:4}]
  h.app.execute(h.owner,{op:'import',key:'trackers',guard:h.view().guard,turns})
  const before=h.repo.read(),sent=(mode:Mode)=>h.preview(mode).inspection.messages.map(m=>m.content).join('\n')
  expect(sent('normal')).toContain(nexus)
  const draft=sent('impersonate')
  expect(draft).not.toMatch(/SECRET|obs_nexus|obs_world/)
  for(const text of ['Rui waves from the pier.','Rui smiles.','I wave back.','Fact: ALONE'])expect(draft).toContain(text)
  expect(h.repo.read()).toEqual(before)
})

test('a finished draft keeps only the message, and one of nothing but trackers is no draft',()=>{
  const h=fixture(true,'first'),finish=(text:string)=>{
    const id=h.app.execute(h.owner,h.preview('impersonate').command)
    return {status:h.app.finish(h.owner,id,text,'stop'),text:h.repo.read().candidates[id]?.text}
  }
  expect(finish('I open the door.\n\n'+nexus)).toEqual({status:'draft',text:'I open the door.'})
  // The last tracker never ended.
  expect(finish(header+'\nI open the door.\n<obs_nexus>\n<obs_mind>\nName: Rui')).toEqual({status:'draft',text:'I open the door.'})
  expect(finish(nexus).status).toBe('failed')
})
