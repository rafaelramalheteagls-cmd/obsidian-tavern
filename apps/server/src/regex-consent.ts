import {randomUUID} from 'node:crypto'
import {regexDisplayConsent,type RegexDisplayScope} from '@tavern/contracts'
import {bindingMatches,ensure,guardOf,matches,type Repository} from '@tavern/core'

type Decision={scope:RegexDisplayScope;version:string;granted:boolean}

function same(a:RegexDisplayScope,b:RegexDisplayScope){
  return matches(a.guard,b.guard)&&a.session===b.session&&a.configuration===b.configuration&&
    a.preset===b.preset&&a.revision===b.revision&&a.profile===b.profile
}

/** One instance per pairing. No execution authority or persistent state. */
export class RegexConsent {
  private readonly decisions=new Map<string,Decision>()
  constructor(private readonly repo:Repository){}

  private resolve(id:string):RegexDisplayScope|null{
    const state=this.repo.read()
    const branch=Object.hasOwn(state.branches,id)&&state.branches[id]
    ensure(branch&&branch.branch===id,'unknown-branch')
    const session=state.sessions[branch.story]
    if(!session||session.id!==branch.story)return null
    const config=state.sessionConfigurations[session.configuration]
    const pin=config?.preset
    if(!pin||config.id!==session.configuration||config.session!==session.id)return null
    const library=this.repo.readPresets?.()
    const head=library?.presets[pin.preset]
    if(!head||head.id!==pin.preset||head.archived||head.revision!==pin.revision||
      !bindingMatches(pin,library?.presetRevisions[pin.revision]))return null
    return {session:session.id,configuration:config.id,guard:guardOf(branch),
      preset:pin.preset,revision:pin.revision,profile:'regex-display-v1'}
  }

  // Keep resolution, compare and replacement synchronous on the sole writer.
  // Retain an off version after revocation to reject delayed grants.
  request(input:unknown){
    const command=regexDisplayConsent.parse(input)
    const branch=command.action==='inspect'?command.branch:command.scope.guard.branch
    const scope=this.resolve(branch)
    const previous=this.decisions.get(branch)
    if(command.action==='inspect'){
      if(!scope){
        this.decisions.delete(branch)
        return {dormant:true,scope:null,version:null,granted:false}
      }
      if(previous&&same(scope,previous.scope))return {dormant:true,...previous,scope}
    }else{
      ensure(scope&&previous&&previous.version===command.expected&&
        same(scope,previous.scope)&&same(scope,command.scope),'stale')
    }
    const decision={scope,version:randomUUID(),granted:command.action==='grant'}
    this.decisions.set(branch,decision)
    return {dormant:true,...decision,scope:structuredClone(scope)}
  }
}
