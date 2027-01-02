import {ensure,fallback,omittedIds,type Line,summaryTextLimit,type RangeSummary,type Revision,type State,type StoryFact,type TokenEstimator} from '@tavern/core'
import type {AutomaticMemoryStatus,MemoryFactSearch,MemorySummaryView} from '@tavern/contracts'
import {changedFacts,chapterParts,chapterRange,chapterRequest,contentUnits,coveringSummaries,factsAt,factsRequest,factChanges,factEnds,factSteps,hiddenSources,originalParts,joinLater,sameFacts,replayed,summaryOf,verbatimTurns,readFactsReply,readReview,reviewRequest,selectFacts,typicalSummary,type FactStep,lineCost,lineSize,parseSummary,storyText,summaryRanges,summaryRequest,type StoryLine} from '@tavern/memory-engine'
import {auxiliaryConnection,auxiliaryText,type Auxiliary} from './auxiliary.ts'
import {historicalSpeakers} from './chronicles.ts'
import type {Narrative} from './index.ts'
import {automaticMemoryId,factsId,passagesId,worldStateId,summaryShare,summarySpace} from '@tavern/prompt-engine'
import {promptSpace,type PromptPlan} from './planner.ts'
import {randomUUID} from './web.ts'

/**
 * Summaries start when the messages and the last reply fill this share of the space that messages have, before any is
 * cut. A share of the whole prompt would be exceeded at every reply once a preset takes most of the context.
 */
const nearlyFull=.8
/** They then make room for this share of the messages that fit, so that the next batch is far away and prompt caches last. */
const keptShare=.5
/** From here on the owner's next message may leave an old one out. */
const full=.9
/** The next prompt is only an estimate: messages with trackers cost more than the ones before, and the new summary takes room too. */
const expectedFull=.85
/** What `nearlyFull` and `keptShare` are for messages also holds for the summaries within their own share of the prompt. */
const chapterAt=summaryShare*nearlyFull,chapterTo=summaryShare*keptShare
const requestTokens=8000
const minimumOutput=512
/** A summary and the changes of the facts in one answer. With less room the summary comes alone. */
const factsOutput=2048
const replyLimit=64*1024
/** Providers usually count requests per minute. After a refusal the memory sends none for this long, unless the provider names a time. */
const limitRest=60_000,longestRest=300_000,limitTries=3
/** The AI answered, but with nothing usable: a refusal, for example. Unlike a lost connection this says nothing about the next request. */
const unusable=new Set(['unusable-summary','unusable-review','unusable-draft','empty','reasoning-only'])
const onlyReasoned=(error:unknown)=>error instanceof Error&&error.message==='reasoning-only'
/** How small a passage may get, as a share of the usual one, for a model that spends its whole answer on reasoning. */
const smallestShare=1/8

type Job={sources:string[]
  /** Those of them the AI gets to read: the owner hid the others. */
  read?:string[];messages:ReturnType<typeof summaryRequest>;from?:number
  /** The facts sent, all visible facts before ranking, the text they may come from, and the facts only hidden messages have. */
  facts?:{known:StoryFact[];all:StoryFact[];source:string;hidden:StoryFact[]}
  /** For a chapter: the summaries it joins and what they cost. */
  parts?:string[];cost?:number}
type Due={connection:Connected;ranges:ReturnType<typeof summaryRanges>;enabled:boolean;next:Job&{from:number}|undefined
  /** What the messages without a summary cost in a summary request. */
  waiting:number;crowded:boolean}
/** How many chapters a first batch of summaries will need, so that the offer does not hide their requests. */
export function expectedChapters(summaries:number,limit:number){
  let chapters=0
  for(let left=summaries;left>2&&left*typicalSummary>=limit*chapterAt;chapters++){
    const excess=left*typicalSummary-limit*chapterTo
    left-=Math.min(left-1,Math.max(3,Math.ceil(excess/typicalSummary)+1),Math.floor(requestTokens/typicalSummary))-1
  }
  return chapters
}
/** Facts the owner asked for in messages that were summarized without them. It ends with the app, never costs more than agreed, and what was read stays. */
type Search={owner:string;left:number;failed?:true;onlyReasoned?:true
  /** First messages of passages whose answer could not be used. The rest goes on without them. */
  skipped:Set<string>
  /** Passages got smaller on the way, so the requests the owner agreed to may not reach the end. */
  shrunk?:true}
type Connected=ReturnType<typeof auxiliaryConnection>
/** Stands for a message the owner keeps from the AI, so that the others keep their places. */
const leftOut='[…]'
/** Messages whose facts nobody reads: under a summary that is off, or left out by the owner. */
const withheld=(summaries:readonly RangeSummary[],history:readonly Line[])=>new Set([...hiddenSources(summaries),...omittedIds(history)])
const readable=(rows:readonly Line[])=>rows.flatMap(row=>row.omitted?[]:[row.id])
const jobKey=({sources,parts}:Job)=>[sources[0],sources.length,...parts??[]].join()
/** The most one request may take, with its reply. */
const requestSpace=({space,profile}:Connected)=>Math.min(space,(profile.inputCeiling??Infinity)+minimumOutput)

/** How many tokens of messages the prompt has room for, once the context is filling up. */
type Pressure={owner:string;room:number;limit:number;failed?:true;onlyReasoned?:true
  /** How much longer the messages are in the prompt than in a summary request, which leaves their trackers out. */
  scale:number
  /** What the summaries took in that prompt. Others may have had no room there, or are new. */
  told:number
  /** The last request whose answer the story could not use. The same one again would get the same answer. */
  refused?:string
  /** Where this batch ends once it has begun. Messages that arrive meanwhile wait for the next batch. */
  end?:number}

/**
 * How many of the newest turns will fit word for word once the owner writes again. Two stay where they can. The others need a
 * summary before that, or the next prompt has nothing of them. A message of the same length as the last one is expected.
 */
export function verbatim(history:readonly Pick<Revision,'role'>[],costs:readonly number[],room:number,scale:number):number{
  const users=history.flatMap((row,index)=>row.role==='user'?[index]:[]),asked=users.length?costs[users.at(-1)!]!:0
  if(history.at(-1)?.role!=='assistant')return verbatimTurns
  for(let turns=Math.min(verbatimTurns,users.length);turns>0;turns--)
    if((costs.slice(users.at(-turns)).reduce((sum,cost)=>sum+cost,0)+asked)*scale<=room*expectedFull)return users.length<verbatimTurns?verbatimTurns:turns
  return 0
}

const memoryCost=(plan:PromptPlan,...ids:string[])=>plan.trace.reduce((sum,row)=>sum+(ids.includes(row.id)&&row.position!==null?row.cost:0),0)

/** What the last prompt of a chat says about its space; undefined while there is plenty. */
export function historyRoom(plan:PromptPlan,reply:string,counter:TokenEstimator=fallback,share=nearlyFull):number|undefined{
  const {limit,input,history,cut}=promptSpace(plan)
  // Facts and passages give way to messages, so the space they take is free.
  const room=Math.max(0,limit-(input-history-memoryCost(plan,factsId,passagesId,worldStateId)))
  return cut||history+counter.output(reply)>=room*share?room:undefined
}

/**
 * Writes summaries of old messages in the background, one request at a time, for chats whose owner turned them on.
 * Nothing here can hold up a reply: a failure waits for the next reply or a retry, and the chat goes on as without memory.
 */
export class MemoryWriter{
  private pressures=new Map<string,Pressure>()
  /** Chats whose last two turns no longer fit beside the instructions, as their last prompt showed. */
  private tight=new Map<string,{contextLimit:number;room:number}>()
  /** Joins that did not make the memory shorter. Asking again would cost the owner a request at every reply. */
  private useless=new Set<string>()
  private searches=new Map<string,Search>()
  /** The size of a passage as a share of the usual one. It stays small once needed, so that every passage does not fail first. */
  private share=1
  private restUntil=0
  private wake:(()=>void)|undefined
  private running:{branch:string;controller:AbortController;local:boolean;search?:Search;chapter?:boolean}|undefined
  constructor(private app:Narrative,private auxiliary:Auxiliary,private replying:()=>boolean,
    private record:(event:Record<string,unknown>)=>void){}

  /** Reads the prompt of a reply that was just accepted. */
  observe(owner:string,branch:string,plan:PromptPlan,reply:string,counter?:TokenEstimator){
    // The provider just answered the owner. Where the next prompt may leave messages out, the memory rests no longer.
    if(this.running?.branch===branch&&historyRoom(plan,reply,counter,full)!==undefined){
      this.restUntil=0
      this.wake?.()
    }
    this.narrow(branch,plan,reply,counter)
    // That prompt was built without the summary being written now, so it says nothing about the space afterwards.
    if(this.running?.branch===branch&&!this.running.search&&this.pressures.get(branch)?.end!==undefined)return
    // After a prompt of summaries alone there seems to be plenty of space, also where the next messages do not fit.
    const room=historyRoom(plan,reply,counter)??this.tight.get(branch)?.room
    const {limit,input,history,removed}=promptSpace(plan),summaries=memoryCost(plan,automaticMemoryId)
    // Without pressure from the messages the summaries can still fill their own space.
    if(room===undefined&&!summaries){this.pressures.delete(branch);return}
    const space=summarySpace(limit,limit-(input-history-memoryCost(plan,automaticMemoryId,factsId,passagesId,worldStateId)))
    this.pressures.set(branch,{owner,room:room??Infinity,limit:space/summaryShare,scale:this.scale(branch,plan,history+removed,counter),told:summaries})
  }
  /** The space for messages once every summary that is sent has its own, at most `most` in all. */
  private beside(summaries:readonly RangeSummary[],counter:TokenEstimator,room:number,told:number,most:number){
    const cost=summaries.reduce((sum,row)=>sum+(row.use==='never'?0:counter.output(row.text)),0)
    return Math.max(0,room+told-Math.max(told,Math.min(most,cost)))
  }
  /** Notes whether the last two turns and a new message still fit together. With the limit of the connection the owner can do something about it. */
  private narrow(branch:string,plan:PromptPlan,reply:string,counter:TokenEstimator=fallback){
    this.tight.delete(branch)
    // Right after a summary of everything the prompt looks empty, but the next one is not.
    const room=historyRoom(plan,reply,counter,0)!
    const state=this.app.story(branch),{sent:history,story}=this.app.view(branch,state),{history:cost,removed,limit,input}=promptSpace(plan),told=memoryCost(plan,automaticMemoryId)
    const most=summarySpace(limit,limit-(input-cost-memoryCost(plan,automaticMemoryId,factsId,passagesId,worldStateId)))
    const left=this.beside(coveringSummaries(state,story,history,0),counter,room,told,most)
    const costs=this.lines(state,history).map(line=>lineCost(line,counter))
    if(verbatim(history,costs,left,this.scale(branch,plan,cost+removed,counter))<verbatimTurns)
      this.tight.set(branch,{contextLimit:plan.budget.contextLimit,room})
  }
  /** Compares what the messages cost in the prompt with their lines in a summary request. */
  private scale(branch:string,plan:PromptPlan,cost:number,counter:TokenEstimator=fallback){
    const state=this.app.story(branch),{sent:history,story}=this.app.view(branch,state)
    // The newest message is the reply, which that prompt did not have. Where space was short it also had summaries of newer turns.
    const before=history.slice(0,-1),usual=coveringSummaries(state,story,before)
    const more=coveringSummaries(state,story,before,1).findLastIndex(row=>plan.messages.some(message=>message.content.includes(row.text)))+1
    const count=(rows:readonly RangeSummary[])=>rows.reduce((sum,row)=>sum+row.sources.length,0)
    // Summaries that had no room left every message in the history.
    const alone=plan.trace.some(row=>row.id===automaticMemoryId&&row.reason==='budget')
    const covered=alone?0:Math.max(count(usual),count(coveringSummaries(state,story,before,1).slice(0,more)))
    const all=this.lines(state,history),lines=all.slice(covered,-1).reduce((sum,line)=>sum+lineCost(line,counter),0),newest=all.at(-1)
    // Questions have no trackers. Without a reply in that prompt, only the newest one can tell.
    const [whole,read]=before.slice(covered).some(row=>row.role==='assistant')||!newest?[cost,lines]:[counter.output(history.at(-1)!.text),lineCost(newest,counter)]
    return read?Math.min(4,Math.max(1,whole/read)):1
  }
  /** Starts the next summary that is due, if any. */
  start():void{
    if(this.running)return
    for(const [branch,pressure] of this.pressures){
      if(pressure.failed)continue
      let work:Due,job:Job|undefined
      try{
        work=this.due(branch,pressure)
        if(!work.enabled)continue
        // Messages come first: until they are summarized the AI has nothing of them.
        job=work.next&&work.next.from<(pressure.end??Infinity)?work.next:this.chapter(branch,pressure,work.connection)
      }catch{continue}
      if(!job){
        // Messages that arrived meanwhile may already fill the space again, and the new summary takes some of it.
        if(work.next&&pressure.end!==undefined&&(work.crowded||work.waiting*pressure.scale>=pressure.room*nearlyFull)){
          delete pressure.end
          return this.start()
        }
        this.pressures.delete(branch)
        continue
      }
      if(pressure.refused===jobKey(job)){
        pressure.failed=true
        continue
      }
      pressure.end??=work.ranges.at(-1)?.to??0
      // A local server answers one request at a time, so the reply goes first.
      const local=!work.connection.profile.base.startsWith('https:')
      if(local&&this.replying())return
      const controller=new AbortController(),run=this.running={branch,controller,local,chapter:!!job.parts}
      const asked=job
      void this.write(branch,pressure.owner,work.connection,job,controller.signal).then(()=>'saved',error=>{
        if(controller.signal.aborted)return 'cancelled'
        const current=this.pressures.get(branch)
        if(current&&(asked.parts||!this.shrink(error,asked.sources.length,()=>this.due(branch,current).next?.sources.length))){
          current.failed=true
          if(onlyReasoned(error))current.onlyReasoned=true
        }
        return error instanceof Error&&/^[a-z-]{1,40}$/.test(error.message)?error.message:'failed'
      }).then(status=>{
        this.record({operation:'summary',event:'terminal',status})
        if(this.running===run)this.running=undefined
        if(!controller.signal.aborted)this.start()
      })
      return
    }
    this.continueSearch()
  }
  /**
   * After an answer without text, makes the next passages smaller: the model had no room left after its reasoning, which some
   * providers do not even mention. The same passage again would most likely end the same way. False for another failure, or
   * when no smaller passage is left; later tries then start small, with one request. `next` is how many messages it would have.
   */
  private shrink(error:unknown,messages:number,next:()=>number|undefined){
    if(!(error instanceof Error)||!['reasoning-only','empty'].includes(error.message))return false
    try{
      while(this.share>smallestShare){
        this.share/=2
        if((next()??messages)<messages)return true
      }
    }catch{/* The connection or the chat is gone. */}
    return false
  }
  /** Splits messages into passages that fit in one request. */
  private ranges(connection:Connected,history:Line[],lines:StoryLine[],costs:number[],covered:number,target:number,limit?:number){
    const chunk=Math.min(requestTokens,Math.floor(requestSpace(connection)/2))
    return summaryRanges(history,costs,covered,target,chunk*this.share,lines.map(line=>lineSize(line)/this.share),limit)
  }
  /** The next request of a search. New summaries go first: they also say what these facts turned into. */
  private continueSearch(){
    for(const [branch,search] of this.searches){
      if(search.failed)continue
      let connection:Connected,step:FactStep|undefined
      try{
        connection=this.permitted(search.owner)
        const work=this.factWork(branch,connection)
        step=work.steps.find(step=>step.due&&!search.skipped.has(work.history[step.from]!.id))
      }catch{search.failed=true;continue}
      if(!step||search.left<(step.record?1:2)){
        if(search.skipped.size||step&&search.shrunk)search.failed=true
        else this.searches.delete(branch)
        continue
      }
      const local=!connection.profile.base.startsWith('https:'),{left}=search,next=step
      if(local&&this.replying())return
      const controller=new AbortController(),run=this.running={branch,controller,local,search}
      void this.addFacts(branch,search,connection,next,controller.signal).then(()=>'saved',error=>{
        if(controller.signal.aborted){
          // A local server starts this request over; it is not one more.
          if(local)search.left=left
          return 'cancelled'
        }
        const status=error instanceof Error&&/^[a-z-]{1,40}$/.test(error.message)?error.message:'failed'
        const size=()=>{
          const again=this.factWork(branch,connection!).steps.find(step=>step.from===next.from&&!step.record)
          return again&&again.to-again.from
        }
        if(onlyReasoned(error))search.onlyReasoned=true
        if(!next.record&&this.shrink(error,next.to-next.from,size))search.shrunk=true
        else if(unusable.has(status))search.skipped.add(this.app.view(branch).history[next.from]?.id??'')
        else search.failed=true
        return status
      }).then(status=>{
        this.record({operation:'fact-search',event:'terminal',status})
        if(this.running===run)this.running=undefined
        if(!controller.signal.aborted)this.start()
      })
      return
    }
  }
  /** What a branch lacks, with each passage small enough for one request. Messages the owner keeps from the AI are not read. */
  private factWork(branch:string,connection:Connected,split=true){
    const state=this.app.story(branch),{configuration,sent:history,story}=this.app.view(branch,state)
    ensure(configuration?.automaticMemory&&connection.maxOutput>=factsOutput,'unavailable')
    const summaries=coveringSummaries(state,story,history,0),covered=summaries.reduce((sum,row)=>sum+row.sources.length,0)
    const hidden=withheld(summaries,history)
    const work=factSteps(state,story,history,covered,hiddenSources(summaries))
    if(!work.length||!split)return {state,story,history,summaries,hidden,steps:work}
    const lines=this.lines(state,history),costs=lines.map(line=>lineCost(line,connection.counter))
    return {state,story,history,summaries,hidden,steps:work.flatMap(step=>step.record?[step]:
      this.ranges(connection,history,lines,costs.slice(0,step.to),step.from,0,step.to).map(range=>({...step,...range})))}
  }
  private async addFacts(branch:string,search:Search,connection:Connected,{from,to,record}:FactStep,signal:AbortSignal){
    const {state,story,history,summaries,hidden}=this.factWork(branch,connection),path=history.slice(0,from)
    const before=factsAt(state,story,path),shown=factsAt(state,story,path,hidden)
    const sources=history.slice(from,to).map(row=>row.id)
    if(record){
      const changes=factChanges(record),facts=replayed(before,changes),summary=summaryOf(state,story,record.sources)
      const visible=replayed(shown,changes)
      let reviewed=visible
      if(summary&&visible.length>1){
        search.left--
        // Its summary may tell messages that were hidden only later.
        reviewed=await this.reviewed(branch,search.owner,connection,sources,summary.text,shown,visible,signal).catch(error=>{
          // The list stays as it was, as after a new summary.
          if(!signal.aborted&&error instanceof Error&&unusable.has(error.message))return visible
          throw error
        })
      }
      // A fact left out of the request is not a fact the review ended.
      const updated=replayed(facts,changedFacts(visible,reviewed))
      ensure(this.app.correctFacts(branch,record.id,{id:randomUUID(),changes:changedFacts(before,updated,factEnds(record.changes))})==='published','stale')
      return
    }
    // Before a chapter it is the summaries inside it that tell what happened until here.
    const parts=(row:RangeSummary):RangeSummary[]=>{const inside=chapterParts(state,row);return inside.length?inside.flatMap(parts):[row]}
    let at=0
    const earlier=summaries.flatMap(row=>row.use==='never'?[row]:parts(row)).filter(row=>(at+=row.sources.length)<=from)
    const job:Job={sources,read:readable(history.slice(from,to)),...this.request(connection,this.lines(state,history).slice(from,to),this.earlier(earlier,connection),before,shown)}
    ensure(job.facts,'unavailable')
    search.left--
    const read=await this.askFacts(search.owner,connection,job,job.facts,signal)
    ensure(read.facts,'unusable-summary')
    const latest=this.app.story(branch),now=this.app.view(branch,latest),facts=joinLater(latest,story,now.history,to,[...before,...shown],read.facts),id=randomUUID()
    ensure(this.app.addFacts(branch,{id,sources,changes:changedFacts(job.facts.all,facts,read.ended)})==='published','stale')
    if(facts.length>1)search.left--
    await this.review(branch,search.owner,connection,id,job,read.summary,facts,read.ended,signal)
  }
  /** What a search would do now, or how far it is. */
  searchStatus(branch:string,owner:string):MemoryFactSearch{
    const search=this.searches.get(branch),status={state:search?search.failed?'failed' as const:'reading' as const:'idle' as const,
      ...(search?.failed&&search.onlyReasoned?{onlyReasoned:true as const}:{})}
    try{
      const {steps}=this.factWork(branch,this.permitted(owner),status.state!=='reading')
      return {...status,available:true,messages:steps.reduce((sum,step)=>sum+(step.record?0:step.to-step.from),0),
        requests:status.state==='reading'?search!.left:steps.reduce((sum,step)=>sum+(step.record?1:2),0)}
    }catch{return {...status,available:false,messages:0,requests:0}}
  }
  search(branch:string,owner:string,agreed:number){
    const {state,available,requests}=this.searchStatus(branch,owner)
    if(state==='reading')return this.searchStatus(branch,owner)
    ensure(available,'authorization-required')
    ensure(requests<=agreed,'stale')
    if(requests)this.searches.set(branch,{owner,left:requests,skipped:new Set()})
    this.start()
    return this.searchStatus(branch,owner)
  }
  stopSearch(branch:string,owner:string){
    const search=this.searches.get(branch)
    this.searches.delete(branch)
    if(search&&this.running?.search===search){
      this.cancel()
      this.start()
    }
    return this.searchStatus(branch,owner)
  }
  /** The provider refused a request because there were too many. The memory leaves the next ones to the owner. */
  limited(retryAt?:number|null){
    const now=Date.now()
    this.restUntil=Math.max(this.restUntil,Math.min(retryAt??now+limitRest,now+longestRest))
  }
  private async rested(signal:AbortSignal){
    for(let left;(left=this.restUntil-Date.now())>0;)await new Promise<void>((resolve,reject)=>{
      const stop=()=>{clearTimeout(timer);reject(signal.reason as Error)}
      const go=()=>{clearTimeout(timer);signal.removeEventListener('abort',stop);resolve()}
      const timer=setTimeout(go,left)
      this.wake=go
      signal.addEventListener('abort',stop,{once:true})
      if(signal.aborted)stop()
    })
  }
  /** The owner sent a message: on a local server the summary gives way and starts over after the reply. */
  giveWay(){if(this.running?.local)this.cancel()}
  /** An in-flight request may refer to the old facts. Stop the batch without sending a replacement. */
  summaryHidden(id:string){
    const run=this.running
    // Chapters take no facts and already check every part again before saving.
    if(!run||run.chapter)return
    const state=this.app.repo.read(),row=state.memories[id]
    if(row?.version!==2||state.branches[run.branch]?.story!==row.story)return
    // An owner choice also applies to other branches that share the passage.
    if(!this.app.view(run.branch).history.some(message=>message.id===row.sources.at(-1)))return
    this.pressures.delete(run.branch)
    this.searches.delete(run.branch)
    this.cancel()
    this.start()
  }
  retry(branch:string){
    const pressure=this.pressures.get(branch)
    if(pressure){delete pressure.failed;delete pressure.onlyReasoned;delete pressure.refused}
    this.start()
  }
  /** Stops the current summary, for example because memory was turned off. */
  cancel(branch?:string){
    if(!this.running||branch!==undefined&&this.running.branch!==branch)return
    this.running.controller.abort()
    this.running=undefined
  }
  /** Stops and forgets what is due: the connection, the library or the owner's access changed. */
  close(){this.cancel();this.pressures.clear();this.tight.clear();this.searches.clear();this.share=1}

  status(branch:string,owner:string):AutomaticMemoryStatus{
    const state=this.app.story(branch),{configuration,sent:history,story}=this.app.view(branch,state),enabled=configuration?.automaticMemory??null
    const summaries=enabled?coveringSummaries(state,story,history,0):[]
    const pressure=this.pressures.get(branch)
    let available=false,offer:AutomaticMemoryStatus['offer']=null
    try{
      this.permitted(owner)
      available=true
      const work=enabled===null&&pressure?this.due(branch,pressure):undefined,ranges=work?.ranges??[]
      // Each list of facts is reviewed with a request of its own.
      if(work?.ranges.length)offer={messages:ranges.at(-1)!.to-ranges[0]!.from,
        requests:ranges.length*(work.next?.facts?2:1)+expectedChapters(ranges.length,pressure!.limit)}
    }catch{/* No connection that can write summaries. */}
    const phase=this.running?.branch===branch&&!this.running.search?'writing':enabled&&pressure?.failed?'failed':'idle'
    // Another connection or limit says nothing yet, and a limit from somewhere else cannot be raised there.
    const tight=this.tight.get(branch)
    let limit:number|undefined
    try{limit=tight&&auxiliaryConnection(this.auxiliary).profile.contextLimit}catch{/* No connection. */}
    return {enabled,available,offer,...(tight&&limit===tight.contextLimit?{tight}:{}),covered:summaries.reduce((sum,row)=>sum+row.sources.length,0),state:phase,
      ...(phase==='failed'&&pressure?.onlyReasoned?{onlyReasoned:true as const}:{})}
  }

  /** The summaries this branch uses, also while memory is off. */
  list(branch:string):MemorySummaryView[]{
    let from=1
    const state=this.app.story(branch),{sent:history,story}=this.app.view(branch,state)
    return coveringSummaries(state,story,history,0).map(row=>{
      let at=from
      const parts=chapterParts(state,row).map(part=>({from:at,to:(at+=part.sources.length)-1,text:part.text}))
      const view={id:row.id,first:row.sources[0]!,from,to:from+row.sources.length-1,text:row.text,reviewed:row.origin==='owner',use:row.use??'auto' as const,parts}
      from=view.to+1
      return view
    })
  }
  /** Writes a summary again from its messages, or a chapter from its summaries, as the owner asked. The text goes back for review; nothing is saved. */
  async redo(owner:string,branch:string,id:string,signal:AbortSignal):Promise<{text:string}>{
    ensure(!this.replying(),'session-busy')
    const connection=auxiliaryConnection(this.auxiliary),state=this.app.story(branch),{configuration,sent:history,story}=this.app.view(branch,state)
    const summaries=coveringSummaries(state,story,history,0),index=summaries.findIndex(row=>row.id===id),old=summaries[index]
    ensure(old&&configuration?.automaticMemory,'stale')
    const from=summaries.slice(0,index).reduce((sum,row)=>sum+row.sources.length,0)
    const parts=chapterParts(state,old)
    const messages=parts.length?chapterRequest(parts.map(row=>row.text),connection.systemRole):
      summaryRequest(this.lines(state,history).slice(from,from+old.sources.length),this.earlier(summaries.slice(0,index),connection),connection.systemRole)
    // The owner is waiting for this one; a summary in the background starts over afterwards.
    this.cancel()
    const controller=new AbortController()
    const run=this.running={branch,controller,local:!connection.profile.base.startsWith('https:')}
    try{return {text:await this.ask(owner,connection,messages,AbortSignal.any([controller.signal,signal]),true)}}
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
  private due(branch:string,{owner,room,scale,told,limit}:Pressure):Due{
    const connection=this.permitted(owner),state=this.app.story(branch),{configuration,sent:history,story}=this.app.view(branch,state)
    const lines=this.lines(state,history)
    // The reply needs room too, and so does what the memory already says.
    const summaries=coveringSummaries(state,story,history,0),covered=summaries.reduce((sum,row)=>sum+row.sources.length,0)
    const costs=lines.map(line=>lineCost(line,connection.counter)),waiting=costs.slice(covered).reduce((sum,cost)=>sum+cost,0)
    const turns=verbatim(history,costs,this.beside(summaries,connection.counter,room,told,limit*summaryShare),scale),users=history.flatMap((row,index)=>row.role==='user'?[index]:[])
    const ranges=this.ranges(connection,history,lines,costs,covered,turns<verbatimTurns?0:room*keptShare/scale,turns?users.at(-turns)??0:history.length)
    const next=ranges[0]
    return {connection,ranges,waiting,crowded:turns<verbatimTurns,enabled:configuration?.automaticMemory===true,
      next:next&&{from:next.from,sources:history.slice(next.from,next.to).map((row:Revision)=>row.id),read:readable(history.slice(next.from,next.to)),
        ...this.request(connection,lines.slice(next.from,next.to),this.earlier(summaries,connection),
          factsAt(state,story,history.slice(0,next.from)),factsAt(state,story,history.slice(0,next.from),withheld(summaries,history)))}}
  }
  /** Asks for the facts too where the connection has room for them. Of `facts` the AI gets only those `all` has: the rest is hidden. */
  private request(connection:Connected,lines:StoryLine[],earlier:string[],facts:StoryFact[],all:StoryFact[]):Pick<Job,'messages'|'facts'>{
    const {counter,systemRole,profile,maxOutput}=connection,text=lines.map(line=>line.name+' '+storyText(line.text)).join('\n')
    const shown=new Set(all.map(fact=>fact.id))
    const known=selectFacts(all,text,rows=>counter.output(rows)<=requestSpace(connection)/8)
    const messages=factsRequest(lines,earlier,known,systemRole),input=counter.input(messages)
    if(maxOutput<factsOutput||input+factsOutput>connection.space||input>(profile.inputCeiling??Infinity))
      return {messages:summaryRequest(lines,earlier,systemRole)}
    return {messages,facts:{known,all,hidden:facts.filter(fact=>!shown.has(fact.id)),source:[text,...earlier,...all.map(fact=>fact.title+' '+fact.text+' '+(fact.knows==='*'?'':fact.knows.join(' ')))].join('\n')}}
  }
  /** The oldest summaries to join, once all of them nearly fill their share of the prompt. */
  private chapter(branch:string,{limit}:Pressure,connection:Connected):Job|undefined{
    const state=this.app.story(branch),{history,story}=this.app.view(branch,state)
    // One that is off takes no space, but it keeps its place: its neighbours are not one unbroken part of the story.
    const all=coveringSummaries(state,story,history,0)
    const rows=all.slice(0,all.findLastIndex(row=>row.use!=='never')+1)
      .map(summary=>({summary,cost:summary.use==='never'?0:connection.counter.output(summary.text),chapter:chapterParts(state,summary).length>0}))
    if(rows.reduce((sum,row)=>sum+row.cost,0)<limit*chapterAt)return undefined
    const range=chapterRange(rows,limit*chapterTo,Math.min(requestTokens,Math.floor(requestSpace(connection)/2)))
    const parts=range&&rows.slice(range.from,range.to),chunk=Math.min(requestTokens,Math.floor(requestSpace(connection)/2))
    if(!parts||this.useless.has(parts.map(row=>row.summary.id).join()))return undefined
    const texts=parts.map(row=>row.summary.text),originals=parts.flatMap(row=>originalParts(state,row.summary)).map(row=>row.text)
    const fits=originals.reduce((sum,text)=>sum+text.length+40,0)<=contentUnits&&originals.reduce((sum,text)=>sum+connection.counter.output(text),0)<=chunk
    return {parts:parts.map(row=>row.summary.id),cost:parts.reduce((sum,row)=>sum+row.cost,0),
      sources:parts.flatMap(row=>row.summary.sources),messages:chapterRequest(fits?originals:texts,connection.systemRole)}
  }
  private lines(state:State,history:Line[]):StoryLine[]{
    const names=historicalSpeakers(this.app.repo,state,history)
    return history.map((row,index)=>({name:names[index]!.speaker?.name??(row.role==='user'?'User':'Character'),text:row.omitted?leftOut:row.text}))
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
  private async reply(owner:string,connection:Connected,messages:ReturnType<typeof summaryRequest>,signal:AbortSignal,output=minimumOutput,waiting=false){
    for(let refused=1;;refused++){
      // Nobody waits for a request in the background, but the owner waits for one they asked for.
      if(!waiting)await this.rested(signal)
      try{
        const reply=await auxiliaryText(this.auxiliary,owner,connection,messages,output,replyLimit,signal)
        signal.throwIfAborted()
        return reply
      }catch(error){
        if(signal.aborted||!(error instanceof Error)||error.message!=='rate-limit')throw error
        const retryAt=typeof error.cause==='number'?error.cause:undefined
        this.limited(retryAt)
        if(waiting||refused>=limitTries||(retryAt??0)-Date.now()>longestRest)throw error
      }
    }
  }
  private async ask(owner:string,connection:Connected,messages:ReturnType<typeof summaryRequest>,signal:AbortSignal,waiting=false){
    const {text,finish}=await this.reply(owner,connection,messages,signal,minimumOutput,waiting)
    const summary=finish==='stop'?parseSummary(text):undefined
    ensure(summary&&summary.length<=summaryTextLimit,'unusable-summary')
    return summary
  }
  private async askFacts(owner:string,connection:Connected,job:Job,facts:NonNullable<Job['facts']>,signal:AbortSignal){
    const {text,finish}=await this.reply(owner,connection,job.messages,signal,factsOutput),cut=finish==='length'
    const read=finish==='stop'||cut?readFactsReply(text,{...facts,sources:job.sources,read:job.read??job.sources,cut,id:randomUUID}):undefined
    // A list that ends early does no harm: what it does not mention stays as it was. A summary that ends early does.
    ensure(read&&read.summary.length<=summaryTextLimit&&(read.facts||!cut),'unusable-summary')
    // Written without the hidden facts, a new one may be about the same matter. Showing them again must not list it twice.
    return read.facts?{...read,facts:sameFacts(facts.all,read.facts,facts.hidden)}:read
  }
  private async reviewed(branch:string,owner:string,connection:Connected,read:readonly string[],summary:string,before:readonly StoryFact[],facts:StoryFact[],signal:AbortSignal){
    const {sent:history}=this.app.view(branch),places=new Map(history.map((row,index)=>[row.id,index+1])),position=(source:string)=>places.get(source)??0
    const known=selectFacts(facts,summary,rows=>connection.counter.output(rows)<=requestSpace(connection)/3,20_000)
    const {text,finish}=await this.reply(owner,connection,reviewRequest(known,summary,position,connection.systemRole),signal)
    ensure(finish==='stop','unusable-review')
    return readReview(text,{known,all:facts,before,summary,read,position})
  }
  /** Looks for facts that the new summary proves wrong. Without a usable answer the list stays as it is. */
  private async review(branch:string,owner:string,connection:Connected,saved:string,job:Job,summary:string,facts:StoryFact[],ended:ReadonlyMap<string,string>|undefined,signal:AbortSignal){
    if(facts.length<2)return
    let status='saved'
    try{
      const reviewed=await this.reviewed(branch,owner,connection,job.read?.length?job.read:job.sources,summary,job.facts!.all,facts,signal),changes=changedFacts(job.facts!.all,reviewed,ended)
      if(changedFacts(facts,reviewed).length)status=this.app.correctFacts(branch,saved,{id:randomUUID(),changes})
    }catch(error){
      signal.throwIfAborted()
      status=error instanceof Error&&/^[a-z-]{1,40}$/.test(error.message)?error.message:'failed'
    }
    this.record({operation:'facts',event:'terminal',status})
  }
  private async write(branch:string,owner:string,connection:Connected,job:Job,signal:AbortSignal){
    const read=job.facts?await this.askFacts(owner,connection,job,job.facts,signal):undefined
    const text=read?.summary??await this.ask(owner,connection,job.messages,signal)
    if(job.parts&&connection.counter.output(text)>=job.cost!){
      this.useless.add(job.parts.join())
      return
    }
    const current=()=>{
      const state=this.app.story(branch),{sent:history,story}=this.app.view(branch,state)
      return coveringSummaries(state,story,history,0).map(row=>row.id)
    }
    if(job.parts){
      // The owner may have changed or turned off one of them meanwhile. A chapter would bring its old text back.
      const ids=current(),at=ids.indexOf(job.parts[0]!)
      if(at<0||job.parts.some((id,index)=>ids[at+index]!==id))return
    }
    // A changed branch simply has no use for it; the next round reads the story as it is then.
    const id=randomUUID(),facts=read?.facts&&{id:randomUUID(),changes:changedFacts(job.facts!.all,read.facts,read.ended)}
    // A saved summary that the story does not use would be asked for again without end.
    if(this.app.summarize(branch,{id,sources:job.sources,text,origin:'model'},facts)==='published'){
      ensure(current().includes(id),'unusable-summary')
      if(facts)await this.review(branch,owner,connection,facts.id,job,text,read.facts!,read.ended,signal)
    }else{
      const pressure=this.pressures.get(branch)
      if(pressure)pressure.refused=jobKey(job)
    }
  }
}
