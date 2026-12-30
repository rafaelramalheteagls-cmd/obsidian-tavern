import type {State} from './index.ts'
import {unbrokenRun} from './summaries.ts'

/** Who or what a decision is about, by the names the story uses. Never the ID of a card, which would be kept because of it. `owner`: only where several people have such a thing. */
export type StoryAbout={kind:'person'|'item'|'quest';name:string;owner?:string}|{kind:'pair';from:string;to:string}
/**
 * `value`: it was so at that message, whether the story said it (confirmed), said something else (corrected) or nothing at all (added). `not`: this reading of the message is
 * wrong. `over`: this was so, and no longer is. `undo`: that decision about the same thing never was.
 */
export type StoryDecision={value:string}|{not:string}|{over:string}|{undo:string}
/**
 * What the player decided about the state of the story. It counts where its one source message is on the path and not hidden, and only
 * for that version of the text. Version 4 keeps it out of the readers of the other memory records, in this and in older releases.
 */
export type StoryChoice={id:string;version:4;kind:'story-choice';story:string;sources:string[];about:StoryAbout&{attribute:string};choice:StoryDecision;created:number}

export const storyChoiceLimits={name:120,value:500,
  /** What the player writes. It has to fit in one line of a prompt. */
  text:200,
  /** Values added at once. */
  added:8}
/** Our own words, not the fields of a tracker. `holder` is who has a thing now, which need not be its owner. No tracker says it. What changes with every reply, such as HP, is not here: a decision would be out of date at once. */
export const storyAttributes={person:['role','party role','rank','level','condition','location'],item:['owner','holder','location','quantity','condition','category','rarity'],
  quest:['state','objective','progress','reward'],pair:['bond']} as const satisfies Record<StoryAbout['kind'],readonly string[]>
export const decidable=(kind:string,attribute:string)=>Object.hasOwn(storyAttributes,kind)&&(storyAttributes[kind as StoryAbout['kind']] as readonly string[]).includes(attribute)

const line=(value:unknown,most:number)=>typeof value==='string'&&!!value.trim()&&value.length<=most&&!/[\p{Surrogate}\p{Cc}]/u.test(value)
const record=(value:unknown):value is Record<string,unknown>=>!!value&&typeof value==='object'&&!Array.isArray(value)
/** Whether this version can read a row. A reader must ask: another release may have written it. */
export function readableStoryChoice(row:unknown):row is StoryChoice{
  if(!record(row)||row.version!==4||row.kind!=='story-choice'||Object.keys(row).length!==8)return false
  const {id,story,sources,about,choice,created}=row
  if(!line(id,200)||!line(story,200)||!Array.isArray(sources)||sources.length!==1||!line(sources[0],200)||!Number.isSafeInteger(created))return false
  if(!record(about)||!decidable(String(about.kind),String(about.attribute)))return false
  const names=about.kind==='pair'?['from','to']:about.kind==='item'&&about.owner!==undefined?['name','owner']:['name']
  if(Object.keys(about).length!==names.length+2||!names.every(name=>line(about[name],storyChoiceLimits.name)))return false
  if(!record(choice)||Object.keys(choice).length!==1)return false
  return line(choice.value??choice.not??choice.over??choice.undo,storyChoiceLimits.value)
}
/** For a new record: its message has to exist in its story. */
export const validStoryChoice=(state:State,row:StoryChoice)=>readableStoryChoice(row)&&unbrokenRun(state,row.story,row.sources)

/** The decisions of a story that were not taken back, the oldest first. Rows that this version can not read change nothing. */
export function storyChoices(state:Pick<State,'memories'>,story:string):StoryChoice[]{
  const rows:StoryChoice[]=[]
  for(const row of Object.values(state.memories))if(row.version===4&&row.story===story&&readableStoryChoice(row))rows.push(row)
  if(!rows.length)return rows
  const undone=new Set(rows.flatMap(({choice})=>'undo' in choice?[choice.undo]:[]))
  return rows.filter(row=>!undone.has(row.id)&&!('undo' in row.choice)).sort((a,b)=>a.created-b.created||(a.id<b.id?-1:1))
}
