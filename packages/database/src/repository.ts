import type { SqlDatabase } from './sql.ts'
import {validLoreDecision,loadLorebooks,lookupLorebook,migrateLorebooks,validateLorebookPins,validateLorebooks,writeLorebooks} from './lorebooks.ts'
import {removeItems,removeSession} from './removal.ts'
import {emptyLorebooks,type LibraryKind,type BackupRecord,type LorebookState} from '@tavern/core'
import {loadLibrary,migrateLibrary,validateLibrary,writeLibrary} from './library.ts'
import {loadPersonas,migratePersonas,validatePersonas,writePersonas} from './personas.ts'
import {loadPresets,migratePresets,validatePresets,validatePresetBindings,writePresets} from './presets.ts'
import {adoptChronicle,emptyPersonas,emptyPresets,type PresetRevision,type PresetState,type PersonaState, emptyLibrary,type LibraryState,emptyState, ensure, snapshot, type Repository, type State } from '@tavern/core'
import {loreBudget,loreBudgetLimit,loreInputLimit,modelContextLimit,validAuthorNote,validChatScenario,validGroup,validReplies,validLoreSettings,validManualMemoryText,validSummary,validFacts,validOwnerFact,validWorldPlan} from '@tavern/core'
import {checkReferences,references} from './references.ts'
import {guardedRead,openConnection,transaction} from './transaction.ts'
import {loadStory,loadTables,readAttemptBranch,readOverview,readStory,type Texts} from './story-reads.ts'
import {readMemoryHead,readMemoryReferences,readMemoryWindow} from './memory-window.ts'

type Table = keyof State
const tables = Object.keys(emptyState()) as Table[]
const schemaVersion=6
const allTables=[...tables,...Object.keys(emptyLibrary()),...Object.keys(emptyPersonas()),...Object.keys(emptyPresets()),...Object.keys(emptyLorebooks())]
const workspaceTables=new Set<Table>(['campaigns','sessions','sessionConfigurations'])
/** The tables a schema had. Records of a later table cannot come from it. */
const tablesOf=(schema:number)=>new Set<string>([
  ...tables.filter(table=>schema>=4||!workspaceTables.has(table)),
  ...schema>=2?Object.keys(emptyLibrary()):[],...schema>=3?Object.keys(emptyPersonas()):[],
  ...schema>=5?Object.keys(emptyPresets()):[],...schema>=6?Object.keys(emptyLorebooks()):[]
])
const immutable = new Set<Table>(['stories','revisions','snapshots','receipts','memories','sessionConfigurations'])
export type Fault = (stage: 'beforeSnapshot' | 'beforeCommit' | 'afterCommit') => void
const noop: Fault = () => {}
const encode = (value: unknown) => JSON.stringify(value)

/**
 * The first message of the line that leads to a message, with the checks of `pathTo`: every parent exists and no line runs
 * in a circle. It remembers the lines it has followed, so that all messages of a long chat cost one walk and not one each.
 */
function firstMessages(s:State){
  const known=new Map<string,string>()
  return (tip:string)=>{
    const walked=new Set<string>()
    let id=tip,first=known.get(id)
    while(first===undefined){
      const item=s.revisions[id]
      ensure(item&&!walked.has(id),'invalid-lineage')
      walked.add(id)
      if(item.parent===null)first=item.id
      else{id=item.parent;first=known.get(id)}
    }
    for(const step of walked)known.set(step,first)
    return first
  }
}
function validate(old: State, s: State, importing=false) {
  for (const table of tables) {
    for (const [key, value] of Object.entries(old[table])) {
      ensure(Object.hasOwn(s[table], key), 'record-removed')
      // A write hands over the same object for a row that did not change.
      if (immutable.has(table)) ensure(value === s[table][key] || encode(value) === encode(s[table][key]), 'immutable')
    }
  }
  for (const [id, story] of Object.entries(s.stories)) {
    ensure(id === story.id && s.revisions[story.root]?.story === id && s.revisions[story.root]?.parent === null, 'invalid-root')
  }
  for(const [id,campaign] of Object.entries(s.campaigns))ensure(id===campaign.id,'invalid-campaign')
  for(const [id,session] of Object.entries(s.sessions)){
    const config=s.sessionConfigurations[session.configuration]
    ensure(id===session.id&&s.stories[id]&&s.campaigns[session.campaign]&&config?.session===id,'invalid-session')
    const prior=old.sessions[id]
    if(prior&&prior.configuration!==session.configuration)
      ensure(config.prior===prior.configuration,'invalid-configuration-head')
  }
  for(const [id,config] of Object.entries(s.sessionConfigurations)){
    ensure(id===config.id&&s.sessions[config.session],'invalid-configuration')
    const prior=config.prior?s.sessionConfigurations[config.prior]:undefined
    ensure(config.prior===null?config.number===1:
      prior?.session===config.session&&config.number===prior.number+1,'invalid-configuration-lineage')
    if(config.loreConsent!==undefined)ensure(prior&&config.lorebooks?.length&&
      encode(prior.lorebooks)===encode(config.lorebooks)&&
      (config.loreConsent===id||config.loreConsent===prior.loreConsent),'invalid-lorebook-binding')
    if(!old.sessionConfigurations[id]&&config.loreSettings!==undefined)
      ensure(validLoreSettings(config.loreSettings),'invalid-lorebook-binding')
    if(!old.sessionConfigurations[id]&&config.authorNote!==undefined)ensure(validAuthorNote(config.authorNote),'invalid-author-note')
    if(!old.sessionConfigurations[id]&&config.scenario!==undefined)ensure(validChatScenario(config.scenario),'invalid-text')
    if(!old.sessionConfigurations[id]&&config.automaticMemory!==undefined)ensure(typeof config.automaticMemory==='boolean','invalid-automatic-memory')
    if(!old.sessionConfigurations[id]&&config.worldState!==undefined)ensure(typeof config.worldState==='boolean','invalid-world-state')
    if(!old.sessionConfigurations[id]&&config.group!==undefined)ensure(config.characterRevision&&validGroup(config.group),'invalid-group')
    if(!old.sessionConfigurations[id]&&config.replies!==undefined)ensure(validReplies(config.replies),'invalid-group')
    if(!old.sessionConfigurations[id]&&config.manualMemory!==undefined){
      const memory=config.manualMemory
      ensure(prior&&memory&&typeof memory==='object'&&Object.keys(memory).length===4&&
        typeof memory.branch==='string'&&Object.hasOwn(s.branches,memory.branch)&&s.branches[memory.branch]?.story===config.session&&
        typeof memory.anchor==='string'&&Object.hasOwn(s.revisions,memory.anchor)&&s.revisions[memory.anchor]?.story===config.session&&
        validManualMemoryText(memory.text)&&typeof memory.enabled==='boolean'&&(!memory.enabled||!!memory.text.trim()),
        'invalid-manual-memory')
    }
  }
  const firstMessage = firstMessages(s)
  for (const [id, r] of Object.entries(s.revisions)) {
    const snap = s.snapshots[id]
    ensure(r.id === id && snap && encode(snapshot(id, snap.coins)) === encode(snap), 'invalid-snapshot')
    ensure(s.stories[r.story] && (r.parent === null ? s.stories[r.story]?.root === id :
      s.revisions[r.parent]?.story === r.story), 'invalid-parent')
    if (r.derived) {
      const prior = s.revisions[r.derived]
      ensure(prior && prior.slot === r.slot && prior.parent === r.parent && prior.story === r.story, 'invalid-derivation')
    }
    if (!old.revisions[id]) ensure(firstMessage(id) === s.stories[r.story]?.root, 'invalid-path')
    if(r.speaker!==undefined&&!old.revisions[id])ensure(typeof r.speaker==='string'&&r.role==='assistant'&&!r.attempt,'invalid-character-binding')
    if(r.author!==undefined&&!old.revisions[id])ensure(typeof r.author==='string'&&!!r.author.trim()&&r.author.length<=120&&
      r.role==='assistant'&&!r.attempt&&r.speaker===undefined,'invalid-character-binding')
    if (r.attempt) ensure(s.candidates[r.attempt]?.revision === id && s.attempts[r.attempt]?.status === 'accepted', 'invalid-publication')
  }
  ensure(Object.keys(s.snapshots).length === Object.keys(s.revisions).length, 'orphan-snapshot')
  for (const [key, b] of Object.entries(s.branches)) {
    const prev = old.branches[key]
    ensure(b.branch === key && s.revisions[b.head]?.story === b.story && s.revisions[b.fork]?.story === b.story &&
      (!b.source || s.branches[b.source]?.story === b.story), 'invalid-branch')
    ensure(Number.isSafeInteger(b.epoch) && b.epoch >= 0, 'invalid-epoch')
    if(b.label!==undefined)ensure(typeof b.label==='string'&&!!b.label.trim()&&b.label.length<=120,'invalid-branch')
    if(b.omitted!==undefined)ensure(Object.entries(b.omitted).every(([id,how])=>(how==='hidden'||how==='removed')&&
      Object.hasOwn(s.revisions,id)&&s.revisions[id]!.story===b.story&&s.revisions[id]!.parent!==null)&&b.omitted[b.head]!=='removed','invalid-branch')
    if(b.edited!==undefined)ensure(Object.entries(b.edited).every(([id,version])=>{
      const own=Object.hasOwn(s.revisions,id)?s.revisions[id]:undefined,text=Object.hasOwn(s.revisions,version)?s.revisions[version]:undefined
      return own?.parent&&own.story===b.story&&text?.kind==='edit'&&text.derived===id
    }),'invalid-branch')
    if (prev && encode(b) !== encode(prev)) {
      ensure(prev.story === b.story && b.epoch === prev.epoch + 1, 'invalid-epoch')
      ensure(s.jobs[key + ':' + b.epoch]?.source === b.head, 'missing-job')
    }
  }
  for (const [id,a] of Object.entries(s.attempts)) {
    const b = s.branches[a.branch]
    ensure(id === a.id && b && s.revisions[a.base]?.story === b.story && s.revisions[a.head]?.story === b.story, 'invalid-attempt')
    if(a.configuration)ensure(s.sessionConfigurations[a.configuration]?.session===b.story,'invalid-attempt-configuration')
    const prior = old.attempts[id]
    if(a.guidance!==undefined)ensure(typeof a.guidance==='string'&&!!a.guidance&&a.guidance.length<=1000&&a.mode==='regenerate'&&
      (!prior||prior.guidance===a.guidance),'invalid-attempt')
    if(a.speaker!==undefined)ensure(typeof a.speaker==='string'&&(!prior||prior.speaker===a.speaker)&&
      s.sessionConfigurations[a.configuration??'']?.group,'invalid-attempt-configuration')
    if(a.modelPlan)ensure(a.configuration===a.modelPlan.configuration&&/^[a-f0-9]{64}$/.test(a.modelPlan.digest)&&
      a.modelPlan.profile.id===a.modelPlan.effective.profile.id&&a.modelPlan.profile.revision===a.modelPlan.effective.profile.revision&&
      (!a.compilation||a.compilation.planDigest===a.modelPlan.digest&&a.compilation.model?.revision===a.modelPlan.profile.revision),
      'invalid-attempt-configuration')
    if(a.lorePlan!==undefined){
      const plan=a.lorePlan,config=s.sessionConfigurations[a.configuration??'']
      const runtime=plan?.runtime, ceiling=runtime?.inputLimit
      const modern=ceiling!==undefined, settings=runtime?.settings
      const modelLimit=a.modelPlan?.budget.inputLimit
      const bound=a.compilation?.effectiveSettings
      const boundLimit=typeof bound?.contextLimit==='number'&&typeof bound.output==='number'
        ?loreInputLimit(Math.min(bound.contextLimit-bound.output,typeof bound.inputCeiling==='number'?bound.inputCeiling:Infinity))
        :modelContextLimit
      const historicalLimit=settings===undefined?512:modelContextLimit
      ensure(config?.loreConsent&&plan?.runtime?.consent===config.loreConsent&&Object.keys(plan).length===3&&
        (modern?Object.keys(runtime).length===7&&validLoreSettings(settings)&&
          Number.isSafeInteger(ceiling)&&ceiling>=0&&ceiling<=boundLimit&&
          (modelLimit===undefined||ceiling===loreInputLimit(modelLimit)):
          settings===undefined?Object.keys(runtime).length===5:
            (importing||!!prior)&&Object.keys(runtime).length===6&&validLoreSettings(settings))&&
        encode(plan.runtime.pins)===encode(config.lorebooks)&&
        a.mode!=='impersonate'&&!a.completeTrackers&&/^[a-f0-9]{64}$/.test(plan.digest)&&/^[a-f0-9]{64}$/.test(plan.payload)&&
        (!a.compilation||a.compilation.planDigest===plan.digest)&&(!a.modelPlan||a.modelPlan.digest===plan.digest)&&
        (!a.manualMemoryPlan||a.manualMemoryPlan.digest===plan.digest)&&
        Number.isSafeInteger(runtime.budget)&&runtime.budget>=0&&
        (modern?runtime.budget===loreBudget(settings,ceiling):settings===undefined?runtime.budget===512:runtime.budget<=loreBudgetLimit)&&
        Number.isSafeInteger(plan.runtime.used)&&plan.runtime.used>=0&&
        // Legacy plans had a fixed 512 budget and no budget bypass.
        runtime.used<=(ceiling??historicalLimit)&&
        Array.isArray(plan.runtime.decisions)&&plan.runtime.decisions.length<=1024&&
        // The planner adds exactly the admitted costs; entries that ignore the lore budget are counted too, and
        // the planner caps them at the prompt input left after output, so this sum is the coherent bound.
        plan.runtime.decisions.every(row=>validLoreDecision(row)&&
          (row.reason!=='included'||row.cost!==null&&row.cost>0&&row.cost<=(ceiling??historicalLimit))&&
          config.lorebooks?.some(pin=>pin.book===row.book&&pin.revision===row.revision)&&
          (row.final==='included'?Number.isSafeInteger(row.position)&&row.position!>=0:row.position===null))&&
        plan.runtime.used===plan.runtime.decisions.reduce((sum,row)=>sum+(row.reason==='included'?row.cost!:0),0),
        'invalid-attempt-configuration')
    }
    if(a.manualMemoryPlan!==undefined){
      const memory=a.manualMemoryPlan
      ensure(a.configuration&&memory&&Object.keys(memory).length===2&&typeof memory.digest==='string'&&typeof memory.payload==='string'&&
        /^[a-f0-9]{64}$/.test(memory.digest)&&/^[a-f0-9]{64}$/.test(memory.payload)&&
        (!a.compilation||a.compilation.planDigest===memory.digest)&&(!a.modelPlan||a.modelPlan.digest===memory.digest),'invalid-attempt-configuration')
    }
    if(a.worldPlan!==undefined&&!prior)ensure(a.configuration&&validWorldPlan(a.worldPlan)&&a.worldPlan.lines.every(row=>row.sources.every(id=>s.revisions[id]?.story===b.story))&&
      (!a.compilation||a.compilation.planDigest===a.worldPlan.digest)&&(!a.modelPlan||a.modelPlan.digest===a.worldPlan.digest),'invalid-attempt-configuration')
    if(prior)ensure(encode(prior.worldPlan)===encode(a.worldPlan)&&prior.configuration===a.configuration&&encode(prior.lorePlan)===encode(a.lorePlan)&&encode(prior.manualMemoryPlan)===encode(a.manualMemoryPlan)&&encode(prior.compilation)===encode(a.compilation)&&
      encode(prior.modelPlan)===encode(a.modelPlan),'immutable-attempt-configuration')
    if (prior && ['accepted','cancelled','failed','discarded','stale','interrupted'].includes(prior.status)) {
      ensure(encode(prior) === encode(a) && encode(old.candidates[id]) === encode(s.candidates[id]), 'terminal-attempt')
    }
  }
  for (const [id,c] of Object.entries(s.candidates)) ensure(c.attempt === id && s.attempts[id] &&
    (!c.revision || s.revisions[c.revision]?.attempt === id), 'invalid-candidate')
  for (const j of Object.values(s.jobs)) ensure(s.branches[j.branch]?.story === s.revisions[j.source]?.story && j.source === j.head, 'invalid-job')
  for (const m of Object.values(s.memories)) ensure(m.sources.length && m.sources.every(id => s.revisions[id]), 'invalid-evidence')
  for (const [id,m] of Object.entries(s.memories)) if (m.version === 2 && !old.memories[id]) ensure(m.id === id && validSummary(s,m), 'invalid-summary')
    else if (m.version === 3 && !old.memories[id]) ensure(m.id === id && (m.kind === 'facts' ? validFacts(s,m) : validOwnerFact(s,m)), 'invalid-facts')
}

export class MemoryRepository implements Repository {
  private state = emptyState()
  private library = emptyLibrary()
  private personas = emptyPersonas()
  private presets = emptyPresets()
  private lorebooks = emptyLorebooks()
  private writing = false
  constructor(private fault: Fault = noop) {}
  read() { return structuredClone(this.state) }
  write<T>(change: (s: State) => T): T {
    ensure(!this.writing, 'nested-transaction')
    this.writing = true
    try {
      const draft = this.read()
      const result = change(draft)
      ensure(!(result instanceof Promise), 'async-transaction')
      validate(this.state, draft)
      validatePresetBindings(draft,id=>this.presets.presetRevisions[id])
      for(const config of Object.values(draft.sessionConfigurations))
        if(!this.state.sessionConfigurations[config.id])validateLorebookPins(config.lorebooks,id=>this.lorebooks.lorebookRevisions[id])
      this.fault('beforeSnapshot')
      this.fault('beforeCommit')
      this.state = structuredClone(draft)
      this.fault('afterCommit')
      return result
    } finally { this.writing = false }
  }
  readLibrary(){return structuredClone(this.library)}
  writeLibrary<T>(change:(draft:LibraryState)=>T):T {
    ensure(!this.writing,'nested-transaction')
    this.writing=true
    try{
      const draft=this.readLibrary()
      const result=change(draft)
      ensure(!(result instanceof Promise),'async-transaction')
      validateLibrary(this.library,draft)
      for(const revision of Object.values(draft.characterRevisions))
        if(!this.library.characterRevisions[revision.id])validateLorebookPins(revision.lorebooks,id=>this.lorebooks.lorebookRevisions[id])
      this.library=structuredClone(draft)
      return result
    }finally{this.writing=false}
  }
  readPersonas(){return structuredClone(this.personas)}
  writePersonas<T>(change:(state:PersonaState)=>T):T {
    ensure(!this.writing,'nested-transaction')
    this.writing=true
    try{
      const draft=this.readPersonas()
      const result=change(draft)
      ensure(!(result instanceof Promise),'async-transaction')
      validatePersonas(this.personas,draft)
      this.personas=structuredClone(draft)
      return result
    }finally{this.writing=false}
  }
  readPresets(){return structuredClone(this.presets)}
  writePresets<T>(change:(state:PresetState)=>T):T {
    ensure(!this.writing,'nested-transaction')
    this.writing=true
    try{
      const draft=this.readPresets()
      const result=change(draft)
      ensure(!(result instanceof Promise),'async-transaction')
      validatePresets(this.presets,draft)
      this.presets=structuredClone(draft)
      return result
    }finally{this.writing=false}
  }
  readLorebooks(){return structuredClone(this.lorebooks)}
  writeLorebooks<T>(change:(state:LorebookState)=>T):T{
    ensure(!this.writing,'nested-transaction')
    this.writing=true
    try{
      const draft=this.readLorebooks()
      const result=change(draft)
      ensure(!(result instanceof Promise),'async-transaction')
      validateLorebooks(this.lorebooks,draft)
      this.lorebooks=structuredClone(draft)
      return result
    }finally{this.writing=false}
  }
  writeLibraryLorebooks<T>(change:(library:LibraryState,lorebooks:LorebookState)=>T):T{
    ensure(!this.writing,'nested-transaction')
    this.writing=true
    try{
      const library=this.readLibrary(),books=this.readLorebooks()
      const result=change(library,books)
      ensure(!(result instanceof Promise),'async-transaction')
      validateLorebooks(this.lorebooks,books)
      validateLibrary(this.library,library)
      for(const revision of Object.values(library.characterRevisions))
        if(!this.library.characterRevisions[revision.id])validateLorebookPins(revision.lorebooks,id=>books.lorebookRevisions[id])
      this.fault('beforeCommit')
      this.lorebooks=structuredClone(books)
      this.library=structuredClone(library)
      return result
    }finally{this.writing=false}
  }
  close() {}
}

/**
 * Brings the stored records of an older schema to the current one, once every current table exists. A database
 * being opened and a backup being restored both pass here, so a schema change that converts data belongs here.
 */
function convertRecords(db:SqlDatabase,from:number){
  if(from<4){
    const state=load(db)
    for(const story of Object.values(state.stories))adoptChronicle(state,story)
    for(const attempt of Object.values(state.attempts)){
      const branch=state.branches[attempt.branch]
      const session=branch&&state.sessions[branch.story]
      if(session)session.lastOpened=Math.max(session.lastOpened,attempt.created)
    }
    for(const table of workspaceTables){
      const insert=db.prepare('INSERT INTO '+table+'(id,data) VALUES (?,?)')
      for(const [id,data] of Object.entries(state[table]))insert.run(id,encode(data))
    }
  }
}
function migrate(db: SqlDatabase) {
  const v = db.prepare('PRAGMA user_version').get()?.user_version
  ensure(v === 0 || v === 1 || v === 2 || v === 3 || v === 4 || v === 5 || v === 6, 'unsupported-version')
  if (v === 6) return
  if(v===0)ensure(!db.prepare("SELECT name FROM sqlite_master WHERE type='table'").get(), 'unknown-database')
  transaction(db,'write',()=>{
    if(v!==0)verify(db,true)
    if(v===0){
      for (const t of tables.filter(t=>!workspaceTables.has(t))) {
        const links = Object.entries(references[t] ?? {}).map(([key, target]) =>
          ", " + key + " TEXT GENERATED ALWAYS AS (json_extract(data, '$." + key + "')) STORED REFERENCES " +
          target + "(id) DEFERRABLE INITIALLY DEFERRED").join('')
        db.exec('CREATE TABLE ' + t + '(id TEXT PRIMARY KEY, data TEXT NOT NULL CHECK(json_valid(data))' + links + ') STRICT')
      }
      db.exec('CREATE INDEX ancestry ON revisions(story,parent); CREATE UNIQUE INDEX once_per_attempt ON revisions(attempt)')
    }
    if(v<2)migrateLibrary(db)
    if(v<3)migratePersonas(db)
    if(v<4)for(const table of workspaceTables)
      db.exec('CREATE TABLE '+table+'(id TEXT PRIMARY KEY, data TEXT NOT NULL CHECK(json_valid(data))) STRICT')
    if(v<5)migratePresets(db)
    migrateLorebooks(db)
    convertRecords(db,v)
    db.exec('PRAGMA user_version=6')
  })
}
function load(db: SqlDatabase,previous=false) {
  return loadTables(db,previous?tables.filter(t=>!workspaceTables.has(t)):tables)
}
type Change={table:Table;id:string;data:string;before?:string}
/** What a change did, against the stored text. In `old`, a row that did not change is the object of `state`: only the others need a second copy. */
function compare(texts:Texts,state:State){
  const old=emptyState(),changes:Change[]=[]
  for(const table of tables){
    const rows:Record<string,unknown>=state[table],stored=texts.get(table)??new Map<string,string>()
    Object.assign(old,{[table]:Object.fromEntries([...stored].map(([id,text])=>{
      const value=Object.hasOwn(rows,id)?rows[id]:undefined
      const data=encode(value)
      if(data===text)return [id,value]
      // A restored backup may have stored the same record with other spacing.
      const prior:unknown=JSON.parse(text)
      if(data===encode(prior))return [id,value]
      changes.push({table,id,data,before:text})
      return [id,prior]
    }))})
    for(const [id,value] of Object.entries(rows))if(!stored.has(id))changes.push({table,id,data:encode(value)})
  }
  return {old,changes}
}
export function verify(db: SqlDatabase,allowPrevious=false) {
  const version=db.prepare('PRAGMA user_version').get()?.user_version
  ensure(version===6||(allowPrevious&&(version===1||version===2||version===3||version===4||version===5)),'unsupported-version')
  ensure(db.prepare('PRAGMA integrity_check').get()?.integrity_check === 'ok' && !db.prepare('PRAGMA foreign_key_check').get(), 'integrity')
  const narrative=load(db,Number(version)<4)
  validate(emptyState(),narrative,true)
  const presets=Number(version)>=5?loadPresets(db):emptyPresets()
  const lorebooks=version===6?loadLorebooks(db):emptyLorebooks()
  validateLorebooks(emptyLorebooks(),lorebooks)
  const lookup=(id:string)=>lorebooks.lorebookRevisions[id]
  for(const config of Object.values(narrative.sessionConfigurations))validateLorebookPins(config.lorebooks,lookup)
  validatePresets(emptyPresets(),presets)
  validatePresetBindings(narrative,id=>presets.presetRevisions[id])
  if(Number(version)>=2){
    const library=loadLibrary(db)
    validateLibrary(emptyLibrary(),library)
    for(const revision of Object.values(library.characterRevisions))validateLorebookPins(revision.lorebooks,lookup)
    for(const story of Object.values(narrative.stories))
      ensure(!story.characterRevision||Object.hasOwn(library.characterRevisions,story.characterRevision),'invalid-character-binding')
    for(const config of Object.values(narrative.sessionConfigurations))
      ensure([config.characterRevision,...(config.group??[]).map(member=>member.revision)]
        .every(revision=>!revision||Object.hasOwn(library.characterRevisions,revision)),'invalid-character-binding')
    for(const attempt of Object.values(narrative.attempts))
      ensure(!attempt.speaker||Object.hasOwn(library.characterRevisions,attempt.speaker),'invalid-character-binding')
    for(const message of Object.values(narrative.revisions))
      ensure(!message.speaker||Object.hasOwn(library.characterRevisions,message.speaker),'invalid-character-binding')
    for(const campaign of Object.values(narrative.campaigns))
      ensure((!campaign.character||Object.hasOwn(library.characters,campaign.character))&&(!campaign.defaultCharacterRevision||
        library.characterRevisions[campaign.defaultCharacterRevision]?.character===campaign.character),'invalid-campaign-character')
  }
  if(Number(version)>=3){
    const personas=loadPersonas(db)
    validatePersonas(emptyPersonas(),personas)
    for(const story of Object.values(narrative.stories))
      ensure(!story.persona||Object.hasOwn(personas.personaRevisions,story.persona.revision),'invalid-persona-binding')
    for(const config of Object.values(narrative.sessionConfigurations))
      ensure(!config.persona||Object.hasOwn(personas.personaRevisions,config.persona.revision),'invalid-persona-binding')
    for(const campaign of Object.values(narrative.campaigns))
      ensure(!campaign.defaultPersonaRevision||Object.hasOwn(personas.personaRevisions,campaign.defaultPersonaRevision),'invalid-campaign-persona')
  }
}
/** The SQLite repository over any synchronous SQLite connection. It takes ownership of `db`. */
export class SqlRepository implements Repository {
  constructor(protected readonly db: SqlDatabase, private fault: Fault = noop, exclusive = false) {
    try {
      this.db.exec('PRAGMA synchronous=FULL; PRAGMA trusted_schema=OFF')
      if (exclusive) this.db.exec('PRAGMA locking_mode=EXCLUSIVE; BEGIN EXCLUSIVE; COMMIT')
      openConnection(this.db)
      migrate(this.db)
      verify(this.db)
    } catch (error) {
      try { this.db.close() } catch {/* The first error says what went wrong. */}
      throw error
    }
  }
  read() {
    return transaction(this.db,'read',()=>load(this.db))
  }
  readStory(branch:string,receipts?:readonly string[]){return readStory(this.db,branch,receipts)}
  readAttemptBranch(attempt:string){return guardedRead(this.db,()=>readAttemptBranch(this.db,attempt))}
  readOverview(){return readOverview(this.db)}
  readMemoryWindow(branch:string,limit:number){return readMemoryWindow(this.db,branch,limit)}
  readMemoryHead(branch:string){return guardedRead(this.db,()=>readMemoryHead(this.db,branch))}
  readMemoryReferences(branch:string,cursor:string,stop:string|null){return readMemoryReferences(this.db,branch,cursor,stop)}
  write<T>(change: (s: State) => T): T {
    return this.change(texts=>loadTables(this.db,tables,texts),change)
  }
  /**
   * A write that sees and validates one story. The rest of the library cannot change here: only loaded rows are updated,
   * and a new row with an id that is taken elsewhere fails the insert, which undoes everything.
   */
  writeStory<T>(branch:string,change:(s:State)=>T,receipts:readonly string[]=[]):T{
    return this.change(texts=>loadStory(this.db,branch,receipts,texts),change)
  }
  private change<T>(load:(texts:Texts)=>State,change:(s:State)=>T):T{
    const result = transaction(this.db,'write-late-references',()=>this.save(load,change))
    this.fault('afterCommit')
    return result
  }
  private save<T>(load:(texts:Texts)=>State,change:(s:State)=>T):T{
    const db = this.db
    const texts:Texts = new Map(), state = load(texts)
    const result = change(state)
    ensure(!(result instanceof Promise), 'async-transaction')
    const {old,changes} = compare(texts,state)
    validate(old,state)
    const bindings=new Map<string,PresetRevision|undefined>()
    validatePresetBindings(state,id=>{
      if(!bindings.has(id)){
        const row=db.prepare('SELECT data FROM presetRevisions WHERE id=?').get(id)
        bindings.set(id,row?JSON.parse(String(row.data)) as PresetRevision:undefined)
      }
      return bindings.get(id)
    })
    for(const config of Object.values(state.sessionConfigurations))
      if(!old.sessionConfigurations[config.id])validateLorebookPins(config.lorebooks,id=>lookupLorebook(db,id))
    for (const t of tables) {
      if (t === 'snapshots') this.fault('beforeSnapshot')
      for (const {table,id,data,before} of changes) {
        if (table !== t) continue
        if (before === undefined) db.prepare('INSERT INTO '+t+'(id,data) VALUES (?,?)').run(id,data)
        else {
          const update = db.prepare('UPDATE '+t+' SET data=? WHERE id=? AND data=?').run(data,id,before)
          ensure(update.changes === 1, 'stale')
        }
      }
    }
    checkReferences(db,changes)
    this.fault('beforeCommit')
    return result
  }
  readonly recordSchema=schemaVersion
  exportRecords(){
    const records=transaction(this.db,'read',()=>allTables.flatMap(table=>this.db.prepare('SELECT id,data FROM '+table+' ORDER BY rowid').all()
      .map((row):BackupRecord=>({table,id:String(row.id),data:String(row.data)}))))
    return {schema:schemaVersion,records}
  }
  replaceRecords(records:readonly BackupRecord[],schema=schemaVersion){
    const db=this.db
    ensure(Number.isSafeInteger(schema)&&schema>=1&&schema<=schemaVersion,'unsupported-version')
    const known=tablesOf(schema)
    ensure(records.every(record=>known.has(record.table)),'unknown-table')
    // Verify checks every reference before the commit.
    transaction(db,'write-late-references',()=>{
      for(const table of allTables)db.exec('DELETE FROM '+table)
      for(const {table,id,data} of records)db.prepare('INSERT INTO '+table+'(id,data) VALUES (?,?)').run(id,data)
      convertRecords(db,schema)
      // The same checks as opening a database: integrity, references, ancestry and bindings.
      verify(db)
      this.fault('beforeCommit')
    })
  }
  removeItems(kind:LibraryKind,ids:readonly string[],context:{now:number;nextId:()=>string}){
    return this.remove(db=>removeItems(db,allTables,kind,ids,context))
  }
  removeSession(session:string){this.remove(db=>removeSession(db,allTables,session))}
  private remove<T>(change:(db:SqlDatabase)=>T):T{
    const db=this.db
    return transaction(db,'write',()=>{
      const result=change(db)
      // A missed reference would keep the database from opening again, so check everything before the commit.
      verify(db)
      this.fault('beforeCommit')
      return result
    })
  }
  readLibrary(){return guardedRead(this.db,()=>loadLibrary(this.db))}
  writeLibrary<T>(change:(draft:LibraryState)=>T):T {
    return this.writeAggregate(loadLibrary,(db,before,after)=>{
      for(const revision of Object.values(after.characterRevisions))
        if(!before.characterRevisions[revision.id])validateLorebookPins(revision.lorebooks,id=>lookupLorebook(db,id))
      writeLibrary(db,before,after)
    },change)
  }
  readPersonas(){return guardedRead(this.db,()=>loadPersonas(this.db))}
  writePersonas<T>(change:(draft:PersonaState)=>T):T {
    return this.writeAggregate(loadPersonas,writePersonas,change)
  }
  readPresets(){return guardedRead(this.db,()=>loadPresets(this.db))}
  writePresets<T>(change:(draft:PresetState)=>T):T {
    return this.writeAggregate(loadPresets,writePresets,change)
  }
  readLorebooks(){
    return transaction(this.db,'read',()=>loadLorebooks(this.db))
  }
  writeLorebooks<T>(change:(draft:LorebookState)=>T):T{
    return this.writeAggregate(loadLorebooks,writeLorebooks,change)
  }
  writeLibraryLorebooks<T>(change:(library:LibraryState,lorebooks:LorebookState)=>T):T{
    type Both={library:LibraryState;lorebooks:LorebookState}
    return this.writeAggregate<Both,T>(db=>({library:loadLibrary(db),lorebooks:loadLorebooks(db)}),(db,before,after)=>{
      // Books first, so new character pins resolve against the same uncommitted transaction.
      writeLorebooks(db,before.lorebooks,after.lorebooks)
      for(const revision of Object.values(after.library.characterRevisions))
        if(!before.library.characterRevisions[revision.id])validateLorebookPins(revision.lorebooks,id=>lookupLorebook(db,id))
      writeLibrary(db,before.library,after.library)
      this.fault('beforeCommit')
    },draft=>change(draft.library,draft.lorebooks))
  }
  private writeAggregate<S,T>(load:(db:SqlDatabase)=>S,save:(db:SqlDatabase,before:S,after:S)=>void,change:(draft:S)=>T):T {
    const db=this.db
    return transaction(db,'write',()=>{
      const previous=load(db)
      const draft=structuredClone(previous)
      const result=change(draft)
      ensure(!(result instanceof Promise),'async-transaction')
      save(db,previous,draft)
      return result
    })
  }
  close() { this.db.close() }
}
/** Ends the replies that were still running when the app stopped. Gives what is stored afterwards. */
export function recover(repo: Repository):State {
  const state = repo.read()
  // A write reads, compares and checks the whole library again: only when there is something to change.
  if (!Object.values(state.attempts).some(attempt => attempt.status === 'running')) return state
  repo.write(s => {
    for (const a of Object.values(s.attempts)) {
      if (a.status === 'running') { a.status = 'interrupted'; a.reason = 'restart'; a.prefix = '' }
    }
  })
  return repo.read()
}
export {commitUnconfirmed} from './transaction.ts'
export type { SqlDatabase, SqlRow, SqlStatement, SqlValue } from './sql.ts'
