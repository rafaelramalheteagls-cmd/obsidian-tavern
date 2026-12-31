import {branchPath,type Attempt,type Branch,type GroupMember,type ReplyOrder,type Revision,type State} from '@tavern/core'

/** The attempt a message came from, through edits and repairs. */
export function sourceAttempt(state:State,message:Revision):Attempt|undefined{
  let revision:Revision|undefined=message
  // A message corrected in place has the id of the one it corrects, so ids alone would look like a circle.
  const visited=new Set<Revision>()
  while(revision&&!visited.has(revision)){
    if(revision.attempt)return state.attempts[revision.attempt]
    if(revision.kind==='send')return state.attempts[revision.id.slice(2)]
    if((revision.kind!=='edit'&&revision.kind!=='repair-nexus')||!revision.derived)return undefined
    visited.add(revision)
    revision=state.revisions[revision.derived]
  }
  return undefined
}

/** The character revision that wrote a reply: the group member, or the character the chat had then. */
export function speakerOf(state:State,message:Revision):string|null{
  if(message.speaker)return message.speaker
  if(message.author)return null
  const attempt=sourceAttempt(state,message)
  const config=attempt?.configuration?state.sessionConfigurations[attempt.configuration]:undefined
  return attempt?.speaker??(config?config.characterRevision:state.stories[message.story]?.characterRevision)??null
}

/** Who takes part, in list order, and how the next one is chosen. */
export type Cast={
  order:ReplyOrder
  /** `names`: what a message may call the member. `talk`: how often it joins in without being called, from 0 to 100. */
  members:readonly (GroupMember&{names:readonly string[];talk:number})[]
  /** Maps a revision to its character, so a member keeps its turn when its card has a newer revision. */
  characterOf:(revision:string)=>string|undefined
  /** The story of a reply. Its trackers list everybody present, which calls nobody. */
  proseOf:(text:string)=>string
}
type Place=Pick<Branch,'head'|'edited'>

/** Whole words, without case and accents. */
const words=(text:string)=>text.normalize('NFD').replace(/\p{M}/gu,'').toLowerCase().match(/[\p{L}\p{N}]+/gu)??[]
const particles=new Set(['the','von','van','der','den','del','los','las','dos','das','mrs','sra'])
/** The words of a name that call it by themselves: not "de" or "Dr.", unless there is nothing else. */
function callable(name:readonly string[]){
  const parts=name.filter(part=>part.length>2&&!particles.has(part))
  return parts.length?parts:name
}
/** Which of these the text calls, in the order it does. A full name does not call somebody else who shares a part of it. */
export function namedIn<T extends {names:readonly string[]}>(text:string,people:readonly T[]):T[]{
  const said=words(text),taken=new Set<number>(),at=new Map<T,number>()
  const call=(person:T,index:number)=>at.set(person,Math.min(index,at.get(person)??index))
  const names=people.flatMap(person=>person.names.map(name=>({person,name:words(name)}))).sort((a,b)=>b.name.length-a.name.length)
  const full=new Map<string,T[]>()
  for(const {person,name} of names)if(name.length>1)full.set(name.join(' '),[...full.get(name.join(' '))??[],person])
  for(const [key,owners] of full){
    const name=key.split(' ')
    for(let index=0;index+name.length<=said.length;index++)if(name.every((part,offset)=>said[index+offset]===part&&!taken.has(index+offset))){
      name.forEach((_,offset)=>taken.add(index+offset))
      for(const person of owners)call(person,index)
    }
  }
  for(const {person,name} of names){
    const parts=new Set(callable(name)),index=said.findIndex((word,place)=>parts.has(word)&&!taken.has(place))
    if(index>=0)call(person,index)
  }
  return [...at].sort((a,b)=>a[1]-b[1]).map(([person])=>person)
}
/** From 0 to 99, always the same for one message and one character, so that nothing has to be stored. */
function draw(message:string,character:string){
  let value=2166136261
  for(const letter of message+'\n'+character)value=Math.imul(value^letter.codePointAt(0)!,16777619)
  value=Math.imul(value^value>>>16,0x85ebca6b)
  value=Math.imul(value^value>>>13,0xc2b2ae35)
  return ((value^value>>>16)>>>0)%100
}
/** Who of these replies to this message, in order. At least one does. */
function chosen(message:Pick<Revision,'id'|'text'>,free:Cast['members'],{characterOf}:Cast){
  const named=namedIn(message.text,free)
  const others=free.filter(member=>!named.includes(member))
    .map(member=>({member,draw:draw(message.id,characterOf(member.revision)??member.revision)})).sort((a,b)=>a.draw-b.draw)
  const joining=others.filter(({member,draw})=>draw<member.talk)
  if(named.length||joining.length)return [...named,...joining.map(({member})=>member)]
  const willing=others.filter(({member})=>member.talk>0)
  return (willing.length?willing:others).slice(0,1).map(({member})=>member)
}

/** The members of this round, and the ones who still owe a reply to the last user message. Muted members are never waited for. */
function roundOf(state:State,place:Place,cast:Cast){
  const path=branchPath(state,place).slice(1),last=path.findLastIndex(item=>item.role==='user')
  // Greetings alone, also another version of one, are no round: nobody owes a reply yet.
  const given=(message:Revision|undefined)=>message?.speaker||message?.author
  if(path.every(message=>given(state.revisions[message.slot]))||cast.order==='asked')return {members:[],waiting:[]}
  const same=(revision:string)=>cast.characterOf(revision)??revision
  const spoke=new Set<string>()
  for(const message of path.slice(last+1)){
    const speaker=speakerOf(state,message)
    if(speaker)spoke.add(same(speaker))
  }
  const members=cast.order==='list'?cast.members.filter(member=>!member.muted):last<0?[]:chosen(path[last]!,cast.members.filter(member=>!member.muted),cast)
  return {members,waiting:members.filter(member=>!spoke.has(same(member.revision)))}
}
export const waitingMembers=(state:State,place:Place,cast:Cast)=>roundOf(state,place,cast).waiting.map(member=>member.revision)
/** Whose turn it is. When everybody has spoken, the round starts again. */
export function nextMember(state:State,place:Place,cast:Cast){
  const {members,waiting}=roundOf(state,place,cast)
  return (waiting[0]??members[0]??cast.members.find(member=>!member.muted)??cast.members[0])!.revision
}

/**
 * Who goes on when the characters talk among themselves: whoever the last message names, or else a talkative one.
 * Nobody speaks twice in a row, unless only one is left. `opener` is the character of the greeting.
 */
export function nextTalker(state:State,place:Place,cast:Cast,opener:string|null){
  const last=branchPath(state,place).slice(1).at(-1),same=(revision:string)=>cast.characterOf(revision)??revision
  const free=cast.members.filter(member=>!member.muted),spoke=last?.role==='user'?null:last?speakerOf(state,last):opener
  const others=free.filter(member=>!spoke||same(member.revision)!==same(spoke))
  // The first to answer the player is the one the round would begin with.
  if(last?.role==='user'&&cast.order==='list')return free[0]?.revision
  return chosen(last?{id:last.id,text:last.role==='user'?last.text:cast.proseOf(last.text)}:{id:place.head,text:''},others.length?others:free,cast)[0]?.revision
}

/** Group history names each reply, or the AI could not tell the characters apart. `limit` is the longest message allowed. */
export const namedLine=(name:string,text:string,limit:number)=>name.length+2+text.length>limit?text:name+': '+text
export const groupNudge=(names:readonly string[],speaker:string)=>
  '[Group chat with '+names.join(', ')+'. Write the next reply only as '+speaker+'.]'

/**
 * A reply as the chat stores it: without the speaker's own name in front, which the AI copies from the history,
 * and cut where it starts to write a line for somebody else.
 */
export function speakerReply(text:string,speaker:string,others:readonly string[],{fresh,cut}:{fresh:boolean;cut:boolean}){
  let reply=text
  const start=text.trimStart()
  if(fresh&&start.toLowerCase().startsWith(speaker.toLowerCase()+':'))reply=start.slice(speaker.length+1).trimStart()
  if(!cut)return reply
  const at=others.filter(name=>name.trim()&&name!==speaker).map(name=>reply.indexOf('\n'+name+':')).filter(index=>index>=0)
  const kept=at.length?reply.slice(0,Math.min(...at)).trimEnd():reply
  return kept.trim()?kept:reply
}
