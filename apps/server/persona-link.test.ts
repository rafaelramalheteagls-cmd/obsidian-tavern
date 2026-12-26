import {expect,test} from 'vitest'
import {personaOf} from '@tavern/contracts'
import {MemoryRepository} from '@tavern/database'
import {CharacterLibraryService} from './src/characters.ts'
import {Narrative} from './src/index.ts'
import {PersonaService} from './src/personas.ts'

test('a character can have a persona of its own for new chats',()=>{
  const repo=new MemoryRepository(),people=PersonaService.open(repo,()=>false)!,library=new CharacterLibraryService(repo,()=>false),app=new Narrative(repo,Date.now)
  const persona=(name:string)=>people.save({fields:{name,description:'',background:'',appearance:'',personality:'',privateNotes:'',avatar:null},tags:[]}).persona.id
  const character=(name:string)=>library.save({fields:{kind:'character',name,description:'',personality:'',scenario:'',firstMessage:'Hi.',alternateGreetings:[],exampleDialogue:'',systemPrompt:'',
    postHistoryInstructions:'',creatorNotes:'',privateNotes:'',creator:'',characterVersion:'',lorebook:null,extensions:{},avatar:null,cover:null},tags:[],collections:[]}).character
  const ana=persona('Ana'),bia=persona('Bia'),mira=character('Mira'),otto=character('Otto')
  people.setDefault({id:bia})
  let count=0
  const plays=(revision:string)=>app.view(app.createSession('owner',{key:'chat-'+count++,title:'x',characterRevision:revision},{})).persona?.revision.fields.name
  expect(plays(mira.revision)).toBe('Bia')
  const old=app.createSession('owner',{key:'old',title:'old',characterRevision:mira.revision},{})
  expect(personaOf(people.connect({character:mira.id,persona:ana}).personas,mira.id)?.name).toBe('Ana')
  expect([plays(mira.revision),plays(otto.revision)]).toEqual(['Ana','Bia'])
  // Chats that exist keep theirs.
  expect(app.view(old).persona?.revision.fields.name).toBe('Bia')
  // Another persona takes the character over, whatever an import left behind.
  repo.writePersonas(state=>{state.personas[bia]!.connectedCharacters=[mira.id,otto.id]})
  expect(personaOf(people.list().personas,mira.id)).toBeUndefined()
  people.connect({character:mira.id,persona:ana})
  expect(people.list().personas.find(item=>item.id===bia)!.connectedCharacters).toEqual([otto.id])
  expect(plays(mira.revision)).toBe('Ana')
  people.connect({character:mira.id,persona:null})
  expect(plays(mira.revision)).toBe('Bia')
  people.act({id:ana,action:'archive'})
  expect(()=>people.connect({character:mira.id,persona:ana})).toThrow('archived-persona')
  expect(()=>people.connect({character:crypto.randomUUID(),persona:bia})).toThrow('unknown-character')
})
