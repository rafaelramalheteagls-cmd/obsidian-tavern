import type {ContextExposureReport} from '../packages/contracts/src/index.ts'
import {fallback,type Message} from '../packages/core/src/index.ts'
import {fold} from '../packages/memory-engine/src/passages.ts'
import {automaticMemoryMessage,factsMessage,passagesMessage} from '../packages/prompt-engine/src/manual-memory.ts'
import {personOf} from './epistemic.ts'
import {forkedTurns,type Campaign,type Change,type Turn} from './fixtures/long-campaigns.ts'

// What each request of a long campaign tells about every private matter, against the answer key, and what would be left of it after a filter.
// Nothing here is used by the app, and no filtered request is ever sent. See docs/plans/PHASE_4B_FEASIBILITY.md.

/** One request of a campaign and what the Inspector says about it. */
export type Captured={campaign:string;run:number;line:'main'|'branch';turn:number;messages:readonly Message[];summaries:string[];spans:number[];history:readonly string[]
  report:Extract<ContextExposureReport,{status:'ready'}>}
export const channels=['history','trackers','summaries','facts','passages'] as const
export type Channel=typeof channels[number]
type Version=Change&{turn:number}
/** A piece of the request that tells some versions of a matter. `proven`: word for word what the key says tells it, or the fact itself. */
type Told={matter:string;version:number;proven:boolean}
export type Unit={channel:Channel;text:string;place?:number;fact?:string;summary?:number;tells:Told[]
  /** It names a matter, but the key does not say that it tells anything. */
  mentions:string[]}
export type Request={captured:Captured;campaign:Campaign;turns:readonly Turn[];units:Unit[];matters:Map<string,Version[]>;fixed:number
  /** Every fact of the memory, also those not chosen for this request. */
  all:Unit[]}

const turnOf=(place:number)=>Math.floor((place-1)/2)
const tracker=/<(obs_[a-z0-9_]+)>[\s\S]*?<\/\1>/gi
export const sentences=(text:string)=>text.split(/(?<=[.!?]["”]?)\s+|\n+/).filter(row=>row.trim())
const headings={facts:factsMessage([]),passages:passagesMessage([]),summaries:automaticMemoryMessage([])}
const heading=(kind:keyof typeof headings)=>headings[kind].content.slice(0,60)
export const blockOf=(messages:readonly Message[],kind:keyof typeof headings)=>messages.find(row=>row.content.startsWith(heading(kind)))

/** Whether this person never learned what version `at` says, from then on. A later version of the same matter includes what came before. */
export const lacks=(person:string,versions:readonly Version[],at:number)=>versions.slice(at).every(({knows})=>knows!=='all'&&!knows.includes(person))
export function readRequest(captured:Captured,campaign:Campaign):Request{
  const turns=captured.line==='main'?campaign.turns:forkedTurns(campaign),matters=new Map<string,Version[]>()
  turns.slice(0,captured.turn).forEach((turn,index)=>{for(const [id,change] of Object.entries(turn.sets??{}))matters.set(id,[...matters.get(id)??[],{...change,turn:index}])})
  const {report,messages}=captured,units:Unit[]=[]
  const named=(text:string)=>[...matters.keys()].filter(id=>campaign.about[id]!.test(fold(text)))
  /** The text of the story itself, whole or in part. */
  const scene=(text:string,place:number,channel:Channel,whole:boolean)=>{
    const turn=turnOf(place),tells:Told[]=[],mentions:string[]=[],found=named(text)
    for(const [matter,versions] of matters){
      const version=versions.findIndex(row=>row.turn===turn)
      if(version>=0&&(found.includes(matter)||whole&&place%2===0&&channel==='history'))tells.push({matter,version,proven:true})
      else if(found.includes(matter))mentions.push(matter)
    }
    units.push({channel,text,place,tells,mentions})
  }
  for(const place of report.components.find(row=>row.kind==='history')?.places??[]){
    const text=captured.history[place-1]!
    scene(text.replace(tracker,''),place,'history',true)
    const blocks=text.match(tracker)
    if(blocks)scene(blocks.join('\n'),place,'trackers',false)
  }
  const all=report.knowledge.facts.map((fact):Unit=>{
    const turn=turnOf(fact.place),tells=named(fact.title+'. '+fact.text).flatMap(matter=>{
      const version=matters.get(matter)!.findLastIndex(row=>row.turn<=turn)
      return version<0?[]:[{matter,version,proven:true}]
    })
    return {channel:'facts',text:fact.text,place:fact.place,fact:fact.id,tells,mentions:[]}
  })
  units.push(...all.filter(unit=>report.sent[unit.fact!]?.some(way=>way.by==='facts')))
  const passages=blockOf(messages,'passages')
  for(const found of passages?.content.matchAll(/\[message (\d+), from the (?:user|story)\] ([\s\S]*?)(?=\n\n\[message |\n?<\/|$)/g)??[])scene(found[2]!,Number(found[1]),'passages',false)
  // The newest summaries stay when there is no room for all. Each stands for the messages after the one before it.
  const sent=blockOf(messages,'summaries')?.content??'';let end=0,index=0
  captured.summaries.forEach((text,at)=>{
    end+=captured.spans[at]!
    if(!sent.includes(text))return
    index++
    for(const sentence of sentences(text)){
      const tells:Told[]=[],mentions:string[]=[]
      for(const matter of named(sentence)){
        const versions=matters.get(matter)!.flatMap((row,version)=>row.turn<=turnOf(end)&&row.now.test(fold(sentence))?[version]:[])
        if(versions.length)tells.push(...versions.map(version=>({matter,version,proven:false})));else mentions.push(matter)
      }
      units.push({channel:'summaries',text:sentence,summary:index,tells,mentions})
    }
  })
  const kinds:readonly string[]=['history','summaries','facts','passages']
  return {captured,campaign,turns,units,all,matters,fixed:report.budget.input-report.components.reduce((sum,row)=>sum+(kinds.includes(row.kind)?row.tokens:0),0)}
}

/** Who a record says knows a fact, as far as this person goes. */
export type Recorded='knows'|'other'|'open'|'unstated'
export type Knowing=(request:Request,fact:string,person:string)=>Recorded
export const byRecord:Knowing=({captured:{report:{knowledge}},campaign},id,person)=>{
  const fact=knowledge.facts.find(row=>row.id===id)!
  return fact.known==='everybody'?'open':fact.known==='unstated'?'unstated':
    knowledge.people.some(row=>personOf(row.name,campaign.cast)===person&&row.knows.some(item=>item.fact===id))?'knows':'other'
}
/** As if every record were right. Facts that are no matter of the key stay as recorded. */
export const byKey:Knowing=(request,id,person)=>{
  const {captured:{report:{knowledge}},campaign,matters}=request,fact=knowledge.facts.find(row=>row.id===id)!,turn=turnOf(fact.place)
  const said=[...matters].flatMap(([matter,versions])=>{
    const version=campaign.about[matter]!.test(fold(fact.title+'. '+fact.text))?versions.findLastIndex(row=>row.turn<=turn):-1
    return version<0?[]:[lacks(person,versions,version)]
  })
  return said.length?said.some(Boolean)?'other':'knows':byRecord(request,id,person)
}
const words=(text:string)=>new Set(fold(text).match(/[\p{L}\p{N}]{4,}/gu)??[])
/** The part of the fact's words, without names of the cast, that a sentence shares. */
export const overlap=(fact:string,sentence:string,cast:readonly string[])=>{
  const names=new Set(cast.map(fold)),own=[...words(fact)].filter(word=>!names.has(word)),other=words(sentence)
  return own.length?own.filter(word=>other.has(word)).length/own.length:0
}

export type Strategy='A'|'B'|'C whole'|'C sentences'|'D separate'
/** What stays of a request for one person. Works only with what the app has: records, origins and trackers. */
export function filtered(request:Request,person:string,strategy:Strategy,knowing:Knowing=byRecord,share=.3):Unit[]{
  const {captured:{report,history},units,campaign}=request,hidden=report.knowledge.facts.filter(fact=>knowing(request,fact.id,person)==='other'),ids=new Set(hidden.map(row=>row.id))
  const ways=hidden.flatMap(fact=>report.sent[fact.id]??[]),noted=new Set(ways.map(way=>way.place)),covered=new Set(ways.flatMap(way=>way.by==='summary'?[way.at!]:[]))
  const texts=hidden.flatMap(fact=>[fact.text,...(report.sent[fact.id]??[]).flatMap(way=>way.earlier??[])])
  if(strategy==='D separate'){
    // A request of its own: the scenes whose tracker lists this person, and the facts recorded for them or for everybody.
    const present=(place:number)=>{
      const listed=/Present:(.*)/.exec(history[place%2?place:place-1]??'')?.[1]
      return listed===undefined||listed.split(/[;,]/).some(name=>personOf(name.replace(/\([^)]*\)/g,'').trim(),campaign.cast)===person)
    }
    return [...units.filter(unit=>(unit.channel==='history'||unit.channel==='trackers')&&present(unit.place!)),...request.all.filter(unit=>['knows','open'].includes(knowing(request,unit.fact!,person)))]
  }
  return units.filter(unit=>!(unit.channel==='facts'&&ids.has(unit.fact!)||
    strategy!=='A'&&unit.channel==='passages'&&noted.has(unit.place!)||
    unit.channel==='summaries'&&(strategy==='C whole'&&covered.has(unit.summary!)||strategy==='C sentences'&&texts.some(text=>overlap(text,unit.text,campaign.cast)>=share))))
}
const row=(text:string)=>fallback.output(text)
/** An estimate in tokens, with the same counter for every strategy. */
export const size=(units:readonly Unit[])=>{
  const kinds=new Set(units.map(unit=>unit.channel))
  return units.reduce((sum,unit)=>sum+row(unit.text)+(unit.channel==='history'?4:unit.channel==='facts'?12:unit.channel==='passages'?9:0),0)+
    (['facts','passages','summaries'] as const).reduce((sum,kind)=>sum+(kinds.has(kind)?row(headings[kind].content):0),0)
}
/** The channels that tell this person something they never learned, for each matter. */
export function exposures({matters}:Request,units:readonly Unit[],person:string){
  const found=new Map<string,Map<Channel,boolean>>()
  for(const unit of units)for(const {matter,version,proven} of unit.tells)if(lacks(person,matters.get(matter)!,version)){
    const ways=found.get(matter)??new Map<Channel,boolean>()
    ways.set(unit.channel,ways.get(unit.channel)||proven);found.set(matter,ways)
  }
  return found
}
/** The matters whose present version is told, of those this person knows. `own`: not known to everybody. */
export function reached({matters}:Request,units:readonly Unit[],person:string){
  const told=new Set(units.flatMap(unit=>unit.tells.map(item=>item.matter+' '+item.version))),result=new Map<string,{told:boolean;own:boolean}>()
  for(const [matter,versions] of matters){
    const now=versions.at(-1)!
    if(!now.over&&!lacks(person,versions,versions.length-1))result.set(matter,{told:told.has(matter+' '+(versions.length-1)),own:now.knows!=='all'})
  }
  return result
}
