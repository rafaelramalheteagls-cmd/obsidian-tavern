import {loreSources} from './runtime-lore.ts'
import type {CompilationProvenance,ManualMemoryPlan,ModelPlanProvenance,RangeSummary} from '@tavern/core'
import { sha256Hex,withoutTrackers,withHistoryTrim,withPresetChanges,adoptChronicle,bindingMatches,recoverMissingNexus,missingNexusPlan,unfiledCampaign,type Opening,type SessionConfiguration,emptyPersonas,resolvePersona,type PersonaBinding,type PersonaSelection,ensure, guardOf, branchPath,withoutOmitted,omittedIds,type Line,rewrapNexusContinuity,type Guard, type Mode, type Repository, type State } from '@tavern/core'
import type {WorldSource} from './world-engine.ts'
import {projectIdentity} from './character-identity.ts'
import {validStoryChoice,type StoryChoice} from '@tavern/core'
import type {WorldPlan,Attempt,CharacterRevision,GroupMember,GroupReplies,Revision} from '@tavern/core'
import {requestMessageUnits} from '@tavern/prompt-engine'
import * as chat from '@tavern/chat-engine'
import { proseOf,reduceTurn } from '@tavern/world-engine'
import type {MemoryFactView} from '@tavern/contracts'
import { chooseFact, coveringSummaries, factRows, hiddenSources, publishEvidence, publishFacts, publishSummary, reviewFacts, retrieve, reviseSummary } from '@tavern/memory-engine'
import {cardInChat} from './author-note.ts'
import {cardRegex} from './card-regex.ts'
import {historicalOmp,ompSource} from './omp-history.ts'
import {inheritManualMemory,resolveManualMemory,storyState,writeStoryState} from '@tavern/core'

/** One line of a scene. In a group, `text` starts with the speaker's name and `said` keeps the two apart. */
export type SceneLine=Line & {said?:{name:string;text:string}}
export type Command = { key:string } & (
  | { op:'create'; title:string; characterRevision?:string;opening?:Opening;group?:GroupMember[];replies?:GroupReplies; greet?:true; persona?:PersonaBinding|null;presetFree?:true|undefined;
      workspace?:{campaign:string;provider:string|null;opening:Opening;intent:string;explicitNoPersona?:true} }
  | { op:'begin'; guard:Guard; mode:Mode; text:string; retryTurn?:string|undefined;speaker?:string|undefined;guidance?:string|undefined;profile?:string; configuration?:string|undefined; compilation?:CompilationProvenance;modelPlan?:ModelPlanProvenance;completeTrackers?:true|undefined;lorePlan?:import('@tavern/core').LoreProvenance;manualMemoryPlan?:ManualMemoryPlan;worldPlan?:WorldPlan }
  | { op:'accept'|'acceptPartial'|'discard'; attempt:string }
  | { op:'resume'; attempt:string; guard?:Guard; configuration?:string; compilation?:CompilationProvenance;modelPlan?:ModelPlanProvenance;lorePlan?:import('@tavern/core').LoreProvenance;manualMemoryPlan?:ManualMemoryPlan;worldPlan?:WorldPlan }
  | { op:'editPartial'; attempt:string; text:string }
  | { op:'fork'|'rollback'|'select'|'repair-nexus'|'hide'|'unhide'|'remove'|'restore'; guard:Guard; target:string }
  | { op:'say'; guard:Guard; text:string }
  | { op:'edit'|'correct'; guard:Guard; target:string; text:string }
  | { op:'import'; guard:Guard; turns:chat.ImportTurn[] }
)
export const hash = (value:unknown) => sha256Hex(JSON.stringify(value))

export class Narrative {
  constructor(readonly repo:Repository, private clock:()=>number, private retainPartials=false,private autoRepair=()=>false,
    /** Which cards the owner allows to run their own regex rules. Nothing is allowed until the host says so. */
    readonly cardPermissions:{hasCard(key:string):boolean}={hasCard:()=>false},
    /** Keeps the world of the stories. Without one, or while it fails, requests go out as before. */
    readonly worlds?:WorldSource) {}
  now(){return this.clock()}
  /** The records of the story of this branch. */
  story(branch:string,receipts?:readonly string[]){return storyState(this.repo,branch,receipts)}
  /** The same for the branch of an attempt. An unknown attempt has no story. */
  attemptStory(attempt:string){return this.story(this.branchOf(attempt))}
  private branchOf(attempt:string){return this.repo.readAttemptBranch?.(attempt)??''}
  createSession(owner:string,request:{key:string;title:string;characterRevision?:string;opening?:Opening;group?:GroupMember[];replies?:GroupReplies;greet?:true;sample?:true|undefined;presetFree?:true|undefined},selection:PersonaSelection|null={}){
    const state=this.repo.read()
    const receipt=state.receipts['op-'+request.key]
    const stored=receipt&&state.stories[receipt.result]
    const character=request.characterRevision?this.repo.readLibrary?.().characterRevisions[request.characterRevision]?.character:null
    const chosen=selection?.sessionOverride,people=this.repo.readPersonas?.()
    ensure(stored||!chosen||people?.personas[chosen]&&!people.personas[chosen].archived,'invalid-persona-binding')
    // `null` is a chat without a persona, whatever the default is.
    const resolution=selection===null?{source:'none' as const,revision:null}:resolvePersona(this.repo.readPersonas?.()??emptyPersonas(),{...selection,character:character??null})
    // A retry must use the original binding even if the global head has changed meanwhile.
    const persona=stored?stored.persona:resolution.source!=='none'?resolution:request.sample?undefined:null
    const {sample,...command}=request
    return this.execute(owner,{op:'create',...command,...(sample?{presetFree:true}:{}),...(persona!==undefined?{persona}:{})})
  }
  execute(owner:string,c:Command) {
    ensure(/^[a-zA-Z0-9-]{1,80}$/.test(c.key),'invalid-key')
    const id = 'op-'+c.key
    const digest = c.op==='create'&&c.workspace?hash([owner,'managed-session',c.workspace.intent]):hash([owner,c])
    const at = this.clock()
    const change=(s:State)=>{
      const receipt = s.receipts[id]
      if (receipt) {
        ensure(receipt.digest === digest,'key-conflict')
        return receipt.result
      }
      const result = this.apply(s,owner,c,id,at)
      s.receipts[id] = {digest,result}
      return result
    }
    return c.op==='create'?this.repo.write(change):
      writeStoryState(this.repo,'attempt' in c?this.branchOf(c.attempt):c.guard.branch,change,[id])
  }
  private writable(s:State,branch:string){
    const story=s.branches[branch]?.story
    const session=story?s.sessions[story]:undefined
    ensure(!session||!s.campaigns[session.campaign]?.archived,'campaign-archived')
    return session
  }
  private apply(s:State, owner:string,c:Command,id:string,at:number) {
    switch (c.op) {
      case 'create': {
        const branch=chat.create(s,id,c.title,at)
        if(c.characterRevision){
          ensure(this.repo.readLibrary?.().characterRevisions[c.characterRevision],'invalid-character-binding')
          s.stories[branch]!.characterRevision=c.characterRevision
        }
        if(c.persona!==undefined){
          ensure(c.persona===null||this.repo.readPersonas?.().personaRevisions[c.persona.revision],'invalid-persona-binding')
          s.stories[branch]!.persona=c.persona
        }
        const story=s.stories[branch]!
        if(c.workspace){
          const campaign=s.campaigns[c.workspace.campaign]
          ensure(campaign&&!campaign.archived,'campaign-unavailable')
          s.sessions[story.id]={id:story.id,campaign:campaign.id,title:story.title,
            configuration:story.id,provider:c.workspace.provider,lastOpened:at}
          s.sessionConfigurations[story.id]={id:story.id,session:story.id,number:1,prior:null,created:at,
            characterRevision:story.characterRevision??null,persona:story.persona??null,opening:c.workspace.opening,
            ...(c.workspace.explicitNoPersona?{explicitNoPersona:true}:{})}
        }else {
          ensure(!s.campaigns[unfiledCampaign]?.archived,'campaign-unavailable')
          adoptChronicle(s,story)
        }
        const config=s.sessionConfigurations[story.id]!
        if(c.opening)config.opening=c.opening
        if(c.group)config.group=this.groupMembers(c.group)
        if(c.group&&c.replies)config.replies=c.replies
        const defaults=s.campaigns[unfiledCampaign]
        const campaign=s.campaigns[s.sessions[story.id]!.campaign]
        const campaignPreset=campaign?.id===unfiledCampaign?null:campaign?.defaultPreset
        const preset=c.presetFree?null:campaignPreset??defaults?.defaultPreset
        if(preset){
          const library=this.repo.readPresets?.()
          ensure(library?.presets[preset.preset]&&!library.presets[preset.preset]!.archived&&
            bindingMatches(preset,library.presetRevisions[preset.revision]),'invalid-preset-binding')
          config.preset=preset
          config.model=withHistoryTrim(campaignPreset?undefined:defaults?.defaultModel)
        }else if(c.presetFree)config.preset=null
        if(c.greet)this.greet(s,config,id,at)
        return branch
      }
      case 'begin': {
        const session=this.writable(s,c.guard.branch)
        ensure(!c.configuration||session?.configuration===c.configuration,'stale')
        const result=chat.begin(s,c.guard,c.mode,id,owner,at,c.text,reduceTurn,c.retryTurn)
        if(c.completeTrackers){
          const original=s.revisions[c.guard.head]
          const source=ompSource(s,original)
          const contract=historicalOmp(source,this.repo.readPresets?.())
          const configuration=session&&s.sessionConfigurations[session.configuration]
          ensure(c.mode==='continue'&&configuration?.preset?.strategy==='native'&&original?.role==='assistant'&&source?.status==='accepted'&&contract&&
            missingNexusPlan(original.text,contract),'repair-unavailable')
          s.attempts[id]!.completeTrackers=true
        }
        if(c.guidance){
          ensure(c.mode==='regenerate','invalid-request')
          s.attempts[id]!.guidance=c.guidance
        }
        if(c.profile) s.attempts[id]!.profile=c.profile
        if(c.compilation)s.attempts[id]!.compilation=c.compilation
        if(c.modelPlan)s.attempts[id]!.modelPlan=c.modelPlan
        if(session){s.attempts[id]!.configuration=session.configuration;session.lastOpened=at}
        const group=session&&s.sessionConfigurations[session.configuration]!.group
        ensure(!c.speaker||group?.some(member=>member.revision===c.speaker),'stale')
        if(group){
          const {target,base}=s.attempts[id]!
          s.attempts[id]!.speaker=(target?chat.speakerOf(s,s.revisions[target]!):c.speaker)??
            chat.nextMember(s,{...s.branches[c.guard.branch]!,head:base},this.cast(s.sessionConfigurations[session.configuration]!)!)
        }
        if(c.lorePlan)s.attempts[id]!.lorePlan=c.lorePlan
        if(c.manualMemoryPlan)s.attempts[id]!.manualMemoryPlan=c.manualMemoryPlan
        if(c.worldPlan)s.attempts[id]!.worldPlan=c.worldPlan
        return result
      }
      case 'accept': case 'acceptPartial': {
        const attempt=chat.owned(s,c.attempt,owner)
        this.writable(s,attempt.branch)
        const partial=c.op==='acceptPartial',candidate=s.candidates[attempt.id]
        const contract=!partial&&attempt.status==='ready'&&!attempt.completeTrackers&&attempt.compilation?.binding.strategy==='native'&&
          candidate&&this.autoRepair()?historicalOmp(attempt,this.repo.readPresets?.()):undefined
        const repaired=contract&&candidate?rewrapNexusContinuity(candidate.text,contract):undefined
        return chat.accept(s,c.attempt,owner,partial,at,this.presentationReducer(attempt),repaired)
      }
      case 'resume': {
        const source=chat.owned(s,c.attempt,owner)
        const session=this.writable(s,source.branch)
        if(c.guard)chat.active(s,c.guard)
        ensure(!c.configuration||session?.configuration===c.configuration,'stale')
        ensure(source.configuration===session?.configuration||!source.lorePlan&&!s.sessionConfigurations[session?.configuration??'']?.loreConsent,'stale')
        const result=chat.resume(s,c.attempt,owner,id,at)
        if(c.lorePlan)s.attempts[id]!.lorePlan=c.lorePlan
        if(c.manualMemoryPlan)s.attempts[id]!.manualMemoryPlan=c.manualMemoryPlan
        if(c.worldPlan)s.attempts[id]!.worldPlan=c.worldPlan
        if(c.compilation)s.attempts[id]!.compilation=c.compilation
        if(c.modelPlan)s.attempts[id]!.modelPlan=c.modelPlan
        return result
      }
      case 'discard': return chat.discard(s,c.attempt,owner)
      case 'editPartial': return chat.revisePartial(s,c.attempt,owner,c.text)
      case 'select': this.writable(s,c.guard.branch);return chat.select(s,c.guard,c.target)
      case 'import': this.writable(s,c.guard.branch);return chat.importTurns(s,c.guard,'i'+id.slice(2),c.turns,reduceTurn).head
      case 'repair-nexus': {
        this.writable(s,c.guard.branch)
        const branch=chat.active(s,c.guard)
        const original=s.revisions[branch.head]!
        ensure(c.target===original.id&&original.role==='assistant'&&original.attempt,'repair-unavailable')
        const attempt=s.attempts[original.attempt]
        const contract=historicalOmp(attempt,this.repo.readPresets?.())
        const repaired=attempt?.status==='accepted'&&contract?rewrapNexusContinuity(original.text,contract):undefined
        ensure(repaired,'repair-unavailable')
        return chat.repairNexus(s,c.guard,id,repaired,at)
      }
      case 'edit': case 'correct': {
        this.writable(s,c.guard.branch)
        let source=s.revisions[c.target]
        while(source?.kind==='edit'&&source.derived)source=s.revisions[source.derived]
        return this.branched(s,c.guard.branch,(c.op==='edit'?chat.edit:chat.correct)(s,c.guard,c.target,id,c.text,at,this.presentationReducer(ompSource(s,source))),id,at)
      }
      case 'fork': this.writable(s,c.guard.branch);return this.branched(s,c.guard.branch,chat.fork(s,c.guard,c.target,id,'Branch').branch,id,at)
      case 'rollback': this.writable(s,c.guard.branch);return this.branched(s,c.guard.branch,chat.rollback(s,c.guard,c.target,id),id,at)
      case 'say': this.writable(s,c.guard.branch);return chat.say(s,c.guard,id,c.text,at,reduceTurn)
      case 'hide': case 'unhide': this.writable(s,c.guard.branch);return chat.hide(s,c.guard,c.target,c.op==='hide')
      case 'remove': this.writable(s,c.guard.branch);return chat.remove(s,c.guard,c.target,id)
      case 'restore': this.writable(s,c.guard.branch);return chat.restoreRemoved(s,c.guard)
    }
  }
  private branched(s:State,source:string,branch:string,id:string,at:number){
    inheritManualMemory(s,source,branch,'memory-'+id,at)
    return branch
  }
  private presentationReducer(attempt?:import('@tavern/core').Attempt):chat.Reduce {
    const presentation=attempt?.compilation&&historicalOmp(attempt,attempt.compilation.omp?undefined:this.repo.readPresets?.())
    return presentation?(base,id,role,text)=>reduceTurn(base,id,role,text,false):reduceTurn
  }
  finish(owner:string,id:string,text:string,end:chat.End,retain=this.retainPartials) {
    return writeStoryState(this.repo,this.branchOf(id),s=>{
      const attempt=chat.owned(s,id,owner)
      if(!attempt.completeTrackers)return chat.finish(s,id,owner,attempt.mode==='impersonate'?withoutTrackers(text):this.spoken(s,attempt,text),end,retain)
      const source=attempt.target?ompSource(s,s.revisions[attempt.target]):undefined
      const contract=historicalOmp(source,this.repo.readPresets?.())
      const repaired=end==='stop'&&contract?recoverMissingNexus(attempt.prefix,text,contract):undefined
      const status=chat.finish(s,id,owner,text,repaired?'stop':'failed',false,repaired?.text)
      if(status==='ready'&&repaired?.rewrapped)attempt.trackerRecoveryRewrapped=true
      return status
    })
  }
  cancel(owner:string,id:string) {
    return writeStoryState(this.repo,this.branchOf(id),s=>chat.cancel(s,id,owner))
  }
  context(owner:string,id:string) {
    const s = this.attemptStory(id)
    const attempt = chat.owned(s,id,owner)
    const input = chat.inputs(s,attempt)
    const story=s.stories[s.branches[attempt.branch]!.story]!
    const scene=this.scene(s,attempt.configuration?s.sessionConfigurations[attempt.configuration]:undefined,input.history,attempt.speaker)
    const {configuration}=scene
    const source=attempt.resumedFrom?s.attempts[attempt.resumedFrom]:attempt.target?ompSource(s,s.revisions[attempt.target]):undefined
    const prefixContract=input.prefix&&source?historicalOmp(source,this.repo.readPresets?.()):undefined
    const trackerRepair=attempt.completeTrackers&&prefixContract?missingNexusPlan(input.prefix,prefixContract):undefined
    const manualMemory=resolveManualMemory(s,configuration,attempt.branch,input.base,attempt.completeTrackers)
    const scan=attempt.mode==='continue'&&attempt.target?[...input.history,s.revisions[attempt.target]!]:input.history
    const runtime=loreSources(this.repo,s,configuration,story.id,scan,attempt.completeTrackers)
    return {...input,history:scene.history,...(attempt.guidance?{guidance:attempt.guidance}:{}),...(scene.group?{group:scene.group}:{}),...runtime,...(attempt.lorePlan?{lorePlan:attempt.lorePlan}:{}),...(attempt.worldPlan?{worldPlan:attempt.worldPlan}:{}), ...(prefixContract?{prefixContract}:{}),...(trackerRepair?{trackerRepair}:{}),...(attempt.modelPlan?{modelPlan:attempt.modelPlan}:{}),
      ...(manualMemory?{manualMemory}:{}),...(attempt.manualMemoryPlan?{manualMemoryPlan:attempt.manualMemoryPlan}:{}),
      configuration,story:story.id,operation:attempt.mode,compilation:attempt.compilation,preset:this.presetFor(configuration),...this.allowedCardRegex(configuration), character:this.characterForStory(story.id,s,configuration),
      persona:this.personaForStory(configuration?configuration.persona:story.persona), resumed:!!attempt.resumedFrom, guard:guardOf(attempt), coins:s.snapshots[input.base]!.coins,
      ...this.summaries(s,configuration,input.history,attempt.completeTrackers),memories:retrieve(s,input.base,input.actor)}
  }
  evidence(job:string, text:string, audience:string, sources:string[]) {
    return this.repo.write(s=>publishEvidence(s,job,{text,audience,sources}))
  }
  /** Saves a summary of accepted messages unless the branch dropped any of them, or the owner turned summaries off. */
  summarize(branch:string,summary:Parameters<typeof publishSummary>[2],facts?:Omit<Parameters<typeof publishFacts>[2],'sources'>){
    return writeStoryState(this.repo,branch,s=>{
      this.writable(s,branch)
      const status=publishSummary(s,branch,summary,this.clock())
      if(facts&&status==='published')publishFacts(s,branch,{...facts,sources:summary.sources},this.clock())
      return status
    })
  }
  /** Saves the facts of messages that were summarized without them. */
  addFacts(branch:string,facts:Parameters<typeof publishFacts>[2]){
    return writeStoryState(this.repo,branch,s=>{
      this.writable(s,branch)
      return publishFacts(s,branch,facts,this.clock())
    })
  }
  /** Replaces the facts that came with a summary by the reviewed ones, while they still apply. */
  correctFacts(branch:string,replaces:string,facts:Parameters<typeof reviewFacts>[3]){
    return writeStoryState(this.repo,branch,s=>{
      this.writable(s,branch)
      return reviewFacts(s,branch,replaces,facts,this.clock())
    })
  }
  /** Saves the owner's version of a summary in use. */
  reviseSummary(branch:string,change:Omit<Parameters<typeof reviseSummary>[2],'id'>){
    return writeStoryState(this.repo,branch,s=>{
      this.writable(s,branch)
      return reviseSummary(s,branch,{...change,id:crypto.randomUUID()},this.clock())
    })
  }
  /** The facts of this branch and what the owner decided about them, also while memory is off. */
  facts(branch:string):MemoryFactView[]{
    const state=this.story(branch),{sent:history,story}=this.view(branch,state),places=new Map(history.map((row,index)=>[row.id,index+1]))
    return factRows(state,story,history,new Set(omittedIds(history))).map(({fact:{id,kind,title,text,knows,source,among,unsure},seen,owner,pinned,ended,proposal})=>({
      id,seen,kind,title,text,knows,source,message:places.get(source)!,...(among?{from:places.get(among[0]!)!}:{}),unsure:!!unsure,owner,pinned,ended,
      proposal:!proposal?null:proposal==='ended'?proposal:{text:proposal.text,knows:proposal.knows}}))
  }
  /** Saves the owner's decision about a fact. */
  chooseFact(branch:string,choice:Omit<Parameters<typeof chooseFact>[2],'id'>){
    return writeStoryState(this.repo,branch,s=>{
      this.writable(s,branch)
      return chooseFact(s,branch,{...choice,id:crypto.randomUUID()},this.clock())
    })
  }
  /** Saves what the player decided about the state of the story, while the chat is where the screen saw it. */
  decideStory(guard:Guard,choices:readonly Pick<StoryChoice,'about'|'sources'|'choice'>[]){
    writeStoryState(this.repo,guard.branch,s=>{
      this.writable(s,guard.branch)
      const {story,head,epoch}=s.branches[guard.branch]!
      ensure(head===guard.head&&epoch===guard.epoch,'stale')
      for(const choice of choices){
      const id=crypto.randomUUID(),row:StoryChoice={id,version:4,kind:'story-choice',story,...choice,
        // The newest one is always clear, also within one millisecond.
        created:Object.values(s.memories).reduce((latest,other)=>other.version===4&&other.story===story?Math.max(latest,other.created+1):latest,this.clock())}
      ensure(validStoryChoice(s,row),'stale')
      s.memories[id]=row
      }
    })
  }
  /** The summaries that stand for the oldest messages of this history, and the facts beside them. Tracker repairs do without.
   * `tighterMemory` also covers the turn before the newest, for a prompt that has no room for it. */
  summaries(state:State,configuration:SessionConfiguration|undefined,history:readonly Pick<Line,'id'|'role'|'omitted'>[],repair=false){
    if(!configuration?.automaticMemory||repair)return {}
    const {session}=configuration,facts=(rows:readonly RangeSummary[])=>factRows(state,session,history,new Set([...hiddenSources(rows),...omittedIds(history)]))
    const automaticMemory=coveringSummaries(state,session,history),all=coveringSummaries(state,session,history,1)
    const count=(rows:readonly RangeSummary[])=>rows.reduce((sum,row)=>sum+row.sources.length,0)
    return {...(automaticMemory.length?{automaticMemory,facts:facts(automaticMemory)}:{}),
      ...(count(all)>count(automaticMemory)?{tighterMemory:{automaticMemory:all,facts:facts(all)}}:{})}
  }
  allowedCardRegex(configuration?:SessionConfiguration){
    const card=cardRegex(this.repo,configuration)
    return card&&this.cardPermissions.hasCard(card.key)?{cardRegex:card}:{}
  }
  private presetFor(configuration?:SessionConfiguration){
    const binding=configuration?.preset
    const revision=binding?this.repo.readPresets?.().presetRevisions[binding.revision]:undefined
    return binding&&revision?withPresetChanges(revision,binding):undefined
  }
  /** Maps a revision to its character. */
  characterOf(){
    const cards=this.repo.readLibrary?.().characterRevisions
    return (revision:string)=>cards&&Object.hasOwn(cards,revision)?cards[revision]!.character:undefined
  }
  /** The members as stored, once each is a known revision of a different character. */
  groupMembers(members:readonly {revision:string;muted?:true|undefined}[]):GroupMember[]{
    const of=this.characterOf(),characters=members.map(member=>of(member.revision))
    ensure(characters.every(Boolean)&&new Set(characters).size===members.length,'invalid-character-binding')
    return members.map(({revision,muted})=>({revision,...(muted?{muted}:{})}))
  }
  /**
   * The greetings of the others, as messages after the opening. Their text is kept, so a later change of a card or of
   * the persona does not change what was said.
   */
  private greet(s:State,config:SessionConfiguration,id:string,at:number){
    const cards=this.repo.readLibrary?.().characterRevisions
    const user=config.persona?this.repo.readPersonas?.().personaRevisions[config.persona.revision]?.fields.name:undefined
    const turns=(config.group??[]).flatMap(({revision})=>{
      const card=cards?.[revision]?.fields
      if(!card?.firstMessage.trim()||revision===config.characterRevision)return []
      const text=projectIdentity(card.firstMessage,{user:user??'User',char:card.name})
      return text?[{role:'assistant' as const,texts:[text],selected:0,at,speaker:revision}]:[]
    })
    if(turns.length)chat.importTurns(s,guardOf(s.branches[config.session]!),'g'+id.slice(2),turns,reduceTurn)
  }
  /** The group as the choice of the next speaker needs it. The card says how talkative a character is, until the player does. */
  cast(configuration:SessionConfiguration|undefined):chat.Cast|undefined{
    const cards=configuration?.group&&this.repo.readLibrary?.().characterRevisions,characterOf=this.characterOf()
    if(!cards)return
    const {order,talk}=configuration!.replies??{order:'list' as const}
    return {order,characterOf,proseOf,members:configuration!.group!.map(member=>{
      const card=cards[member.revision],nickname=card?.source?.extra.nickname
      const own=talk&&Object.hasOwn(talk,card?.character??'')?talk[card!.character]:undefined
      const given=card?.fields.extensions.talkativeness,share=typeof given==='number'||typeof given==='string'&&given.trim()?Number(given):NaN
      return {...member,names:[card?.fields.name,nickname].filter(name=>typeof name==='string'),
        talk:own??(share>=0&&share<=1?Math.round(share*100):50)}
    })}
  }
  /** Who still owes a reply to the last message of this branch. */
  waiting(state:State,branch:string,configuration:SessionConfiguration|undefined){
    const cast=this.cast(configuration)
    return cast?chat.waitingMembers(state,state.branches[branch]!,cast):[]
  }
  /** Who goes on when the characters of a group talk among themselves. */
  talker(state:State,branch:string,configuration:SessionConfiguration|undefined){
    const cast=this.cast(configuration)
    return cast&&chat.nextTalker(state,state.branches[branch]!,cast,configuration!.characterRevision)
  }
  /** What a member of a group sees: its own card as the character, and a history that names who said what. */
  scene(state:State,configuration:SessionConfiguration|undefined,history:Line[],speaker?:string):
    {configuration:SessionConfiguration|undefined;history:SceneLine[];group?:{opener?:CharacterRevision;nudge:string}}{
    // Without a group, only what somebody else said has a name in front: greetings, or messages of an imported group.
    const others=!configuration?.group&&history.some(line=>line.author||line.speaker&&line.speaker!==configuration?.characterRevision)
    const cards=configuration?.group&&speaker||others?this.repo.readLibrary?.().characterRevisions:undefined
    const named=(line:Line,revision:string|null|undefined):SceneLine=>{
      const name=line.omitted?undefined:line.author??(revision?cards?.[revision]?.fields.name:undefined)
      return name?{...line,text:chat.namedLine(name,line.text,requestMessageUnits),said:{name,text:line.text}}:line
    }
    if(others)return {configuration,history:history.map(line=>line.speaker===configuration?.characterRevision?line:named(line,line.speaker))}
    if(!configuration?.group||!speaker||!cards?.[speaker])return {configuration,history}
    const opener=configuration.characterRevision?cards[configuration.characterRevision]:undefined
    return {configuration:{...configuration,characterRevision:speaker},
      history:history.map(line=>named(line,line.role==='assistant'&&!line.omitted?chat.speakerOf(state,line):null)),
      group:{...(opener?{opener}:{}),nudge:chat.groupNudge(configuration.group.flatMap(member=>cards[member.revision]?.fields.name??[]),cards[speaker]!.fields.name)}}
  }
  /** The same for a prompt that is only previewed, as whoever speaks next. */
  nextScene(v:Pick<ReturnType<Narrative['view']>,'configuration'|'sent'|'guard'|'story'>,state=this.story(v.guard.branch)){
    const cast=this.cast(v.configuration)
    const scene=this.scene(state,v.configuration,v.sent,cast&&chat.nextMember(state,state.branches[v.guard.branch]!,cast))
    return {...scene,character:this.characterForStory(v.story,state,scene.configuration)}
  }
  private spoken(state:State,attempt:Attempt,text:string){
    const configuration=state.sessionConfigurations[attempt.configuration??'']
    const cards=this.repo.readLibrary?.().characterRevisions,speaker=attempt.speaker&&cards?.[attempt.speaker]
    if(!speaker||!configuration?.group||attempt.mode==='impersonate')return text
    const persona=configuration.persona?this.repo.readPersonas?.().personaRevisions[configuration.persona.revision]?.fields.name:'User'
    return chat.speakerReply(text,speaker.fields.name,[...configuration.group.flatMap(member=>cards![member.revision]?.fields.name??[]),...(persona?[persona]:[])],
      // A structured reply has lines such as "Name: state" in its trackers.
      {fresh:!attempt.prefix,cut:!attempt.compilation?.omp})
  }
  characterForStory(story:string,state?:State,configuration?:SessionConfiguration){
    const revision=configuration?configuration.characterRevision:(state??this.repo.read()).stories[story]?.characterRevision
    return cardInChat(revision?this.repo.readLibrary?.().characterRevisions[revision]:undefined,configuration)
  }
  private personaForStory(binding:PersonaBinding|null|undefined){
    if(binding===undefined||binding===null)return binding
    const revision=this.repo.readPersonas?.().personaRevisions[binding.revision]
    ensure(revision,'invalid-persona-binding')
    return {revision,source:binding.source}
  }
  /** `s` is the story of this branch, for a request that needs more of it than the view. */
  view(branch:string,s=this.story(branch)) {
    const b = s.branches[branch]
    ensure(b && Object.hasOwn(s.branches,branch),'unknown-branch')
    const current = s.revisions[b.head]!
    const history = branchPath(s,b).slice(1)
    const alternatives = Object.values(s.revisions).filter(r=>r.role==='assistant' &&
      r.story === b.story && r.slot === current.slot && r.parent === current.parent)
    const session=s.sessions[b.story]
    const configuration=session?s.sessionConfigurations[session.configuration]:undefined
    return {configuration,story:b.story,preset:this.presetFor(configuration),...this.allowedCardRegex(configuration),character:this.characterForStory(b.story,s,configuration),
      persona:this.personaForStory(configuration?configuration.persona:s.stories[b.story]!.persona),guard:guardOf(b),coins:s.snapshots[b.head]!.coins,history,alternatives,omitted:b.omitted??{},
      /** The same messages as requests see them. */
      sent:withoutOmitted(history,b.omitted)}
  }
}
