import {ensure,matches,omittedIds,type Guard,type Repository,type State} from '@tavern/core'
import {worldShadowRequest,type ActiveWorldView,type KnowledgeView,type WorldShadowReport} from '@tavern/contracts'
import {factTimeline,projectKnowledge} from '@tavern/memory-engine'
import {activeSlots,compareWorlds,nameKey,projectStates,projectWorld,readWorld,recentTransitions,saidBefore,similarNames,type ActiveWorld,type WorldMessage,type WorldState} from '@tavern/world-engine'
import {contractReader} from './omp-history.ts'
import {inSlices,knownPeople,pause,type WorldEngine} from './world-engine.ts'
import type {Narrative} from './index.ts'

/** Messages back from the newest. What was last said before them is out of a request that has only those. */
const quietSpans=[10,20,40] as const,listLimit=100

/**
 * What the trackers of a chat say about its world, and its memory about who knows what, for the Inspector alone. Nothing is stored, sent or put in a prompt,
 * and generation never calls this: it runs only when the owner asks to see it. The world engine works without it.
 */
export class WorldShadow{
  constructor(private app:Narrative,private repo:Repository,private engine:WorldEngine,private enabled:()=>boolean){}
  private async world(state:State,branch:string,at:number|undefined){
    const view=this.app.view(branch,state),known=knownPeople(this.repo,state,view),contractOf=contractReader(state,view,this.repo.readPresets?.())
    const length=view.history.length,end=Math.min(at??length,length),hidden=new Set(omittedIds(view.sent))
    const replies={read:0,partial:0,unreadable:0,none:0,omitted:0},messages:WorldMessage[]=[]
    await pause()
    await inSlices(view.history.slice(0,end),(message,index)=>{
      if(hidden.has(message.id)){if(message.role==='assistant')replies.omitted++;return}
      if(message.role!=='assistant')return
      const claims=readWorld(message.text,contractOf(message).omp)
      replies[claims.status]++
      messages.push({id:message.id,place:index+1,...(message.kind==='edit'?{edited:true as const}:{}),claims})
    })
    return {guard:view.guard,story:view.story,length,at:end,replies,world:projectWorld(messages,known),messages,hidden,view}
  }
  private knowledge(state:State,{view,hidden,at,messages,world}:{view:ReturnType<Narrative['view']>;hidden:ReadonlySet<string>;at:number;messages:readonly WorldMessage[];world:WorldState}):KnowledgeView{
    const spelling=new Map(world.people.flatMap(person=>person.names.map(name=>[nameKey(name),person.name])))
    const {facts,people}=projectKnowledge(state,view.story,view.history,{hidden,end:at,nameOf:name=>spelling.get(nameKey(name))??name,
      scenes:messages.map(({place,claims})=>({place,present:claims.scenes.flatMap(scene=>scene.present??[]).map(row=>row.name)}))})
    // One spelling, but perhaps two people, or two spellings of one. The owner decides; nothing is joined.
    const names=[...new Set([...people,...world.people].map(person=>person.name))]
    return {memory:view.configuration?.automaticMemory===true,facts,
      people:people.map(person=>({...person,
        // "Luna at the counter" is probably the Luna who knows it. That is no reason to point at somebody.
        maybe:person.maybe.filter(item=>!people.some(other=>other.knows.some(row=>row.fact===item.fact)&&similarNames(other.name,person.name))),
        similar:names.filter(name=>name!==person.name&&similarNames(name,person.name))}))}
  }
  /** Who knows what in a branch now, for the other views of the Inspector. */
  async knownIn(branch:string){
    const state=this.app.story(branch),own=await this.world(state,branch,undefined)
    return {state,view:own.view,hidden:own.hidden,people:own.world.people.map(person=>person.name),knowledge:this.knowledge(state,own)}
  }
  /** What the engine holds to be so, what waits, and what nobody repeated for a while. */
  private active(world:ActiveWorld,end:number):ActiveWorldView{
    const slots=activeSlots(world),line=({name,attribute,value,told}:typeof slots[number])=>({name,attribute,value:value!,place:told!})
    const last=(count:number)=>saidBefore(world,end-count+1).filter(row=>row.kind!=='scene')
    return {counts:world.counts,held:slots.filter(row=>row.kind!=='scene'&&row.value!==undefined).length,
      waiting:slots.flatMap(({name,attribute,value,waits})=>waits?[{name,attribute,...(value===undefined?{}:{value}),maybe:waits.value,place:waits.place,why:waits.why}]:[]).slice(0,listLimit),
      recent:recentTransitions(world).filter(row=>row.kind!=='scene'&&row.result==='applied'&&row.from!==undefined).slice(-20).reverse()
        .map(({name,attribute,from,to,place})=>({name,attribute,from:from!,to,place})),
      quiet:quietSpans.map(messages=>({messages,values:last(messages).length})),unsaid:last(quietSpans[0]).slice(0,listLimit).map(line)}
  }
  /** Whether a branch is still where it was read. Asks for one row where the database can. */
  live(guard:Guard){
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
    const active=this.active(await this.engine.read(state,own.view,own.at),own.at)
    // The chat may have moved on while this was read.
    if(!this.live(own.guard)||other&&!this.live(other.guard))return {status:'stale'}
    const {guard,length,replies,world}=own
    await pause()
    const shared=new Set(world.people.filter(person=>person.shared).flatMap(person=>person.names.map(nameKey)))
    const stated={...projectStates(own.messages,name=>shared.has(nameKey(name))),damaged:own.messages.reduce((sum,row)=>sum+row.claims.damagedStates,0)}
    const knowledge=this.knowledge(state,own),timeline=factTimeline(state,own.story,own.view.history,{hidden:own.hidden,end:own.at})
    return {status:'ready',guard,length,at:own.at,replies,world,active,stated,knowledge,timeline,elapsedMs:performance.now()-started,
      branches:Object.values(state.branches).filter(row=>row.story===own.story).map(row=>({id:row.branch,name:row.label??row.name})),
      ...(other?{against:{branch:other.guard.branch,at:other.at,length:other.length},changes:compareWorlds(other.world,world)}:{})}
  }
}
