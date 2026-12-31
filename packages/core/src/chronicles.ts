import {pathTo,type State,type Story,type Mode} from './index.ts'
import type {PersonaBinding} from './personas.ts'
import type {PresetBinding} from './presets.ts'
import type {LorebookPin,LoreSettings} from './lorebooks.ts'
import type {SessionModel} from './models.ts'

export const unfiledCampaign='unfiled'
export type Campaign={
  id:string;title:string;description:string;cover:string|null;created:number;updated:number;archived:boolean
  character:string|null;defaultCharacterRevision:string|null;defaultPersonaRevision:string|null
  defaultPreset?:PresetBinding|null
  defaultModel?:SessionModel|null
}
export type Session={
  id:string;campaign:string;title:string;configuration:string;provider:string|null;lastOpened:number
  /** The owner keeps this chat at the top of the list. */
  pinned?:true
  /** The image behind this chat, or 'none'. Absent means the one for all chats. */
  background?:string
}
export type Opening={kind:'original'|'empty'}|{kind:'first'|'alternate';text:string;index:number}
export type SessionConfiguration={
  id:string;session:string;number:number;prior:string|null;created:number
  characterRevision:string|null;persona?:PersonaBinding|null;opening:Opening;preset?:PresetBinding|null;model?:SessionModel|null
  explicitNoPersona?:true
  manualMemory?:ManualMemoryChange
  loreConsent?:string
  lorebooks?:LorebookPin[]
  loreSettings?:LoreSettings
  authorNote?:AuthorNote
  /** Takes the place of the scenario of the cards in this chat. */
  scenario?:string
  /** Whether old messages of this chat are summarized. Absent until the owner answers the offer. */
  automaticMemory?:boolean
  /** Whether requests of this chat are told how things stand in the story. Experimental, off when absent. */
  worldState?:boolean
  /** Who takes part in a group chat, in reply order. `characterRevision` stays the character of the opening. */
  group?:GroupMember[]
  /** Who replies in the group. Beside the list, as older versions refuse a member with a field they do not know. */
  replies?:GroupReplies
}

/** One character of a group. A muted member speaks only when the owner asks. */
export type GroupMember={revision:string;muted?:true}
/** `list`: everybody in order. `natural`: the ones the message names, and the talkative ones. `asked`: nobody by themselves. */
export type ReplyOrder='list'|'natural'|'asked'
/** Absent is `list`. `talk` has the characters, not their revisions, for which the player chose how often they join in, from 0 to 100. */
export type GroupReplies={order:ReplyOrder;talk?:Record<string,number>}
export function validReplies(replies:unknown):replies is GroupReplies{
  if(!replies||typeof replies!=='object'||Array.isArray(replies))return false
  const {order,talk,...rest}=replies as GroupReplies
  return !Object.keys(rest).length&&['list','natural','asked'].includes(order)&&(talk===undefined||!!talk&&typeof talk==='object'&&!Array.isArray(talk)&&
    Object.keys(talk).length<=groupLimit&&Object.values(talk).every(value=>Number.isSafeInteger(value)&&value>=0&&value<=100))
}
export const groupMinimum=2
export const groupLimit=16
export function validGroup(group:unknown):group is GroupMember[]{
  return Array.isArray(group)&&group.length>=groupMinimum&&group.length<=groupLimit&&
    group.every(member=>member&&typeof member==='object'&&typeof member.revision==='string'&&
      Object.keys(member).every(key=>key==='revision'||key==='muted'&&member.muted===true))&&
    new Set(group.map(member=>member.revision)).size===group.length&&group.some(member=>!member.muted)
}

/** A short direction every reply of this chat receives, placed before its last `depth` messages. Shared by all branches. */
export type AuthorNote={text:string;depth:number;role:'system'|'user'|'assistant';enabled:boolean}
export const authorNoteLimit=4000
export const authorNoteDepthLimit=128
export function validAuthorNote(note:unknown):note is AuthorNote{
  if(!note||typeof note!=='object'||Object.keys(note).length!==4)return false
  const {text,depth,role,enabled}=note as AuthorNote
  return typeof text==='string'&&!!text.trim()&&text.length<=authorNoteLimit&&!/\p{Surrogate}/u.test(text)&&
    Number.isSafeInteger(depth)&&depth>=0&&depth<=authorNoteDepthLimit&&['system','user','assistant'].includes(role)&&typeof enabled==='boolean'
}

export const chatScenarioLimit=16_000
export function validChatScenario(text:unknown):text is string{
  return typeof text==='string'&&!!text.trim()&&text.length<=chatScenarioLimit&&!/\p{Surrogate}|\0/u.test(text)
}

export type ManualMemoryChange={branch:string;anchor:string;text:string;enabled:boolean}
export const manualMemoryLimit=8000
export function validManualMemoryText(text:unknown):text is string{
  return typeof text==='string'&&text.length<=manualMemoryLimit&&!/\p{Surrogate}/u.test(text)
}

/** Each configuration stores only its own change. A clear shadows earlier revisions. */
export function nextConfiguration(current:SessionConfiguration,id:string,created:number,persona?:PersonaBinding|null):SessionConfiguration{
  const {manualMemory:_change,...fields}=current
  const next={...fields,id,prior:current.id,number:current.number+1,created}
  if(persona!==undefined)next.persona=persona
  if(next.persona)delete next.explicitNoPersona
  else if(persona===null)next.explicitNoPersona=true
  return next
}

export function manualMemoryAt(state:State,configuration:SessionConfiguration|undefined,branch:string){
  const session=state.branches[branch]?.story
  for(let current=configuration;current&&current.session===session;current=current.prior?state.sessionConfigurations[current.prior]:undefined){
    if(current.manualMemory?.branch===branch)return {...current.manualMemory,revision:current.id}
  }
}

/**
 * A new branch starts with the manual memory of the one it was made from. From then on each has its own. Where the message it was
 * saved at is not in the new branch, it starts to count where the branch does, but not at a reply, which may still be replaced.
 * One that was out of use already, until the player reviews it, stays so.
 */
export function inheritManualMemory(state:State,source:string,branch:string,id:string,at:number){
  const made=state.branches[branch],session=made&&state.sessions[made.story],current=session&&state.sessionConfigurations[session.configuration]
  const entry=current&&branch!==source?manualMemoryAt(state,current,source):undefined
  if(!entry?.text)return
  const {text,enabled}=entry,head=state.revisions[made!.head]!
  const on=(tip:string)=>pathTo(state,tip).some(item=>item.id===entry.anchor)
  const anchor=on(head.id)||!on(state.branches[source]!.head)?entry.anchor:head.role==='assistant'&&head.parent||head.id
  state.sessionConfigurations[id]={...nextConfiguration(current!,id,at),manualMemory:{branch,anchor,text,enabled}}
  session!.configuration=id
}

export function resolveManualMemory(state:State,configuration:SessionConfiguration|undefined,branch:string,base:string,
  mode:Mode,repair=false){
  const entry=manualMemoryAt(state,configuration,branch)
  if(!entry)return undefined
  const {anchor,revision,text,enabled}=entry
  const reason:'tracker-repair'|'impersonate'|'empty'|'disabled'|'included'|'anchor-excluded'=
    repair?'tracker-repair':mode==='impersonate'?'impersonate':!text?'empty':!enabled?'disabled':
    pathTo(state,base).some(item=>item.id===anchor)?'included':'anchor-excluded'
  return {anchor,revision,reason,...(reason==='included'?{text}:{})}
}

export function manualMemoryMetadata(memory:ReturnType<typeof resolveManualMemory>){
  if(!memory)return {}
  const {revision,anchor,reason}=memory
  return {manualMemory:{revision,anchor,reason}}
}

/** A chat with a preset drops its oldest turns from the prompt when the context is full, as SillyTavern does. */
export function withHistoryTrim(model:SessionModel|null|undefined):SessionModel{
  return model?.longCampaign||model?.budget?model:{...model,longCampaign:{protect:2,auto:true}}
}

export function ensureUnfiled(state:State,at:number){
  return state.campaigns[unfiledCampaign]??={
    id:unfiledCampaign,title:'Unfiled chronicles',description:'',cover:null,created:at,
    updated:at,archived:false,character:null,defaultCharacterRevision:null,defaultPersonaRevision:null
  }
}

/** Wrap a legacy conversation without touching its revisions, branches, or attempts. */
export function adoptChronicle(state:State,story:Story){
  if(Object.hasOwn(state.sessions,story.id))return
  ensureUnfiled(state,story.created)
  state.sessions[story.id]={id:story.id,campaign:unfiledCampaign,title:story.title,
    configuration:story.id,provider:null,lastOpened:story.created}
  state.sessionConfigurations[story.id]={id:story.id,session:story.id,number:1,prior:null,
    created:story.created,characterRevision:story.characterRevision??null,
    ...(story.persona!==undefined?{persona:story.persona}:{}),opening:{kind:'original'}}
}
