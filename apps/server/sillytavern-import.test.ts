import {expect,test} from 'vitest'
import {MemoryRepository} from '@tavern/database'
import {pathTo} from '@tavern/core'
import {decodeSillyTavernChat} from '@tavern/compatibility'
import {classifySillyTavernPath} from '@tavern/contracts'
import {Narrative} from './src/index.ts'
import {ChronicleService} from './src/chronicles.ts'
import {LorebookStudio} from './src/lorebooks.ts'
import {CharacterLibraryService} from './src/characters.ts'

const jsonl=(...lines:unknown[])=>lines.map(line=>JSON.stringify(line)).join('\n')
const synthetic=jsonl(
  {user_name:'Traveler',character_name:'Lantern Keeper',create_date:'2026-12-18@01h05m22s',chat_metadata:{}},
  {name:'Lantern Keeper',is_user:false,is_system:false,send_date:'December 18, 2026 1:05am',mes:'Welcome to the crossing.'},
  {name:'Traveler',is_user:true,is_system:false,send_date:1797570000000,mes:'Is the ferry running?'},
  {name:'Lantern Keeper',is_user:false,mes:'Second answer',swipe_id:1,swipes:['First answer','Second answer','First answer']},
  {name:'System',is_user:false,is_system:true,mes:'Narrator aside'},
  {name:'Traveler',is_user:true,mes:'   '},
)
const bytes=(text:string)=>new TextEncoder().encode(text)

test('decodes SillyTavern JSONL with headers, swipes, skipped system and empty lines',()=>{
  const chat=decodeSillyTavernChat(bytes(synthetic))
  expect(chat.userName).toBe('Traveler')
  expect(chat.characterName).toBe('Lantern Keeper')
  expect(chat.created).toBe(Date.UTC(2026,11,18,1,5,22))
  expect(chat.turns.map(turn=>turn.role)).toEqual(['assistant','user','assistant'])
  expect(chat.turns[2]).toMatchObject({texts:['First answer','Second answer'],selected:1})
  expect(chat.turns[1]!.at).toBe(1797570000000)
  expect(chat.warnings).toEqual(expect.arrayContaining(['system-messages-skipped','empty-messages-skipped']))
})

test('keeps the visible message on the path when swipes disagree with it',()=>{
  const chat=decodeSillyTavernChat(bytes(jsonl({name:'A',mes:'Edited text',swipe_id:0,swipes:['Original','Other']})))
  expect(chat.turns[0]).toMatchObject({texts:['Edited text','Original','Other'],selected:0})
})

test('rejects malformed, hostile and empty transcripts',()=>{
  expect(()=>decodeSillyTavernChat(bytes('not json'))).toThrow('chat-jsonl')
  expect(()=>decodeSillyTavernChat(bytes('{"mes":"x","__proto__":{}}'))).toThrow('chat-jsonl')
  expect(()=>decodeSillyTavernChat(bytes(jsonl({user_name:'Only header'})))).toThrow('chat-empty')
  expect(()=>decodeSillyTavernChat(bytes(jsonl({unrelated:true})))).toThrow('chat-shape')
  expect(()=>decodeSillyTavernChat(new Uint8Array())).toThrow('chat-file-size')
})

test('classifies SillyTavern data folder paths',()=>{
  expect(classifySillyTavernPath('SillyTavern/data/default-user/characters/Lantern Keeper.png')).toEqual({kind:'character',name:'Lantern Keeper'})
  expect(classifySillyTavernPath('default-user\\worlds\\Crossing.json')).toEqual({kind:'world',name:'Crossing'})
  expect(classifySillyTavernPath('data/default-user/chats/Lantern Keeper/2026-12-18.jsonl')).toEqual({kind:'chat',character:'Lantern Keeper',name:'2026-12-18'})
  expect(classifySillyTavernPath('data/default-user/backups/chat.jsonl').kind).toBe('ignored')
  expect(classifySillyTavernPath('data/default-user/thumbnails/characters/a.png').kind).toBe('ignored')
  expect(classifySillyTavernPath('data/default-user/settings.json').kind).toBe('ignored')
})

test('imports a transcript as accepted history with native swipes, idempotently',()=>{
  const repo=new MemoryRepository()
  const app=new Narrative(repo,()=>1000)
  const service=new ChronicleService(app,()=>false,()=>false,()=>1000)
  const request={key:'st-import-1',title:'Lantern Keeper · 2026-12-18',text:synthetic,characterRevision:null}
  const receipt=service.importSillyTavern('owner',request)
  expect(receipt).toMatchObject({turns:3,alternatives:1})
  const state=repo.read(),branch=state.branches[receipt.branch]!
  const path=pathTo(state,branch.head).filter(item=>item.kind!=='root')
  expect(path.map(item=>[item.role,item.text])).toEqual([
    ['assistant','Welcome to the crossing.'],['user','Is the ferry running?'],['assistant','Second answer']])
  const head=state.revisions[branch.head]!
  const swipes=Object.values(state.revisions).filter(item=>item.slot===head.slot)
  expect(swipes.map(item=>item.text).sort()).toEqual(['First answer','Second answer'])
  expect(swipes.every(item=>item.parent===head.parent)).toBe(true)
  expect(state.sessions[branch.story]?.campaign).toBe('unfiled')
  // Selecting the other swipe works through the ordinary swipe command.
  const other=swipes.find(item=>item.id!==head.id)!
  app.execute('owner',{op:'select',key:'swipe-1',guard:{branch:branch.branch,head:branch.head,epoch:branch.epoch},target:other.id})
  expect(repo.read().branches[receipt.branch]!.head).toBe(other.id)
  // Retrying the same request does not duplicate the chronicle or its turns.
  const count=Object.keys(repo.read().revisions).length
  expect(service.importSillyTavern('owner',request)).toMatchObject({branch:receipt.branch,repeated:true,linked:false})
  expect(Object.keys(repo.read().revisions).length).toBe(count)
})

test('imports a nameless SillyTavern world file under its file name, and a re-import is recognized',()=>{
  const studio=new LorebookStudio(new MemoryRepository())
  // SillyTavern worlds/*.json keep entries keyed by uid and carry no book name of their own.
  const text=JSON.stringify({entries:{0:{uid:0,key:['ferry'],keysecondary:[],comment:'Ferry',content:'The ferry runs at dusk.',
    constant:false,selective:true,order:100,position:0,disable:false}}})
  const preview=studio.stage('owner',{dialect:'sillytavern-1.19.1',text,name:'Crossing'})
  expect(preview).toMatchObject({name:'Crossing',count:1,targetCandidates:[]})
  // The migration panel confirms exactly like this.
  studio.confirm('owner',{ticket:preview.ticket,accept:true})
  expect(studio.catalog().books.map(book=>book.name)).toEqual(['Crossing'])
  const again=studio.stage('owner',{dialect:'sillytavern-1.19.1',text,name:'Crossing'})
  expect(again.targetCandidates).toHaveLength(1)
  expect(()=>studio.confirm('owner',{ticket:again.ticket})).toThrow()
})

test('a re-import links an unlinked chronicle to a character that is now known, without duplicating it',()=>{
  const repo=new MemoryRepository()
  let clock=10
  const now=()=>++clock
  const app=new Narrative(repo,now,true)
  const service=new ChronicleService(app,()=>true,()=>true,now)
  const request={key:'st-link-1',title:'Lantern Keeper · 2026-12-18',text:synthetic,characterRevision:null}
  const first=service.importSillyTavern('owner',request)
  const card=new CharacterLibraryService(repo,()=>true,now).save({fields:{
    name:'Lantern Keeper',kind:'character',description:'',personality:'',scenario:'',firstMessage:'',alternateGreetings:[],
    exampleDialogue:'',systemPrompt:'',postHistoryInstructions:'',creatorNotes:'',privateNotes:'',creator:'',characterVersion:'',
    lorebook:null,extensions:{},avatar:null,cover:null},tags:[],collections:[]})
  const sessions=Object.keys(repo.read().sessions).length
  const again=service.importSillyTavern('owner',{...request,characterRevision:card.revision.id})
  expect(again).toMatchObject({branch:first.branch,repeated:true,linked:true,relinked:true})
  expect(service.importSillyTavern('owner',{...request,characterRevision:card.revision.id})).toMatchObject({repeated:true,linked:true,relinked:false})
  const state=repo.read(),story=state.branches[first.branch]!.story
  expect(state.sessionConfigurations[state.sessions[story]!.configuration]?.characterRevision).toBe(card.revision.id)
  expect(Object.keys(state.sessions).length).toBe(sessions)
})
