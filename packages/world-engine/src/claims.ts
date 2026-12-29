import {parseOmp,type OmpContract,type OmpElement,type OmpRecord,type OmpSpan} from '@tavern/core'

/** Somebody listed as present, with what the reply adds about them. "Hent (across the river)" is not proof of being there. */
export type Listed={name:string;note?:string}
export type SceneClaim={span:OmpSpan;date?:string;time?:string;location?:string
  /** Absent when the reply does not say; empty when it says that nobody is there. */
  present?:Listed[]}
export type RelationClaim={span:OmpSpan;from:string;to:string;affinity?:number;trust?:number;affinityChange?:number;trustChange?:number
  bond?:string;dynamic?:string;reason?:string}
/** The trackers of people (T04 status, T12 party, T15 others), items (T05) and quests (T06). */
export type StateTracker='T04'|'T05'|'T06'|'T12'|'T15'
/** What one record says about somebody or something. A field that is unknown or missing is not in `values`. */
export type StateClaim={span:OmpSpan;by:StateTracker;kind:'person'|'item'|'quest';name:string;owner?:string;values:Record<string,string>}
/** `none`: no trackers to read. `partial`: some blocks were damaged and left out. `unreadable`: all of them were. */
export type WorldClaims={status:'read'|'partial'|'none'|'unreadable';scenes:SceneClaim[];relations:RelationClaim[]
  states:StateClaim[]
  /** Blocks of people, items and quests that could not be read. `status` is about scenes and relationships alone. */
  damagedStates:number}

const plain=(text:string)=>text.normalize('NFD').replace(/\p{M}/gu,'').toLowerCase()
const keys=new Map<string,string>()
/** Two names are the same only when they match without case and spacing. Accents count: "avó" and "avô" are two people. Anything looser is for the owner to decide. */
export function nameKey(name:string){
  const known=keys.get(name)
  if(known!==undefined)return known
  const key=name.normalize('NFC').toLowerCase().replace(/\s+/g,' ').trim()
  // The same few names and values come with every reply of a long chat.
  if(name.length<=120){
    if(keys.size>=2000)keys.clear()
    keys.set(name,key)
  }
  return key
}
/** For names that look alike: without accents too. */
export const looseKey=(name:string)=>plain(name).replace(/\s+/g,' ').trim()
const unstated=/^(?:unknown|inactive|unclear|not stated|n\/a|\?+|-+|desconhecid[oa]s?|inativ[oa]|nao informado|indefinid[oa])$/
const nobody=/^(?:none|nobody|no one|ninguem|nenhum|nenhuma)$/
const stated=(value:string|undefined)=>{
  const text=value?.trim()
  return text&&!unstated.test(plain(text).replace(/[.]$/,''))?text:undefined
}
const capital=/^\p{Lu}/u

function listed(entry:string):Listed|undefined{
  const text=entry.trim().replace(/[.]$/,'')
  // Only punctuation separates a name from a note. "Hent at the landing" stays whole: cutting it would be a guess.
  const cut=/^([^()]+?)\s*(?:\(([^()]*)\)|\s[—–]\s(.*))$/u.exec(text)
  const name=stated(cut?.[1]??text)?.slice(0,120),note=(cut?.[2]??cut?.[3])?.trim().slice(0,240)
  return name?{name,...(note?{note}:{})}:undefined
}
/** A name alone, of up to three words, with or without a note in parentheses. */
const nameAlone=/^\s*(?:(?:and|e)\s+)?\p{Lu}[\p{L}\p{M}'’-]*(?:\s+\p{Lu}[\p{L}\p{M}'’-]*){0,2}\s*(?:\([^()]*\)\s*)?$/u
/**
 * Splits a list outside parentheses. Where semicolons separate people, a comma does so only between three or more names
 * ("Rui; Ana, Bruno, Caio"). In "Ana, Captain" it may add a title, so that stays whole.
 */
export function listedPeople(value:string):Listed[]|undefined{
  const text=stated(value)
  if(!text)return
  if(nobody.test(plain(text).replace(/[.]$/,'')))return []
  const split=(mark:string,text:string)=>{
    const parts=['']
    let depth=0
    for(const letter of text){
      if(letter==='(')depth++
      if(letter===')')depth=Math.max(0,depth-1)
      if(letter===mark&&!depth)parts.push('')
      else parts[parts.length-1]+=letter
    }
    return parts
  }
  const strong=split(';',text),rows=strong.length<2?split(',',text):strong.flatMap(row=>{
    const names=split(',',row)
    return names.length>2&&names.every(name=>nameAlone.test(name))?names:[row]
  })
  return rows.flatMap(row=>{
    // "Ana and Bruno" names two people; "the ferry and its poler" does not.
    const pair=/^\s*(?:(?:and|e)\s+)?([^()]+?)\s+(?:and|e|&)\s+([^()]+?)\s*$/u.exec(row)
    return pair&&capital.test(pair[1]!)&&capital.test(pair[2]!)?[pair[1]!,pair[2]!]:[row.replace(/^\s*(?:and|e)\s+/u,'')]
  }).flatMap(row=>listed(row)??[]).slice(0,64)
}

const reader=(record:OmpRecord)=>(name:string)=>stated(record.fields.find(field=>field.name===name)?.value)
// Every field carries its own name, so its place in the block does not change what it says. A relationship can also lack
// a field; a scene cannot, because new people would then stand in an old place.
const harmless:Record<string,readonly string[]>={'obs-T01':['field-order'],'obs-T03':['field-order','missing-field']}
const stateIssues=['field-order','missing-field','duplicate-record','tracker-order']
const stateNames:Record<string,readonly [StateTracker,StateClaim['kind'],string]>={'obs-T04':['T04','person','Name'],'obs-T05':['T05','item','Item'],
  'obs-T06':['T06','quest','Title'],'obs-T12':['T12','person','Name'],'obs-T15':['T15','person','Name']}
const number=(value:string|undefined)=>value===undefined?undefined:Number(value)
const given=<T extends object>(value:T)=>Object.fromEntries(Object.entries(value).filter(([,item])=>item!==undefined)) as {[K in keyof T]:Exclude<T[K],undefined>}

/**
 * What the World and Relationship trackers of one reply say. Reads only blocks that are whole by themselves, so that a
 * missing footer does not lose the scene. Without a contract nothing is read: the text may only look like a tracker.
 */
export function readWorld(text:string,contract:OmpContract|undefined):WorldClaims{
  const scenes:SceneClaim[]=[],relations:RelationClaim[]=[],states:StateClaim[]=[]
  if(!contract||!/<obs_(?:world|relation|nexus|status|inventory|quest|party|npc)/.test(text))return {status:'none',scenes,relations,states,damagedStates:0}
  const parsed=parseOmp(text,contract)
  const readable=(harmless:readonly string[],{start,end}:OmpSpan)=>{
    const issues=parsed.diagnostics.filter(row=>row.span.start>=start&&row.span.end<=end)
    return issues.length>0&&issues.every(row=>harmless.includes(row.code))
  }
  let damaged=false,damagedStates=0
  const visit=(node:OmpElement)=>{
    // A block that never ends is not in the list. Its footer says that something is missing.
    if(node.kind==='nexus'){damaged||=node.invalid;node.elements.forEach(visit);return}
    if(node.kind==='malformed'||node.kind==='pending'){damaged=true;return}
    if(node.kind!=='tracker'||!contract.trackers.includes(node.schema.id))return
    const state=stateNames[node.schema.id]
    if(state){
      if(node.invalid&&!readable(stateIssues,node.span)){damagedStates++;return}
      const [by,kind,title]=state
      for(const record of node.records){
        const value=reader(record),name=value(title),owner=kind==='item'?value('Owner'):undefined
        // "Item: None" says that nothing is listed, not that something is gone.
        if(!name||nobody.test(plain(name)))continue
        states.push({span:record.span,by,kind,name:name.slice(0,120),...(owner?{owner:owner.slice(0,120)}:{}),values:Object.fromEntries(record.fields.flatMap(field=>{
          const text=field.name===title||field.name==='Owner'?undefined:stated(field.value)
          return text?[[field.name.toLowerCase(),text.slice(0,500)]]:[]
        }))})
      }
      return
    }
    if(node.schema.id!=='obs-T01'&&node.schema.id!=='obs-T03')return
    if(node.invalid&&!readable(harmless[node.schema.id]!,node.span)){damaged=true;return}
    for(const record of node.records){
      const value=reader(record)
      if(node.schema.id==='obs-T01'){
        const present=record.fields.find(field=>field.name==='Present')?.value
        scenes.push(given({span:record.span,date:value('Date'),time:value('Time'),location:value('Location'),
          present:present===undefined?undefined:listedPeople(present)}) as SceneClaim)
        continue
      }
      // Older replies wrote the pair in one field.
      const [left,right]=record.legacy?(value('Name')??'').split(/\s*(?:→|->)\s*/u):[value('From'),value('To')]
      const from=stated(left),to=stated(right)
      if(!from||!to||nobody.test(plain(from))||nobody.test(plain(to)))continue
      relations.push(given({span:record.span,from:from.slice(0,120),to:to.slice(0,120),affinity:number(value('Affinity')),trust:number(value('Trust')),
        affinityChange:number(value('AffinityChange')),trustChange:number(value('TrustChange')),
        bond:value('Bond'),dynamic:value('Dynamic'),reason:value('Reason')}) as RelationClaim)
    }
  }
  parsed.elements.forEach(visit)
  const found=scenes.length+relations.length>0
  return {status:damaged?found?'partial':'unreadable':found?'read':'none',scenes,relations,states,damagedStates}
}
