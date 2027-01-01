import {chatLabel,sessionAgain,type ChatItem} from '@tavern/contracts'
import {ensure,nextConfiguration,overviewState,type LorebookPin,type Repository} from '@tavern/core'
import {renameBranch} from '@tavern/chat-engine'
import {storyText} from '@tavern/memory-engine'
import {hash,type Narrative} from './index.ts'
import {openings} from './message-search.ts'
import {randomUUID} from './web.ts'

const previewLength=90
/** The beginning of a message on one line, without the marks that only decorate it. */
export function preview(text:string){
  // Trackers and their blocks say nothing about where the story stopped.
  const whole=storyText(text.slice(0,32_000)),story=whole.replace(/<(obs_[a-z_]+)>[\s\S]*?<\/\1>/gi,' ')
  const line=(story.trim()?story:whole).replace(/<(style|script)\b[\s\S]*?<\/\1>/gi,' ').replace(/<\/?(?:br|p|div|li|tr|td|h\d)\b[^<>]*>/gi,' ').replace(/<[^<>]*>/g,'').replace(/[*_`#>~]+/g,'').replace(/\s+/g,' ').trim()
  return line.length>previewLength?line.slice(0,previewLength).replace(/\p{Surrogate}$/u,'').trimEnd()+'…':line
}

/** Every branch for the chat list: chats the owner pinned first, then those with the newest message. */
export function listChats(repo:Repository):ChatItem[]{
  const state=overviewState(repo),cards=repo.readLibrary?.().characterRevisions,opening=openings(repo,state)
  const rows=Object.values(state.branches).map((branch):ChatItem=>{
    const session=state.sessions[branch.story],story=state.stories[branch.story]!,last=state.revisions[branch.head]!
    const character=session&&state.sessionConfigurations[session.configuration]?.characterRevision
    const empty=last.parent===null
    return {branch:branch.branch,session:branch.story,title:session?.title??story.title,branchName:branch.label??branch.name,created:story.created,
      at:empty?story.created:last.at,preview:preview(empty?session&&opening(session.id).text||'':last.text),
      avatar:character&&cards?.[character]?.fields.avatar||null,...(session?.pinned?{pinned:true as const}:{}),...(character?{again:true as const}:{})}
  })
  const latest=new Map<string,number>()
  for(const row of rows)latest.set(row.session,Math.max(latest.get(row.session)??0,row.at))
  // The branches of a chat stay together, the main one first.
  return rows.map((row,index)=>({row,index})).sort((a,b)=>Number(!!b.row.pinned)-Number(!!a.row.pinned)||latest.get(b.row.session)!-latest.get(a.row.session)!||
    b.row.created-a.row.created||(a.row.session===b.row.session?Number(b.row.branch===b.row.session)-Number(a.row.branch===a.row.session)||b.row.at-a.row.at:0)||b.index-a.index)
    .map(({row})=>row)
}

/** Renames a chat or one of its branches, keeps the chat at the top of the list, or changes the image behind it. */
export function labelChat(repo:Repository,input:unknown,hasImage:(id:string)=>boolean=()=>false){
  const {branch:key,title,pinned,background}=chatLabel.parse(input)
  ensure(!background||background==='none'||hasImage(background),'unknown-asset')
  return repo.write(state=>{
    const branch=Object.hasOwn(state.branches,key)?state.branches[key]:undefined,session=branch&&state.sessions[branch.story]
    ensure(branch&&session,'unknown-branch')
    if(title!==undefined){
      if(branch.branch===session.id)session.title=title
      else if(title!==(branch.label??branch.name))renameBranch(state,branch,title)
    }
    if(pinned===true)session.pinned=true
    else if(pinned===false)delete session.pinned
    const replaced=session.background
    if(background)session.background=background
    else if(background===null)delete session.background
    return {branch:branch.branch,session:session.id,replaced}
  })
}

/** A new chat with the same people, persona, preset and lorebooks. The story, its memory and its author's note stay in the old one. */
export function startAgain(app:Narrative,owner:string,input:unknown,pin:(session:string,pins:LorebookPin[])=>void){
  const {session:key,key:request}=sessionAgain.parse(input),{repo}=app,before=repo.read()
  const session=Object.hasOwn(before.sessions,key)?before.sessions[key]:undefined
  ensure(session&&!before.campaigns[session.campaign]?.archived,'campaign-unavailable')
  const source=before.sessionConfigurations[session.configuration]!,library=repo.readLibrary?.()
  // As in the New chat dialog, a character plays with its latest card. One that left the library keeps the card of the chat.
  const latest=(revision:string)=>{
    const character=library?.characters[library.characterRevisions[revision]?.character??'']
    return character&&!character.archived&&!character.deleted?character.revision:revision
  }
  ensure(source.characterRevision,'invalid-character-binding')
  const characterRevision=latest(source.characterRevision),group=source.group?.map(member=>({...member,revision:latest(member.revision)}))
  const names=(group??[{revision:characterRevision}]).flatMap(member=>library?.characterRevisions[member.revision]?.fields.name??[])
  // Where everybody greeted, everybody does again, as their cards say now.
  const greet=Object.values(before.revisions).some(message=>message.story===session.id&&message.speaker)
  const branch=app.execute(owner,{op:'create',key:'again-'+hash([key,request]).slice(0,40),title:names.join(', ').slice(0,120).trim()||session.title,characterRevision,
    ...(group?{group,...(greet?{greet:true}:{})}:{}),...(source.persona!==undefined?{persona:source.persona}:{}),presetFree:true})
  const created=repo.write(state=>{
    const target=state.sessions[branch]!,current=state.sessionConfigurations[target.configuration]!
    // A repeated request finds the chat ready.
    if(current.prior!==null)return false
    const id=randomUUID(),next=nextConfiguration(current,id,app.now())
    for(const field of ['preset','model','loreSettings','automaticMemory','worldState','explicitNoPersona','scenario','replies'] as const)
      if(source[field]===undefined)delete next[field]
      else Object.assign(next,{[field]:source[field]})
    state.sessionConfigurations[id]=next
    Object.assign(target,{configuration:id,campaign:session.campaign,provider:session.provider,...(session.background?{background:session.background}:{})})
    return true
  })
  if(created&&source.loreConsent&&source.lorebooks?.length)pin(branch,source.lorebooks)
  return {branch}
}
