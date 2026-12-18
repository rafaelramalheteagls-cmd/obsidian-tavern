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

export const sillyTavernChatImport=z.strictObject({
  key:z.string().regex(/^[a-zA-Z0-9-]{1,80}$/),
  title:z.string().trim().min(1).max(120),
  text:z.string().min(1).max(16*1024*1024),
  characterRevision:z.uuid().nullable()
})
export type SillyTavernChatReceipt={branch:string;turns:number;alternatives:number;warnings:string[];linked:boolean;repeated:boolean;relinked:boolean}
