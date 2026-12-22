import {expect,test} from 'vitest'
import {randomUUID} from 'node:crypto'
import {MemoryRepository} from '@tavern/database'
import {loreFilter,type Mode} from '@tavern/core'
import type {AuthorNote,StudioEntry,StudioFilterItem} from '@tavern/contracts'
import {Narrative} from './src/index.ts'
import {CharacterLibraryService} from './src/characters.ts'
import {ChronicleService} from './src/chronicles.ts'
import {LorebookStudio} from './src/lorebooks.ts'
import {PersonaService} from './src/personas.ts'
import {PresetLibrary} from './src/presets.ts'
import {gatewaySettings} from './src/bound-planner.ts'
import {prepareGeneration} from './src/prepare-generation.ts'
import {captureGateway,literalPreset} from '../../test/fixtures/compilation.ts'

const owner='fixture',standalone='sillytavern-1.19.1'
const blank={kind:'character' as const,description:'',personality:'',scenario:'',firstMessage:'',alternateGreetings:[],exampleDialogue:'',
  systemPrompt:'',postHistoryInstructions:'',creatorNotes:'',privateNotes:'',creator:'',characterVersion:'',lorebook:null,extensions:{},avatar:null,cover:null}
const item=(type:StudioFilterItem['type'],name:string,state:StudioFilterItem['state']='oneOf'):StudioFilterItem=>({type,name,state})

function setup(){
  const repo=new MemoryRepository(),app=new Narrative(repo,Date.now,true),studio=new LorebookStudio(repo)
  const library=new CharacterLibraryService(repo,()=>false)
  library.save({fields:{...blank,name:'Mira: Vale'},tags:['Sea','Guard'],collections:[]})
  const personas=PersonaService.open(repo,()=>false)!
  personas.importSillyTavern({key:'17-Rowan.png',name:'Rowan',descriptor:JSON.stringify({description:'A pilot.'}),defaultPersona:true,avatar:null})
  const card=Object.values(repo.readLibrary().characters)[0]!
  const start=(entries:StudioEntry[],characterRevision:string|undefined=card.revision)=>{
    const branch=app.createSession(owner,{key:randomUUID(),title:'Coast',presetFree:true,...(characterRevision?{characterRevision}:{})})
    const book=studio.save({name:'Coast',entries}),pins=[{book:book.summary.id,revision:book.revision}]
    const target={kind:'session' as const,id:app.view(branch).story}
    for(const consent of [{},{runtime:true}])studio.bind({...target,pins,expectedRevision:studio.binding(target).revision,...consent})
    const gateway=captureGateway([])
    const configuration=()=>app.view(branch).configuration!.id
    const prepare=(mode:Mode='normal')=>prepareGeneration(app,owner,{key:randomUUID(),mode,guard:app.view(branch).guard,
      text:mode==='normal'?'Where now?':'',configuration:configuration()},gatewaySettings(gateway)).inspection
    return {branch,book,pins,target,prepare,configuration}
  }
  return {repo,app,studio,library,card,start}
}
const entry=(content:string,patch:Partial<StudioEntry>={}):StudioEntry=>({keys:[],constant:true,enabled:true,content,...patch})

test('an entry reaches the AI only with the characters, tags and personas its filter allows',()=>{
  const h=setup()
  const filters:[StudioFilterItem[],boolean][]=[
    [[],true],
    // SillyTavern names a character by its file, which cannot hold ":".
    [[item('character','Mira Vale')],true],[[item('character','mira: vale')],true],[[item('character','Tomas')],false],
    [[item('character','Tomas'),item('tag','sea')],true],
    [[item('character','Mira: Vale'),item('tag','Forest','required')],false],
    [[item('tag','Sea','required'),item('tag','Guard','required')],true],
    [[item('persona','17-Rowan.png')],true],[[item('persona','Rowan','required')],true],[[item('persona','18-Rowan.png')],false],
    [[item('character','Mira: Vale'),item('persona','Rowan','excluded')],false],[[item('character','Tomas','excluded')],true]]
  const chat=h.start(filters.map(([filter],index)=>entry('fact-'+index,{filter,order:100-index})))
  const plan=chat.prepare()
  expect(plan.runtimeLore!.decisions.map(row=>row.final)).toEqual(filters.map(([,allowed])=>allowed?'included':'filtered'))
  const sent=JSON.stringify(plan.messages)
  filters.forEach(([,allowed],index)=>expect(sent.includes('"fact-'+index+'"')).toBe(allowed))
  // The activation preview of the same chat agrees; a preview without a chat has nobody to match.
  const guard=h.app.view(chat.branch).guard
  expect(h.studio.simulate({mode:'branch',budget:4096,session:chat.target.id,expectedConfiguration:chat.configuration(),
    guard:{branch:guard.branch,head:guard.head,epoch:guard.epoch}}).trace.map(row=>row.reason)).toEqual(filters.map(([,allowed])=>allowed?'included':'filtered'))
  expect(h.studio.simulate({mode:'synthetic',budget:4096,pins:chat.pins,text:''}).trace.map(row=>row.reason==='included'))
    .toEqual(filters.map(([filter])=>filter.every(row=>row.state==='excluded')))
})

test('a renamed character still matches in chats that began before the new name',()=>{
  const h=setup(),chat=h.start([entry('old',{filter:[item('character','Mira: Vale')]}),entry('new',{filter:[item('character','Captain Vale')]})])
  h.library.save({id:h.card.id,expectedRevision:h.card.revision,fields:{...blank,name:'Captain Vale'},tags:[],collections:[]})
  expect(chat.prepare().runtimeLore!.decisions.map(row=>row.final)).toEqual(['included','included'])
})

test('reads both SillyTavern forms and refuses what it cannot understand',()=>{
  expect(loreFilter({isExclude:false,names:['A','B'],tags:['t']})).toEqual([item('character','A'),item('character','B'),item('tag','t','required')])
  expect(loreFilter({isExclude:true,names:['A'],tags:['t']})).toEqual([item('character','A','excluded'),item('tag','t','excluded')])
  expect(loreFilter({names:[],tags:['t','u']})).toEqual([item('tag','t'),item('tag','u')])
  expect(loreFilter([{type:'tag',name:'t',exclude:true},{type:'persona',name:'p'}])).toEqual([item('tag','t','excluded'),item('persona','p')])
  for(const empty of [undefined,null,[],{isExclude:false,names:[],tags:[]}])expect(loreFilter(empty)).toEqual([])
  for(const bad of ['A',7,[7],[{type:'group',name:'g'}],[{type:'tag',name:''}],[{type:'tag',name:5}],{names:'A'},{names:[],other:1},{isExclude:1},
    Array.from({length:257},()=>({type:'tag',name:'t'}))])expect(loreFilter(bad)).toBeNull()
})

test('editing keeps an untouched filter as imported, saves a changed one, and other formats keep it',()=>{
  const h=setup(),legacy={isExclude:false,names:['Mira'],tags:['1345561466591']}
  const raw={entries:{0:{uid:0,key:['a'],keysecondary:[],content:'x',disable:false,order:1,position:0,characterFilter:legacy}}}
  const review=h.studio.stage(owner,{dialect:standalone,text:JSON.stringify(raw)})
  const first=h.studio.confirm(owner,{ticket:review.ticket,accept:true}),id=first.entries[0]!.id
  // The tag is known only by SillyTavern's own number, so the entry waits for the owner instead of guessing.
  expect(first.runtime[id]).toEqual({unsupported:'metadata',blocking:['unmapped/characterFilter']})
  expect(first.entries[0]!.filter).toEqual([item('character','Mira'),item('tag','1345561466591','required')])
  const save=(editor:typeof first,patch:Partial<StudioEntry>)=>h.studio.save({target:{book:editor.summary.id,expectedRevision:editor.revision,epoch:editor.summary.epoch},
    entries:editor.entries.map(({advanced:_,...value})=>({...value,...patch}))})
  const output=(editor:typeof first,dialect:'sillytavern-1.19.1'|'card-v2'|'card-v3'=standalone)=>
    JSON.parse(h.studio.export({book:editor.summary.id,revision:editor.revision,dialect,accept:true}).text!)
  const touched=save(first,{content:'y'})
  expect(output(touched).entries[0].characterFilter).toEqual(legacy)
  const filter=[item('character','Mira'),item('tag','Sea','required')],fixed=save(touched,{filter})
  expect(fixed.runtime[id]).toEqual({unsupported:null,blocking:[]})
  expect(output(fixed).entries[0].characterFilter).toEqual(filter)
  const card=output(fixed,'card-v2')
  expect(card.entries[0].extensions.character_filter).toEqual(filter)
  const back=h.studio.stage(owner,{dialect:'card-v2',text:JSON.stringify(card)})
  const again=h.studio.confirm(owner,{ticket:back.ticket,accept:true})
  expect(again.entries[0]!.filter).toEqual(filter)
  expect(output(again).entries[0].characterFilter).toEqual(filter)
  expect(output(save(fixed,{filter:[]})).entries[0].characterFilter).toEqual([])
  expect(h.studio.catalog().filters).toEqual({character:[{value:'Mira: Vale',label:'Mira: Vale'}],
    tag:[{value:'Guard',label:'Guard'},{value:'Sea',label:'Sea'}],persona:[{value:'17-Rowan.png',label:'Rowan'}]})
})

for(const preset of [false,true])test('entries at the start and end of the author\'s note surround it, '+(preset?'with':'without')+' a preset',()=>{
  const h=setup(),chat=h.start([entry('end',{position:'authors-note-end',role:'user'}),entry('start-late',{position:'authors-note-start',order:20}),
    entry('start-early',{position:'authors-note-start',order:10}),entry('depth',{position:'at-depth',depth:1})])
  if(preset){
    const library=new PresetLibrary(h.repo),value=literalPreset()
    library.save('Synthetic preset',value)
    library.bindSession(chat.branch,chat.configuration(),{preset:value.preset,revision:value.id,strategy:'native',order:value.orders[0]!.id})
  }
  const service=new ChronicleService(h.app,()=>false,()=>false)
  const note=(value:AuthorNote|null)=>service.saveNote({session:chat.branch,expectedConfiguration:chat.configuration(),note:value})
  const first=h.app.execute(owner,{op:'begin',key:randomUUID(),mode:'normal',guard:h.app.view(chat.branch).guard,text:'One'})
  h.app.finish(owner,first,'Two','stop')
  h.app.execute(owner,{op:'accept',key:randomUUID(),attempt:first})
  const known=['One','Two','end','start-late','start-early','depth','Note.','Where now?']
  const sent=()=>chat.prepare().messages.filter(row=>known.includes(row.content))
  const finals=()=>Object.fromEntries(chat.prepare().runtimeLore!.decisions.map(row=>[row.placement!.position,[row.final,row.placement!.depth,row.placement!.role]]))
  note({text:'Note.',depth:1,role:'assistant',enabled:true})
  expect(sent().map(row=>row.content)).toEqual(['One','Two','depth','start-early','start-late','Note.','end','Where now?'])
  // They take the note's role, as part of it.
  expect(sent().filter(row=>/start|end/.test(row.content)).every(row=>row.role==='assistant')).toBe(true)
  expect(finals()['authors-note-end']).toEqual(['included',1,'assistant'])
  // Note off: nothing of it goes, and the report says the place is unavailable.
  note({text:'Note.',depth:1,role:'assistant',enabled:false})
  expect(sent().map(row=>row.content)).toEqual(['One','Two','depth','Where now?'])
  expect(finals()['authors-note-start']![0]).toBe('placement-excluded')
  note(null)
  expect(sent().map(row=>row.content)).toEqual(['start-early','start-late','end','One','Two','depth','Where now?'])
  expect(finals()['authors-note-end']).toEqual(['included',4,'system'])
})

test('a reply with a filtered entry and an author\'s-note entry is stored with its lore record',()=>{
  const h=setup(),chat=h.start([entry('skip',{order:101,filter:[item('character','Tomas')]}),entry('near',{position:'authors-note-start'})])
  const gateway=captureGateway([])
  const prepared=prepareGeneration(h.app,owner,{key:randomUUID(),mode:'normal',guard:h.app.view(chat.branch).guard,text:'Go',
    configuration:chat.configuration()},gatewaySettings(gateway))
  const attempt=h.app.execute(owner,prepared.command)
  h.app.finish(owner,attempt,'Reply','stop')
  h.app.execute(owner,{op:'accept',key:randomUUID(),attempt})
  expect(h.repo.read().attempts[attempt]!.lorePlan!.runtime.decisions.map(row=>row.final)).toEqual(['filtered','included'])
})
