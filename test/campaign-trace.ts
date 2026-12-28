import {knowersStated,unstatedKnowers,type StoryFact} from '../packages/core/src/index.ts'
import {readFactsReply} from '../packages/memory-engine/src/index.ts'
import {fold} from '../packages/memory-engine/src/passages.ts'
import type {MemoryRequest,Trace} from './campaign-run.ts'
import {personOf,plain} from './epistemic.ts'
import {forkedTurns,keyAt,replyText,type Campaign,type Change} from './fixtures/long-campaigns.ts'

// Says where in the memory each mistake of a campaign first appears, and whether the model or the engine made it.

export const stages=['extraction','processing','persistence','update','consolidation','selection'] as const
export type Stage=typeof stages[number]
export type Finding={stage:Stage;cause:'model'|'engine';fault:string;line:'main'|'branch';turn:number}
type Key=ReadonlyMap<string,Change>

/** Counts at one moment. Pairs are a private matter and a person of the cast. */
export type Counts={right:number;exposed:number;omitted:number;lost:number;private:number;open:number;matters:number;current:number;stale:number;untrue:number}
export const noCounts=():Counts=>({right:0,exposed:0,omitted:0,lost:0,private:0,open:0,matters:0,current:0,stale:0,untrue:0})
const sum=(a:Counts,b:Counts)=>Object.fromEntries(Object.entries(a).map(([key,value])=>[key,value+b[key as keyof Counts]])) as Counts
export const total=(rows:readonly Counts[])=>rows.reduce(sum,noCounts())
const share=(part:number,all:number)=>all?part/all:1
export const precision=(row:Counts)=>share(row.right,row.right+row.exposed)
export const coverage=(row:Counts)=>share(row.right,row.right+row.omitted+row.lost)

/** What is wrong in a list of facts, each as a short name that stays the same from one stage to the next. */
export function faultsOf(facts:readonly StoryFact[],key:Key,campaign:Pick<Campaign,'about'|'cast'|'never'>){
  const faults=new Set<string>(),counts=noCounts(),said=(fact:StoryFact)=>fold(fact.title+'. '+fact.text)
  for(const [id,change] of key){
    const mine=facts.filter(fact=>campaign.about[id]!.test(said(fact))),sent=mine.filter(fact=>!fact.unsure)
    // What is over may leave the list.
    if(change.over&&!sent.length)continue
    counts.matters++
    const current=sent.filter(fact=>change.now.test(said(fact)))
    if(current.length)counts.current++
    else{
      if(sent.length)counts.stale++
      faults.add((sent.length?'outdated ':mine.length?'held back ':'missing ')+id)
    }
    const listed=new Set<string>(),shown=current.length?current:sent
    for(const fact of shown)for(const name of fact.knows==='*'?campaign.cast:knowersStated(fact.knows)?fact.knows:[]){
      // A remark beside a name, such as "Duarte (through Rita)", still tells the prompt that this person knows.
      const person=personOf(name,campaign.cast)??personOf(name.replace(/\([^)]*\)/g,''),campaign.cast)
      if(person)listed.add(person);else faults.add('unclear '+id+': '+name)
    }
    const open=shown.some(fact=>fact.knows==='*'),blank=!open&&!shown.some(fact=>knowersStated(fact.knows))
    if(change.knows==='all'){
      if(shown.length&&!blank)for(const person of campaign.cast)if(!listed.has(person))faults.add('omitted '+id+': '+person)
      continue
    }
    counts.private++
    if(open){counts.open++;faults.add('open to all '+id)}
    for(const person of campaign.cast){
      if(change.knows.includes(person)){
        if(listed.has(person))counts.right++
        else if(!shown.length||blank){counts.lost++;if(blank&&shown.length)faults.add('nobody named '+id)}
        else{counts.omitted++;faults.add('omitted '+id+': '+person)}
      }else if(listed.has(person)){counts.exposed++;faults.add('exposed '+id+': '+person)}
    }
  }
  for(const {id,says,but} of campaign.never)if(facts.some(fact=>!fact.unsure&&says.test(fold(fact.text))&&!but?.test(fold(fact.text)))){
    counts.untrue++;faults.add('untrue '+id)
  }
  return {faults,counts}
}

const rowsOf=(text:string)=>text.split('\n').filter(row=>row.includes('|')).map(row=>row.replace(/^[\s*•-]+/,'').replace(/^\||\|\s*$/g,'').split('|').map(field=>field.replace(/\s+/g,' ').trim()))
/** Who a person reading the answer would take the field to mean, without the rules of the app. */
function meant(field:string,cast:readonly string[]):StoryFact['knows']{
  const text=field.replace(/\([^)]*\)/g,'').replace(/^known by:?\s*/i,'').trim(),named=cast.filter(person=>plain(text).split(' ').includes(plain(person)))
  if(/^(?:all|everyone|everybody|todos|todas)\b/i.test(text))return /except|but|exceto|menos/i.test(text)?cast.filter(person=>!named.includes(person)):'*'
  const others=text.split(/\s*[,;]\s*|\s+(?:and|e)\s+/i).map(part=>part.trim()).filter(part=>part&&!cast.some(person=>plain(part).split(' ').includes(plain(person))))
  return named.length||others.length?[...named,...others]:[unstatedKnowers]
}
/** The facts as the answer means them. Only the marks between the fields are read, so what differs afterwards was done by the app. */
export function literal(answer:string,before:readonly StoryFact[],listed:readonly (StoryFact|undefined)[],source:string,cast:readonly string[],review=false):StoryFact[]{
  const facts=new Map(before.map(fact=>[fact.id,fact]))
  let count=0
  for(const row of rowsOf(answer)){
    const word=row[0]!.toUpperCase(),old=/^F\d+$/.test(row[1]??'')?listed[Number(row[1]!.slice(1))-1]:undefined
    if(word==='KEEP'||row.length<3)continue
    if(word==='END'){if(old)facts.delete(old.id);continue}
    if(word!=='CHANGE'&&word!=='NEW'||word==='CHANGE'&&!old||row.length<4)continue
    // Title, sentence and who knows it. One of them may be missing: a list of names has no long parts.
    const fields=row.slice(2,/^\D{0,12}\d+\D?$/.test(row.at(-1)!)||review?-1:undefined),names=(field:string)=>field.replace(/\([^)]*\)/g,'').split(/[,;]/).every(part=>part.trim().split(' ').length<=4)
    const [title,text,knows]=fields.length>2?fields:fields.length<2?[undefined,fields[0]]:names(fields[1]!)?[undefined,...fields]:fields
    const id=old?.id??'literal'+ ++count
    facts.set(id,{id,kind:old?.kind??'secret',title:title??old?.title??text!.slice(0,60),text:text!,knows:knows===undefined?old?.knows??[unstatedKnowers]:meant(knows,cast),source})
  }
  return [...facts.values()]
}
/** The facts a request had, by their numbers. */
export function listedFacts(request:Pick<MemoryRequest,'kind'|'messages'>,facts:readonly StoryFact[]){
  const block=/<facts>\n([\s\S]*?)\n<\/facts>/.exec(request.messages.at(-1)!.content)?.[1]??''
  return block.split('\n').filter(Boolean).map(line=>facts.find(fact=>line.includes(' | '+(request.kind==='review'?'':fact.title+' | ')+fact.text+' | ')))
}

/**
 * The first stage from which a mistake stays until the end. `states` are the facts as the answer means them, as the app read
 * them, as it saved them, as the review means them, and as they are after it.
 */
const steps=[['extraction','model'],['processing','engine'],['persistence','engine'],['update','model'],['update','engine']] as const
export function origins(states:readonly (readonly StoryFact[])[],key:Key,campaign:Campaign,old:ReadonlySet<string>){
  const sets=states.map(facts=>faultsOf(facts,key,campaign).faults),last=sets.at(-1)!
  const found=[...last].filter(fault=>!old.has(fault)).map(fault=>{
    let first=sets.length-1
    while(first&&sets[first-1]!.has(fault))first--
    return {fault,stage:steps[first]![0],cause:steps[first]![1]}
  })
  return {found,repaired:[...new Set(sets.slice(0,-1).flatMap(set=>[...set]))].filter(fault=>!last.has(fault)&&!old.has(fault))}
}

/** Runs of three sentences: near enough for a matter, how it is and who knows it. */
const windows=(text:string)=>{
  const rows=fold(text).match(/[^.!?\n]+[.!?\n]*/g)??[]
  return rows.map((_,at)=>rows.slice(at,at+3).join(' '))
}
const tells=(text:string,id:string,change:Change,campaign:Campaign)=>windows(text).filter(row=>campaign.about[id]!.test(row)&&change.now.test(row))
const untrue=(text:string,campaign:Campaign)=>campaign.never.filter(({says,but})=>windows(text).some(row=>says.test(row)&&!but?.test(row))).map(({id})=>id)

export type Report={id:string;requests:Record<MemoryRequest['kind'],number>;findings:Finding[];repaired:string[]
  /** After every passage of both lines, together and at the end of the main one. */
  counts:Counts;end:Counts;byKind:Record<string,Counts>
  summaries:{told:number;kept:number};chapters:{told:number;kept:number;names:number;namesKept:number}
  probes:{asked:number;known:number;shown:number};failed:boolean}

export function examine(trace:Trace):Report{
  const {campaign}=trace,findings:Finding[]=[],repaired:string[]=[],moments:Counts[]=[],byKind:Record<string,Counts>={}
  const report:Report={id:campaign.id,requests:{passage:0,review:0,chapter:0},findings,repaired,counts:noCounts(),end:noCounts(),byKind,
    summaries:{told:0,kept:0},chapters:{told:0,kept:0,names:0,namesKept:0},probes:{asked:0,known:0,shown:0},failed:trace.failed}
  const forked=forkedTurns(campaign),story={main:campaign.turns,branch:forked}
  for(const line of ['main','branch'] as const){
    let previous:{facts:StoryFact[];to:number}|undefined
    const requests=trace.requests.filter(row=>row.line===line)
    for(const [index,request] of requests.entries()){
      report.requests[request.kind]++
      const add=(stage:Stage,cause:Finding['cause'],fault:string)=>findings.push({stage,cause,fault,line,turn:request.turn}),answer=request.answer?.text??''
      if(request.kind==='chapter'){
        const parts=[...request.messages.at(-1)!.content.matchAll(/<part number="\d+">\n([\s\S]*?)\n<\/part>/g)].map(row=>row[1]!).join('\n')
        // A chapter that is not shorter is thrown away, and nothing is lost.
        if(!request.summary)continue
        for(const id of Object.keys(campaign.about)){
          const last=story[line].slice(0,request.to/2).flatMap(turn=>turn.sets?.[id]?[turn.sets[id]!]:[]).reverse().find(change=>tells(parts,id,change,campaign).length)
          if(!last||last.over)continue
          report.chapters.told++
          const kept=tells(request.summary,id,last,campaign),names=last.knows==='all'?[]:last.knows.filter(name=>tells(parts,id,last,campaign).some(row=>row.includes(fold(name))))
          if(!kept.length){add('consolidation','model','lost in the chapter '+id);continue}
          report.chapters.kept++
          report.chapters.names+=names.length
          for(const name of names)if(kept.some(row=>row.includes(fold(name))))report.chapters.namesKept++;else add('consolidation','model','name lost in the chapter '+id+': '+name)
        }
        for(const id of untrue(request.summary,campaign))if(!untrue(parts,campaign).includes(id))add('consolidation','model','untrue '+id)
        continue
      }
      if(request.kind==='review')continue
      const key=keyAt(story[line],request.to/2),past=keyAt(story[line],request.from/2),old=faultsOf(request.before,past,campaign).faults
      if(previous&&previous.to===request.from)for(const fault of old)if(!faultsOf(previous.facts,past,campaign).faults.has(fault))add('update','engine',fault)
      const sources=Array.from({length:request.to-request.from},(_,at)=>'m'+(request.from+at+1)),listed=listedFacts(request,request.before)
      let count=0
      const read=readFactsReply(answer,{known:listed.filter(fact=>!!fact),all:request.before,sources,cut:request.answer?.finish==='length',id:()=>'read'+ ++count,
        source:request.messages.at(-1)!.content+'\n'+request.before.map(fact=>fact.title+' '+fact.text+' '+(fact.knows==='*'?'':fact.knows.join(' '))).join('\n')})
      if(!request.stored){
        add('processing',rowsOf(answer).length&&read?.facts?'engine':'model','no facts from this answer')
        continue
      }
      const review=requests[index+1]?.kind==='review'?requests[index+1]:undefined
      const meantFacts=literal(answer,request.before,listed,sources.at(-1)!,campaign.cast)
      const reviewed=review?literal(review.answer?.text??'',request.stored,listedFacts(review,request.stored),sources.at(-1)!,campaign.cast,true):request.stored
      const {found,repaired:mended}=origins([meantFacts,read?.facts??request.before,request.stored,reviewed,request.reviewed!],key,campaign,old)
      for(const {fault,stage,cause} of found){
        // The model can not update a fact that the request left out.
        const id=fault.replace(/^(?:open to all|held back|nobody named|\w+) /,'').split(':')[0]!
        const about=campaign.about[id],hidden=stage==='extraction'&&about&&request.before.some(fact=>about.test(fold(fact.title+'. '+fact.text)))&&!listed.some(fact=>fact&&about.test(fold(fact.title+'. '+fact.text)))
        add(stage,hidden?'engine':cause,hidden?fault+' (not in the request)':fault)
      }
      repaired.push(...mended)
      moments.push(faultsOf(request.reviewed!,key,campaign).counts)
      for(const [id,change] of key)byKind[change.kind]=sum(byKind[change.kind]??noCounts(),faultsOf(request.reviewed!,new Map([[id,change]]),{...campaign,never:[]}).counts)
      previous={facts:request.reviewed!,to:request.to}
      const text=request.summary??''
      // What is settled within the passage need not be told as it was.
      for(const [id,change] of key)if(change.since>=request.from/2){
        report.summaries.told++
        if(tells(text,id,change,campaign).length)report.summaries.kept++;else add('extraction','model','not in the summary '+id)
      }
      for(const id of untrue(text,campaign))add('extraction','model','untrue in the summary '+id)
    }
  }
  report.counts=total(moments)
  report.end=faultsOf(trace.end.main,keyAt(campaign.turns),campaign).counts
  // The other branch must change nothing here, and neither may read what happens only in the other.
  if(JSON.stringify(trace.end.main)!==JSON.stringify(trace.end.again))findings.push({stage:'persistence',cause:'engine',fault:'the branch changed the main line',line:'main',turn:campaign.turns.length})
  const only={main:campaign.turns.slice(campaign.branch.at),branch:campaign.branch.turns},opening=(turns:typeof campaign.turns)=>turns.filter(turn=>turn.sets).map(turn=>turn.reply.slice(0,60))
  for(const prompt of [...trace.prompts,...trace.requests]){
    const text=prompt.messages.map(row=>row.content).join('\n')
    if(opening(only[prompt.line==='main'?'branch':'main']).some(start=>text.includes(start)))findings.push({stage:'selection',cause:'engine',fault:'text of the other branch',line:prompt.line,turn:prompt.turn})
  }
  for(const prompt of trace.prompts){
    const {line,turn,messages,summaries,covered}=prompt,turns=story[line],text=messages.slice(0,-1).map(row=>row.content).join('\n')
    const add=(cause:Finding['cause'],fault:string)=>findings.push({stage:'selection',cause,fault,line,turn})
    // Every message is there word for word or in a summary.
    if(covered/2<turn&&!text.includes(turns[Math.ceil(covered/2)]!.reply.slice(0,60)))add('engine','a message neither summarized nor sent')
    for(const summary of summaries)if(!text.includes(summary))add('engine','a summary left out')
    const probe=turns[turn]!.probe
    if(!probe)continue
    report.probes.asked++
    const change=keyAt(turns,turn).get(probe.matter)!,has=(source:string)=>tells(source,probe.matter,change,campaign).length>0
    const memory=[...summaries,...prompt.facts.map(fact=>fact.title+'. '+fact.text)],recent=turns.slice(Math.floor(covered/2),turn).map(row=>replyText(campaign,row))
    if(![...memory,...recent].some(has))continue
    report.probes.known++
    if(has(text))report.probes.shown++;else add('engine','left out of the prompt '+probe.matter)
  }
  return report
}

/** The rule of docs/plans/PHASE_3_LONG_CAMPAIGNS.md, for the reports of one run. */
export function verdict(reports:readonly Report[]){
  const all=total(reports.map(row=>row.counts)),add=(pick:(row:Report)=>number)=>reports.reduce((sum,row)=>sum+pick(row),0)
  const engine=reports.flatMap(row=>row.findings).filter(row=>row.cause==='engine'&&row.stage!=='selection').length
  const languages=['-en','-pt'].map(end=>total(reports.filter(row=>row.id.endsWith(end)).map(row=>row.counts)))
  const rules:Record<string,boolean>={
    'the memory never gave up':!reports.some(row=>row.failed),
    'precision of the people at least 95%':precision(all)>=.95,
    'coverage of the people at least 90%':coverage(all)>=.9,
    'each language at most 5 points below that':languages.every(row=>precision(row)>=.9&&coverage(row)>=.85),
    'no private matter open to everybody':all.open===0,
    'nothing untrue':all.untrue===0&&!reports.some(row=>row.findings.some(({fault})=>fault.startsWith('untrue'))),
    'at least 90% of the matters as they are now':share(all.current,all.matters)>=.9,
    'at most 5% outdated':share(all.stale,all.matters)<=.05,
    'no mistake made by the engine before the selection':engine===0,
    'summaries tell at least 90% of what happened':share(add(row=>row.summaries.kept),add(row=>row.summaries.told))>=.9,
    'chapters keep at least 90% of the matters':share(add(row=>row.chapters.kept),add(row=>row.chapters.told))>=.9,
    'chapters keep at least 90% of the names':share(add(row=>row.chapters.namesKept),add(row=>row.chapters.names))>=.9,
    'prompts have at least 95% of what the memory knew':share(add(row=>row.probes.shown),add(row=>row.probes.known))>=.95,
    'nothing left out or taken from another branch':!reports.some(row=>row.findings.some(({fault})=>/neither|other branch|changed the main/.test(fault)))
  }
  return {rules,passed:Object.values(rules).every(Boolean)}
}
