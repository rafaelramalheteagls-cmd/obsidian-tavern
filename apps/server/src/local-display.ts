import {randomUUID} from './web.ts'
import {experimentalDisplay,type ExperimentalDecision,type ExperimentalResult} from '@tavern/contracts'
import {asEdited,ensure,matches,pathTo,storyState,type Guard,type State,type Revision,type Repository} from '@tavern/core'
import {RegexConsent} from './regex-consent.ts'
import {cardRegex,withCardRegex} from './card-regex.ts'
import {DisplayPermissions} from './display-permissions.ts'
import {savedProjection,scriptsOf} from './regex-studio.ts'
import {runDisplay} from './regex-service.ts'
import type {RegexSandbox} from './platform.ts'

type Scope=NonNullable<ExperimentalDecision['scope']>
type Decision={scope:Scope;latest:boolean;version:string;granted:boolean;lasting:boolean;preset:boolean;card:string|undefined;cardAllowed:boolean;guard:Guard;controller:AbortController}
function same(a:Scope,b:Scope){
  return a.campaign===b.campaign&&a.branch===b.branch&&a.session===b.session&&a.configuration===b.configuration&&
    a.preset===b.preset&&a.revision===b.revision&&a.profile===b.profile
}

/** Only a chat import writes a reply that no generation produced. */
export function importedReply(source:Revision){
  return source.role==='assistant'&&source.attempt===null&&(source.kind==='normal'||source.kind==='alternative')
}
/** Finished messages of the chat, as in SillyTavern: sent, received, edited by the owner or imported. */
export function displayEligible(state:State,source:Revision):boolean{
  if(source.role==='user')return source.kind==='send'||source.kind==='edit'
  if(source.role==='assistant'&&(source.kind==='edit'||importedReply(source)))return true
  // A local tracker repair only moves wrappers of the reply it came from.
  if(source.kind==='repair-nexus'){
    const origin=source.derived&&state.revisions[source.derived]
    return !!origin&&origin.kind!=='repair-nexus'&&displayEligible(state,origin)
  }
  const attempt=source.attempt&&state.attempts[source.attempt]
  return source.role==='assistant'&&
    !!attempt&&attempt.status==='accepted'&&attempt.reason==='stop'&&state.candidates[attempt.id]?.revision===source.id
}

// Pairing-local authority, except for presets the owner always allows. Only the pin resolver is shared with
// dormant consent.
export class LocalDisplay {
  private readonly decisions=new Map<string,Decision>()
  private readonly running=new Set<()=>void>()
  constructor(private readonly repo:Repository,private readonly pins:RegexConsent,private readonly sandbox:RegexSandbox,
    private readonly permissions=new DisplayPermissions()){}

  invalidateSession(session:string){
    for(const [branch,decision] of this.decisions)if(decision.scope.session===session){
      decision.controller.abort()
      this.decisions.delete(branch)
    }
  }
  close(){
    for(const decision of this.decisions.values())decision.controller.abort()
    this.decisions.clear()
  }
  check(){
    for(const check of this.running)check()
  }
  private resolve(branch:string){
    const prior=this.decisions.get(branch)
    const state=storyState(this.repo,branch)
    const pin=this.pins.resolve(branch,state,true)
    // A decision for one chat ends when its preset is edited; a lasting one covers every revision.
    const latest=!!this.pins.resolve(branch,state)
    const session=pin&&state.sessions[pin.session]
    if(!pin||!session||state.campaigns[session.campaign]?.archived!==false){
      prior?.controller.abort()
      this.decisions.delete(branch)
      return
    }
    const {guard,...rest}=pin
    const scope:Scope={...rest,branch,campaign:session.campaign,profile:'regex-display-auto-v3'}
    // Another chat or window may have changed the permission of the preset.
    const lasting=this.permissions.has(scope.preset)
    const card=cardRegex(this.repo,state.sessionConfigurations[scope.configuration])?.key
    const cardAllowed=!!card&&this.permissions.hasCard(card)
    if(prior&&prior.latest===latest&&prior.lasting===lasting&&prior.card===card&&prior.cardAllowed===cardAllowed&&same(scope,prior.scope)){
      if(matches(guard,prior.guard))return prior
      // Each append moves the epoch exactly once. Reject rollback, replacement
      // and even a round trip to the same selected alternative.
      const path=pathTo(state,guard.head)
      const index=path.findIndex(r=>r.id===prior.guard.head)
      const added=path.slice(index+1)
      if(index>=0&&added.length>0&&guard.epoch-prior.guard.epoch===added.length&&
        added.every(r=>r.story===scope.session&&(r.kind==='send'||r.kind==='normal'))){
        prior.guard=guard
        return prior
      }
    }
    prior?.controller.abort()
    const next={scope,latest,guard,granted:lasting||cardAllowed,lasting,preset:lasting,card,cardAllowed,version:randomUUID(),controller:new AbortController()}
    this.decisions.set(branch,next)
    return next
  }

  async request(input:unknown,signal:AbortSignal,paired:()=>boolean):Promise<ExperimentalDecision|ExperimentalResult>{
    const command=experimentalDisplay.parse(input)
    ensure(paired()&&!signal.aborted,'unauthorized')
    const branch=command.action==='inspect'?command.branch:command.scope.branch
    const decision=this.resolve(branch)
    if(command.action==='inspect'&&command.guard)
      ensure(decision&&matches(decision.guard,command.guard),'stale')
    if(command.action!=='inspect'){
      ensure(decision&&same(decision.scope,command.scope)&&decision.version===command.expected,'stale')
      if(command.action==='display'){
        const {guard,message}=command
        ensure(decision.granted&&matches(guard,decision.guard),'stale')
        const state=storyState(this.repo,branch)
        const path=pathTo(state,guard.head)
        const index=path.findIndex(r=>r.id===message)
        const source=path[index]&&asEdited(state,path[index],state.branches[branch]?.edited)
        const library=this.repo.readPresets?.()
        const item=library?.presetRevisions[decision.scope.revision]
        ensure(item&&source&&index>0&&state.snapshots[message]?.revision===message&&
          path[0]?.id===state.stories[decision.scope.session]?.root&&
          path.every(r=>r.story===decision.scope.session),'stale')
        ensure(displayEligible(state,source),'invalid-request')
        const card=decision.cardAllowed?cardRegex(this.repo,state.sessionConfigurations[decision.scope.configuration]):undefined
        const own=decision.preset?scriptsOf(item).length:0
        const {definitions,diagnostics}=savedProjection(withCardRegex(item,card,decision.preset))
        ensure(!diagnostics.some(d=>d.code==='filtered-source'||d.code==='invalid-container')&&
          definitions.length&&definitions.filter(rule=>rule.index<own).length===own,'invalid-request')
        const local=new AbortController()
        const abort=AbortSignal.any([signal,local.signal,decision.controller.signal])
        // Revisions, their parent links and configuration records are immutable.
        // Matching the exact head and epoch binds the selected path and depth.
        const current=()=>!abort.aborted&&paired()&&this.resolve(branch)===decision&&
          decision.version===command.expected&&decision.granted&&matches(guard,decision.guard)
        const check=()=>{
          try{if(current())return}catch{/* fail closed */}
          local.abort()
        }
        this.running.add(check)
        try{
          ensure(current(),'stale')
          const result=await runDisplay({profile:'synthetic-display-v2',definitions,input:source.text,
            placement:source.role==='user'?1:2,depth:path.slice(index+1).filter(row=>state.branches[branch]?.omitted?.[row.id]!=='removed').length,operation:'display',signal:abort,current},this.sandbox)
          ensure(current(),'stale')
          return result.status==='ok'&&result.text!==source.text?{status:'ok',text:result.text}:{status:'original'}
        }finally{this.running.delete(check)}
      }
      if(command.action==='grant')ensure(matches(command.guard,decision.guard),'stale')
      const grant=command.action==='grant'?command:undefined
      const lasting=!!grant&&(grant.lasting===true||decision.lasting)
      const cardAllowed=!!grant&&(grant.card===true||decision.cardAllowed)
      ensure(!cardAllowed||decision.card,'invalid-request')
      if(cardAllowed!==decision.cardAllowed)this.permissions.setCard(decision.card!,cardAllowed)
      if(lasting!==decision.lasting){
        const {presets}=this.repo.readPresets!()
        this.permissions.set(decision.scope.preset,lasting,id=>Object.hasOwn(presets,id))
      }
      decision.controller.abort()
      decision.controller=new AbortController()
      decision.version=randomUUID()
      decision.preset=!!grant&&(lasting||decision.preset||!grant.card)
      decision.granted=decision.preset||cardAllowed
      decision.lasting=lasting
      decision.cardAllowed=cardAllowed
    }
    if(!decision)return {scope:null,version:null,granted:false}
    const {scope,version,granted,lasting,preset,card,cardAllowed}=decision
    const revision=this.repo.readPresets?.().presetRevisions[scope.revision]
    return {scope:{...scope},version,granted,...(lasting||cardAllowed?{lasting:true}:{}),
      sources:[...(revision&&scriptsOf(revision).length?['preset' as const]:[]),...(card?['card' as const]:[])],
      allowed:[...(preset?['preset' as const]:[]),...(cardAllowed?['card' as const]:[])]}
  }
}
