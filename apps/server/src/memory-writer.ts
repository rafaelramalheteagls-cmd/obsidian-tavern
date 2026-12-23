import {ensure,fallback,summaryTextLimit,type RangeSummary,type Revision,type TokenEstimator} from '@tavern/core'
import type {AutomaticMemoryStatus,MemorySummaryView} from '@tavern/contracts'
import {coveringSummaries,lineCost,parseSummary,summaryRanges,summaryRequest,type StoryLine} from '@tavern/memory-engine'
import {auxiliaryConnection,auxiliaryText,type Auxiliary} from './auxiliary.ts'
import {historicalSpeakers} from './chronicles.ts'
import type {Narrative} from './index.ts'
import type {PromptPlan} from './planner.ts'
import {randomUUID} from './web.ts'

/**
 * Summaries start when the messages and the last reply fill this share of the space that messages have, before any is
 * cut. A share of the whole prompt would be exceeded at every reply once a preset takes most of the context.
 */
const nearlyFull=.8
/** They then make room for this share of the messages that fit, so that the next batch is far away and prompt caches last. */
const keptShare=.5
const requestTokens=8000
const minimumOutput=512
const replyLimit=64*1024

type Connected=ReturnType<typeof auxiliaryConnection>
/** The most one request may take, with its reply. */
const requestSpace=({space,profile}:Connected)=>Math.min(space,(profile.inputCeiling??Infinity)+minimumOutput)

/** How many tokens of messages the prompt has room for, once the context is filling up. */
type Pressure={owner:string;room:number;failed?:true
  /** Where this batch ends once it has begun. Messages that arrive meanwhile wait for the next batch. */
  end?:number}

/** What the last prompt of a chat says about its space; undefined while there is plenty. */
export function historyRoom(plan:PromptPlan,reply:string,counter:TokenEstimator=fallback):number|undefined{
  const ledger='ledger' in plan?plan.ledger:undefined
  const turns=plan.trace.filter(row=>row.id.startsWith('turn/'))
  const limit=ledger?ledger.inputLimit:'budgetAssessment' in plan?
    Math.min(plan.budgetAssessment.contextInputLimit,plan.budgetAssessment.configuredInputCeiling??Infinity):
    plan.budget.contextLimit-plan.budget.output-plan.budget.margin
  const cut=ledger?ledger.removed.some(row=>row.category==='history'):turns.some(row=>row.reason==='budget')
  const history=ledger?ledger.costs.history:turns.reduce((sum,row)=>sum+(row.position===null?0:row.cost),0)
  const room=Math.max(0,limit-(plan.budget.input-history))
  return cut||history+counter.output(reply)>=room*nearlyFull?room:undefined
}

/**
 * Writes summaries of old messages in the background, one request at a time, for chats whose owner turned them on.
 * Nothing here can hold up a reply: a failure waits for the next reply or a retry, and the chat goes on as without memory.
 */
export class MemoryWriter{
  private pressures=new Map<string,Pressure>()
  private running:{branch:string;controller:AbortController;local:boolean}|undefined
  constructor(private app:Narrative,private auxiliary:Auxiliary,private replying:()=>boolean,
    private record:(event:Record<string,unknown>)=>void){}

  /** Reads the prompt of a reply that was just accepted. */
  observe(owner:string,branch:string,plan:PromptPlan,reply:string,counter?:TokenEstimator){
    // That prompt was built without the summary being written now, so it says nothing about the space afterwards.
    if(this.running?.branch===branch&&this.pressures.get(branch)?.end!==undefined)return
    const room=historyRoom(plan,reply,counter)
    if(room===undefined)this.pressures.delete(branch)
    else this.pressures.set(branch,{owner,room})
  }
  /** Starts the next summary that is due, if any. */
  start(){
    if(this.running)return
    for(const [branch,pressure] of this.pressures){
      if(pressure.failed)continue
      let work:ReturnType<MemoryWriter['due']>
      try{work=this.due(branch,pressure)}catch{continue}
      if(!work.enabled)continue
      if(!work.next||work.next.from>=(pressure.end??Infinity)){
        this.pressures.delete(branch)
        continue
      }
      pressure.end??=work.ranges.at(-1)!.to
      // A local server answers one request at a time, so the reply goes first.
      const local=!work.connection.profile.base.startsWith('https:')
      if(local&&this.replying())return
      const controller=new AbortController(),run=this.running={branch,controller,local}
      void this.write(branch,pressure.owner,work,controller.signal).then(()=>'saved',error=>{
        if(controller.signal.aborted)return 'cancelled'
        const current=this.pressures.get(branch)
        if(current)current.failed=true
        return error instanceof Error&&/^[a-z-]{1,40}$/.test(error.message)?error.message:'failed'
      }).then(status=>{
        this.record({operation:'summary',event:'terminal',status})
        if(this.running===run)this.running=undefined
        if(!controller.signal.aborted)this.start()
      })
      return
    }
  }
  /** The owner sent a message: on a local server the summary gives way and starts over after the reply. */
  giveWay(){if(this.running?.local)this.cancel()}
  retry(branch:string){
    const pressure=this.pressures.get(branch)
    if(pressure)delete pressure.failed
    this.start()
  }
  /** Stops the current summary, for example because memory was turned off. */
  cancel(branch?:string){
    if(!this.running||branch!==undefined&&this.running.branch!==branch)return
    this.running.controller.abort()
    this.running=undefined
  }
  /** Stops and forgets what is due: the connection, the library or the owner's access changed. */
  close(){this.cancel();this.pressures.clear()}

  status(branch:string,owner:string):AutomaticMemoryStatus{
    const {configuration,history,story}=this.app.view(branch),enabled=configuration?.automaticMemory??null
    const summaries=enabled?coveringSummaries(this.app.repo.read(),story,history):[]
    const pressure=this.pressures.get(branch)
    let available=false,offer:AutomaticMemoryStatus['offer']=null
    try{
      this.permitted(owner)
      available=true
      const ranges=enabled===null&&pressure?this.due(branch,pressure).ranges:[]
      if(ranges.length)offer={messages:ranges.at(-1)!.to-ranges[0]!.from,requests:ranges.length}
    }catch{/* No connection that can write summaries. */}
    return {enabled,available,offer,covered:summaries.reduce((sum,row)=>sum+row.sources.length,0),
      state:this.running?.branch===branch?'writing':enabled&&pressure?.failed?'failed':'idle'}
  }

  /** The summaries this branch uses, also while memory is off. */
  list(branch:string):MemorySummaryView[]{
    let from=1
    const {history,story}=this.app.view(branch)
    return coveringSummaries(this.app.repo.read(),story,history).map(row=>{
      const view={id:row.id,first:row.sources[0]!,from,to:from+row.sources.length-1,text:row.text,reviewed:row.origin==='owner',use:row.use??'auto' as const}
      from=view.to+1
      return view
    })
  }
  /** Writes a summary again from its messages, as the owner asked. The text goes back for review; nothing is saved. */
  async redo(owner:string,branch:string,id:string,signal:AbortSignal):Promise<{text:string}>{
    ensure(!this.replying(),'session-busy')
    const connection=auxiliaryConnection(this.auxiliary),state=this.app.repo.read(),{configuration,history,story}=this.app.view(branch)
    const summaries=coveringSummaries(state,story,history),index=summaries.findIndex(row=>row.id===id),old=summaries[index]
    ensure(old&&configuration?.automaticMemory,'stale')
    const from=summaries.slice(0,index).reduce((sum,row)=>sum+row.sources.length,0)
    const messages=summaryRequest(this.lines(history).slice(from,from+old.sources.length),
      this.earlier(summaries.slice(0,index),connection),connection.systemRole)
    // The owner is waiting for this one; a summary in the background starts over afterwards.
    this.cancel()
    const controller=new AbortController()
    const run=this.running={branch,controller,local:!connection.profile.base.startsWith('https:')}
    try{return {text:await this.ask(owner,connection,messages,AbortSignal.any([controller.signal,signal]))}}
    finally{
      if(this.running===run)this.running=undefined
      this.start()
    }
  }

  private permitted(owner:string){
    const connection=auxiliaryConnection(this.auxiliary),scope=this.auxiliary.access.status(owner)
    // Background requests never use up a number of requests or tokens the owner set aside for replies.
    ensure(scope?.profileId===connection.profile.id&&scope.operations.includes('normal')&&scope.requests===null&&scope.tokens===null,
      'authorization-required')
    return connection
  }
  private due(branch:string,{owner,room}:Pressure){
    const connection=this.permitted(owner),state=this.app.repo.read(),{configuration,history,story}=this.app.view(branch)
    const lines=this.lines(history)
    // The reply needs room too, and so does what the memory already says.
    const space=requestSpace(connection)
    const summaries=coveringSummaries(state,story,history),covered=summaries.reduce((sum,row)=>sum+row.sources.length,0)
    const ranges=summaryRanges(history,lines.map(line=>lineCost(line,connection.counter)),covered,room*keptShare,Math.min(requestTokens,Math.floor(space/2)))
    const next=ranges[0]
    return {connection,ranges,enabled:configuration?.automaticMemory===true,
      ...(next?{next:{from:next.from,sources:history.slice(next.from,next.to).map((row:Revision)=>row.id),
        messages:summaryRequest(lines.slice(next.from,next.to),this.earlier(summaries,connection),connection.systemRole)}}:{})}
  }
  private lines(history:Revision[]):StoryLine[]{
    const names=historicalSpeakers(this.app.repo,this.app.repo.read(),history)
    return history.map((row,index)=>({name:names[index]!.speaker?.name??(row.role==='user'?'User':'Character'),text:row.text}))
  }
  /** What the memory already says: the newest summaries that fit, without those the owner keeps from the AI. */
  private earlier(summaries:readonly RangeSummary[],connection:Connected){
    const texts:string[]=[]
    let left=requestSpace(connection)/8
    for(const {text} of summaries.filter(row=>row.use!=='never').reverse()){
      left-=connection.counter.output(text)
      if(left<0)break
      texts.unshift(text)
    }
    return texts
  }
  private async ask(owner:string,connection:Connected,messages:ReturnType<typeof summaryRequest>,signal:AbortSignal){
    const {text,finish}=await auxiliaryText(this.auxiliary,owner,connection,messages,minimumOutput,replyLimit,signal)
    signal.throwIfAborted()
    const summary=finish==='stop'?parseSummary(text):undefined
    ensure(summary&&summary.length<=summaryTextLimit,'unusable-summary')
    return summary
  }
  private async write(branch:string,owner:string,{connection,next}:ReturnType<MemoryWriter['due']>,signal:AbortSignal){
    const text=await this.ask(owner,connection,next!.messages,signal)
    // A changed branch simply has no use for it; the next round reads the story as it is then.
    const id=randomUUID()
    // A saved summary that the story does not use would be asked for again without end.
    if(this.app.summarize(branch,{id,sources:next!.sources,text,origin:'model'})==='published'){
      const {history,story}=this.app.view(branch)
      ensure(coveringSummaries(this.app.repo.read(),story,history).some(row=>row.id===id),'unusable-summary')
    }
  }
}
