import {chatScenarioLimit,authorNoteDepthLimit,authorNoteLimit,ensure,type AuthorNote} from '@tavern/core'
import {isObject,readJson,type JsonObject} from './json.ts'

/** Decodes a SillyTavern chat log (JSONL: one header line, then one message per line). Inert data only. */
export const chatFileLimit=16*1024*1024
export const chatMessageLimit=10000
export const chatSwipeLimit=64
export const chatTextLimit=128*1024
/** The longest message the narrative engine accepts (world-engine reduceTurn). */
export const turnTextLimit=32000

export type ImportedChatTurn={
  role:'user'|'assistant'
  name:string
  /** Group chats: the card file of who says it. */
  avatar:string|null
  /** Alternatives in display order. `selected` indexes the one on the main path. */
  texts:string[]
  selected:number
  at:number|null
}
export type ImportedChatWarning='persona-kept'|'system-messages-skipped'|'hidden-messages-kept'|'empty-messages-skipped'|
  'swipes-truncated'|'invalid-dates'|'consecutive-roles-kept'|'long-alternatives-dropped'|'long-messages-truncated'|'author-note-adjusted'|'scenario-shortened'
export type ImportedChat={
  userName:string|null
  characterName:string|null
  created:number|null
  /** The chat's author's note, from the header metadata. */
  note:AuthorNote|null
  /** The scenario the chat had in place of the one of the card. */
  scenario:string|null
  turns:ImportedChatTurn[]
  warnings:ImportedChatWarning[]
}

function date(value:unknown):number|null{
  if(typeof value==='number'&&Number.isFinite(value)&&value>0)return value<1e11?value*1000:value
  if(typeof value!=='string'||!value.trim())return null
  const direct=Date.parse(value)
  if(Number.isFinite(direct))return direct
  // SillyTavern's humanized format, e.g. "December 18, 2026 1:05am" or "2026-12-18@01h05m22s".
  const humanized=Date.parse(value.replace(/(\d)(am|pm)$/i,'$1 $2'))
  if(Number.isFinite(humanized))return humanized
  const at=/^(\d{4})-(\d{1,2})-(\d{1,2})\s*@\s*(\d{1,2})h\s*(\d{1,2})m\s*(\d{1,2})s/.exec(value)
  if(at){const [,y,mo,d,h,mi,s]=at.map(Number) as number[];return Date.UTC(y!,mo!-1,d!,h!,mi!,s!)}
  return null
}
const text=(value:unknown)=>typeof value==='string'?value:''
const clean=(value:string)=>value.replace(/\p{Surrogate}/gu,'\uFFFD').slice(0,chatTextLimit)

// Absent fields use SillyTavern's defaults: every message, in the chat, at depth 4, as the system.
function readNote(metadata:unknown,adjusted:()=>void):AuthorNote|null{
  if(!isObject(metadata))return null
  const written=clean(text(metadata.note_prompt))
  if(!written.trim())return null
  const number=(key:string,fallback:number)=>{
    const value=metadata[key]
    const parsed=typeof value==='number'?value:typeof value==='string'&&value.trim()?Number(value):NaN
    return Number.isSafeInteger(parsed)&&parsed>=0?parsed:fallback
  }
  const interval=number('note_interval',1),depth=number('note_depth',4)
  // The note goes with every message, and only inside the chat.
  if(interval>1||number('note_position',1)!==1||depth>authorNoteDepthLimit||written.length>authorNoteLimit)adjusted()
  return {text:written.slice(0,authorNoteLimit).replace(/\p{Surrogate}$/u,''),depth:Math.min(depth,authorNoteDepthLimit),
    role:(['system','user','assistant'] as const)[number('note_role',0)]??'system',enabled:interval>0}
}

export function decodeSillyTavernChat(bytes:Uint8Array):ImportedChat{
  ensure(bytes.byteLength>0&&bytes.byteLength<=chatFileLimit,'chat-file-size')
  let source:string
  try{source=new TextDecoder('utf-8',{fatal:true}).decode(bytes)}catch{throw Error('chat-jsonl')}
  const lines=source.split(/\r?\n/).filter(line=>line.trim())
  ensure(lines.length>0&&lines.length<=chatMessageLimit+1,'chat-size')
  const encoder=new TextEncoder()
  const parse=(line:string):JsonObject=>{
    let value
    try{value=readJson(encoder.encode(line),chatTextLimit*chatSwipeLimit)}catch{throw Error('chat-jsonl')}
    ensure(isObject(value),'chat-jsonl')
    return value
  }
  const warnings=new Set<ImportedChatWarning>()
  let header:JsonObject|undefined
  const first=parse(lines[0]!)
  const isHeader=!('mes' in first)&&('user_name' in first||'character_name' in first||'chat_metadata' in first)
  if(isHeader)header=first
  const turns:ImportedChatTurn[]=[]
  for(const [index,line] of lines.entries()){
    if(index===0&&header)continue
    const message=index===0?first:parse(line)
    ensure('mes' in message||'swipes' in message,'chat-shape')
    if(message.is_system===true){warnings.add('system-messages-skipped');continue}
    const role=message.is_user===true?'user':'assistant'
    const main=clean(text(message.mes))
    let texts=[main],selected=0
    if(role==='assistant'&&Array.isArray(message.swipes)){
      const swipes=message.swipes.filter((item):item is string=>typeof item==='string').map(clean)
      if(swipes.length>0){
        if(swipes.length>chatSwipeLimit)warnings.add('swipes-truncated')
        const wanted=typeof message.swipe_id==='number'&&Number.isInteger(message.swipe_id)?message.swipe_id:swipes.indexOf(main)
        texts=swipes
        selected=wanted>=0&&wanted<swipes.length?wanted:Math.max(0,swipes.indexOf(main))
        if(texts[selected]!==main&&main){texts=[main,...swipes.filter(item=>item!==main)];selected=0}
        if(texts.length>chatSwipeLimit){
          const keep=texts[selected]!
          texts=[keep,...texts.filter((_,i)=>i!==selected).slice(0,chatSwipeLimit-1)];selected=0
        }
      }
    }
    // Runaway generations can exceed the engine limit: drop such alternatives, and shorten the one on the path.
    if(texts.some((item,i)=>i!==selected&&item.length>turnTextLimit)){
      warnings.add('long-alternatives-dropped')
      const chosen=texts[selected]!
      texts=texts.filter((item,i)=>i===selected||item.length<=turnTextLimit)
      selected=texts.indexOf(chosen)
    }
    if(texts[selected]!.length>turnTextLimit){
      warnings.add('long-messages-truncated')
      texts=texts.map((item,i)=>i===selected?item.slice(0,turnTextLimit).replace(/\p{Surrogate}$/u,''):item)
    }
    // Deduplicate identical alternatives while keeping the selected text on the path.
    const keep=texts[selected]!
    texts=[...new Set(texts)].filter(item=>item.trim()||item===keep)
    selected=texts.indexOf(keep)
    if(!keep.trim()){warnings.add('empty-messages-skipped');continue}
    if(isObject(message.extra)&&message.extra.hidden===true)warnings.add('hidden-messages-kept')
    const at=date(message.send_date)
    if(message.send_date!==undefined&&at===null)warnings.add('invalid-dates')
    const previous=turns.at(-1)
    if(previous?.role===role)warnings.add('consecutive-roles-kept')
    turns.push({role,name:clean(text(message.name)).slice(0,120),avatar:role==='assistant'&&text(message.original_avatar)||null,texts,selected,at})
  }
  ensure(turns.length>0,'chat-empty')
  const place=isObject(header?.chat_metadata)?clean(text(header.chat_metadata.scenario)).replaceAll('\0','').trim():''
  if(place.length>chatScenarioLimit)warnings.add('scenario-shortened')
  const scenario=place.slice(0,chatScenarioLimit).replace(/\p{Surrogate}$/u,'').trim()||null
  const note=readNote(header?.chat_metadata,()=>warnings.add('author-note-adjusted'))
  return {
    userName:typeof header?.user_name==='string'?header.user_name.slice(0,120):null,
    characterName:typeof header?.character_name==='string'?header.character_name.slice(0,120):null,
    created:date(header?.create_date),
    note,scenario,turns,warnings:[...warnings]
  }
}
