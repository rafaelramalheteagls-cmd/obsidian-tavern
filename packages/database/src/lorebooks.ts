import type {SqlDatabase} from './sql.ts'
import {emptyLorebooks,ensure,lorebookBindingLimit,lorebookDialects,lorebookEntryLimit,lorebookFileLimit,privateJsonKey,privateJsonText,scriptJsonKey,type LorebookRevision,type LorebookState} from '@tavern/core'
import {readRecords,saveRecords,validateRecords} from './library.ts'

const tables=['lorebooks','lorebookRevisions'] as const
const validId=(value:unknown):value is string=>typeof value==='string'&&/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(value)
const record=(value:unknown):value is Record<string,unknown>=>!!value&&typeof value==='object'&&!Array.isArray(value)
const strings=(value:unknown)=>Array.isArray(value)&&value.length<=lorebookEntryLimit&&value.every(item=>typeof item==='string')
const reasons=['unsupported-value','unmapped-fields','private-data-removed','scripts-removed','no-target-field','required-target-field','target-default','inert-default']

export function migrateLorebooks(db:SqlDatabase){
  for(const table of tables)db.exec('CREATE TABLE '+table+'(id TEXT PRIMARY KEY,data TEXT NOT NULL CHECK(json_valid(data))) STRICT')
}
export function loadLorebooks(db:SqlDatabase):LorebookState{
  return {lorebooks:readRecords(db,'lorebooks'),lorebookRevisions:readRecords(db,'lorebookRevisions')}
}
export function lookupLorebook(db:SqlDatabase,id:string):LorebookRevision|undefined{
  const row=db.prepare('SELECT data FROM lorebookRevisions WHERE id=?').get(id)
  return row?JSON.parse(String(row.data)) as LorebookRevision:undefined
}
export function validLoreDecision(row:import('@tavern/core').RuntimeLore['decisions'][number]){
  const p=row?.placement
  return !!row&&Object.keys(row).length===11&&validId(row.entry)&&Number.isFinite(row.order)&&
    ['constant','keyword','sticky','recursion','none'].includes(row.match)&&
    [null,'placement','regex','metadata','rule'].includes(row.unsupported)&&
    ['included','disabled','unsupported','trigger-mismatch','filtered','delayed','cooldown','recursion-delayed','no-match',
      'selective-mismatch','probability','group-lost','budget-excluded'].includes(row.reason)&&
    (row.final===row.reason||row.final==='placement-excluded'||row.final==='shared-budget')&&
    (row.cost===null||Number.isSafeInteger(row.cost)&&row.cost>0)&&
    (p===null||!!p&&Object.keys(p).length===3&&['user','assistant','system'].includes(p.role)&&
      (p.position==='at-depth'||p.depth!==null&&['authors-note-start','authors-note-end'].includes(p.position)?
        p.depth!==null&&Number.isSafeInteger(p.depth)&&p.depth>=0&&p.depth<=128:
        ['authors-note-start','authors-note-end','before-character','after-character','examples-start','examples-end'].includes(p.position)&&p.depth===null))
}

export function validateLorebookPins(pins:unknown,lookup:(id:string)=>LorebookRevision|undefined){
  if(pins===undefined)return
  ensure(Array.isArray(pins)&&pins.length<=lorebookBindingLimit,'invalid-lorebook-binding')
  const used=new Set<string>()
  for(const pin of pins){
    ensure(record(pin)&&Object.keys(pin).length===2&&validId(pin.book)&&validId(pin.revision)&&
      !used.has(pin.book)&&lookup(pin.revision)?.book===pin.book,'invalid-lorebook-binding')
    used.add(pin.book)
  }
}

function validateDocument(revision:LorebookRevision){
  let nodes=0
  function visit(value:unknown,depth:number):void{
    ensure(depth<=37&&++nodes<=50000,'invalid-lorebook')
    if(Array.isArray(value)){for(const item of value)visit(item,depth+1);return}
    if(record(value)){
      for(const [key,item] of Object.entries(value)){
        ensure(!['__proto__','prototype','constructor'].includes(key)&&!privateJsonKey(key)&&!scriptJsonKey(key),'invalid-lorebook')
        visit(item,depth+1)
      }
      return
    }
    ensure(value===null||typeof value==='string'&&!privateJsonText(value)||typeof value==='boolean'||Number.isFinite(value),'invalid-lorebook')
  }
  visit(revision,0)
  ensure(lorebookDialects.includes(revision.dialect)&&record(revision.details)&&
    Object.entries(revision.details).every(([key,value])=>['name','description'].includes(key)&&typeof value==='string')&&
    record(revision.card)&&record(revision.unmapped)&&Array.isArray(revision.entries)&&revision.entries.length<=lorebookEntryLimit&&
    record(revision.source)&&['native','json','character'].includes(revision.source.kind)&&
    (revision.source.kind==='native'?revision.source.digest===undefined:typeof revision.source.digest==='string'&&/^[a-f0-9]{64}$/.test(revision.source.digest))&&
    Array.isArray(revision.source.diagnostics)&&revision.source.diagnostics.every(item=>record(item)&&
      typeof item.path==='string'&&/^\/(?:[a-zA-Z0-9_/-]+)?$/.test(item.path)&&reasons.includes(item.reason)),
    'invalid-lorebook')
  const ids=new Set<string>(),uids=new Set<string>()
  for(const entry of revision.entries){
    ensure(record(entry)&&validId(entry.id)&&!ids.has(entry.id)&&record(entry.value),'invalid-lorebook-entry')
    const value=entry.value
    for(const key of ['card','shared','settings','unmapped','unmappedExtensions'])ensure(record(value[key]),'invalid-lorebook-entry')
    ensure(strings(value.keys)&&typeof value.content==='string'&&(value.secondaryKeys===undefined||strings(value.secondaryKeys))&&
      (value.enabled===undefined||typeof value.enabled==='boolean')&&(value.order===undefined||Number.isFinite(value.order))&&
      (value.uid===undefined||typeof value.uid==='string'||Number.isFinite(value.uid))&&
      (revision.dialect==='sillytavern-1.19.1'?value.uid!==undefined:
        typeof value.enabled==='boolean'&&Number.isFinite(value.order))&&
      (revision.dialect!=='card-v3'||typeof value.useRegex==='boolean')&&
      (value.position===undefined||['before-character','after-character','authors-note-start','authors-note-end','at-depth','examples-start','examples-end'].includes(String(value.position)))&&
      (value.role===undefined||['system','user','assistant'].includes(String(value.role)))&&
      (value.cardPosition===undefined||value.cardPosition==='before_char'||value.cardPosition==='after_char'),
      'invalid-lorebook-entry')
    if(value.uid!==undefined){
      const uid=String(value.uid)
      ensure(!uids.has(uid),'invalid-lorebook-entry')
      uids.add(uid)
    }
    ids.add(entry.id)
  }
}
export function validateLorebooks(before:LorebookState,after:LorebookState){
  validateRecords(before.lorebooks,after.lorebooks)
  validateRecords(before.lorebookRevisions,after.lorebookRevisions,true)
  const books=Object.values(after.lorebooks),revisions=Object.values(after.lorebookRevisions)
  ensure(books.length<=128&&revisions.length<=1024,'lorebook-library-full')
  const counts=new Map<string,number>(),entryOwners=new Map<string,string>()
  let bytes=0
  for(const revision of revisions){
    const size=new TextEncoder().encode(JSON.stringify(revision)).length
    bytes+=size
    ensure(size<=4*lorebookFileLimit&&bytes<=32*1024*1024,'lorebook-library-full')
    ensure(validId(revision.id)&&validId(revision.book)&&Object.hasOwn(after.lorebooks,revision.book)&&
      Number.isSafeInteger(revision.number)&&revision.number>=1&&Number.isSafeInteger(revision.created),'invalid-lorebook-revision')
    const prior=revision.prior&&after.lorebookRevisions[revision.prior]
    ensure(revision.prior===null?revision.number===1:validId(revision.prior)&&prior&&
      prior.book===revision.book&&revision.number===prior.number+1,'invalid-lorebook-lineage')
    if(!Object.hasOwn(before.lorebookRevisions,revision.id))validateDocument(revision)
    counts.set(revision.book,(counts.get(revision.book)??0)+1)
    for(const entry of revision.entries){
      ensure(!entryOwners.has(entry.id)||entryOwners.get(entry.id)===revision.book,'invalid-lorebook-entry')
      entryOwners.set(entry.id,revision.book)
    }
  }
  for(const book of books){
    const head=after.lorebookRevisions[book.revision],old=before.lorebooks[book.id]
    ensure(validId(book.id)&&typeof book.archived==='boolean'&&Number.isSafeInteger(book.epoch)&&book.epoch>=0&&
      head?.book===book.id&&head.number===counts.get(book.id),'invalid-lorebook-head')
    if(old){
      const changed=old.revision!==book.revision||old.archived!==book.archived
      ensure(book.epoch===old.epoch+Number(changed)&&
        (old.revision===book.revision||!old.archived&&!book.archived&&head.prior===old.revision),'stale')
    }
  }
}

export function writeLorebooks(db:SqlDatabase,before:LorebookState,after:LorebookState){
  validateLorebooks(before,after)
  for(const table of tables)saveRecords<LorebookState[typeof table][string]>(db,table,before[table],after[table])
}
