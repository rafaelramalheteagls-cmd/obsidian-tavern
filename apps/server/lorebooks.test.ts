import {expect,test,vi} from 'vitest'
import {randomUUID} from 'node:crypto'
import {mkdtempSync} from 'node:fs'
import {join} from 'node:path'
import {DatabaseSync} from 'node:sqlite'
import {MemoryRepository,SqliteRepository,restore} from '@tavern/database'
import {decodeWorldInfo} from '@tavern/compatibility'
import {simulateLore} from '@tavern/lore-engine'
import * as compatibility from '@tavern/compatibility'
import {type CharacterFields} from '@tavern/core'
import {LorebookStudio} from './src/lorebooks.ts'
import {CharacterLibraryService} from './src/characters.ts'
import {Narrative} from './src/index.ts'
import {ChronicleService,manualMemoryView} from './src/chronicles.ts'
import {prepareGeneration} from './src/prepare-generation.ts'
import {gatewaySettings} from './src/bound-planner.ts'
import {PresetLibrary} from './src/presets.ts'
import {captureGateway,literalPreset} from '../../test/fixtures/compilation.ts'

const dialect='sillytavern-1.19.1'
const target=(summary:{id:string;revision:string;epoch:number})=>({book:summary.id,expectedRevision:summary.revision,epoch:summary.epoch})
const entry=(content:string)=>({keys:['harbor'],content,enabled:false,order:0})
const directory=()=>mkdtempSync(join(process.env.TAVERN_TEST_ROOT!,'lorebook-'))
const fixture={name:'Harbor Almanac',description:'Harbor roads',extra:{active:false,offset:0,optional:null,url:'https://offline.invalid/probe'},
  scripts:['FAKE-SCRIPT'],api_key:'NOT-A-REAL-KEY',
  entries:{3:{uid:3,key:['harbor'],content:'The beacon is green.',order:0,disable:false,
    scanDepth:null,caseSensitive:false,position:991,unknown:{flag:false,zero:0,empty:null}}}}

test('stable entry IDs, immutable history, concurrent conflicts and archive/restore survive SQLite reload and backup',()=>{
  const dir=directory(),file=join(dir,'books.sqlite'),backup=join(dir,'backup.sqlite')
  const firstRepo=new SqliteRepository(file),secondRepo=new SqliteRepository(file)
  const first=new LorebookStudio(firstRepo),second=new LorebookStudio(secondRepo)
  let book:string,revision:string,initialRevision:string
  let initialEntries:ReturnType<LorebookStudio['read']>['entries'],editedEntries:typeof initialEntries
  try{
    const source=first.stage('owner',{dialect,text:JSON.stringify({name:'Almanac',entries:{
      0:{uid:0,key:['harbor'],content:'Beacon',disable:true,order:0,unknown:{flag:false,marker:'beacon'}},
      1:{uid:1,key:['harbor'],content:'Pilot',disable:true,order:0,unknown:{offset:0,optional:null,marker:'pilot'}}
    }})})
    const initial=first.confirm('owner',{ticket:source.ticket,accept:true})
    book=initial.summary.id
    initialRevision=initial.revision
    const [one,two]=initial.entries.map(item=>item.id)
    expect(one).toMatch(/^[a-f0-9-]{36}$/)
    expect(two).toMatch(/^[a-f0-9-]{36}$/)
    expect(one).not.toBe(two)
    initialEntries=[
      {...entry('Beacon'),id:one!,advanced:{uid:0,unmapped:{unknown:{flag:false,marker:'beacon'}}}},
      {...entry('Pilot'),id:two!,advanced:{uid:1,unmapped:{unknown:{offset:0,optional:null,marker:'pilot'}}}}
    ]
    editedEntries=[initialEntries[1]!,{...initialEntries[0]!,content:'Beacon edited'}]
    expect(initial.entries).toMatchObject(initialEntries)
    const next=first.save({target:target(initial.summary),name:'New almanac',
      entries:[{...entry('Pilot'),id:two},{...entry('Beacon edited'),id:one}]})
    expect(next.entries.map(item=>item.id)).toEqual([two,one])
    expect(next.entries.map(item=>item.advanced.uid)).toEqual([1,0])
    expect(next.entries).toMatchObject(editedEntries)
    expect(first.read({book,revision:initial.revision}).entries.map(item=>item.content)).toEqual(['Beacon','Pilot'])
    expect(()=>second.save({target:target(initial.summary),entries:[]})).toThrow('stale')
    expect(()=>second.save({target:target(next.summary),entries:[{...entry('Foreign'),id:randomUUID()}]})).toThrow('invalid-lorebook-entry')
    const archived=first.archive({...target(next.summary),archived:true})
    expect(archived.revision).toBe(next.revision)
    expect(()=>second.save({target:target(archived.summary),entries:[]})).toThrow('archived-lorebook')
    const restored=second.archive({...target(archived.summary),archived:false})
    expect(()=>first.archive({...target(next.summary),archived:true})).toThrow('stale')
    expect(restored.summary.epoch).toBe(3)
    revision=restored.revision
    expect(()=>firstRepo.writeLorebooks(state=>{state.lorebookRevisions[initial.revision]!.details.name='Rewritten'})).toThrow('immutable')
    firstRepo.backup(backup)
  }finally{secondRepo.close();firstRepo.close()}
  const restoredFile=join(dir,'restored.sqlite')
  restore(backup,restoredFile)
  for(const database of [file,restoredFile]){
    const reopened=new SqliteRepository(database)
    try{
      const studio=new LorebookStudio(reopened)
      expect(studio.read({book}).revision).toBe(revision)
      expect(studio.read({book}).entries).toMatchObject(editedEntries)
      expect(studio.read({book,revision:initialRevision}).entries).toMatchObject(initialEntries)
    }finally{reopened.close()}
  }
})

test.each([
  {format:dialect,entries:fixture.entries,field:'position',change:{position:'at-depth'}},
  {format:dialect,entries:{3:{...fixture.entries[3],role:99}},field:'role',change:{role:'system'}},
  {format:'card-v2' as const,entries:[{id:3,keys:['harbor'],content:'Beacon',enabled:false,insertion_order:0,
    position:'unknown',extensions:{}}],field:'position',change:{position:'before-character'}},
  {format:'card-v3' as const,entries:[{id:3,keys:['harbor'],content:'Beacon',enabled:false,insertion_order:0,
    use_regex:false,extensions:{position:99}}],field:'extensions/position',change:{position:'at-depth'}}
])('refuses to overwrite unsupported $format $field during an edit',({format,entries,change})=>{
  const studio=new LorebookStudio(new MemoryRepository())
  const staged=studio.stage('owner',{dialect:format,text:JSON.stringify({extensions:{},entries})})
  const imported=studio.confirm('owner',{ticket:staged.ticket,accept:true})
  const {advanced,...existing}=imported.entries[0]!
  expect(()=>studio.save({target:target(imported.summary),entries:[{...existing,...change}]})).toThrow('lorebook-edit-metadata')
  expect(studio.read({book:imported.summary.id})).toEqual(imported)
  const saved=studio.save({target:target(imported.summary),entries:[{...existing,content:'Edited'}]})
  expect(saved.entries[0]).toMatchObject({id:existing.id,content:'Edited',advanced})
})

test('shows unique decoding and projection diagnostics before confirming an import',()=>{
  const studio=new LorebookStudio(new MemoryRepository())
  const actual=compatibility.projectWorldInfo
  const projection=vi.spyOn(compatibility,'projectWorldInfo').mockImplementationOnce((...args)=>{
    const result=actual(...args)
    result.diagnostics.push({path:'/',reason:'private-data-removed'},{path:'/entries/0/depth',reason:'no-target-field'})
    return result
  })
  try{
    const staged=studio.stage('owner',{dialect,text:JSON.stringify(fixture)})
    expect(projection).toHaveBeenCalledOnce()
    expect(staged.diagnostics).toEqual([
      {path:'/',reason:'private-data-removed'},
      {path:'/',reason:'scripts-removed'},
      {path:'/entries/0/position',reason:'unsupported-value'},
      {path:'/entries/0',reason:'unmapped-fields'},
      {path:'/',reason:'unmapped-fields'},
      {path:'/entries/0/depth',reason:'no-target-field'}
    ])
    expect(JSON.stringify(staged)).not.toMatch(/FAKE-SCRIPT|NOT-A-REAL-KEY/)
    expect(studio.catalog().books).toHaveLength(0)
    const imported=studio.confirm('owner',{ticket:staged.ticket,accept:true})
    expect(imported.diagnostics).toEqual(staged.diagnostics)
  }finally{projection.mockRestore()}
})

test('accepts and migrates v5 backups and rejects corrupted lineage and unsafe normalized metadata at startup and restore',()=>{
  const dir=directory(),old=join(dir,'old.sqlite'),file=join(dir,'migrated.sqlite')
  const original=new SqliteRepository(old)
  const story=new Narrative(original,Date.now).createSession('owner',{key:'old',title:'Original'})
  original.close()
  const downgrade=new DatabaseSync(old)
  downgrade.exec('DROP TABLE lorebookRevisions; DROP TABLE lorebooks; PRAGMA user_version=5')
  downgrade.close()
  restore(old,file)
  const repo=new SqliteRepository(file)
  expect(repo.read().sessions[story]?.title).toBe('Original')
  expect(repo.readLorebooks()).toEqual({lorebooks:{},lorebookRevisions:{}})
  const studio=new LorebookStudio(repo),saved=studio.save({name:'Almanac',entries:[entry('Beacon')]})
  const revision=repo.readLorebooks().lorebookRevisions[saved.revision]!
  repo.close()
  const raw=new DatabaseSync(file)
  expect(raw.prepare('PRAGMA user_version').get()?.user_version).toBe(6)
  const write=raw.prepare('UPDATE lorebookRevisions SET data=? WHERE id=?')
  write.run(JSON.stringify({...revision,prior:revision.id}),revision.id)
  raw.close()
  expect(()=>new SqliteRepository(file)).toThrow('invalid-lorebook-lineage')
  expect(()=>restore(file,join(dir,'bad.sqlite'))).toThrow('invalid-lorebook-lineage')
  const corruption=new DatabaseSync(file)
  corruption.prepare('UPDATE lorebookRevisions SET data=? WHERE id=?').run(JSON.stringify({...revision,unmapped:{scripts:['fake']}}),revision.id)
  corruption.close()
  expect(()=>new SqliteRepository(file)).toThrow('invalid-lorebook')
})

test('reviews bounded sanitized imports, creates distinct duplicate identities and requires exact reviewed replacement',()=>{
  const studio=new LorebookStudio(new MemoryRepository())
  const text=JSON.stringify(fixture)
  expect(()=>studio.stage('owner',{dialect,text:'x'.repeat(1024*1024+1)})).toThrow()
  expect(()=>studio.stage('owner',{dialect,text:'é'.repeat(540000)})).toThrow('lorebook-file-size')
  expect(()=>studio.stage('owner',{dialect,text:'{"entries":{},"entries":{}}'})).toThrow('card-json-duplicate')
  const preview=studio.stage('owner',{dialect,text})
  expect(studio.catalog().books).toHaveLength(0)
  expect(preview.diagnostics.map(item=>item.reason)).toEqual(expect.arrayContaining(['private-data-removed','scripts-removed','unsupported-value']))
  expect(JSON.stringify(preview)).not.toMatch(/FAKE-SCRIPT|NOT-A-REAL-KEY/)
  expect(()=>studio.confirm('other',{ticket:preview.ticket,accept:true})).toThrow('lorebook-stage-expired')
  expect(()=>studio.confirm('owner',{ticket:preview.ticket,accept:false})).toThrow()
  const imported=studio.confirm('owner',{ticket:preview.ticket,accept:true})
  const duplicatePreview=studio.stage('owner',{dialect,text})
  expect(duplicatePreview.targetCandidates.map(item=>item.id)).toEqual([imported.summary.id])
  const duplicate=studio.confirm('owner',{ticket:duplicatePreview.ticket,accept:true})
  expect(duplicate.summary.id).not.toBe(imported.summary.id)
  expect(duplicate.entries[0]!.id).not.toBe(imported.entries[0]!.id)
  const staged=studio.stage('owner',{dialect,text})
  const replaced=studio.confirm('owner',{ticket:staged.ticket,accept:true,target:target(imported.summary)})
  expect(replaced.summary.number).toBe(2)
  expect(replaced.entries[0]!.id).toBe(imported.entries[0]!.id)
  const stale=studio.stage('owner',{dialect,text})
  studio.archive({...target(replaced.summary),archived:true})
  expect(()=>studio.confirm('owner',{ticket:stale.ticket,accept:true,target:target(replaced.summary)})).toThrow('stale')
})

test('preserves supported and inert values across edits and gates same-format sanitization and dialect losses',()=>{
  const studio=new LorebookStudio(new MemoryRepository())
  const staged=studio.stage('owner',{dialect,text:JSON.stringify(fixture)})
  const imported=studio.confirm('owner',{ticket:staged.ticket,accept:true})
  const {advanced:_,...existing}=imported.entries[0]!
  const saved=studio.save({target:target(imported.summary),name:'Harbor Almanac',entries:[{...existing,content:'Edited',order:0}]})
  const request={book:saved.summary.id,revision:saved.revision,dialect}
  expect(studio.export(request)).toMatchObject({diagnostics:expect.arrayContaining([expect.objectContaining({reason:'scripts-removed'})])})
  expect(studio.export(request).text).toBeUndefined()
  const exported=studio.export({...request,accept:true}).text!
  expect(exported).not.toMatch(/FAKE-SCRIPT|NOT-A-REAL-KEY/)
  const normalized=JSON.parse(exported)
  expect(normalized).toMatchObject({extra:fixture.extra,entries:{3:{content:'Edited',order:0,disable:false,scanDepth:null,caseSensitive:false,
    position:991,unknown:fixture.entries[3].unknown}}})
  expect(()=>studio.save({target:target(saved.summary),entries:[entry('https://site.invalid/?token=synthetic-value')]})).toThrow('lorebook-edit-redacted')
  const card=studio.export({...request,dialect:'card-v3'})
  expect(card.text).toBeUndefined()
  expect(card.diagnostics.map(item=>item.reason)).toEqual(expect.arrayContaining(['unmapped-fields','target-default']))
  const bytes=Buffer.from(studio.export({...request,dialect:'card-v3',accept:true}).text!)
  const converted=decodeWorldInfo(bytes,'card-v3','review-copy')
  expect(converted.entries[0]).toMatchObject({content:'Edited',enabled:true,order:0,useRegex:false,settings:{scanDepth:null,caseSensitive:false}})
  const cardImport=studio.stage('owner',{dialect:'card-v2',text:JSON.stringify({name:'No IDs',extensions:{},entries:[
    {keys:['one'],content:'first',enabled:false,insertion_order:0,extensions:{sticky:null}},
    {keys:['two'],content:'second',enabled:true,insertion_order:1,extensions:{}}
  ]})})
  const bare=studio.confirm('owner',{ticket:cardImport.ticket,accept:true})
  const [a,b]=bare.entries.map(({advanced,...item})=>item)
  const reordered=studio.save({target:target(bare.summary),entries:[b,a]})
  expect(reordered.entries.map(item=>item.id)).toEqual([b!.id,a!.id])
  const stRequest={book:reordered.summary.id,revision:reordered.revision,dialect}
  expect(studio.export(stRequest).diagnostics.filter(item=>item.reason==='target-default')).toHaveLength(2)
  const wire=studio.export({...stRequest,accept:true}).text!
  expect(decodeWorldInfo(Buffer.from(wire),dialect,'copy').entries.map(item=>item.content)).toEqual(['second','first'])
})

test('extracts a copy without changing card content and pins revisions without changing production messages or manual memory',()=>{
  const repo=new MemoryRepository(),studio=new LorebookStudio(repo)
  const cards=new CharacterLibraryService(repo,()=>false)
  const embedded={name:'Signal routes',extensions:{},entries:[{keys:['harbor'],content:'NEVER-IN-PROMPT-ALMANAC',extensions:{},
    enabled:true,insertion_order:0}]}
  const fields:CharacterFields={kind:'character',name:'Keeper',description:'Keeps the beacon lit.',personality:'Patient',
    scenario:'At the dock',firstMessage:'Welcome',exampleDialogue:'',alternateGreetings:[],systemPrompt:'',postHistoryInstructions:'',
    creatorNotes:'',privateNotes:'',creator:'',characterVersion:'',lorebook:embedded,extensions:{},avatar:null,cover:null}
  const card=cards.save({fields,tags:[],collections:[]})
  const extraction=studio.extract('owner',{character:card.character.id,revision:card.revision.id,dialect:'card-v2'})
  const extracted=studio.confirm('owner',{ticket:extraction.ticket,accept:true})
  const app=new Narrative(repo,Date.now),chronicles=new ChronicleService(app,()=>false,()=>false),owner='owner'
  const branch=app.createSession(owner,{key:'memory',title:'Harbor',characterRevision:card.revision.id,presetFree:true})
  const preset=literalPreset(),presets=new PresetLibrary(repo)
  presets.save('Offline test preset',preset)
  presets.bindSession(branch,app.view(branch).configuration!.id,{preset:preset.preset,revision:preset.id,
    strategy:'native',order:preset.orders[0]!.id})
  const guard=app.view(branch).guard
  const memory=chronicles.saveMemory({session:branch,guard,expectedConfiguration:app.view(branch).configuration!.id,
    text:'Accepted branch memory',enabled:true})
  const settings=gatewaySettings(captureGateway([]))
  const plan=()=>prepareGeneration(app,owner,{key:randomUUID(),guard,mode:'normal',text:'Where is the harbor?'},settings).inspection.messages
  const baseline=plan()
  expect(JSON.stringify(baseline)).toContain('Accepted branch memory')
  const request={kind:'session',id:branch,expectedRevision:memory.configuration.id,
    pins:[{book:extracted.summary.id,revision:extracted.revision}]}
  const binding=studio.bind(request)
  expect(plan()).toEqual(baseline)
  expect(JSON.stringify(plan())).not.toContain('NEVER-IN-PROMPT-ALMANAC')
  expect(manualMemoryView(repo.read(),app.view(branch).configuration,repo.read().branches[branch]!)).toMatchObject({revision:memory.configuration.id,text:'Accepted branch memory'})
  expect(()=>studio.bind({...request,pins:[]})).toThrow('stale')
  const incompatible=studio.save({name:'Other',entries:[]})
  expect(()=>studio.bind({...request,expectedRevision:binding.revision,
    pins:[{book:incompatible.summary.id,revision:extracted.revision}]})).toThrow('invalid-lorebook-binding')
  const cardPin=studio.bind({kind:'character',id:card.character.id,expectedRevision:card.revision.id,pins:request.pins})
  expect(cards.editor(card.character.id).revision.fields.lorebook).toEqual(embedded)
  expect(app.view(branch).configuration?.characterRevision).toBe(card.revision.id)
  const updated=cards.save({id:card.character.id,expectedRevision:cardPin.revision,fields:{...fields,name:'Keeper updated'},tags:[],collections:[]})
  expect(repo.readLibrary().characterRevisions[updated.revision.id]?.lorebooks).toEqual(request.pins)
  const later=app.createSession(owner,{key:'later',title:'Later',characterRevision:updated.revision.id})
  expect(studio.binding({kind:'session',id:later}).pins).toEqual([])
  studio.archive({...target(extracted.summary),archived:true})
  expect(studio.binding({kind:'session',id:branch})).toEqual(binding)
  expect(studio.bind({...request,expectedRevision:binding.revision,pins:[]}).pins).toEqual([])
  expect(repo.read().sessionConfigurations[binding.revision]?.lorebooks).toEqual(request.pins)
  expect(plan()).toEqual(baseline)
})

test('SQLite verifies pins against immutable book ownership in writes and restored snapshots',()=>{
  const dir=directory(),file=join(dir,'pins.sqlite'),backup=join(dir,'backup.sqlite')
  const repo=new SqliteRepository(file)
  const studio=new LorebookStudio(repo),app=new Narrative(repo,Date.now)
  const session=app.createSession('owner',{key:'test-sqlite-pin',title:'SQLite pins'})
  const one=studio.save({name:'One',entries:[entry('One')]}),two=studio.save({name:'Two',entries:[entry('Two')]})
  const settings={kind:'session',id:session,expectedRevision:app.view(session).configuration!.id}
  expect(()=>studio.bind({...settings,pins:[{book:one.summary.id,revision:two.revision}]})).toThrow('invalid-lorebook-binding')
  const pins=[{book:two.summary.id,revision:two.revision},{book:one.summary.id,revision:one.revision}]
  const bound=studio.bind({...settings,pins})
  const edited=studio.save({target:target(one.summary),name:'One, revised',entries:[]})
  const reverted=studio.revert({...target(edited.summary),revision:one.revision})
  expect(reverted.entries[0]!.id).toBe(one.entries[0]!.id)
  studio.archive({...target(reverted.summary),archived:true})
  repo.backup(backup)
  repo.close()
  const reloaded=new SqliteRepository(backup)
  try{expect(new LorebookStudio(reloaded).binding({kind:'session',id:session})).toEqual(bound)}
  finally{reloaded.close()}
  const raw=new DatabaseSync(backup)
  const data=JSON.parse(String(raw.prepare('SELECT data FROM sessionConfigurations WHERE id=?').get(bound.revision)?.data))
  raw.prepare('UPDATE sessionConfigurations SET data=? WHERE id=?').run(JSON.stringify({...data,lorebooks:[{book:one.summary.id,revision:two.revision}]}),bound.revision)
  raw.close()
  expect(()=>restore(backup,join(dir,'invalid.sqlite'))).toThrow('invalid-lorebook-binding')
})

test('preset-free preparation keeps pinned constant lore inert after read-only simulation',()=>{
  const repo=new MemoryRepository(),studio=new LorebookStudio(repo),app=new Narrative(repo,Date.now)
  const branch=app.createSession('owner',{key:'inert',title:'Offline',presetFree:true})
  const saved=studio.save({name:'Signals',entries:[{keys:[],constant:true,enabled:true,content:'INERT-SIGNAL'}]})
  const pins=[{book:saved.summary.id,revision:saved.revision}]
  const settings=gatewaySettings(captureGateway([]))
  const preview=()=>prepareGeneration(app,'owner',{key:randomUUID(),guard:app.view(branch).guard,
    mode:'normal',text:'lantern'},settings).inspection.messages
  const before=preview()
  studio.bind({kind:'session',id:branch,expectedRevision:app.view(branch).configuration!.id,pins})
  const snapshot=repo.readLorebooks(),state=repo.read()
  expect(simulateLore(snapshot,{pins,budget:100},[]).blocks[0]?.content).toBe('INERT-SIGNAL')
  expect(repo.readLorebooks()).toEqual(snapshot)
  expect(repo.read()).toEqual(state)
  expect(preview()).toEqual(before)
  expect(JSON.stringify(before)).not.toContain('INERT-SIGNAL')
})
