import {pathTo,type Attempt,type GroupMember,type Revision,type State} from '@tavern/core'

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
  const attempt=sourceAttempt(state,message)
  const config=attempt?.configuration?state.sessionConfigurations[attempt.configuration]:undefined
  return attempt?.speaker??(config?config.characterRevision:state.stories[message.story]?.characterRevision)??null
}

/**
 * Members who still owe a reply to the last user message, in list order. Muted members are never waited for.
 * `characterOf` maps a revision to its character, so a member keeps its turn when its card has a newer revision.
 */
export function waitingMembers(state:State,head:string,group:readonly GroupMember[],characterOf:(revision:string)=>string|undefined){
  const path=pathTo(state,head).slice(1)
  if(!path.length)return []
  const same=(revision:string)=>characterOf(revision)??revision
  const spoke=new Set<string>()
  for(const message of path.slice(path.findLastIndex(item=>item.role==='user')+1)){
    const speaker=speakerOf(state,message)
    if(speaker)spoke.add(same(speaker))
  }
  return group.filter(member=>!member.muted&&!spoke.has(same(member.revision))).map(member=>member.revision)
}
/** Whose turn it is. When everybody has spoken, the list starts again. */
export function nextMember(state:State,head:string,group:readonly GroupMember[],characterOf:(revision:string)=>string|undefined){
  return waitingMembers(state,head,group,characterOf)[0]??(group.find(member=>!member.muted)??group[0])!.revision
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
