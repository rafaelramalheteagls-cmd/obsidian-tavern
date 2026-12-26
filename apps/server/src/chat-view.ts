import {id,type View} from '@tavern/contracts'
import {bindingMatches,matches,missingNexusPlan,personaLabel,classifyOmpContinuation,rewrapNexusContinuity,type OmpContract,type Repository,type Revision} from '@tavern/core'
import {speakerOf,retryableTurn,waitingMembers} from '@tavern/chat-engine'
import {coveringSummaries} from '@tavern/memory-engine'
import {project} from '@tavern/character-engine'
import {ompContract,resolvePresetPlan,sameOmpShape} from '@tavern/prompt-engine'
import {cardRegex} from './card-regex.ts'
import {scriptsOf} from './regex-studio.ts'
import {displayEligible,importedReply} from './local-display.ts'
import {historicalSpeakers,manualMemoryView,summarizeSession} from './chronicles.ts'
import {identityNames,projectOpening} from './character-identity.ts'
import {historicalOmp,ompSource} from './omp-history.ts'
import type {Narrative} from './index.ts'

// Builds the client view of one branch for its owner.
export function chatView(app:Narrative,repo:Repository,branch:string,owner:string):View{
  const state=app.story(id.parse(branch)),v=app.view(branch,state)
  const a=Object.values(state.attempts).filter(a=>a.owner===owner && matches(a,v.guard) &&
    (a.status==='partial'||a.status==='ready') && a.mode!=='impersonate').sort((a,b)=>b.created-a.created)[0]
  const presets=repo.readPresets?.()
  const candidateOmp=historicalOmp(a,presets)
  const speaker=a?.speaker&&repo.readLibrary?.().characterRevisions[a.speaker]?.fields.name
  const candidate=a?{attempt:a.id,text:state.candidates[a.id]!.text,partial:a.status==='partial',profile:a.profile,
    ...(a.speaker&&speaker?{speaker}:{}),...(candidateOmp?{omp:candidateOmp}:{})}:undefined
  const version=v.character
  const cards=v.configuration?.group&&repo.readLibrary?.().characterRevisions
  const members=cards?v.configuration!.group!.flatMap(({revision,muted})=>{
    const card=cards[revision]
    return card?[{character:card.character,revision,name:card.fields.name,avatar:card.fields.avatar,...(muted?{muted}:{})}]:[]
  }):undefined
  const group=members?{members,waiting:waitingMembers(state,v.guard.head,v.configuration!.group!,app.characterOf())}:undefined
  const names=identityNames(v,project('guide'))
  const opening=projectOpening(v,names)
  const character=version?{id:version.character,name:version.fields.name,firstMessage:opening??'',
    avatar:version.fields.avatar,cover:version.fields.cover,revision:version.number}:undefined
  const people=v.persona?repo.readPersonas?.():undefined,played=v.persona&&people?.personas[v.persona.revision.persona]
  const label=played&&personaLabel(people!,played)
  const persona=v.persona?{id:v.persona.revision.persona,...(label?{label}:{}),name:v.persona.revision.fields.name,avatar:v.persona.revision.fields.avatar,
    revision:v.persona.revision.number,source:v.persona.source}:v.persona
  const info=summarizeSession(state,branch,opening??null)
  const memory=manualMemoryView(state,v.configuration,state.branches[v.guard.branch]!)
  // Names stay as they were in each message. The picture is the one the character has in this chat now.
  const revisions=repo.readLibrary?.().characterRevisions,faces=new Map<string,string|null>()
  if(version)faces.set(version.character,version.fields.avatar)
  for(const member of members??[])faces.set(member.character,member.avatar)
  const messages=historicalSpeakers(repo,state,v.history).map((row,index)=>{
    const spoken=row.role==='assistant'&&row.speaker?speakerOf(state,v.history[index]!):null,who=spoken&&revisions?.[spoken]?.character
    return who&&faces.has(who)?{...row,speaker:{...row.speaker!,avatar:faces.get(who)!}}:row
  })
  const openingSpeaker=opening?{name:names.char,avatar:version?.fields.avatar??null}:undefined
  const hasDisplayRules=!!v.preset&&(scriptsOf(v.preset).length>0||!!cardRegex(repo,v.configuration))
  // app.view returns the selected path after the root. Only locally accepted
  // completions with an exact candidate and committed snapshot may project.
  const selected=info&&!info.archived&&matches(state.branches[v.guard.branch]!,v.guard)&&
    v.history[0]?.parent===state.stories[info.id]?.root&&v.history.every(r=>r.story===info.id)
  const binding=v.configuration?.preset
  let chatOmp:OmpContract|undefined|null=null
  // Text the owner edited or imported has no generation of its own. An edit is read like the reply it came from
  // and an import like a new reply of the chat's preset. This only decides how the message is drawn.
  const adoptedOmp=(revision:Revision)=>{
    if(!/<obs_/i.test(revision.text))return
    let origin:Revision|undefined=revision
    while(origin?.kind==='edit'&&origin.derived)origin=state.revisions[origin.derived]
    const own=historicalOmp(ompSource(state,origin),presets)
    if(own)return own
    if(chatOmp===null)chatOmp=binding?.strategy==='native'&&v.preset?
      ompContract(v.preset,resolvePresetPlan(v.preset,binding,'normal'),'normal'):undefined
    return chatOmp
  }
  // Hiding or removing a message does not change a summary that already tells it.
  const told=new Set(v.configuration?.automaticMemory?coveringSummaries(state,v.story,v.history).flatMap(row=>row.use==='never'?[]:row.sources):[])
  const removed=Object.values(v.omitted).filter(how=>how==='removed').length
  const history=messages.map((message,index)=>{
    const revision=v.history[index]
    const source=ompSource(state,revision)
    const adopted=revision?.role==='assistant'&&(revision.kind==='edit'||importedReply(revision))||undefined
    const omp=adopted&&revision?adoptedOmp(revision):source&&historicalOmp(source,presets)
    const original=revision?.derived&&revision.kind==='repair-nexus'?state.revisions[revision.derived]:undefined
    const repair=original?{automatic:revision?.automaticRepair===true,originalText:original.text}:undefined
    const eligible=revision&&displayEligible(state,revision)
    const written=original??revision
    const panelEligible=selected&&eligible&&revision.role==='assistant'&&
      (adopted||source&&written&&source.mode===written.kind&&state.candidates[source.id]?.text===written.text)&&
      state.snapshots[revision.id]?.revision===revision.id
    return {...message,at:revision!.at,...(v.omitted[message.id]==='hidden'?{hidden:true as const}:{}),...(told.has(message.id)?{summarized:true as const}:{}),...(hasDisplayRules&&eligible?{displayEligible:true as const}:{}),
      ...(panelEligible?{panelEligible:true as const}:{}),...(omp?{omp,...(adopted?{adopted}:{})}:{}),...(repair?{repair}:{})}
  })
  const tail=history.at(-1)
  // Repair and continuation need the generation itself, so an edited or imported reply has no contract here.
  const prior=tail&&historicalOmp(ompSource(state,v.history.at(-1)),presets)
  const current=tail?.role==='assistant'&&binding?.strategy==='native'&&v.preset?
    ompContract(v.preset,resolvePresetPlan(v.preset,binding,'continue'),'continue',tail.text,prior):
    undefined
  const retryTurn=a?undefined:retryableTurn(state,v.guard)
  const lastAttempt=tail&&v.history.at(-1)?.attempt
  const canRepair=prior&&tail&&lastAttempt&&state.attempts[lastAttempt]?.status==='accepted'&&rewrapNexusContinuity(tail.text,prior)
  const canComplete=prior&&tail&&lastAttempt&&current?.sequence&&sameOmpShape(prior,current)&&
    state.attempts[lastAttempt]?.status==='accepted'&&missingNexusPlan(tail.text,prior)
  const ompContinue=tail&&current?.sequence?(prior&&!sameOmpShape(prior,current)?'ambiguous':
    classifyOmpContinuation(tail.text,current)):undefined
  return {...(info?{session:{...info,...(openingSpeaker?{openingSpeaker}:{})}}:{}),
    ...(opening===null?{openingIssue:'message-limit' as const}:{}),
    ...(memory?{manualMemory:memory}:{}),...(group?{group}:{}),...(v.configuration?.authorNote?{authorNote:v.configuration.authorNote}:{}),...(v.configuration?.scenario!==undefined?{scenario:v.configuration.scenario}:{}),
    ...(state.sessions[v.story]?.background?{background:state.sessions[v.story]!.background!}:{}),
    ...(persona!==undefined?{persona}:{}),...(character?{character}:{}),...(candidate?{candidate}:{}),
    ...(ompContinue?{ompContinue}:{}),...(canRepair?{repairNexus:'continuity-wrappers' as const}:
      canComplete?{repairNexus:'missing-nexus' as const,...(canComplete.category?{repairCategory:canComplete.category}:{})}:{}),
    ...(v.configuration?.model!==undefined?{model:v.configuration.model}:{}),
    ...(retryTurn?{retryTurn}:{}),...(binding?{presetStatus:{name:v.preset?.name??binding.preset,
      strategy:binding.strategy,available:bindingMatches(binding,v.preset),...(hasDisplayRules?{hasDisplayRules:true}:{})}}:{}),
    guard:v.guard,coins:v.coins,history:removed?history.filter(message=>v.omitted[message.id]!=='removed'):history,...(removed?{removed}:{}),alternatives:v.alternatives.map(r=>r.id)}
}
