import {expect,test} from 'vitest'
import {MemoryRepository} from '@tavern/database'
import {pathTo} from '@tavern/core'
import {decodeSillyTavernChat} from '@tavern/compatibility'
import type {Gateway} from '@tavern/core'
import {chatView} from './src/chat-view.ts'
import {exportChat} from './src/chat-export.ts'
import {prepareGeneration} from './src/prepare-generation.ts'
import {gatewaySettings} from './src/bound-planner.ts'
import {sillyTavernGroup,sillyTavernGroupCast,sillyTavernGroupChat,classifySillyTavernPath,sillyTavernChatSpeaker} from '@tavern/contracts'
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

test('finds the first character speaker in a SillyTavern chat',()=>{
  const lines=(...rows:unknown[])=>rows.map(row=>JSON.stringify(row)).join('\n')
  expect(sillyTavernChatSpeaker(lines({user_name:'You',character_name:'unused'},{name:'You',is_user:true,mes:'Hi'},
    {name:'Narrator',is_system:true,mes:'Night falls.'},{name:' Overlord RPG ',is_user:false,mes:'Welcome.'}))).toBe('Overlord RPG')
  expect(sillyTavernChatSpeaker(lines({user_name:'You'},{name:'You',is_user:true,mes:'Hi'}))).toBeUndefined()
  expect(sillyTavernChatSpeaker('not json\n'+lines({name:'Fox',mes:'x'}))).toBeUndefined()
  expect(sillyTavernChatSpeaker(lines({name:'',mes:'x'},{name:'x'.repeat(201),mes:'x'},{name:7,mes:'x'}))).toBeUndefined()
  expect(sillyTavernChatSpeaker(lines(...Array.from({length:300},()=>({name:'You',is_user:true,mes:'x'})),{name:'Fox',mes:'x'}))).toBeUndefined()
  expect(sillyTavernChatSpeaker(lines({name:'Fox',mes:'z'.repeat(2048)}),256,1024)).toBeUndefined()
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

test('runaway messages are shortened or left out instead of failing the whole chat',()=>{
  const huge='x'.repeat(61000)
  const chat=decodeSillyTavernChat(bytes(jsonl({user_name:'U',character_name:'C'},
    {name:'C',mes:'Short opening.'},{name:'U',is_user:true,mes:huge},
    {name:'C',mes:'Kept answer',swipe_id:0,swipes:['Kept answer','y'.repeat(240000),'Other answer']})))
  expect(chat.turns[1]!.texts[0]!.length).toBe(32000)
  expect(chat.turns[2]).toMatchObject({texts:['Kept answer','Other answer'],selected:0})
  expect(chat.warnings).toEqual(expect.arrayContaining(['long-messages-truncated','long-alternatives-dropped']))
  const repo=new MemoryRepository()
  const service=new ChronicleService(new Narrative(repo,()=>1000),()=>false,()=>false,()=>1000)
  expect(service.importSillyTavern('owner',{key:'st-long',title:'Long',characterRevision:null,
    text:jsonl({user_name:'U'},{name:'C',mes:huge})}).warnings).toContain('long-messages-truncated')
})

test('a world file with an empty leftover character_book imports; a card never does',()=>{
  const studio=new LorebookStudio(new MemoryRepository())
  const entries={0:{uid:0,key:['mech'],keysecondary:[],comment:'Mech',content:'A tall machine.',constant:false,selective:true,
    insertion_order:100,enabled:true,use_regex:false,position:0,extensions:{}}}
  const text=JSON.stringify({name:'Robots',description:'',entries,creator:'',character_book:{},talkativeness:'0.5',fav:false,tags:[]})
  expect(studio.stage('owner',{dialect:'sillytavern-1.19.1',text})).toMatchObject({name:'Robots',count:1})
  for(const book of [{entries:{0:{keys:['a'],content:'b'}}},{name:'x'}])
    expect(()=>studio.stage('owner',{dialect:'sillytavern-1.19.1',text:JSON.stringify({entries,character_book:book})})).toThrow('world-info-shape')
  expect(()=>studio.stage('owner',{dialect:'sillytavern-1.19.1',text:JSON.stringify({spec:'chara_card_v2',entries})})).toThrow('world-info-shape')
})

test('reads the group files of SillyTavern, also of older versions',()=>{
  expect(classifySillyTavernPath('default-user/groups/1766000000000.json')).toEqual({kind:'group',name:'1766000000000'})
  expect(classifySillyTavernPath('default-user/group chats/1766000000000.jsonl')).toEqual({kind:'groupChat',name:'1766000000000'})
  expect(classifySillyTavernPath('default-user/backups/_group_metadata_update/groups/1.json').kind).toBe('ignored')
  const file=(more:object)=>JSON.stringify({id:'7',name:' Pier ',members:['Mira.png','Ash.png'],disabled_members:['Ash.png'],chat_id:'7',chats:['7','8'],...more})
  expect(sillyTavernGroup(file({activation_strategy:2}))).toEqual({id:'7',name:'Pier',members:['Mira.png','Ash.png'],disabled:['Ash.png'],order:'asked',chats:['7','8'],metadata:{}})
  expect([undefined,0,1,'1',2,3].map(activation_strategy=>sillyTavernGroup(file({activation_strategy}))!.order)).toEqual(['natural','natural','list','list','asked','natural'])
  for(const broken of ['not json','[]','{}','{"members":"x"}'])expect(sillyTavernGroup(broken)).toBeUndefined()
  // Older versions had numbers as ids, one chat, and the metadata here.
  const old=sillyTavernGroup(JSON.stringify({id:7,name:'Pier',members:['Mira.png'],chat_id:7,chat_metadata:{scenario:'Now.'},past_metadata:{8:{scenario:'Then.'}}}))!
  expect(old).toMatchObject({id:'7',disabled:[],chats:['7'],metadata:{7:{scenario:'Now.'},8:{scenario:'Then.'}}})
  const body=jsonl({name:'Mira',mes:'Hello.'})
  expect(decodeSillyTavernChat(bytes(sillyTavernGroupChat(body,old.metadata['7'])))).toMatchObject({scenario:'Now.',turns:[{name:'Mira'}]})
  const current=jsonl({chat_metadata:{},user_name:'unused'},{name:'Mira',mes:'Hello.'})
  expect(sillyTavernGroupChat(current,old.metadata['7'])).toBe(current)
  expect(sillyTavernGroupChat(body,undefined)).toBe(body)
  expect(sillyTavernGroupCast(jsonl({chat_metadata:{}},{name:'Mira',original_avatar:'Mira.png',mes:'a'},{name:'You',is_user:true,mes:'b'},
    {name:'Mira V.',original_avatar:'Mira.png',mes:'c'},{name:'Narrator',mes:'d'},{name:'System',is_system:true,mes:'e'}))).toEqual([{file:'Mira.png',name:'Mira V.'},{file:null,name:'Narrator'}])
})

test('imports the chat of a group: who said what, who takes part, and names of characters that are gone',()=>{
  const repo=new MemoryRepository()
  let clock=10
  const app=new Narrative(repo,()=>++clock,true),service=new ChronicleService(app,()=>false,()=>false,()=>++clock),library=new CharacterLibraryService(repo,()=>true,()=>++clock)
  const card=(name:string)=>library.save({fields:{name,kind:'character',description:'',personality:'',scenario:'',firstMessage:'Hi.',alternateGreetings:[],
    exampleDialogue:'',systemPrompt:'',postHistoryInstructions:'',creatorNotes:'',privateNotes:'',creator:'',characterVersion:'',
    lorebook:null,extensions:{},avatar:null,cover:null},tags:[],collections:[]}).revision.id
  // Two cards with one name: only the file tells them apart.
  const [mira,fox,fox2]=['Mira','Fox','Fox'].map(card) as [string,string,string]
  const text=jsonl({chat_metadata:{scenario:'A pier at night.'},user_name:'unused',character_name:'unused'},
    {name:'Mira',original_avatar:'Mira.png',mes:'Welcome.'},{name:'Fox',original_avatar:'Fox1.png',mes:'Hm.'},{name:'You',is_user:true,mes:'Good evening.'},
    {name:'Gone',original_avatar:'Gone.png',mes:'I was here.',swipes:['I was here.','Me too.'],swipe_id:0},{name:'Narrator',mes:'The lamp goes out.'},{name:'Mira',mes:'Who did that?'})
  const cast=[{file:'Mira.png',name:'Mira',revision:mira},{file:'Fox1.png',name:'Fox',revision:fox2},{file:null,name:'Mira',revision:mira}]
  const request={key:'st-group-1',title:'Pier · 1',text,characterRevision:null,
    group:{order:'list' as const,members:[{revision:mira},{revision:fox,muted:true as const},{revision:fox2},{revision:mira}],cast}}
  const first=service.importSillyTavern('owner',request)
  expect(first).toMatchObject({turns:6,alternatives:1,linked:true,repeated:false})
  const view=(branch:string)=>chatView(app,repo,branch,'owner'),lines=(branch:string)=>view(branch).history.map(row=>(row.speaker?.name??row.role)+': '+row.text)
  const told=['Mira: Welcome.','Fox: Hm.','user: Good evening.','Gone: I was here.','Narrator: The lamp goes out.','Mira: Who did that?']
  expect(lines(first.branch)).toEqual(told)
  expect(view(first.branch).group).toMatchObject({order:'list',waiting:[fox2],members:[{revision:mira},{revision:fox,muted:true},{revision:fox2}]})
  const configuration=()=>app.view(first.branch).configuration!
  expect(configuration()).toMatchObject({characterRevision:mira,scenario:'A pier at night.',opening:{kind:'empty'}})
  // The AI reads each line with its name.
  const gateway={capabilities:{model:'synthetic-model',contextLimit:8192,maxOutput:256,streaming:false,maxChoices:1},responseTokens:128} as unknown as Gateway
  const sent=(branch:string,speaker?:string)=>prepareGeneration(app,'owner',{key:'p',mode:'normal',guard:app.view(branch).guard,text:'Quiet.',
    configuration:app.view(branch).configuration!.id,...(speaker?{speaker}:{})},gatewaySettings(gateway)).inspection.messages.map(message=>message.content)
  expect(sent(first.branch,fox2)).toEqual(expect.arrayContaining(['Mira: Welcome.','Fox: Hm.','Good evening.','Gone: I was here.','Narrator: The lamp goes out.']))
  expect(exportChat(repo,first.branch,'text')).toContain('Gone:\nI was here.')
  // A correction keeps the name, and importing again adds nothing.
  app.execute('owner',{op:'correct',key:'fix',guard:app.view(first.branch).guard,target:view(first.branch).history[3]!.id,text:'I was here once.'})
  expect(lines(first.branch)[3]).toBe('Gone: I was here once.')
  expect(service.importSillyTavern('owner',request)).toMatchObject({branch:first.branch,repeated:true,relinked:false})
  // Everybody out of the round is a group where nobody replies unasked.
  const silent=service.importSillyTavern('owner',{...request,key:'st-group-2',group:{...request.group,members:[{revision:mira,muted:true},{revision:fox,muted:true}]}})
  expect(view(silent.branch).group).toMatchObject({order:'asked',members:[{revision:mira},{revision:fox}]})
  expect(view(silent.branch).group!.members.some(member=>member.muted)).toBe(false)
  // One card left: an ordinary chat, where the lines of the others still have their names.
  const single=service.importSillyTavern('owner',{...request,key:'st-group-3',group:{...request.group,members:[{revision:mira}]}})
  expect(view(single.branch).group).toBeUndefined()
  expect(lines(single.branch)).toEqual(told)
  expect(sent(single.branch)).toEqual(expect.arrayContaining(['Welcome.','Fox: Hm.','Gone: I was here.']))
  // No card yet: names only. With the cards, a second import makes the group.
  const later={...request,key:'st-group-4',group:{...request.group,members:[],cast:[]}},none=service.importSillyTavern('owner',later)
  expect(none.linked).toBe(false)
  expect(lines(none.branch)).toEqual(told)
  expect(service.importSillyTavern('owner',{...later,group:request.group})).toMatchObject({branch:none.branch,repeated:true,linked:true,relinked:true})
  expect(view(none.branch).group!.members).toHaveLength(3)
  expect(()=>service.importSillyTavern('owner',{...request,key:'st-group-5',group:{...request.group,members:[{revision:'00000000-0000-4000-8000-000000000000'}]}})).toThrow('invalid-character-binding')
})
