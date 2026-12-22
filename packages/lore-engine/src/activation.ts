import {fallback,passesLoreFilter,type LoreIdentity,type LorebookPin,type LorebookState,type TokenEstimator} from '@tavern/core'
import {count,limit,meter,resolve,sourceNames,triggerNames,valid,type Matcher,type SourceName} from './projection.ts'
import {testRegex} from './regex.ts'

export {triggerNames,sourceNames,type SourceName}
export type LoreTrigger=typeof triggerNames[number]
export const recursionStepLimit=10
export type LoreSelection={
  readonly pins:readonly LorebookPin[]
  readonly budget:number
  // Recursive scanning over admitted content. Off unless enabled; steps are bounded.
  readonly recursion?:{readonly enabled:boolean;readonly maxSteps:number}
  // Replaces the built-in default scan depth; book and entry values still take precedence.
  readonly scanDepth?:number|null
  // Prompt input left for the whole request. Entries that ignore the lore budget still never exceed it.
  readonly ceiling?:number
}
// One accepted generation on the selected path and the entries it actually placed in the prompt.
export type LoreEffect={readonly at:number;readonly observedAt?:number;readonly entries:readonly {readonly entry:string;readonly sticky:boolean}[]}
// Only the server's historical OMP projection produces this variant. Synthetic and
// ordinary chat input retain the existing 8,192-unit line limit.
export const loreSearchLineLimit=8192
export const verifiedOmpLoreSearchLimit=16_384
export type LoreScanLine=string|null|Readonly<{verifiedOmpProse:string}>
export type AuthorizedScan={
  readonly ancestry:readonly LoreScanLine[] // oldest first; null is never an empty match target
  readonly current?:string
  readonly trigger?:LoreTrigger
  readonly identity?:LoreIdentity // who is in the chat, for entries that apply only to some characters, tags or personas
  readonly sources?:Partial<Record<SourceName,string>>
  readonly effects?:readonly LoreEffect[]
  readonly position?:number // absolute chat length, for delay, sticky and cooldown; defaults to the scanned count
  readonly seed?:string // probability and inclusion-group rolls are deterministic for a seed and position
}
export type SimulationLine={
  readonly kind:'selected'|'sibling'|'discarded'|'candidate'|'private'|'reasoning'
  readonly text:string
}
type Rule=ReturnType<typeof resolve>[number]
type Placement=NonNullable<Rule['target']>
type Identity=Pick<Rule,'book'|'revision'|'entry'>
export type ProposedLoreBlock=Identity & {placement:Placement;content:string;cost:number;order:number}
export type LoreReason='disabled'|'unsupported'|'trigger-mismatch'|'filtered'|'delayed'|'cooldown'|'recursion-delayed'|'no-match'|
  'selective-mismatch'|'probability'|'group-lost'|'included'|'budget-excluded'
export type LoreMatch='constant'|'keyword'|'sticky'|'recursion'
export type LoreDecision=Identity & {
  pinIndex:number;order:number;placement:Placement|null;cost:number|null
  reason:LoreReason
  match:LoreMatch|null
  step:number|null // scan step that activated the entry; 0 is the chat scan, later steps are recursive
  unsupported:Rule['unsupported']
  blocking:Rule['blocking'] // exact field paths that make the entry unsupported
  evidence:Pick<Rule,'constant'|'selective'|'logic'|'caseSensitive'|'whole'|'scanDepth'> & {
    primaryMatched:boolean|null;secondaryMatches:number|null;secondaryCount:number
  }
}
export type LorePlan={budget:number;used:number;blocks:ProposedLoreBlock[];trace:LoreDecision[]}

// Literal search, checking both neighbors at every occurrence, including overlapping matches.
// The native search finds the first occurrence; whole-word checks then visit every later overlapping occurrence
// with a KMP automaton, so one key costs O(line + key) instead of O(occurrences x key).
const leftWord=/[\p{L}\p{M}\p{N}\p{Pc}]$/u
const rightWord=/^[\p{L}\p{M}\p{N}\p{Pc}]/u
export function failureTable(key:string){
  const fail=new Int32Array(key.length)
  for(let i=1,k=0;i<key.length;i++){
    while(k>0&&key[i]!==key[k])k=fail[k-1]!
    if(key[i]===key[k])k++
    fail[i]=k
  }
  return fail
}
export function contains(line:string,key:string,whole:boolean,fail:()=>Int32Array=()=>failureTable(key),spend:(units:number)=>void=()=>{}){
  const first=line.indexOf(key)
  if(first<0)return false
  if(!whole)return true
  const bounded=(at:number)=>{
    const end=at+key.length
    return !leftWord.test(line.slice(Math.max(0,at-2),at))&&!rightWord.test(line.slice(end,end+2))
  }
  if(bounded(first))return true
  if(key.length===0)return false
  spend(line.length-first)
  const table=fail()
  let k=table[key.length-1]!
  for(let i=first+key.length;i<line.length;i++){
    const char=line[i]
    while(k>0&&char!==key[k])k=table[k-1]!
    if(char===key[k])k++
    if(k===key.length){
      if(bounded(i-key.length+1))return true
      k=table[k-1]!
    }
  }
  return false
}

// Deterministic roll in [0,1): FNV-1a with a final avalanche. No ambient randomness reaches a plan.
function roll(...parts:string[]){
  let hash=0x811c9dc5
  const text=parts.join('\u0000')
  for(let i=0;i<text.length;i++){hash^=text.charCodeAt(i);hash=Math.imul(hash,0x01000193)}
  hash^=hash>>>16;hash=Math.imul(hash,0x85ebca6b);hash^=hash>>>13;hash=Math.imul(hash,0xc2b2ae35);hash^=hash>>>16
  return (hash>>>0)/4294967296
}

type Corpus={text:(string|null)[];lower:(string|null)[]}
type State={rule:Rule;decision:LoreDecision;primary:boolean[];secondary:boolean[];done:boolean;held:boolean;matched:LoreMatch|null}

export function planLore(snapshot:LorebookState,selection:LoreSelection,scan:AuthorizedScan,
  counter:TokenEstimator=fallback):LorePlan{
  const measure=meter()
  valid(selection&&scan&&Array.isArray(scan.ancestry)&&snapshot?.lorebooks&&snapshot.lorebookRevisions)
  valid(Object.keys(scan).every(key=>['ancestry','current','trigger','sources','effects','position','seed','identity'].includes(key)))
  valid(Object.keys(selection).every(key=>['pins','budget','recursion','scanDepth','ceiling'].includes(key)))
  const budget=count(selection.budget)
  const ceiling=selection.ceiling===undefined?Infinity:count(selection.ceiling)
  valid(budget<=ceiling)
  const recursion=selection.recursion
  valid(recursion===undefined||typeof recursion==='object'&&recursion!==null&&typeof recursion.enabled==='boolean'&&
    Object.keys(recursion).length===2)
  const maxSteps=recursion?.enabled?count(recursion.maxSteps):0
  limit(maxSteps<=recursionStepLimit)
  const defaultDepth=selection.scanDepth===undefined||selection.scanDepth===null?6:count(selection.scanDepth)
  limit(defaultDepth<=128)
  limit(scan.ancestry.length+Number(scan.current!==undefined)<=128)
  measure(scan)
  valid(scan.trigger===undefined||triggerNames.includes(scan.trigger))
  valid(scan.identity===undefined||typeof scan.identity==='object'&&scan.identity!==null&&Object.keys(scan.identity).length===3&&
    [scan.identity.character,scan.identity.tag,scan.identity.persona].every(list=>Array.isArray(list)&&list.every(name=>typeof name==='string')))
  valid(scan.seed===undefined||typeof scan.seed==='string')
  const sources=scan.sources??{}
  valid(typeof sources==='object'&&sources!==null&&Object.entries(sources).every(([name,text])=>
    (sourceNames as readonly string[]).includes(name)&&typeof text==='string'))
  const lines=(scan.current===undefined?[...scan.ancestry]:[...scan.ancestry,scan.current]).map(text=>{
    if(text===null)return null
    if(typeof text==='string'){
      limit(text.length<=loreSearchLineLimit)
      return text.normalize('NFC')
    }
    valid(text&&typeof text.verifiedOmpProse==='string'&&Object.keys(text).length===1)
    limit(text.verifiedOmpProse.length<=verifiedOmpLoreSearchLimit)
    return text.verifiedOmpProse.normalize('NFC')
  })
  const now=scan.position===undefined?lines.length:count(scan.position)
  valid(now>=lines.length)
  const seed=(scan.seed??'')+'\u0000'+now
  // Most recent fresh activation per entry, from accepted generations on this path only.
  const started=new Map<string,number>()
  valid(scan.effects===undefined||Array.isArray(scan.effects))
  limit((scan.effects?.length??0)<=1024)
  const evaluated=new Set<number>()
  for(const effect of scan.effects??[]){
    valid(effect&&Number.isSafeInteger(effect.at)&&effect.at>=0&&effect.at<now&&Array.isArray(effect.entries))
    const observed=effect.observedAt??effect.at
    valid(Number.isSafeInteger(observed)&&observed>=effect.at&&observed<=now)
    evaluated.add(observed)
    for(const item of effect.entries){
      valid(item&&typeof item.entry==='string'&&typeof item.sticky==='boolean')
      if(!item.sticky&&(started.get(item.entry)??-1)<effect.at)started.set(item.entry,effect.at)
    }
  }
  const evaluations=[...evaluated].sort((a,b)=>a-b)
  // onEnded runs at the first evaluation at or beyond the sticky deadline,
  // not at a hypothetical evaluation in a skipped chat position.
  function cooldownStart(deadline:number){
    let low=0,high=evaluations.length
    while(low<high){
      const mid=(low+high)>>>1
      if(evaluations[mid]!<deadline)low=mid+1
      else high=mid
    }
    return evaluations[low]??now
  }
  const corpus=(texts:(string|null)[]):Corpus=>({text:texts,lower:texts.map(line=>line?.toLowerCase()??null)})
  const sourceCorpus=new Map(Object.entries(sources).map(([name,text])=>{
    limit(text.length<=65536)
    return [name,corpus([text.normalize('NFC')])]
  }))
  const rules=resolve(snapshot,selection.pins,measure,defaultDepth)
  rules.sort((a,b)=>b.order-a.order||a.index-b.index||(a.entry<b.entry?-1:1))
  // Work meters: literal units are characters visited (line plus key length per key and line set); regex units
  // are simulated NFA thread steps. Either limit ends the plan with lore-plan-limit instead of stalling.
  let work=0,regexWork=0,used=0
  const charge=(units:number)=>limit((work+=units)<=32000000)
  const chargeRegex=(units:number)=>limit((regexWork+=units)<=64000000)
  const spent=new Map<string,number>()
  const blocks:ProposedLoreBlock[]=[]
  const trigger=scan.trigger??'normal'

  const states:State[]=rules.map(rule=>{
    const {book,revision,entry,index,order,target,unsupported,blocking,content,secondary,
      constant,selective,logic,caseSensitive,whole,scanDepth}=rule
    const cost=target?count(counter.message({role:target.role,content})):null
    valid(cost!==0)
    const decision:LoreDecision={book,revision,entry,pinIndex:index,order,placement:target,cost,unsupported,blocking,
      reason:'no-match',match:null,step:null,
      evidence:{constant,selective,logic,caseSensitive,whole,scanDepth,primaryMatched:null,secondaryMatches:null,secondaryCount:secondary.length}}
    const state:State={rule,decision,primary:rule.primary.map(()=>false),secondary:secondary.map(()=>false),done:true,held:false,matched:null}
    const start=started.get(entry)
    // Reference windows are half-open: an effect started at L covers positions L+1 .. L+N-1 (end = L+N excluded).
    state.held=rule.sticky>0&&start!==undefined&&now-start<rule.sticky
    if(!rule.enabled)decision.reason='disabled'
    else if(unsupported)decision.reason='unsupported'
    else if(rule.triggers&&!rule.triggers.includes(trigger))decision.reason='trigger-mismatch'
    else if(rule.filter.length&&!passesLoreFilter(rule.filter,scan.identity))decision.reason='filtered'
    else if(now<rule.delay)decision.reason='delayed'
    else if(!state.held&&rule.cooldown>0&&start!==undefined&&now-(rule.sticky>0?cooldownStart(start+rule.sticky):start)<rule.cooldown)decision.reason='cooldown'
    else state.done=false
    return state
  })

  const tables=new Map<string,Int32Array>()
  const table=(key:string)=>()=>{
    let known=tables.get(key)
    if(!known){charge(key.length);known=failureTable(key);tables.set(key,known)}
    return known
  }
  function scanKeys(state:State,lines:Corpus){
    const {rule}=state
    const recent=rule.caseSensitive?lines.text:lines.lower
    const size=recent.reduce((sum,line)=>sum+(line===null?0:line.length+1),0)
    const test=(matcher:Matcher)=>{
      if(matcher.regex){
        const regex=matcher.regex
        return lines.text.some(line=>line!==null&&testRegex(regex,line,chargeRegex))
      }
      const literal=(rule.caseSensitive?matcher.key:matcher.key.toLowerCase()).normalize('NFC')
      // Native search over the text plus the key; a whole-word automaton pass is charged only when it runs.
      charge(size+literal.length)
      return recent.some(line=>line!==null&&contains(line,literal,rule.whole,table(literal),charge))
    }
    rule.primary.forEach((matcher,index)=>{if(!state.primary[index])state.primary[index]=test(matcher)})
    rule.secondary.forEach((matcher,index)=>{if(!state.secondary[index])state.secondary[index]=test(matcher)})
  }
  function activation(state:State):LoreMatch|null{
    const {rule,decision}=state
    if(state.held)return 'sticky'
    if(rule.constant)return 'constant'
    const evidence=decision.evidence
    evidence.primaryMatched=state.primary.some(Boolean)
    if(!evidence.primaryMatched){decision.reason='no-match';return null}
    if(rule.selective&&rule.secondary.length){
      const hits=state.secondary.filter(Boolean).length
      evidence.secondaryMatches=hits
      const any=hits>0,all=hits===rule.secondary.length
      if(![any,!all,!any,all][rule.logic]){decision.reason='selective-mismatch';return null}
    }
    return 'keyword'
  }
  // Reference getScore: matched primary keys, plus matched secondary keys only under AND ANY, or AND ALL when all match.
  function score(state:State){
    const {rule}=state
    if(!rule.primary.length)return 0
    const primary=state.primary.filter(Boolean).length,secondary=state.secondary.filter(Boolean).length
    if(rule.secondary.length&&(rule.logic===0||rule.logic===3&&secondary===rule.secondary.length))return primary+secondary
    return primary
  }

  // Inclusion groups, in the reference order: sticky members keep the group, a winner from an earlier step closes
  // it, opted-in members that score below the best are removed, then override (highest order) or a weighted roll.
  // Tavern has no global scoring switch, so an unset member does not score.
  const winners=new Set<string>()
  function contest(candidates:State[]){
    const lost=new Set<State>()
    const groups=new Map<string,State[]>()
    for(const state of candidates)for(const name of state.rule.groups){
      charge(1)
      const members=groups.get(name)
      if(members)members.push(state)
      else groups.set(name,[state])
    }
    const scores=new Map<State,number>()
    const cachedScore=(state:State)=>{
      const known=scores.get(state)
      if(known!==undefined)return known
      charge(state.primary.length+state.secondary.length)
      const value=score(state)
      scores.set(state,value)
      return value
    }
    for(const [name,group] of groups){
      charge(group.length)
      let members=group.filter(state=>!lost.has(state))
      if(members.length===0)continue
      if(members.some(state=>state.matched==='sticky')){
        for(const state of members)if(state.matched!=='sticky')lost.add(state)
        continue
      }
      if(winners.has(name)){members.forEach(state=>lost.add(state));continue}
      if(members.some(state=>state.rule.groupScoring===true)){
        const best=Math.max(...members.map(cachedScore))
        for(const state of members)if(state.rule.groupScoring===true&&cachedScore(state)<best)lost.add(state)
        members=members.filter(state=>!lost.has(state))
      }
      if(members.length<=1)continue
      let winner=members.find(state=>state.rule.groupOverride)
      if(!winner){
        const total=members.reduce((sum,state)=>sum+state.rule.groupWeight,0)
        let pick=roll(seed,'group',name)*total
        winner=members.find(state=>(pick-=state.rule.groupWeight)<0)??members[0]!
      }
      for(const state of members)if(state!==winner)lost.add(state)
    }
    for(const state of lost){state.decision.reason='group-lost';state.done=true}
    return candidates.filter(state=>!lost.has(state))
  }
  function admit(state:State){
    const {rule,decision}=state
    const cost=decision.cost!,bookUsed=spent.get(rule.book)??0
    state.done=true
    if(cost>ceiling-used||!rule.ignoreBudget&&(cost>budget-used||rule.bookBudget!==null&&cost>rule.bookBudget-bookUsed)){
      decision.reason='budget-excluded'
      return false
    }
    used+=cost
    spent.set(rule.book,bookUsed+cost)
    decision.reason='included'
    blocks.push({book:rule.book,revision:rule.revision,entry:rule.entry,placement:rule.target!,cost,content:rule.content,order:rule.order})
    return true
  }

  // delayUntilRecursion levels are ordered buckets, as in the reference: the lowest level opens with the first
  // recursive step and the next one opens only when a step admits nothing new to recurse on. Every step, including
  // a level change, counts against maxSteps. Without recursion, delayed entries never activate.
  const levels=[...new Set(states.filter(state=>!state.done&&state.rule.recursionLevel>0).map(state=>state.rule.recursionLevel))]
    .sort((a,b)=>a-b)
  let level=levels.shift()??0
  let fresh=corpus(lines)
  for(let step=0;;step++){
    const candidates:State[]=[]
    for(const state of states){
      if(state.done)continue
      const {rule,decision}=state
      // Window lines differ per entry; recursion text is shared by every recursive step.
      if(step===0){
        const depth=rule.scanDepth
        scanKeys(state,{text:fresh.text.slice(Math.max(0,fresh.text.length-depth)),lower:fresh.lower.slice(Math.max(0,fresh.lower.length-depth))})
        for(const name of rule.sources)scanKeys(state,sourceCorpus.get(name)??corpus([]))
      }else{
        if(rule.excludeRecursion||!rule.recursive)continue
        scanKeys(state,fresh)
      }
      // A held sticky entry is not delayed, as in the reference.
      if(rule.recursionLevel>(step===0?0:level)&&!state.held){decision.reason='recursion-delayed';continue}
      const match=activation(state)
      if(!match)continue
      state.matched=step>0&&match==='keyword'?'recursion':match
      decision.match=state.matched
      decision.step=step
      candidates.push(state)
    }
    // Held entries first, then descending order: the same priority the reference uses for its budget.
    // As in the reference, groups are decided first and only their winners roll probability.
    // A winner that fails its roll leaves the group open for later steps.
    const rolled=contest(candidates).filter(state=>{
      const {rule,decision}=state
      if(state.matched!=='sticky'&&rule.probability!==null&&roll(seed,'probability',rule.entry)*100>=rule.probability){
        decision.reason='probability'
        state.done=true
        return false
      }
      for(const name of rule.groups)winners.add(name)
      return true
    })
    const admitted=rolled.sort((a,b)=>Number(b.held)-Number(a.held)).filter(admit)
    if(step>=maxSteps)break
    const feed=admitted.filter(state=>!state.rule.preventRecursion&&state.rule.recursive).map(state=>state.rule.content.normalize('NFC'))
    limit(feed.reduce((sum,text)=>sum+text.length,0)<=262144)
    if(!feed.length){
      if(!levels.length)break
      level=levels.shift()!
    }
    fresh=corpus(feed)
  }
  for(const state of states)if(state.decision.reason!=='included'&&state.decision.reason!=='budget-excluded'){
    state.decision.match=null
    state.decision.step=null
  }
  const plan={budget,used,blocks,trace:states.map(state=>state.decision)}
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
    limit(line.text.length<=loreSearchLineLimit)
    if(line.kind==='selected')ancestry.push(line.text)
    else valid(['sibling','discarded','candidate','private','reasoning'].includes(line.kind))
  }
  return planLore(snapshot,selection,current===undefined?{ancestry}:{ancestry,current},counter)
}


/** Runtime status of each saved entry in one revision: supported, or the exact fields that keep it inactive. */
export function entryStatus(snapshot:LorebookState,pin:LorebookPin){
  return resolve(snapshot,[pin],meter()).map(({entry,unsupported,blocking})=>({entry,unsupported,blocking}))
}
