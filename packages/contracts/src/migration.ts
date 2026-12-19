import { z } from 'zod'

/** Classifies a path from a SillyTavern data folder (any prefix, either slash). */
export type SillyTavernFile=
  |{kind:'character';name:string}
  |{kind:'world';name:string}
  |{kind:'chat';character:string;name:string}
  |{kind:'ignored'}
export function classifySillyTavernPath(path:string):SillyTavernFile{
  const parts=path.replace(/\\/g,'/').split('/').filter(Boolean)
  const file=parts.at(-1)??'',lower=file.toLowerCase(),parent=parts.at(-2)??'',grand=parts.at(-3)??''
  const stem=file.replace(/\.[^.]+$/,'')
  if(parts.some(part=>part.startsWith('.')||part==='backups'||part==='thumbnails'))return {kind:'ignored'}
  if(parent==='characters'&&(lower.endsWith('.png')||lower.endsWith('.json')))return {kind:'character',name:stem}
  if(parent==='worlds'&&lower.endsWith('.json'))return {kind:'world',name:stem}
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
  characterRevision:z.uuid().nullable(),personaRevision:z.uuid().nullable().optional()
})
export type SillyTavernChatReceipt={branch:string;turns:number;alternatives:number;warnings:string[];linked:boolean;repeated:boolean;relinked:boolean}
