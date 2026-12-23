import {ensure,fallback,summaryTextLimit,type RangeSummary,type Revision,type StoryFact,type TokenEstimator} from '@tavern/core'
import type {AutomaticMemoryStatus,MemorySummaryView} from '@tavern/contracts'
import {changedFacts,chapterParts,chapterRange,chapterRequest,coveringSummaries,factsAt,factsRequest,readFactsReply,readReview,reviewRequest,selectFacts,typicalSummary,lineCost,lineSize,parseSummary,storyText,summaryRanges,summaryRequest,type StoryLine} from '@tavern/memory-engine'
import {auxiliaryConnection,auxiliaryText,type Auxiliary} from './auxiliary.ts'
import {historicalSpeakers} from './chronicles.ts'
import type {Narrative} from './index.ts'
import {summaryShare,type PromptPlan} from './planner.ts'
import {randomUUID} from './web.ts'

/**
 * Summaries start when the messages and the last reply fill this share of the space that messages have, before any is
 * cut. A share of the whole prompt would be exceeded at every reply once a preset takes most of the context.
 */
const nearlyFull=.8
/** They then make room for this share of the messages that fit, so that the next batch is far away and prompt caches last. */
const keptShare=.5
/** What `nearlyFull` and `keptShare` are for messages also holds for the summaries within their own share of the prompt. */
const chapterAt=summaryShare*nearlyFull,chapterTo=summaryShare*keptShare
const requestTokens=8000
const minimumOutput=512
/** A summary and the changes of the facts in one answer. With less room the summary comes alone. */
const factsOutput=2048
const replyLimit=64*1024

type Job={sources:string[];messages:ReturnType<typeof summaryRequest>;from?:number
  /** The answer also updates these facts: those in the request, all of them, and the text they may come from. */
  facts?:{known:StoryFact[];all:StoryFact[];source:string}
  /** For a chapter: the summaries it joins and what they cost. */
  parts?:string[];cost?:number}
type Due={connection:Connected;ranges:ReturnType<typeof summaryRanges>;enabled:boolean;next:Job&{from:number}|undefined}
/** How many chapters a first batch of summaries will need, so that the offer does not hide their requests. */
export function expectedChapters(summaries:number,limit:number){
  let chapters=0
  for(let left=summaries;left>2&&left*typicalSummary>=limit*chapterAt;chapters++){
    const excess=left*typicalSummary-limit*chapterTo
    left-=Math.min(left-1,Math.max(3,Math.ceil(excess/typicalSummary)+1),Math.floor(requestTokens/typicalSummary))-1
  }
  return chapters
}
type Connected=ReturnType<typeof auxiliaryConnection>
const jobKey=({sources,parts}:Job)=>[sources[0],sources.length,...parts??[]].join()
/** The most one request may take, with its reply. */
const requestSpace=({space,profile}:Connected)=>Math.min(space,(profile.inputCeiling??Infinity)+minimumOutput)

/** How many tokens of messages the prompt has room for, once the context is filling up. */
type Pressure={owner:string;room:number;limit:number;failed?:true
  /** The last request whose answer the story could not use. The same one again would get the same answer. */
  refused?:string
  /** Where this batch ends once it has begun. Messages that arrive meanwhile wait for the next batch. */
  end?:number}

const inputLimit=(plan:PromptPlan)=>'ledger' in plan&&plan.ledger?plan.ledger.inputLimit:'budgetAssessment' in plan?
  Math.min(plan.budgetAssessment.contextInputLimit,plan.budgetAssessment.configuredInputCeiling??Infinity):
  plan.budget.contextLimit-plan.budget.output-plan.budget.margin

/** What the last prompt of a chat says about its space; undefined while there is plenty. */
export function historyRoom(plan:PromptPlan,reply:string,counter:TokenEstimator=fallback):number|undefined{
  const ledger='ledger' in plan?plan.ledger:undefined
  const turns=plan.trace.filter(row=>row.id.startsWith('turn/'))
  const limit=inputLimit(plan)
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
  /** Joins that did not make the memory shorter. Asking again would cost the owner a request at every reply. */
  private useless=new Set<string>()
  private running:{branch:string;controller:AbortController;local:boolean}|undefined
  constructor(private app:Narrative,private auxiliary:Auxiliary,private replying:()=>boolean,
    private record:(event:Record<string,unknown>)=>void){}

  /** Reads the prompt of a reply that was just accepted. */
  observe(owner:string,branch:string,plan:PromptPlan,reply:string,counter?:TokenEstimator){
    // That prompt was built without the summary being written now, so it says nothing about the space afterwards.
    if(this.running?.branch===branch&&this.pressures.get(branch)?.end!==undefined)return
    const room=historyRoom(plan,reply,counter)
    if(room===undefined)this.pressures.delete(branch)
    else this.pressures.set(branch,{owner,room,limit:inputLimit(plan)})
  }
  /** Starts the next summary that is due, if any. */
  start(){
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
      const controller=new AbortController(),run=this.running={branch,controller,local}
      void this.write(branch,pressure.owner,work.connection,job,controller.signal).then(()=>'saved',error=>{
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
    if(pressure){delete pressure.failed;delete pressure.refused}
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
      const work=enabled===null&&pressure?this.due(branch,pressure):undefined,ranges=work?.ranges??[]
      // Each list of facts is reviewed with a request of its own.
      if(work?.ranges.length)offer={messages:ranges.at(-1)!.to-ranges[0]!.from,
        requests:ranges.length*(work.next?.facts?2:1)+expectedChapters(ranges.length,pressure!.limit)}
    }catch{/* No connection that can write summaries. */}
    return {enabled,available,offer,covered:summaries.reduce((sum,row)=>sum+row.sources.length,0),
      state:this.running?.branch===branch?'writing':enabled&&pressure?.failed?'failed':'idle'}
  }

  /** The summaries this branch uses, also while memory is off. */
  list(branch:string):MemorySummaryView[]{
    let from=1
    const {history,story}=this.app.view(branch),state=this.app.repo.read()
    return coveringSummaries(state,story,history).map(row=>{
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
    const connection=auxiliaryConnection(this.auxiliary),state=this.app.repo.read(),{configuration,history,story}=this.app.view(branch)
    const summaries=coveringSummaries(state,story,history),index=summaries.findIndex(row=>row.id===id),old=summaries[index]
    ensure(old&&configuration?.automaticMemory,'stale')
    const from=summaries.slice(0,index).reduce((sum,row)=>sum+row.sources.length,0)
    const parts=chapterParts(state,old)
    const messages=parts.length?chapterRequest(parts.map(row=>row.text),connection.systemRole):
      summaryRequest(this.lines(history).slice(from,from+old.sources.length),this.earlier(summaries.slice(0,index),connection),connection.systemRole)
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
  private due(branch:string,{owner,room}:Pressure):Due{
    const connection=this.permitted(owner),state=this.app.repo.read(),{configuration,history,story}=this.app.view(branch)
    const lines=this.lines(history)
    // The reply needs room too, and so does what the memory already says.
    const space=requestSpace(connection)
    const summaries=coveringSummaries(state,story,history),covered=summaries.reduce((sum,row)=>sum+row.sources.length,0)
    const ranges=summaryRanges(history,lines.map(line=>lineCost(line,connection.counter)),covered,room*keptShare,Math.min(requestTokens,Math.floor(space/2)),lines.map(lineSize))
    const next=ranges[0]
    return {connection,ranges,enabled:configuration?.automaticMemory===true,
      next:next&&{from:next.from,sources:history.slice(next.from,next.to).map((row:Revision)=>row.id),
        ...this.request(connection,lines.slice(next.from,next.to),this.earlier(summaries,connection),factsAt(state,story,history.slice(0,next.from)))}}
  }
  /** Asks for the facts too where the connection has room for them. */
  private request(connection:Connected,lines:StoryLine[],earlier:string[],all:StoryFact[]):Pick<Job,'messages'|'facts'>{
    const {counter,systemRole,profile,maxOutput}=connection,text=lines.map(line=>line.name+' '+storyText(line.text)).join('\n')
    const known=selectFacts(all,text,rows=>counter.output(rows)<=requestSpace(connection)/8)
    const messages=factsRequest(lines,earlier,known,systemRole),input=counter.input(messages)
    if(maxOutput<factsOutput||input+factsOutput>connection.space||input>(profile.inputCeiling??Infinity))
      return {messages:summaryRequest(lines,earlier,systemRole)}
    return {messages,facts:{known,all,source:[text,...earlier,...all.map(fact=>fact.title+' '+fact.text+' '+(fact.knows==='*'?'':fact.knows.join(' ')))].join('\n')}}
  }
  /** The oldest summaries to join, once all of them nearly fill their share of the prompt. */
  private chapter(branch:string,{limit}:Pressure,connection:Connected):Job|undefined{
    const state=this.app.repo.read(),{history,story}=this.app.view(branch)
    // One that is off takes no space, but it keeps its place: its neighbours are not one unbroken part of the story.
    const all=coveringSummaries(state,story,history)
    const rows=all.slice(0,all.findLastIndex(row=>row.use!=='never')+1)
      .map(summary=>({summary,cost:summary.use==='never'?0:connection.counter.output(summary.text),chapter:chapterParts(state,summary).length>0}))
    if(rows.reduce((sum,row)=>sum+row.cost,0)<limit*chapterAt)return undefined
    const range=chapterRange(rows,limit*chapterTo,Math.min(requestTokens,Math.floor(requestSpace(connection)/2)))
    const parts=range&&rows.slice(range.from,range.to)
    if(!parts||this.useless.has(parts.map(row=>row.summary.id).join()))return undefined
    return {parts:parts.map(row=>row.summary.id),cost:parts.reduce((sum,row)=>sum+row.cost,0),
      sources:parts.flatMap(row=>row.summary.sources),messages:chapterRequest(parts.map(row=>row.summary.text),connection.systemRole)}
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
  private async reply(owner:string,connection:Connected,messages:ReturnType<typeof summaryRequest>,signal:AbortSignal,output=minimumOutput){
    const reply=await auxiliaryText(this.auxiliary,owner,connection,messages,output,replyLimit,signal)
    signal.throwIfAborted()
    return reply
  }
  private async ask(owner:string,connection:Connected,messages:ReturnType<typeof summaryRequest>,signal:AbortSignal){
    const {text,finish}=await this.reply(owner,connection,messages,signal)
    const summary=finish==='stop'?parseSummary(text):undefined
    ensure(summary&&summary.length<=summaryTextLimit,'unusable-summary')
    return summary
  }
  private async askFacts(owner:string,connection:Connected,job:Job,facts:NonNullable<Job['facts']>,signal:AbortSignal){
    const {text,finish}=await this.reply(owner,connection,job.messages,signal,factsOutput),cut=finish==='length'
    const read=finish==='stop'||cut?readFactsReply(text,{...facts,sources:job.sources,cut,id:randomUUID}):undefined
    // A list that ends early does no harm: what it does not mention stays as it was. A summary that ends early does.
    ensure(read&&read.summary.length<=summaryTextLimit&&(read.facts||!cut),'unusable-summary')
    return read
  }
  /** Looks for facts that the new summary proves wrong. Without a usable answer the list stays as it is. */
  private async review(branch:string,owner:string,connection:Connected,saved:string,job:Job,summary:string,facts:StoryFact[],signal:AbortSignal){
    if(facts.length<2)return
    let status='saved'
    try{
      const {history}=this.app.view(branch),places=new Map(history.map((row,index)=>[row.id,index+1])),position=(source:string)=>places.get(source)??0
      const known=selectFacts(facts,summary,rows=>connection.counter.output(rows)<=requestSpace(connection)/3,20_000)
      const {text,finish}=await this.reply(owner,connection,reviewRequest(known,summary,position,connection.systemRole),signal)
      ensure(finish==='stop','unusable-review')
      const reviewed=readReview(text,{known,all:facts,summary,last:job.sources.at(-1)!,position}),changes=changedFacts(job.facts!.all,reviewed)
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
      const {history,story}=this.app.view(branch)
      return coveringSummaries(this.app.repo.read(),story,history).map(row=>row.id)
    }
    if(job.parts){
      // The owner may have changed or turned off one of them meanwhile. A chapter would bring its old text back.
      const ids=current(),at=ids.indexOf(job.parts[0]!)
      if(at<0||job.parts.some((id,index)=>ids[at+index]!==id))return
    }
    // A changed branch simply has no use for it; the next round reads the story as it is then.
    const id=randomUUID(),facts=read?.facts&&{id:randomUUID(),changes:changedFacts(job.facts!.all,read.facts)}
    // A saved summary that the story does not use would be asked for again without end.
    if(this.app.summarize(branch,{id,sources:job.sources,text,origin:'model'},facts)==='published'){
      ensure(current().includes(id),'unusable-summary')
      if(facts)await this.review(branch,owner,connection,facts.id,job,text,read.facts!,signal)
    }else{
      const pressure=this.pressures.get(branch)
      if(pressure)pressure.refused=jobKey(job)
    }
  }
}
