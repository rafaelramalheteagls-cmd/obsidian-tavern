import { z } from 'zod'

/** Classifies a path from a SillyTavern data folder (any prefix, either slash). */
export type SillyTavernFile=
  |{kind:'character';name:string}
  |{kind:'world';name:string}
  |{kind:'chat';character:string;name:string}
  |{kind:'preset';name:string}
  |{kind:'group';name:string}
  |{kind:'groupChat';name:string}
  |{kind:'ignored'}
export function classifySillyTavernPath(path:string):SillyTavernFile{
  const parts=path.replace(/\\/g,'/').split('/').filter(Boolean)
  const file=parts.at(-1)??'',lower=file.toLowerCase(),parent=parts.at(-2)??'',grand=parts.at(-3)??''
  const stem=file.replace(/\.[^.]+$/,'')
  if(parts.some(part=>part.startsWith('.')||part==='backups'||part==='thumbnails'))return {kind:'ignored'}
  if(parent==='characters'&&(lower.endsWith('.png')||lower.endsWith('.json')))return {kind:'character',name:stem}
  if(parent==='worlds'&&lower.endsWith('.json'))return {kind:'world',name:stem}
  if(parent==='OpenAI Settings'&&lower.endsWith('.json'))return {kind:'preset',name:stem}
  if(parent==='groups'&&lower.endsWith('.json'))return {kind:'group',name:stem}
  if(parent==='group chats'&&lower.endsWith('.jsonl'))return {kind:'groupChat',name:stem}
  if(grand==='chats'&&lower.endsWith('.jsonl'))return {kind:'chat',character:parent,name:stem}
  return {kind:'ignored'}
}

/**
 * Name of the first character message in a SillyTavern chat (JSONL), or undefined.
 * SillyTavern adds a numeric suffix to a chat folder when card file names collide, so the
 * speaker name can still match a card after the folder name no longer does. Bounded scan.
 */
export function sillyTavernChatSpeaker(text:string,maxLines=256,maxLine=1024*1024):string|undefined{
  let start=0
  for(let line=0;line<maxLines&&start<text.length;line++){
    let end=text.indexOf('\n',start)
    if(end<0)end=text.length
    const raw=end-start<=maxLine?text.slice(start,end).trim():''
    start=end+1
    if(!raw)continue
    let row:unknown
    try{row=JSON.parse(raw)}catch{return undefined}
    if(typeof row!=='object'||row===null||Array.isArray(row)||!('mes' in row))continue
    const {name,is_user,is_system}=row as {name?:unknown;is_user?:unknown;is_system?:unknown}
    if(is_user===true||is_system===true)continue
    if(typeof name==='string'&&name.trim()&&name.length<=200)return name.trim()
  }
  return undefined
}

const record=(value:unknown):value is Record<string,unknown>=>typeof value==='object'&&value!==null&&!Array.isArray(value)
const strings=(value:unknown)=>Array.isArray(value)?value.flatMap(item=>typeof item==='string'?item:typeof item==='number'?String(item):[]):[]
/** A file of the `groups` folder. `metadata` is of older versions, which kept that of the chats here. */
export type SillyTavernGroup={id:string;name:string;members:string[];disabled:string[];order:'list'|'natural'|'asked';chats:string[];metadata:Record<string,unknown>}
/** Members are the file names of their cards. Undefined for anything that is not a group. */
export function sillyTavernGroup(text:string):SillyTavernGroup|undefined{
  let value:unknown
  try{value=JSON.parse(text)}catch{return undefined}
  if(!record(value)||!Array.isArray(value.members))return undefined
  const id=String(value.id??''),open=value.chat_id===undefined?id:String(value.chat_id)
  return {id,name:typeof value.name==='string'?value.name.trim():'',members:strings(value.members),disabled:strings(value.disabled_members),
    // Its pooled order, one who has not spoken yet, has no equal here: who fits is the closest.
    order:({1:'list',2:'asked'} as const)[Number(value.activation_strategy)]??'natural',
    chats:[...new Set([...strings(value.chats),open])].filter(Boolean),
    metadata:{...(record(value.past_metadata)?value.past_metadata:{}),...(open&&record(value.chat_metadata)?{[open]:value.chat_metadata}:{})}}
}
/** The chat with its header. Older versions had none in a group and kept the metadata in the file of the group. */
export function sillyTavernGroupChat(text:string,metadata:unknown):string{
  if(!record(metadata))return text
  let first:unknown
  try{first=JSON.parse(text.trimStart().split('\n',1)[0]!)}catch{return text}
  return record(first)&&'chat_metadata' in first?text:JSON.stringify({chat_metadata:metadata,user_name:'unused',character_name:'unused'})+'\n'+text
}
export const sillyTavernCastLimit=1000
/** Who speaks in the chat of a group: each card file with the last name it had there, and names without a file. */
export function sillyTavernGroupCast(text:string):{file:string|null;name:string}[]{
  const cast=new Map<string,{file:string|null;name:string}>()
  for(const line of text.split('\n')){
    if(!line.trim())continue
    let row:unknown
    try{row=JSON.parse(line)}catch{return []}
    if(!record(row)||!('mes' in row)||row.is_user===true||row.is_system===true)continue
    const name=typeof row.name==='string'?row.name.slice(0,120):''
    const file=typeof row.original_avatar==='string'&&row.original_avatar&&row.original_avatar.length<=512?row.original_avatar:null
    const key=file?'file '+file:'name '+name
    if(cast.has(key)||cast.size<sillyTavernCastLimit)cast.set(key,{file,name})
  }
  return [...cast.values()]
}

export const sillyTavernPersonaImport=z.strictObject({
  key:z.string().min(1).max(512).regex(/^[^/\\\x00]+$/),
  characters:z.array(z.uuid()).max(1000).default([]),
  name:z.string().max(100),descriptor:z.string().max(224*1024),defaultPersona:z.boolean(),
  avatar:z.string().regex(/^[a-f0-9]{64}$/).nullable()
})
export type PersonaImportReceipt={revision:string|null;repeated:boolean;collision:boolean;warnings:string[]}

export const sillyTavernChatImport=z.strictObject({
  key:z.string().regex(/^[a-zA-Z0-9-]{1,80}$/),
  title:z.string().trim().min(1).max(120),
  text:z.string().min(1).max(16*1024*1024),
  characterRevision:z.uuid().nullable(),personaRevision:z.uuid().nullable().optional(),
  /** The chat of a group. `cast` says which card wrote the messages: by its file, or by name where a message has no file. */
  group:z.strictObject({order:z.enum(['list','natural','asked']),
    members:z.array(z.strictObject({revision:z.uuid(),muted:z.literal(true).optional()})).max(16),
    cast:z.array(z.strictObject({file:z.string().min(1).max(512).nullable(),name:z.string().max(120),revision:z.uuid()})).max(sillyTavernCastLimit)}).optional()
})
export type SillyTavernChatReceipt={branch:string;turns:number;alternatives:number;warnings:string[];linked:boolean;repeated:boolean;relinked:boolean}

/** The global regex rules in a SillyTavern settings.json. Nothing else from that file is returned. */
export function sillyTavernGlobalRules(text:string):unknown[]{
  const extensions=(JSON.parse(text) as {extension_settings?:{regex?:unknown}}|null)?.extension_settings
  return Array.isArray(extensions?.regex)?extensions.regex:[]
}
export const sillyTavernPresetImport=z.strictObject({
  name:z.string().trim().min(1).max(120),
  text:z.string().min(1).max(1024*1024),
  rules:z.array(z.unknown()).max(1024)
})
export type SillyTavernPresetReceipt={
  repeated:boolean;sameName:boolean;modules:number;rules:number;filtered:boolean
  /** Parts kept but switched off, because this app could not send them as SillyTavern does. */
  off:{modules:{name:string;macros:string[]}[];controls:string[]}
}
