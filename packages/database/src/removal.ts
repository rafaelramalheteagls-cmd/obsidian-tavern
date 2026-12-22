import type {SqlDatabase} from './sql.ts'
import {ensure,unfiledCampaign,type Attempt,type Branch,type Job,type Memory,type Receipt,type Revision,type Session,type SessionConfiguration,type State,type Campaign,type Character,type CharacterRevision,type LibraryKind,type LorebookPin,type Persona,type RemovalResult} from '@tavern/core'
import {readRecords} from './library.ts'

// Table and owner field of each kind's revisions.
const kinds={characters:['characterRevisions','character'],personas:['personaRevisions','persona'],
  presets:['presetRevisions','preset'],lorebooks:['lorebookRevisions','book']} as const
const kindNames=Object.keys(kinds) as LibraryKind[]
type Item={id:string;revision:string;archived?:boolean;deleted?:boolean;epoch?:number}

/** Every text in a record, keys included: whatever field points at an item, its id shows up here. */
function* texts(value:unknown):Generator<string>{
  if(typeof value==='string')yield value
  else if(Array.isArray(value))for(const item of value)yield* texts(item)
  else if(value&&typeof value==='object')for(const [key,item] of Object.entries(value)){yield key;yield* texts(item)}
}

/**
 * Deletes library items inside the caller's transaction. Nothing new can use them afterwards, but accepted history
 * stays whole: an item whose revisions a chat still names is only hidden (`deleted`), and is erased by a later
 * removal once nothing names it.
 */
export function removeItems(db:SqlDatabase,tables:readonly string[],kind:LibraryKind,ids:readonly string[],
  {now,nextId}:{now:number;nextId:()=>string}):RemovalResult{
  const put=(table:string,id:string,value:unknown)=>
    db.prepare('UPDATE '+table+' SET data=? WHERE id=?').run(JSON.stringify(value),id)
  const items=readRecords<Item>(db,kind),chosen=new Set(ids)
  const [revisionTable,ownerField]=kinds[kind]
  const revisions=new Set(Object.entries(readRecords<Record<string,unknown>>(db,revisionTable))
    .filter(([,row])=>chosen.has(String(row[ownerField]))).map(([id])=>id))
  for(const id of chosen){
    const item=Object.hasOwn(items,id)?items[id]:undefined
    ensure(item&&!item.deleted,'unknown-library-item')
    put(kind,id,{...item,archived:true,deleted:true,...(item.epoch===undefined?{}:{epoch:item.epoch+1})})
  }

  // Defaults and links for new chats let go of the item. Sessions are history and keep what they use.
  for(const [id,campaign] of Object.entries(readRecords<Campaign>(db,'campaigns'))){
    const next={...campaign}
    if(kind==='characters'&&campaign.character&&chosen.has(campaign.character)){next.character=null;next.defaultCharacterRevision=null}
    if(kind==='personas'&&campaign.defaultPersonaRevision&&revisions.has(campaign.defaultPersonaRevision))next.defaultPersonaRevision=null
    if(kind==='presets'&&campaign.defaultPreset&&chosen.has(campaign.defaultPreset.preset))next.defaultPreset=null
    if(JSON.stringify(next)!==JSON.stringify(campaign))put('campaigns',id,{...next,updated:Math.max(now,campaign.updated+1)})
  }
  if(kind==='personas')for(const [id,value] of Object.entries(readRecords<{persona:string|null}>(db,'personaDefaults')))
    if(value.persona&&chosen.has(value.persona))put('personaDefaults',id,{...value,persona:null})
  if(kind==='characters')for(const [id,persona] of Object.entries(readRecords<Persona>(db,'personas')))
    if(persona.connectedCharacters?.some(character=>chosen.has(character)))
      put('personas',id,{...persona,connectedCharacters:persona.connectedCharacters.filter(character=>!chosen.has(character))})
  if(kind==='lorebooks'){
    const cards=readRecords<CharacterRevision>(db,'characterRevisions')
    for(const [id,character] of Object.entries(readRecords<Character>(db,'characters'))){
      const head=cards[character.revision]!,keep=(pin:LorebookPin)=>!chosen.has(pin.book)
      if(character.deleted||!head.lorebooks||head.lorebooks.every(keep))continue
      const revision=nextId()
      db.prepare('INSERT INTO characterRevisions(id,data) VALUES (?,?)').run(revision,JSON.stringify(
        {...head,id:revision,prior:head.id,number:head.number+1,created:now,lorebooks:head.lorebooks.filter(keep)}))
      put('characters',id,{...character,revision})
    }
  }

  const kept=eraseUnused(db,tables)
  return {removed:chosen.size,kept:[...chosen].filter(id=>kept.has(kind+' '+id)).length}
}

/** Erases every hidden item that nothing outside the hidden ones still reaches. Returns those that stay. */
function eraseUnused(db:SqlDatabase,tables:readonly string[]){
  const owner=new Map<string,string>()
  for(const each of kindNames){
    const [table,field]=kinds[each]
    const hidden=new Set(Object.values(readRecords<Item>(db,each)).filter(item=>item.deleted).map(item=>item.id))
    for(const id of hidden)owner.set(id,each+' '+id)
    for(const [id,row] of Object.entries(readRecords<Record<string,unknown>>(db,table)))
      if(hidden.has(String(row[field])))owner.set(id,each+' '+String(row[field]))
  }
  const links=new Map<string,Set<string>>(),used:string[]=[]
  for(const table of tables)for(const [id,record] of Object.entries(readRecords<unknown>(db,table))){
    const from=owner.get(id)
    for(const text of texts(record)){
      const to=owner.get(text)
      if(!to||to===from)continue
      if(!from)used.push(to)
      else links.set(from,(links.get(from)??new Set()).add(to))
    }
  }
  const kept=new Set<string>()
  for(let next=used.pop();next!==undefined;next=used.pop())if(!kept.has(next)){
    kept.add(next)
    used.push(...links.get(next)??[])
  }
  for(const [id,item] of owner)if(!kept.has(item)){
    const each=item.slice(0,item.indexOf(' ')) as LibraryKind
    db.prepare('DELETE FROM '+(item===each+' '+id?each:kinds[each][0])+' WHERE id=?').run(id)
  }
  return kept
}

/**
 * Erases one chat inside the caller's transaction: its branches, messages, attempts and settings, and the receipts
 * that would replay them. Other chats share none of these rows.
 */
export function removeSession(db:SqlDatabase,tables:readonly string[],session:string){
  const sessions=readRecords<Session>(db,'sessions')
  ensure(Object.hasOwn(sessions,session),'invalid-session')
  const gone=new Set([session])
  const erase=(table:keyof State,match:(row:never,id:string)=>boolean)=>{
    for(const [id,row] of Object.entries(readRecords<never>(db,table)))if(match(row,id)){
      gone.add(id)
      db.prepare('DELETE FROM '+table+' WHERE id=?').run(id)
    }
  }
  // Parents first: each table is found through the rows already gone.
  erase('branches',(row:Branch)=>row.story===session)
  erase('attempts',(row:Attempt)=>{
    if(!gone.has(row.branch))return false
    // Its reply would arrive in a chat that no longer exists.
    ensure(row.status!=='running','session-busy')
    return true
  })
  erase('revisions',(row:Revision)=>row.story===session)
  erase('snapshots',(_row,id)=>gone.has(id))
  erase('candidates',(_row,id)=>gone.has(id))
  erase('jobs',(row:Job)=>gone.has(row.branch))
  erase('memories',(row:Memory)=>row.sources.some(source=>gone.has(source)))
  erase('sessionConfigurations',(row:SessionConfiguration)=>row.session===session)
  erase('sessions',(_row,id)=>id===session)
  erase('stories',(_row,id)=>id===session)
  erase('receipts',(row:Receipt,id)=>gone.has(id)||gone.has(row.result))
  // Without any chat the app starts a new one here, which an archived group would refuse.
  const unfiled=readRecords<Campaign>(db,'campaigns')[unfiledCampaign]
  if(unfiled?.archived&&Object.keys(sessions).length===1)
    db.prepare('UPDATE campaigns SET data=? WHERE id=?').run(JSON.stringify({...unfiled,archived:false}),unfiled.id)
  eraseUnused(db,tables)
}
