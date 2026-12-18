import {fallback,type LorebookPin,type LorebookState,type TokenEstimator} from '@tavern/core'
import {count,limit,meter,resolve,valid} from './projection.ts'

export type LoreSelection={
  readonly pins:readonly LorebookPin[]
  readonly budget:number
}
export type AuthorizedScan={
  readonly ancestry:readonly string[] // oldest first, already selected, accepted and audience-filtered
  readonly current?:string
}
export type SimulationLine={
  readonly kind:'selected'|'sibling'|'discarded'|'candidate'|'private'|'reasoning'
  readonly text:string
}
type Rule=ReturnType<typeof resolve>[number]
type Placement=NonNullable<Rule['target']>
type Identity=Pick<Rule,'book'|'revision'|'entry'>
export type ProposedLoreBlock=Identity & {placement:Placement;content:string;cost:number}
export type LoreDecision=Identity & {
  pinIndex:number;order:number;placement:Placement|null;cost:number|null
  reason:'disabled'|'unsupported'|'no-match'|'selective-mismatch'|'included'|'budget-excluded'
  unsupported:Rule['unsupported']
  blocking:Rule['blocking'] // exact field paths that make the entry unsupported
  evidence:Pick<Rule,'constant'|'selective'|'logic'|'caseSensitive'|'whole'|'scanDepth'> & {
    primaryMatched:boolean|null;secondaryMatches:number|null;secondaryCount:number
  }
}
export type LorePlan={budget:number;used:number;blocks:ProposedLoreBlock[];trace:LoreDecision[]}

// Literal search, checking both neighbors at every occurrence, including overlapping matches.
const leftWord=/[\p{L}\p{M}\p{N}\p{Pc}]$/u
const rightWord=/^[\p{L}\p{M}\p{N}\p{Pc}]/u
function contains(line:string,key:string,whole:boolean){
  for(let at=line.indexOf(key);at>=0;at=line.indexOf(key,at+1)){
    const end=at+key.length
    if(!whole||(!leftWord.test(line.slice(Math.max(0,at-2),at))&&!rightWord.test(line.slice(end,end+2))))return true
  }
  return false
}

function evaluate(rule:Rule,lines:string[],lower:string[],charge:(units:number)=>void,counter:TokenEstimator):LoreDecision{
  const {book,revision,entry,index,order,target,unsupported,blocking,content,primary,secondary,
    constant,selective,logic,caseSensitive,whole,scanDepth}=rule
  const cost=target?count(counter.message({role:target.role,content})):null
  valid(cost!==0)
  const evidence:LoreDecision['evidence']={constant,selective,logic,caseSensitive,whole,scanDepth,
    primaryMatched:null,secondaryMatches:null,secondaryCount:secondary.length}
  const decision=(reason:LoreDecision['reason'])=>({book,revision,entry,pinIndex:index,order,
    placement:target,cost,unsupported,blocking,evidence,reason})
  if(!rule.enabled)return decision('disabled')
  if(unsupported)return decision('unsupported')
  if(constant)return decision('included')
  const normalize=(text:string)=>caseSensitive?text:text.toLowerCase()
  const recent=(caseSensitive?lines:lower).slice(Math.max(0,lines.length-scanDepth))
  const size=recent.reduce((sum,line)=>sum+line.length+1,0)
  charge(size*(primary.length+secondary.length))
  const matches=(key:string)=>{
    const literal=normalize(key.normalize('NFC'))
    return recent.some(line=>contains(line,literal,whole))
  }
  evidence.primaryMatched=primary.some(matches)
  if(!evidence.primaryMatched)return decision('no-match')
  if(selective&&secondary.length){
    const hits=secondary.filter(matches).length
    evidence.secondaryMatches=hits
    const any=hits>0,all=hits===secondary.length
    if(![any,!all,!any,all][logic])return decision('selective-mismatch')
  }
  return decision('included')
}

export function planLore(snapshot:LorebookState,selection:LoreSelection,scan:AuthorizedScan,
  counter:TokenEstimator=fallback):LorePlan{
  const measure=meter()
  valid(selection&&scan&&Array.isArray(scan.ancestry)&&snapshot?.lorebooks&&snapshot.lorebookRevisions)
  valid(Object.keys(scan).every(key=>key==='ancestry'||key==='current'))
  valid(Object.keys(selection).every(key=>key==='pins'||key==='budget'))
  const budget=count(selection.budget)
  limit(scan.ancestry.length+Number(scan.current!==undefined)<=128)
  measure(scan)
  const sources=scan.current===undefined?[...scan.ancestry]:[...scan.ancestry,scan.current]
  const lines=sources.map(text=>{
    valid(typeof text==='string')
    limit(text.length<=8192)
    return text.normalize('NFC')
  })
  const lower=lines.map(line=>line.toLowerCase())
  const rules=resolve(snapshot,selection.pins,measure)
  rules.sort((a,b)=>b.order-a.order||a.index-b.index||(a.entry<b.entry?-1:1))
  let work=0,used=0
  const spent=new Map<string,number>()
  const charge=(units:number)=>limit((work+=units)<=32000000)
  const blocks:ProposedLoreBlock[]=[],trace:LoreDecision[]=[]
  for(const rule of rules){
    const decision=evaluate(rule,lines,lower,charge,counter)
    const {book,revision,entry,cost,placement}=decision
    if(decision.reason==='included'&&cost!==null&&placement){
      const bookUsed=spent.get(book)??0
      if(cost>budget-used||rule.bookBudget!==null&&cost>rule.bookBudget-bookUsed)decision.reason='budget-excluded'
      else {
        used+=cost
        spent.set(book,bookUsed+cost)
        blocks.push({book,revision,entry,placement,cost,content:rule.content})
      }
    }
    trace.push(decision)
  }
  const plan={budget,used,blocks,trace}
  limit(new TextEncoder().encode(JSON.stringify(plan)).length<=2*1024*1024)
  return plan
}

// Synthetic fixtures only. Real session authorization and ancestry resolution are outside this contract.
export function simulateLore(snapshot:LorebookState,selection:LoreSelection,fixture:readonly SimulationLine[],
  current?:string,counter:TokenEstimator=fallback):LorePlan{
  valid(Array.isArray(fixture))
  limit(fixture.length<=128)
  meter()(fixture)
  const ancestry:string[]=[]
  for(const line of fixture){
    valid(line&&typeof line.text==='string'&&Object.keys(line).length===2)
    limit(line.text.length<=8192)
    if(line.kind==='selected')ancestry.push(line.text)
    else valid(['sibling','discarded','candidate','private','reasoning'].includes(line.kind))
  }
  return planLore(snapshot,selection,current===undefined?{ancestry}:{ancestry,current},counter)
}
