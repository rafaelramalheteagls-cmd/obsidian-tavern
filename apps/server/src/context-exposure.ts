import type {ContextExposureReport,ExposureComponent} from '@tavern/contracts'
import {fallback,matches,type Guard,type Repository} from '@tavern/core'
import {exposeFacts} from '@tavern/memory-engine'
import {authorNoteId,automaticMemoryId,factsId,guidanceId,manualMemoryId,passagesId,worldStateId} from '@tavern/prompt-engine'
import {inspectArtifact,type InspectionTarget} from './inspection-artifact.ts'
import {planWithOrigin} from './planner.ts'
import type {prepareGeneration} from './prepare-generation.ts'
import type {WorldShadow} from './world-shadow.ts'

type Kind=ExposureComponent['kind']
const tracker=/<(obs_[a-z0-9_]+)>[\s\S]*?<\/\1>/gi
/** The part of the app a block of the request comes from. */
function kindOf(id:string,category:string,preset:boolean,draft:boolean):Kind{
  if(category==='history')return id.startsWith('opening/')?'opening':'history'
  if(category==='state')return id===automaticMemoryId?'summaries':id===factsId?'facts':id===passagesId?'passages':id===worldStateId?'world':id===manualMemoryId||id.startsWith('memory/')?'manual-memory':'app'
  if(category==='lorebook'||category==='persona')return category
  if(category==='character')return id==='session/opening'||id==='card/firstMessage'?'opening':'character'
  if(id===authorNoteId)return 'note'
  // In a draft this is the app's rule about what the persona knows, and not something the owner asked.
  if(id===guidanceId)return draft?'app':'guidance'
  return category==='modules'||category==='protocol'?preset?'preset':'app':'other'
}
const originOf=(kind:Kind):ExposureComponent['origin']=>['history','trackers','opening','facts','passages','world'].includes(kind)?'exact':kind==='summaries'?'probable':'unknown'

/**
 * Which facts of the memory are in the next request, and through which part of it, for the Inspector alone. Nothing is stored, sent or put in a
 * prompt, and generation never calls this. It follows origins and does not search for similar words.
 */
export class ContextExposure{
  constructor(private repo:Repository,private world:WorldShadow,readonly on:()=>boolean){}
  async inspect(guard:Guard,prepared:ReturnType<typeof prepareGeneration>,target:InspectionTarget):Promise<ContextExposureReport>{
    const started=performance.now(),{context,settings,inspection}=prepared
    const {plan,origin}=planWithOrigin(context,settings.contextLimit,settings.output,settings.estimator,settings)
    // The same input always gives the same plan. Anything else would describe another request.
    if(plan.digest!==inspection.digest)return {status:'stale'}
    if('dispatchEligible' in plan&&!plan.dispatchEligible)return {status:'blocked'}
    const {pro}=inspectArtifact(plan,context,settings,target,'exposure')
    const {state,view,hidden,people,knowledge}=await this.world.knownIn(guard.branch)
    if(!matches(view.guard,guard)||!this.world.live(guard))return {status:'stale'}
    const history=view.history,places=new Map(history.map((row,index)=>[row.id,index+1])),texts=new Map(context.history.map(row=>[row.id,row.text]))
    const canonical=pro.canonical??plan.messages,sources=pro.canonicalSources??[],costs=pro.canonicalCosts??[],counter=settings.estimator??fallback
    const at=new Map((pro.projectedSources??[]).flatMap((rows,index)=>rows.map(row=>[row.id,index+1] as const)))
    const components=new Map<Kind,ExposureComponent>(),messages:{id:string;at:number;changed?:true}[]=[]
    const add=(kind:Kind,tokens:number,items=1)=>{
      const row=components.get(kind)??{kind,items:0,tokens:0,origin:originOf(kind)}
      row.items+=items;row.tokens+=tokens
      components.set(kind,row)
      return row
    }
    for(const [index,rows] of sources.entries())for(const {id,category} of rows){
      const kind=kindOf(id,category,'binding' in plan,context.operation==='impersonate'),row=add(kind,costs[index]??0),content=canonical[index]?.content??''
      if(kind!=='history')continue
      // A reply being continued has no turn of its own: it is the newest message.
      const message=id==='locked-prefix'?history.at(-1)?.id:id.replace(/^turn\//,''),place=message&&places.get(message)
      if(!message||!place)continue
      const saved=id==='locked-prefix'?context.prefix:texts.get(message)
      messages.push({id:message,at:at.get(id)??0,...(saved===content?{}:{changed:true as const})})
      row.places=[...row.places??[],place]
      const blocks=content.match(tracker)
      if(blocks){
        const inside=add('trackers',counter.output(blocks.join('\n')))
        inside.inside=true;inside.places=[...inside.places??[],place]
      }
    }
    // One block of the request can hold many of these.
    const details=(kind:Kind,items:number,from:readonly string[])=>{
      const row=components.get(kind)
      if(row){row.items=items;row.places=[...new Set(from.flatMap(id=>places.get(id)??[]))].sort((a,b)=>a-b)}
    }
    details('summaries',origin.summaries.length,origin.summaries.flatMap(row=>row.sources))
    details('facts',origin.facts.length,origin.facts.map(row=>row.source))
    details('passages',origin.passages.length,origin.passages.map(row=>row.source))
    if(origin.world)details('world',origin.world.length,origin.world.flatMap(row=>row.sources))
    const lore=components.get('lorebook')
    if(lore&&'runtimeLore' in plan&&plan.runtimeLore){
      const books=this.repo.readLorebooks?.().lorebookRevisions
      lore.names=[...new Set(plan.runtimeLore.decisions.flatMap(row=>row.final==='included'?books?.[row.revision]?.details.name??[]:[]))]
    }
    const own=new Set([...context.automaticMemory??[],...context.tighterMemory?.automaticMemory??[]].filter(row=>row.origin==='owner').map(row=>row.id))
    const {facts,conflicts}=exposeFacts(state,view.story,history,{messages,facts:origin.facts,passages:origin.passages,
      summaries:origin.summaries.map(row=>({...row,...(own.has(row.id)?{own:true as const}:{})}))},hidden)
    const {budget}=plan,ledger='ledger' in plan?plan.ledger:undefined,named=[...components.values()]
    const speaker=context.operation==='impersonate'?context.persona?.revision.fields.name:context.character?.fields.kind==='character'?context.character.fields.name:undefined
    const listed=new Set(knowledge.people.map(row=>row.name))
    return {status:'ready',guard:view.guard,mode:context.operation,...(speaker?{speaker}:{}),sent:facts,conflicts,components:named,
      // Also those of whom nothing is recorded: that is what the owner wants to see.
      knowledge:{...knowledge,people:[...knowledge.people,...people.filter(name=>!listed.has(name)).map(name=>({name,knows:[],before:[],maybe:[],similar:[]}))]},
      budget:{input:budget.input,limit:ledger?.inputLimit??budget.contextLimit-budget.output-budget.margin,contextLimit:budget.contextLimit,output:budget.output,margin:budget.margin,
        reasoning:ledger?.reasoning??0,overhead:budget.input-named.reduce((sum,row)=>sum+(row.inside?0:row.tokens),0)},
      elapsedMs:performance.now()-started}
  }
}
