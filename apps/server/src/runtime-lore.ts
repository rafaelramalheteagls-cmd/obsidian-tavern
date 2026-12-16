import {ensure,parseOmp,type Repository,type Revision,type RuntimeLore,type SessionConfiguration,type State,type TokenEstimator} from '@tavern/core'
import {planLore} from '@tavern/lore-engine'
import {historicalOmp,ompSource} from './omp-history.ts'

export function loreSources(repo:Repository,state:State,config:SessionConfiguration|undefined,story:string,
  history:Revision[],excluded=false){
  if(!config?.loreConsent||excluded)return {}
  const pins=config.lorebooks
  ensure(config.session===story&&pins?.length&&repo.readLorebooks,'invalid-lorebook-binding')
  // Every supported rule reads the last 0..128 messages, independently of placement.
  const ancestry=history.slice(-128).map(row=>{
    ensure(row.story===story&&(row.role==='assistant'||row.role==='user'),'stale')
    if(row.attempt)ensure(state.attempts[row.attempt]?.status==='accepted','stale')
    if(row.role==='user')return row.text
    let source=row
    const seen=new Set<string>()
    while(source.kind==='edit'&&source.derived){
      ensure(!seen.has(source.id),'stale')
      seen.add(source.id)
      const parent=state.revisions[source.derived]
      ensure(parent&&parent.story===story&&parent!==source,'stale')
      source=parent
    }
    const attempt=ompSource(state,source)
    const contract=historicalOmp(attempt,attempt?.compilation?.policy==='preset-3.4'?repo.readPresets?.():undefined)
    if(!contract){
      ensure(!/<\/?obs_/i.test(row.text),'invalid-lore-input')
      return row.text
    }
    ensure(row.text.length<=8192,'lore-plan-limit')
    const parsed=parseOmp(row.text,contract)
    ensure(parsed.structure==='valid','invalid-lore-input')
    return parsed.elements.flatMap(part=>part.kind==='prose'?[row.text.slice(part.span.start,part.span.end)]:[]).join('\n')
  })
  return {loreInput:{consent:config.loreConsent,pins,ancestry,books:repo.readLorebooks()}}
}

export function runtimePlan(context:ReturnType<typeof loreSources>,counter:TokenEstimator){
  const input=context.loreInput
  if(!input)return
  const {consent,pins,books,ancestry}=input
  const plan=planLore(books,{pins,budget:512},{ancestry},counter)
  const blocks=plan.blocks.map((block,index)=>({...block,id:'lore/runtime/'+index}))
  function finish(trace:{id:string;position:number|null;reason:string}[],blocked:boolean):{runtimeLore:RuntimeLore}{
    const rows=new Map(trace.map(row=>[row.id,row]))
    let index=0
    const decisions=plan.trace.map(({book,revision,entry,reason,cost,placement,order,unsupported,evidence})=>{
      const row=reason==='included'?rows.get(blocks[index++]!.id):undefined
      const position=blocked?null:row?.position??null
      const final=reason!=='included'?reason==='unsupported'&&unsupported==='placement'?'placement-excluded':reason:
        !row?'placement-excluded':row.reason==='budget'?'shared-budget':blocked?'blocked':'included'
      return {book,revision,entry,reason,cost,placement,order,position,final,
        match:evidence.constant?'constant':evidence.primaryMatched?'keyword':'none',unsupported}
    })
    return {runtimeLore:{consent,pins,budget:plan.budget,used:plan.used,decisions}}
  }
  return {blocks,finish}
}
