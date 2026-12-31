import {randomUUID} from './web.ts'
import {worldStateSave,type WorldStateReceipt,automaticMemorySave,type AutomaticMemoryReceipt,sessionPersona,groupSave,authorNoteSave,chatScenarioSave,type AuthorNoteReceipt,sillyTavernChatImport,type SillyTavernChatReceipt,campaignArchive,campaignSave,manualMemorySave,sessionCreate,sessionResume,sessionUpdate,type Chronicles,type ManualMemoryReceipt,type ManualMemoryView,type SessionSummary,type SessionVersion} from '@tavern/contracts'
import {emptyPersonas,ensure,resolvePersona,type CharacterRevision,type GroupMember,type GroupReplies,type Opening,type PersonaBinding,type Repository,type Revision,type SessionConfiguration,type State} from '@tavern/core'
import {Narrative,hash} from './index.ts'
import {decodeSillyTavernChat} from '@tavern/compatibility'
import {overviewState,writeStoryState,ensureUnfiled,guardOf,unfiledCampaign} from '@tavern/core'
import {sourceAttempt,speakerOf} from '@tavern/chat-engine'
import {ompSource} from './omp-history.ts'
import {manualMemoryAt,matches,nextConfiguration,pathTo,personaLabel,validAuthorNote,validChatScenario,validManualMemoryText,type Branch} from '@tavern/core'

export function manualMemoryView(state:State,config:SessionConfiguration|undefined,branch:Branch):ManualMemoryView|undefined{
  const entry=manualMemoryAt(state,config,branch.branch)
  if(!entry)return undefined
  const {text,enabled,revision,anchor}=entry
  const anchorExcluded=!!text&&!pathTo(state,branch.head).some(item=>item.id===anchor)
  const replacementExcluded=!!text&&state.revisions[branch.head]?.role==='assistant'&&(anchorExcluded||anchor===branch.head)
  return {text,enabled,revision,anchor,anchorExcluded,replacementExcluded}
}

export function sessionVersion(config:SessionConfiguration):SessionVersion {
  return {id:config.id,number:config.number,created:config.created,characterRevision:config.characterRevision,
    personaRevision:config.persona?.revision??null,personaMode:config.persona===undefined?'legacy':config.persona?'pinned':'none',
    ...(config.group?{group:config.group.map(member=>member.revision)}:{}),
    ...(config.explicitNoPersona&&!config.persona?{explicitNoPersona:true}:{}),
    opening:config.opening.kind,...(config.preset===undefined?{}:{preset:config.preset})}
}
export function summarizeSession(state:State,branchId:string,openingText:string|null=null):SessionSummary|undefined {
  const branch=state.branches[branchId]
  const session=branch&&state.sessions[branch.story]
  if(!session)return undefined
  const campaign=state.campaigns[session.campaign]!
  const config=state.sessionConfigurations[session.configuration]!
  const attempt=ompSource(state,state.revisions[branch.head])
  const historical=attempt?state.sessionConfigurations[attempt.configuration??session.id]:undefined
  return {id:session.id,campaign:campaign.id,campaignTitle:campaign.title,archived:campaign.archived,provider:session.provider,
    configuration:sessionVersion(config),...(historical?{generationConfiguration:sessionVersion(historical)}:{}),
    openingText}
}

export function historicalSpeakers(repo:Repository,state:State,history:Revision[]){
  // Only public display fields are projected, from the historical binding rather than the active configuration.
  const characters=repo.readLibrary?.().characterRevisions,personas=repo.readPersonas?.().personaRevisions
  return history.map(message=>{
    const {id,role,text}=message
    const attempt=role==='user'?sourceAttempt(state,message):undefined
    const config=attempt?.configuration?state.sessionConfigurations[attempt.configuration]:undefined
    const legacy=state.stories[message.story]
    const character=role==='assistant'?speakerOf(state,message):null
    const persona=config?config.persona:legacy?.persona
    const fields=role==='assistant'&&character?characters?.[character]?.fields:
      role==='user'&&persona?personas?.[persona.revision]?.fields:undefined
    if(message.author)return {id,role,text,speaker:{name:message.author,avatar:null}}
    return {id,role,text,...(fields?{speaker:{name:fields.name,avatar:fields.avatar}}:{})}
  })
}

export class ChronicleService {
  constructor(private app:Narrative,private coverExists:(id:string)=>boolean,private providerExists:(id:string)=>boolean,
    private now=Date.now,private nextId=randomUUID){}
  private get repo():Repository {return this.app.repo}
  list():Chronicles {
    const state=overviewState(this.repo),library=this.repo.readLibrary?.(),people=this.repo.readPersonas?.()
    const sessions=Object.values(state.sessions).map(session=>({...session,
      configuration:sessionVersion(state.sessionConfigurations[session.configuration]!),
      configurations:Object.values(state.sessionConfigurations).filter(config=>config.session===session.id)
        .sort((a,b)=>b.number-a.number).map(sessionVersion),
      branches:Object.values(state.branches).filter(branch=>branch.story===session.id).map(branch=>({id:branch.branch,name:branch.label??branch.name}))
    }))
    return {
      campaigns:Object.values(state.campaigns).map(campaign=>{
        const members=sessions.filter(session=>session.campaign===campaign.id)
        return {...campaign,sessionCount:members.length,recent:members.reduce((last,s)=>Math.max(last,s.lastOpened),campaign.created)}
      }),
      sessions,
      characters:Object.values(library?.characters??{}).map(character=>{
        const revisions=Object.values(library?.characterRevisions??{}).filter(revision=>revision.character===character.id)
          .sort((a,b)=>b.number-a.number).map(({id,number,fields})=>({id,number,name:fields.name,
            firstMessage:fields.firstMessage,alternateGreetings:fields.alternateGreetings}))
        return {id:character.id,name:revisions[0]!.name,archived:character.archived,revisions}
      }),
      personas:Object.values(people?.personas??{}).map(persona=>{
        const revisions=Object.values(people?.personaRevisions??{}).filter(revision=>revision.persona===persona.id)
          .sort((a,b)=>b.number-a.number).map(({id,number,fields})=>({id,number,name:fields.name}))
        const label=personaLabel(people!,persona)
        return {id:persona.id,name:revisions[0]!.name,...(label?{label}:{}),archived:persona.archived,revisions}
      })
    }
  }
  campaign(input:unknown){
    const {id,...values}=campaignSave.parse(input)
    if(values.cover)ensure(this.coverExists(values.cover),'unknown-asset')
    const library=this.repo.readLibrary?.()
    if(values.character)ensure(library?.characters[values.character],'invalid-campaign-character')
    if(values.defaultCharacterRevision)ensure(values.character&&
      library?.characterRevisions[values.defaultCharacterRevision]?.character===values.character,'invalid-campaign-character')
    if(values.defaultPersonaRevision)ensure(this.repo.readPersonas?.().personaRevisions[values.defaultPersonaRevision],'invalid-persona-binding')
    return this.repo.write(state=>{
      const previous=id?state.campaigns[id]:undefined
      if(id)ensure(previous&&!previous.archived,'campaign-unavailable')
      const key=id??this.nextId()
      const now=this.now()
      state.campaigns[key]={...values,id:key,created:previous?.created??now,updated:now,archived:false,
        ...(previous?.defaultPreset!==undefined?{defaultPreset:previous.defaultPreset}:{}),
        ...(previous?.defaultModel!==undefined?{defaultModel:previous.defaultModel}:{})}
      return {id:key}
    })
  }
  archive(input:unknown){
    const {id,archived}=campaignArchive.parse(input)
    return this.repo.write(state=>{
      const campaign=state.campaigns[id]
      ensure(campaign,'campaign-unavailable')
      if(archived)for(const session of Object.values(state.sessions)){
        if(session.campaign===id)this.requireIdle(state,session.id)
      }
      campaign.archived=archived
      return {id}
    })
  }
  private requireIdle(state:State,story:string){
    ensure(!Object.values(state.attempts).some(attempt=>attempt.status==='running'&&
      state.branches[attempt.branch]?.story===story),'session-busy')
  }
  private character(revision:string|null){
    if(!revision)return undefined
    const card=this.repo.readLibrary?.().characterRevisions[revision]
    ensure(card,'invalid-character-binding')
    return card
  }
  private persona(revision:string|null,source:PersonaBinding['source']):PersonaBinding|null{
    if(!revision)return null
    ensure(this.repo.readPersonas?.().personaRevisions[revision],'invalid-persona-binding')
    return {source,revision}
  }
  private opening(choice:ReturnType<typeof sessionCreate.parse>['opening'],card?:CharacterRevision):Opening {
    if(choice.kind==='empty')return choice
    const index=choice.kind==='first'?0:choice.index
    const text=choice.kind==='first'?card?.fields.firstMessage:card?.fields.alternateGreetings[index]
    ensure(text&&text.trim(),'invalid-opening')
    return {kind:choice.kind,index,text}
  }
  create(owner:string,input:unknown,party?:{group:GroupMember[];replies:GroupReplies}){
    const request=sessionCreate.parse(input)
    const state=this.repo.read()
    const intent=hash(request)
    const receipt=state.receipts['op-'+request.key]
    // Replay only the original, same-owner intent. Changed defaults do not alter a completed request.
    if(receipt){
      ensure(state.sessions[receipt.result]&&receipt.digest===hash([owner,'managed-session',intent]),'key-conflict')
      return {branch:receipt.result}
    }
    const campaign=state.campaigns[request.campaign]
    ensure(campaign&&!campaign.archived,'campaign-unavailable')
    if(request.provider)ensure(this.providerExists(request.provider),'unknown-profile')
    const characterRevision=request.characterRevision===undefined?campaign.defaultCharacterRevision:request.characterRevision
    const card=this.character(characterRevision)
    let persona:PersonaBinding|null
    if(request.personaRevision!==undefined)persona=this.persona(request.personaRevision,'session')
    else if(campaign.defaultPersonaRevision)persona=this.persona(campaign.defaultPersonaRevision,'campaign')
    else {
      const resolved=resolvePersona(this.repo.readPersonas?.()??emptyPersonas(),{character:card?.character??null})
      persona=resolved.source==='none'?null:resolved
    }
    const branch=this.app.execute(owner,{op:'create',key:request.key,title:request.title,
      ...(characterRevision?{characterRevision}:{}),persona,...party,...(request.presetFree?{presetFree:true}:{}),
      workspace:{campaign:campaign.id,provider:request.provider,opening:this.opening(request.opening,card),intent,
        ...(request.personaRevision===null?{explicitNoPersona:true}:{})}})
    return {branch}
  }
  /** Imports a SillyTavern JSONL transcript as a new unfiled chronicle with accepted history. */
  importSillyTavern(owner:string,input:unknown):SillyTavernChatReceipt{
    const request=sillyTavernChatImport.parse(input)
    const chat=decodeSillyTavernChat(new TextEncoder().encode(request.text))
    if(!this.repo.read().campaigns[unfiledCampaign])this.repo.write(state=>{ensureUnfiled(state,this.now())})
    // The character can differ on a re-import, so an existing chronicle is found by its receipt, not re-created.
    const existing=this.repo.read().receipts['op-'+request.key]?.result
    const {group:party}=request,library=party&&this.repo.readLibrary?.().characterRevisions
    const known=(revision:string)=>{ensure(library?.[revision],'invalid-character-binding');return revision}
    // Two files of one card are one member.
    const members=[...new Map((party?.members??[]).map(member=>[known(member.revision),member])).values()]
    const silent=members.every(member=>member.muted)
    const group=members.map(({revision,muted})=>({revision,...(muted&&!silent?{muted}:{})}))
    const characterRevision=party?group[0]?.revision??null:request.characterRevision
    const branch=existing&&this.repo.read().branches[existing]?existing:this.create(owner,{key:request.key,campaign:unfiledCampaign,
      title:request.title,characterRevision,personaRevision:request.personaRevision,provider:null,opening:{kind:'empty'}},
      party&&group.length>1?{group,replies:{order:silent?'asked':party.order}}:undefined).branch
    const fallback=chat.created??this.now()
    const byFile=new Map(party?.cast.flatMap(card=>card.file?[[card.file,known(card.revision)]]:[]))
    const byName=new Map(party?.cast.flatMap(card=>card.file?[]:[[card.name,known(card.revision)]]))
    const saidBy=(turn:(typeof chat.turns)[number])=>{
      if(!party||turn.role==='user')return {}
      const speaker=turn.avatar?byFile.get(turn.avatar):byName.get(turn.name)
      return speaker?{speaker}:{author:turn.name.trim()||'?'}
    }
    const turns=chat.turns.map(turn=>({role:turn.role,texts:turn.texts,selected:turn.selected,at:turn.at??fallback,...saidBy(turn)}))
    const state=this.repo.read(),current=state.branches[branch]
    ensure(current,'unknown-branch')
    const key=request.key.slice(0,72)+'-import'
    const repeated=Boolean(state.receipts['op-'+key])
    if(!repeated)this.app.execute(owner,{op:'import',key,guard:guardOf(current),turns})
    if(!repeated&&chat.note)this.saveNote({session:current.story,expectedConfiguration:state.sessions[current.story]!.configuration,note:chat.note})
    if(!repeated&&chat.scenario)this.saveScenario({session:current.story,expectedConfiguration:this.repo.read().sessions[current.story]!.configuration,scenario:chat.scenario})
    // Fill missing links only. A later configuration can represent an explicit choice of no persona.
    const linking=this.repo.read(),session=linking.sessions[current.story]!,configuration=linking.sessionConfigurations[session.configuration]
    let linked=Boolean(configuration?.characterRevision),relinked=false
    const attachPersona=repeated&&configuration?.number===1&&!configuration.explicitNoPersona&&!configuration.persona&&request.personaRevision
    if(repeated&&request.personaRevision&&!attachPersona&&configuration?.persona?.revision!==request.personaRevision)
      chat.warnings.push('persona-kept')
    if(party){
      // The cards came later. The messages keep the names they have.
      if(repeated&&!linked&&group.length){
        this.saveGroup({session:session.id,expectedConfiguration:session.configuration,members:group,order:silent?'asked':party.order})
        relinked=true
      }
      linked=linked||!!group.length
    }else if(repeated&&((!linked&&request.characterRevision)||attachPersona)){
      this.update({id:session.id,expectedConfiguration:session.configuration,title:session.title,campaign:session.campaign,
        provider:session.provider,characterRevision:configuration?.characterRevision??request.characterRevision,
        ...(attachPersona?{personaRevision:attachPersona}:{})})
      linked=linked||!!request.characterRevision
      relinked=true
    }
    return {branch,turns:turns.length,alternatives:turns.reduce((sum,turn)=>sum+turn.texts.length-1,0),warnings:chat.warnings,linked,repeated,relinked}
  }
  update(input:unknown){
    const request=sessionUpdate.parse(input)
    this.character(request.characterRevision)
    if(request.provider)ensure(this.providerExists(request.provider),'unknown-profile')
    const persona=request.personaRevision===undefined?undefined:this.persona(request.personaRevision,'session')
    return this.repo.write(state=>{
      const session=state.sessions[request.id],target=state.campaigns[request.campaign]
      ensure(session&&target&&!target.archived&&!state.campaigns[session.campaign]!.archived,'campaign-unavailable')
      ensure(session.configuration===request.expectedConfiguration,'stale')
      this.requireIdle(state,session.id)
      const current=state.sessionConfigurations[session.configuration]!
      ensure(!current.group||current.characterRevision===request.characterRevision,'invalid-character-binding')
      const personaChanged=persona===null?current.persona!==null||!current.explicitNoPersona:
        persona!==undefined&&(current.persona?.revision!==persona.revision||!!current.explicitNoPersona)
      if(current.characterRevision!==request.characterRevision||personaChanged){
        const id=this.nextId()
        state.sessionConfigurations[id]={...nextConfiguration(current,id,this.now(),personaChanged?persona:undefined),
          opening:this.keptOpening(current),characterRevision:request.characterRevision}
        session.configuration=id
      }
      session.title=request.title
      session.provider=request.provider
      session.campaign=target.id
      return {id:session.id,configuration:session.configuration}
    })
  }
  /** Changes who the owner plays from the next message on. Sent messages keep the persona they had. */
  savePersona(input:unknown){
    const {session:key,expectedConfiguration,persona:id}=sessionPersona.parse(input)
    const chosen=id===null?undefined:this.repo.readPersonas?.().personas[id]
    ensure(id===null||chosen&&!chosen.deleted,'unknown-persona')
    ensure(!chosen?.archived,'archived-persona')
    const persona=this.persona(chosen?.revision??null,'session')
    return this.repo.write(state=>{
      const session=state.sessions[key]
      ensure(session?.configuration===expectedConfiguration,'stale')
      ensure(!state.campaigns[session.campaign]!.archived,'campaign-archived')
      this.requireIdle(state,session.id)
      const current=state.sessionConfigurations[session.configuration]!
      if(persona?current.persona?.revision===persona.revision:current.persona===null&&current.explicitNoPersona)
        return {configuration:current.id}
      const next=this.nextId()
      state.sessionConfigurations[next]=nextConfiguration(current,next,this.now(),persona)
      session.configuration=next
      return {configuration:next}
    })
  }
  /** The opening on screen stays when the character of the chat changes. */
  private keptOpening({opening,characterRevision}:SessionConfiguration):Opening{
    if(opening.kind!=='original')return opening
    const text=this.character(characterRevision)?.fields.firstMessage
    return text?.trim()?{kind:'first',index:0,text}:{kind:'empty'}
  }
  /** Sets who takes part in the chat. One character left makes it a normal chat again. */
  saveGroup(input:unknown){
    const {session:key,expectedConfiguration,members,order}=groupSave.parse(input)
    const library=this.repo.readLibrary?.(),group=this.app.groupMembers(members)
    ensure(group.length===1||group.some(member=>!member.muted),'invalid-request')
    return this.repo.write(state=>{
      const session=state.sessions[key]
      ensure(session?.configuration===expectedConfiguration,'stale')
      ensure(!state.campaigns[session.campaign]!.archived,'campaign-archived')
      this.requireIdle(state,session.id)
      const {group:previous,replies,...current}=state.sessionConfigurations[session.configuration]!
      // Only a new member has to be in the library still. The others keep the revision they have.
      const present=new Set([current.characterRevision,...(previous??[]).map(member=>member.revision)])
      for(const {revision} of group)if(!present.has(revision)){
        const character=library!.characters[library!.characterRevisions[revision]!.character]
        ensure(character&&!character.archived&&!character.deleted,'archived-character')
      }
      const single=group.length===1,characterRevision=single?group[0]!.revision:current.characterRevision??group[0]!.revision
      // What the player chose for a character that left goes with it.
      const talk=Object.fromEntries(members.flatMap(member=>{
        const character=library!.characterRevisions[member.revision]!.character
        const value=member.talk??(replies?.talk&&Object.hasOwn(replies.talk,character)?replies.talk[character]:undefined)
        return value===undefined?[]:[[character,value]]
      }))
      const chosen={order:order??replies?.order??(previous?'list' as const:'natural' as const),...(Object.keys(talk).length?{talk}:{})}
      const id=this.nextId()
      state.sessionConfigurations[id]={...nextConfiguration(current,id,this.now()),characterRevision,
        opening:characterRevision===current.characterRevision?current.opening:this.keptOpening(current),
        ...(single?{}:{group,...(chosen.order==='list'&&!chosen.talk?{}:{replies:chosen})})}
      session.configuration=id
      return {configuration:id}
    })
  }
  saveNote(input:unknown):AuthorNoteReceipt{
    const {session:key,expectedConfiguration,note}=authorNoteSave.parse(input)
    ensure(!note||validAuthorNote(note),'invalid-text')
    return this.repo.write(state=>{
      const session=state.sessions[key]
      ensure(session?.configuration===expectedConfiguration,'stale')
      ensure(!state.campaigns[session.campaign]!.archived,'campaign-archived')
      this.requireIdle(state,session.id)
      const id=this.nextId()
      const {authorNote:_note,...next}=nextConfiguration(state.sessionConfigurations[session.configuration]!,id,this.now())
      const config=note?{...next,authorNote:note}:next
      state.sessionConfigurations[id]=config
      session.configuration=id
      return {configuration:sessionVersion(config),note}
    })
  }
  /** Gives the chat a scenario of its own, or goes back to the one of the cards. */
  saveScenario(input:unknown){
    const {session:key,expectedConfiguration,scenario}=chatScenarioSave.parse(input)
    ensure(scenario===null||validChatScenario(scenario),'invalid-text')
    return this.repo.write(state=>{
      const session=state.sessions[key]
      ensure(session?.configuration===expectedConfiguration,'stale')
      ensure(!state.campaigns[session.campaign]!.archived,'campaign-archived')
      this.requireIdle(state,session.id)
      const id=this.nextId()
      const {scenario:_scenario,...next}=nextConfiguration(state.sessionConfigurations[session.configuration]!,id,this.now())
      const config=scenario===null?next:{...next,scenario}
      state.sessionConfigurations[id]=config
      session.configuration=id
      return {configuration:sessionVersion(config),scenario}
    })
  }
  /** Answers the offer of automatic memory, or changes it later. Saved summaries stay when it is turned off. */
  saveAutomaticMemory(input:unknown):AutomaticMemoryReceipt{
    const {session:key,branch,expectedConfiguration,enabled}=automaticMemorySave.parse(input)
    return this.repo.write(state=>{
      const session=state.sessions[key]
      ensure(session?.configuration===expectedConfiguration&&state.branches[branch]?.story===session.id,'stale')
      ensure(!state.campaigns[session.campaign]!.archived,'campaign-archived')
      this.requireIdle(state,session.id)
      const id=this.nextId()
      const config={...nextConfiguration(state.sessionConfigurations[session.configuration]!,id,this.now()),automaticMemory:enabled}
      state.sessionConfigurations[id]=config
      session.configuration=id
      return {configuration:sessionVersion(config)}
    })
  }
  /** Whether the requests of this chat are told how things stand in the story. */
  saveWorldState(input:unknown):WorldStateReceipt{
    const {session:key,branch,expectedConfiguration,enabled}=worldStateSave.parse(input)
    return this.repo.write(state=>{
      const session=state.sessions[key]
      ensure(session?.configuration===expectedConfiguration&&state.branches[branch]?.story===session.id,'stale')
      ensure(!state.campaigns[session.campaign]!.archived,'campaign-archived')
      this.requireIdle(state,session.id)
      const id=this.nextId()
      const config={...nextConfiguration(state.sessionConfigurations[session.configuration]!,id,this.now()),worldState:enabled}
      state.sessionConfigurations[id]=config
      session.configuration=id
      return {configuration:sessionVersion(config),enabled}
    })
  }
  saveMemory(input:unknown):ManualMemoryReceipt{
    const request=manualMemorySave.parse(input)
    const {guard,text,enabled,reanchor}=request
    ensure(validManualMemoryText(text)&&(!enabled||!!text.trim()),'invalid-text')
    return this.repo.write(state=>{
      const branch=state.branches[guard.branch],session=state.sessions[request.session]
      ensure(session&&branch?.story===session.id&&matches(branch,guard)&&session.configuration===request.expectedConfiguration,'stale')
      ensure(!state.campaigns[session.campaign]!.archived,'campaign-archived')
      this.requireIdle(state,session.id)
      ensure(!Object.values(state.attempts).some(attempt=>matches(branch,attempt)&&
        (attempt.status==='ready'||attempt.status==='partial')),'session-busy')
      const current=state.sessionConfigurations[session.configuration]!
      const previous=manualMemoryView(state,current,branch)
      ensure(!text||!previous?.anchorExcluded||reanchor||text===previous.text,'memory-reanchor-required')
      const anchor=text&&text===previous?.text&&!reanchor?previous.anchor:branch.head
      const id=this.nextId()
      const config={...nextConfiguration(current,id,this.now()),manualMemory:{branch:branch.branch,anchor,text,enabled}}
      state.sessionConfigurations[id]=config
      session.configuration=id
      return {configuration:sessionVersion(config),memory:manualMemoryView(state,config,branch)!}
    })
  }
  resume(input:unknown){
    const {id,branch}=sessionResume.parse(input)
    return writeStoryState(this.repo,branch,state=>{
      const session=state.sessions[id]
      ensure(session&&state.branches[branch]?.story===id,'invalid-session')
      // Archived campaigns may be inspected. Opening one does not promote it in recents.
      if(!state.campaigns[session.campaign]!.archived)session.lastOpened=this.now()
      return {branch}
    })
  }
}
