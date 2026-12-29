import {omittedIds,type CharacterRevision,type Repository,type Revision,type State} from '@tavern/core'
import {sourceAttempt,speakerOf} from '@tavern/chat-engine'
import {activeRules,copyWorld,nameKey,newWorld,proseOf,readWorld,stepWorld,undoWorld,type ActiveNames,type ActiveWorld,type KnownPerson} from '@tavern/world-engine'
import {contractReader} from './omp-history.ts'
import type {Narrative} from './index.ts'

type ChatView=ReturnType<Narrative['view']>
/** Work goes on in slices of this many milliseconds, so that a reply being written does not wait for a long chat. */
const slice=8
export const pause=()=>new Promise<void>(resolve=>{
  // A browser makes each of many short timers wait 4 ms, and Windows up to 16. A message lets everything else run and comes at once.
  const {port1,port2}=new MessageChannel()
  port1.onmessage=()=>{port1.close();resolve()}
  port2.postMessage(null)
})
/** Runs `each` over the rows without holding up anything else for long. */
export async function inSlices<T>(rows:readonly T[],each:(row:T,index:number)=>void){
  let started=performance.now()
  for(const [index,row] of rows.entries()){
    each(row,index)
    if(performance.now()-started>slice){await pause();started=performance.now()}
  }
}

/** Everybody the app knows in this chat: its cards and personas now, and those of earlier messages. */
export function knownPeople(repo:Repository,state:State,view:ChatView):KnownPerson[]{
  const cards=repo.readLibrary?.().characterRevisions,personas=repo.readPersonas?.().personaRevisions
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
function namesOf(known:readonly KnownPerson[]):ActiveNames{
  const refs=new Map<string,Set<string>>()
  for(const {ref,name} of known)refs.set(nameKey(name),(refs.get(nameKey(name))??new Set()).add(ref))
  return {shared:new Set([...refs].filter(([,own])=>own.size>1).map(([name])=>name)),
    players:new Set(known.filter(person=>person.kind==='persona').map(person=>nameKey(person.name)))}
}
const unfinished=new Set(['length','interrupted','failed'])
/** Accepted before its end. Text the owner edited is whole, whatever became of the reply. */
const cutShort=(state:State,message:Revision)=>!!message.attempt&&unfinished.has(state.attempts[message.attempt]?.reason??'')

/** `basis`: everything besides the messages that the state depends on. `path`: the replies it has read. */
type Kept={story:string;basis:string;path:string[];world:ActiveWorld}
const keptChats=4

/**
 * Keeps the world of the open chats up to date from their accepted replies. It reads what the app has just read anyway, writes
 * nothing, sends nothing and asks nobody. The state is a function of the path, so a swipe, an edit or a branch only means other
 * replies. What is kept here can be thrown away at any time.
 */
export class WorldEngine{
  private kept=new Map<string,Kept>()
  private waiting=new Map<string,{state:State;view:ChatView}>()
  private queue:Promise<unknown>=Promise.resolve()
  private closed=false
  /** What was read and what failed, for the Inspector and the tests. */
  readonly work={replies:0,fromZero:0,failed:0}
  constructor(private repo:Repository,private enabled:()=>boolean){}
  /** The chat was just read. Returns at once; only the newest reading of a branch is worked on. */
  follow(state:State,view:ChatView){
    if(this.closed)return
    if(!this.enabled()){this.clear();return}
    const branch=view.guard.branch,queued=this.waiting.has(branch)
    this.waiting.set(branch,{state,view})
    if(!queued)this.enqueue(async()=>{
      const next=this.waiting.get(branch)
      this.waiting.delete(branch)
      if(next&&this.enabled())await this.advance(next.state,next.view)
    }).catch(()=>{
      // A chat goes on without its world. The next reading starts over.
      this.work.failed++;this.kept.delete(branch)
    })
  }
  /** The world of a path up to a message, or to its end. A copy, which later replies do not change. */
  read(state:State,view:ChatView,end=view.history.length):Promise<ActiveWorld>{
    return this.enqueue(async()=>copyWorld(end>=view.history.length?await this.advance(state,view):(await this.replay(state,view,end)).world))
  }
  /** When everything handed over so far has been read. */
  async settled(){await this.queue}
  clear(){this.kept.clear();this.waiting.clear()}
  close(){this.closed=true;this.clear()}
  private enqueue<T>(job:()=>Promise<T>):Promise<T>{
    const run=this.queue.then(pause).then(job)
    this.queue=run.catch(()=>undefined)
    return run
  }
  private async advance(state:State,view:ChatView){
    const {branch}=view.guard,own=await this.replay(state,view,view.history.length)
    // The newest last, so that the first one is the longest unused.
    this.kept.delete(branch)
    if(!this.closed&&this.enabled())this.kept.set(branch,own)
    while(this.kept.size>keptChats)this.kept.delete(this.kept.keys().next().value!)
    return own.world
  }
  private async replay(state:State,view:ChatView,end:number):Promise<Kept>{
    const {story,guard:{branch}}=view,names=namesOf(knownPeople(this.repo,state,view)),presets=this.repo.readPresets?.()
    // The preset of the chat says how edited and imported replies are read.
    const basis=JSON.stringify([activeRules,[...names.shared].sort(),[...names.players].sort(),view.configuration?.preset??null])
    const hidden=new Set(omittedIds(view.sent)),replies=view.history.slice(0,end).flatMap((message,index)=>
      message.role==='assistant'&&!hidden.has(message.id)?[{message,place:index+1}]:[])
    const start=this.closest({story,basis,branch},replies.map(row=>row.message.id))
    if(!start)this.work.fromZero++
    const world=start?.world??newWorld(),from=start?.common??0,contractOf=contractReader(state,view,presets)
    await inSlices(replies.slice(from),({message,place})=>{
      this.work.replies++
      stepWorld(world,{id:message.id,place,claims:readWorld(message.text,contractOf(message).omp),prose:proseOf(message.text),
        ...(message.kind==='edit'?{edited:true as const}:{}),...(cutShort(state,message)?{cut:true as const}:{})},names)
    })
    return {story,basis,path:replies.map(row=>row.message.id),world}
  }
  /** The kept state that shares most with this path, taken back to where they part. Always a copy: a failure halfway leaves the kept one whole. */
  private closest({story,basis,branch}:{story:string;basis:string;branch:string},path:readonly string[]){
    let best:{kept:Kept;common:number}|undefined
    for(const [id,kept] of this.kept){
      if(kept.story!==story||kept.basis!==basis)continue
      let common=0
      while(common<path.length&&kept.path[common]===path[common])common++
      if(kept.path.length-common>kept.world.steps.length||!common)continue
      if(!best||common>best.common||common===best.common&&id===branch)best={kept,common}
    }
    if(!best)return
    const world=copyWorld(best.kept.world)
    for(let left=best.kept.path.length-best.common;left>0;left--)undoWorld(world)
    return {world,common:best.common}
  }
}
