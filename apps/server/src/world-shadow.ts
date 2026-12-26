import {ensure,matches,omittedIds,type CharacterRevision,type Guard,type Repository,type State} from '@tavern/core'
import {worldShadowRequest,type WorldShadowReport} from '@tavern/contracts'
import {sourceAttempt,speakerOf} from '@tavern/chat-engine'
import {compareWorlds,projectWorld,readWorld,type KnownPerson,type WorldMessage} from '@tavern/world-engine'
import {contractReader} from './omp-history.ts'
import type {Narrative} from './index.ts'

/** Work goes on in slices of this many milliseconds, so that a reply being written does not wait for a long chat. */
const slice=8
const pause=()=>new Promise<void>(resolve=>setTimeout(resolve,0))

/**
 * What the trackers of a chat say about its world, for the Inspector alone. Nothing is stored, sent or put in a prompt,
 * and generation never calls this: it runs only when the owner asks to see it.
 */
export class WorldShadow{
  constructor(private app:Narrative,private repo:Repository,private enabled:()=>boolean){}
  /** Everybody the app knows in this chat: its cards and personas now, and those of earlier messages. */
  private known(state:State,view:ReturnType<Narrative['view']>):KnownPerson[]{
    const cards=this.repo.readLibrary?.().characterRevisions,personas=this.repo.readPersonas?.().personaRevisions
    const found=new Map<string,KnownPerson>()
    const add=(person:KnownPerson)=>found.set(person.kind+person.ref+'\n'+person.name,person)
    const card=(revision:CharacterRevision|undefined)=>{
      if(revision?.fields.kind==='character')add({ref:revision.character,kind:'character',name:revision.fields.name})
    }
    const persona=(id:string|undefined)=>{
      const revision=id===undefined?undefined:personas?.[id]
      if(revision)add({ref:revision.persona,kind:'persona',name:revision.fields.name})
    }
    card(view.character)
    for(const member of view.configuration?.group??[])card(cards?.[member.revision])
    persona(view.persona?.revision.id)
    for(const message of view.history){
      if(message.role==='assistant')card(cards?.[speakerOf(state,message)??''])
      else if(message.role==='user')persona(state.sessionConfigurations[sourceAttempt(state,message)?.configuration??'']?.persona?.revision)
    }
    return [...found.values()]
  }
  private async world(state:State,branch:string,at:number|undefined){
    const view=this.app.view(branch,state),known=this.known(state,view),contractOf=contractReader(state,view,this.repo.readPresets?.())
    const length=view.history.length,end=Math.min(at??length,length),hidden=new Set(omittedIds(view.sent))
    const replies={read:0,partial:0,unreadable:0,none:0,omitted:0},messages:WorldMessage[]=[]
    await pause()
    let started=performance.now()
    for(const [index,message] of view.history.slice(0,end).entries()){
      if(hidden.has(message.id)){if(message.role==='assistant')replies.omitted++;continue}
      if(message.role!=='assistant')continue
      const claims=readWorld(message.text,contractOf(message).omp)
      replies[claims.status]++
      messages.push({id:message.id,place:index+1,...(message.kind==='edit'?{edited:true as const}:{}),claims})
      if(performance.now()-started>slice){await pause();started=performance.now()}
    }
    return {guard:view.guard,story:view.story,length,at:end,replies,world:projectWorld(messages,known)}
  }
  /** Whether a branch is still where it was read. Asks for one row where the database can. */
  private live(guard:Guard){
    const now=this.repo.readMemoryHead?this.repo.readMemoryHead(guard.branch)?.guard:this.repo.read().branches[guard.branch]
    return !!now&&matches(now,guard)
  }
  async inspect(input:unknown):Promise<WorldShadowReport>{
    const {branch,at,against}=worldShadowRequest.parse(input),started=performance.now()
    if(!this.enabled())return {status:'disabled'}
    // One reading for everything, of this story alone. A branch of another story is unknown in it.
    const state=this.app.story(branch),own=await this.world(state,branch,at)
    const other=against&&await this.world(state,against.branch,against.at)
    ensure(!other||other.story===own.story,'unknown-branch')
    // The chat may have moved on while this was read.
    if(!this.live(own.guard)||other&&!this.live(other.guard))return {status:'stale'}
    const {guard,length,replies,world}=own
    return {status:'ready',guard,length,at:own.at,replies,world,elapsedMs:performance.now()-started,
      branches:Object.values(state.branches).filter(row=>row.story===own.story).map(row=>({id:row.branch,name:row.label??row.name})),
      ...(other?{against:{branch:other.guard.branch,at:other.at,length:other.length},changes:compareWorlds(other.world,world)}:{})}
  }
}
