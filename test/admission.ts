import {createHash} from 'node:crypto'
import {activeSlots,copyWorld,evidenceIn,nameKey,narrated,newWorld,recentTransitions,stepWorld,type ActiveWorld,type Observation,type ObservationSource} from '../packages/world-engine/src/index.ts'
import {notedRow,simpleOperations} from './observations-reader.ts'

// An experiment of docs/plans/F0_ADMISSION.md. No part of the app uses it, and it asks no model for anything.
// It is lenient about a damaged answer and strict about what may change: a row is only a hint of where to look, and the
// proof is the text of the story. It never fills in what a row lacks, and never writes a sentence of its own for the engine.
// Scope: who physically holds a single thing. Not who owns it, and not what broke, died or is known.

export const admissionLimits={rows:32,bytes:16*1024}
export type PathMessage={id:string;narrator:boolean;text:string;
  /** Not accepted, cut or taken away; or kept from the AI by the owner. */
  void?:true;hidden?:true}
export type Envelope={state:'absent'|'none'|'rows'|'refused';why?:string;lines:string[]}
const heading=/^[\s#*]*([A-Z]{4,12})[\s*]*:[\s*]*(.*)$/

/** Finds the optional part of a finished answer. Only what follows its one heading counts: nothing is dug out of the summary or the facts. */
export function envelope(answer:string,finish='stop'):Envelope{
  const refuse=(why:string):Envelope=>({state:'refused',why,lines:[]})
  if(finish!=='stop')return refuse('cut')
  let lines=answer.replace(/\r\n/g,'\n').split('\n')
  // One fence around the whole answer says nothing. Any other one is not removed.
  const full=lines.flatMap((line,at)=>line.trim()?[at]:[])
  if(full.length>2&&/^\s*```\w*\s*$/.test(lines[full[0]!]!)&&/^\s*```\s*$/.test(lines[full.at(-1)!]!))lines=lines.slice(full[0]!+1,full.at(-1))
  const starts=lines.flatMap((line,at)=>heading.exec(line)?.[1]==='EVENTS'?[at]:[])
  if(!starts.length)return {state:'absent',lines:[]}
  if(starts.length>1)return refuse('two headings')
  const rest=[heading.exec(lines[starts[0]!]!)![2]!,...lines.slice(starts[0]!+1)],own=rest.map(line=>line.trim()).filter(Boolean)
  if(own.some(line=>/^[#*]*(?:SUMMARY|FACTS)[*]*:/.test(line)))return refuse('another part inside')
  if(Buffer.byteLength(own.join('\n'))>admissionLimits.bytes||own.length>admissionLimits.rows)return refuse('too much')
  // Control characters and marks that turn the direction of a text can hide what a row says.
  if(own.some(line=>/[\p{Cc}\u202A-\u202E\u2066-\u2069]/u.test(line.replace(/\t/g,' '))))return refuse('control characters')
  if(!own.length)return refuse('empty')
  if(own.length===1&&own[0]==='NONE')return {state:'none',lines:[]}
  return own.includes('NONE')?refuse('none and rows'):{state:'rows',lines:own}
}

export type Entry={line:string;at:number;broken?:string;operation?:'GIVE'|'LEND'|'RETURN'|'HAS'|'END'|'TALK';thing?:string;from?:string;to?:string
  /** From 1. The last one is where it is complete. */
  messages:number[]}
const messageOf=(field:string|undefined)=>/^(?:message |mensagem )?\[?(\d{1,4})\]?$/i.exec(field?.trim()??'')?.[1]
/** Reads one line by itself, in either of the two forms that exist. Too few or too many fields make it broken: the surplus may say "no". */
export function entryOf(line:string,at:number):Entry{
  const fields=line.replace(/^[-*•]\s+/,'').replace(/^\||\|$/g,'').split('|').map(field=>field.replace(/\s+/g,' ').trim()),[first,thing]=fields,numbers=fields.slice(2).flatMap(field=>messageOf(field)??[]).map(Number)
  const broken=(why:string):Entry=>({line,at,broken:why,...(simpleOperations.includes(first as never)||first==='HAS'||first==='END'?thing?{thing}:{}:{}),messages:numbers})
  if(fields.some(field=>!field)&&fields.length!==8)return broken('an empty field')
  if(fields.length===4){
    if(!simpleOperations.includes(first as never))return broken('unknown operation')
    const number=messageOf(fields[3]);if(!number)return broken('no message number')
    if(first==='GONE')return {line,at,operation:'END',thing:thing!,from:fields[2]!,messages:[Number(number)]}
    return {line,at,operation:first as 'GIVE',thing:thing!,to:fields[2]!,messages:[Number(number)]}
  }
  const long=fields.length>7?notedRow(fields):undefined
  if(!long||long.quotes.some(({message})=>!message))return broken('fields')
  return {line,at,operation:long.status!=='done'?'TALK':long.operation,thing:long.thing,...(long.from?{from:long.from}:{}),...(long.operation==='END'?{}:{to:long.to}),messages:long.quotes.map(quote=>quote.message)}
}

export type Known={thing:string;holder:string}
export type Setting={cast:readonly string[];player:string;known:readonly Known[]}
/** `engine`: the check the World Engine has today. `nearness`: only that a narrated sentence has the thing and the person, and is not denied. It is measured, never applied. */
export type Proof='engine'|'nearness'
export type Verdict={entry:Entry;result:'admitted'|'no effect'|'refused';why?:string;thing?:string;to?:string
  /** The words of the story, by place. */
  evidence?:{message:number;id:string;start:number;end:number;digest:string}[]}
export type Admission={envelope:Envelope;verdicts:Verdict[]
  /** From this message on nobody can tell who has it. */
  doubts:{thing:string;message:number}[]
  /** Something was wrong that cannot be told to one thing, so nothing is used. */
  held?:string}

const words=(text:string):string[]=>nameKey(text).match(/[\p{L}\p{N}]{3,}/gu)??[]
/** The one known name that is meant: the same one, or one whose words are all in the other. Two that fit are none. */
export function resolve(name:string,names:readonly string[]):string|undefined{
  const unique=[...new Map(names.map(one=>[nameKey(one),one])).values()],same=unique.filter(one=>nameKey(one)===nameKey(name));if(same.length===1)return same[0]
  const mine=words(name),fits=unique.filter(one=>{const whole=words(one);return mine.length>0&&whole.length>0&&(mine.every(word=>whole.includes(word))||whole.every(word=>mine.includes(word)))})
  return fits.length===1?fits[0]:undefined
}
export const digest=(text:string)=>createHash('sha256').update(text).digest('hex').slice(0,16)
const sentences=(text:string)=>[...text.matchAll(/[^.!?…\n]+(?:[.!?…]+["”»]?|\n|$)/gu)].map(({0:part,index})=>({part,start:index}))

/** What of an answer may count, given the messages it was made from. `passage` is the part of the path that the answer was asked about. */
export function admit(answer:string,passage:readonly PathMessage[],{cast,player,known}:Setting,{proof='engine',finish='stop'}:{proof?:Proof;finish?:string}={}):Admission{
  const outer=envelope(answer,finish),none={envelope:outer,verdicts:[],doubts:[]}
  if(outer.state!=='rows')return none
  const entries=outer.lines.map(entryOf),players=new Set([nameKey(player)]),reader=new Map<string,ReturnType<typeof evidenceIn>>()
  const tells=(text:string)=>{let read=reader.get(text);if(!read)reader.set(text,read=evidenceIn(text,{players,names:()=>cast}));return read}
  const things:string[]=known.map(row=>row.thing)
  // A thing that is new gets the first full name it is called by.
  for(const {thing,broken} of entries)if(thing&&!broken&&!resolve(thing,things)&&!things.some(one=>words(thing).some(word=>words(one).includes(word))))things.push(thing)
  if(entries.some(entry=>entry.broken&&!(entry.thing&&resolve(entry.thing,things))))
    return {...none,held:'a broken row of nobody knows what',verdicts:entries.map(entry=>({entry,result:'refused',why:entry.broken??'held'}))}
  const holder=(thing:string)=>known.find(row=>nameKey(row.thing)===nameKey(thing))?.holder
  const later:Admission['doubts']=[]
  const verdicts=entries.map((entry):Verdict=>{
    const no=(why:string,thing?:string):Verdict=>({entry,result:'refused',why,...(thing?{thing}:{})})
    const thing=resolve(entry.thing!,things)
    if(entry.broken)return no(entry.broken,thing)
    if(!thing)return no('which thing')
    if(entry.operation==='TALK')return {entry,result:'no effect',thing}
    if(entry.operation==='END')return no('out of scope',thing)
    const to=resolve(entry.to!,cast)
    if(!to)return no('which person',thing)
    if(entry.from&&(!resolve(entry.from,cast)||holder(thing)&&nameKey(resolve(entry.from,cast)!)!==nameKey(holder(thing)!)&&!entries.some(other=>other!==entry&&other.to&&nameKey(other.to)===nameKey(entry.from!))))return no('another holder before',thing)
    const evidence:NonNullable<Verdict['evidence']>=[]
    for(const message of entry.messages){
      const row=passage[message-1]
      if(!row)return no('no such message',thing)
      if(!row.narrator)return no('the player said it',thing)
      if(row.void||row.hidden)return no('not accepted or hidden',thing)
      const claim={kind:'owner',item:thing,to} as const,here=tells(row.text)(claim)
      if(here==='denied')return no('denied',thing)
      const spoken=new Set(narrated(row.text).map(part=>part.replace(/[.!?…;]+$/,'').trim())),found=sentences(row.text).find(({part})=>proof==='engine'?tells(part)(claim)==='told':
        [...spoken].some(told=>part.includes(told))&&!/["“”«»]/u.test(part)&&words(thing).some(word=>words(part).includes(word))&&(words(to).some(word=>words(part).includes(word))||players.has(nameKey(to))&&/(?<!\p{L})(?:you|your|você|sua?|lhe|te)(?!\p{L})/iu.test(part)))
      if(found&&(proof==='nearness'||here==='told'))evidence.push({message,id:row.id,start:found.start,end:found.start+found.part.length,digest:digest(row.text)})
    }
    if(!evidence.length)return no('not told',thing)
    // It happened, but a later message that speaks of it as refused, wished or given back may have ended it: from there on it is in doubt.
    for(const [index,row] of passage.entries())if(index+1>entry.messages.at(-1)!&&row.narrator&&!row.void&&!row.hidden&&tells(row.text)({kind:'owner',item:thing,to})==='denied')later.push({thing,message:index+1})
    return {entry,result:'admitted',thing,to,evidence}
  })
  const at=(verdict:Verdict)=>verdict.entry.messages.at(-1)??0,refuse=(verdict:Verdict,why:string)=>{verdict.result='refused';verdict.why=why;delete verdict.evidence}
  // The same row twice counts once. Rows of the same message that disagree about one thing are all wrong.
  for(const [index,one] of verdicts.entries())for(const other of verdicts.slice(index+1)){
    if(one.result==='refused'||other.result==='refused'||one.thing!==other.thing||at(one)!==at(other))continue
    if(one.result===other.result&&one.to===other.to&&one.entry.operation===other.entry.operation)other.result='no effect'
    else{refuse(one,'rows disagree');refuse(other,'rows disagree')}
  }
  // Things that change hands in one message between the same people stand or fall together, and so do those of whom that is not known.
  // Who had it is only known when no other row may have moved it before.
  const people=(verdict:Verdict)=>[verdict.to??verdict.entry.to,verdict.entry.from??(verdict.thing&&!verdicts.some(other=>other!==verdict&&other.thing===verdict.thing&&at(other)<=at(verdict))?holder(verdict.thing):undefined)]
  const linked=(one:Verdict,other:Verdict)=>{const all=[...people(one),...people(other)];return all.some(name=>!name)||new Set(all.map(name=>nameKey(name!))).size<4}
  // A broken line without a message may belong to any that names its thing.
  const together=(one:Verdict,other:Verdict)=>at(other)?at(one)===at(other):words(other.thing??'').some(word=>words(passage[at(one)-1]?.text??'').includes(word))
  for(let changed=true;changed;){
    changed=false
    for(const one of verdicts)if(one.result==='admitted'&&verdicts.some(other=>other!==one&&other.result==='refused'&&other.why!=='out of scope'&&together(one,other)&&linked(one,other))){refuse(one,'its group');changed=true}
  }
  const doubts=later.concat(verdicts.flatMap(verdict=>verdict.result==='refused'&&verdict.thing?[{thing:verdict.thing,message:at(verdict)||passage.length}]:[]))
  return {envelope:outer,verdicts,doubts}
}

const before:ObservationSource={contract:1,id:'before',version:1,authority:'keeper'}
export const admittedSource:ObservationSource={contract:1,id:'admitted-notes',version:1,authority:'witness'}
const owner=(source:ObservationSource,name:string,value:string,span={start:0,end:0}):Observation=>({source,subject:{kind:'item',name},attribute:'owner',value,modality:'fact',time:'lasting',span,...(source===admittedSource?{audience:'doubtful' as const}:{})})
export type Applied={thing:string;to:string;message:number;evidence:NonNullable<Verdict['evidence']>}
export type Projection={world:ActiveWorld;applied:Applied[];dropped:string[]
  /** Who has each thing at the end, or that nobody can tell. */
  holders:Map<string,{holder:string;sure:boolean}>
  /** For going on from here. */
  upTo:number;doubt:Map<string,number>}
/**
 * Reads a path with the real engine in a world of its own, from the text of the story alone. Every admitted row is checked
 * against this path again: all of its messages have to be there as they were, accepted and shown. `upTo` leaves later messages out.
 * `after`: goes on from a projection of the same path, with only the newer answers. When one of them speaks of an older message, the path is to be read again.
 */
export function project(path:readonly PathMessage[],setting:Setting,admissions:readonly Admission[],upTo=path.length,after?:Projection):Projection{
  const names={shared:new Set<string>(),players:new Set([nameKey(setting.player)])},applied:Applied[]=[...after?.applied??[]],dropped:string[]=[...after?.dropped??[]],here=new Map(path.slice(0,upTo).map((row,index)=>[row.id,{row,index}])),doubt=new Map(after?.doubt)
  let world=after?.world??newWorld()
  if(!after)stepWorld(world,{id:'before',place:0,prose:'',people:setting.cast,observations:setting.known.map(row=>owner(before,row.thing,row.holder))},names)
  const good=admissions.flatMap(({verdicts})=>verdicts).filter(verdict=>verdict.result==='admitted'),valid=good.filter(({evidence})=>evidence!.every(({id,digest:seen})=>{const found=here.get(id);return !!found&&!found.row.void&&!found.row.hidden&&digest(found.row.text)===seen}))
  const byPlace=new Map<number,Verdict[]>(),seen=new Set<string>()
  for(const verdict of valid){const index=Math.max(...verdict.evidence!.map(({id})=>here.get(id)!.index));byPlace.set(index,[...byPlace.get(index)??[],verdict])}
  if(after&&([...byPlace.keys()].some(index=>index<after.upTo)||admissions.some(({doubts})=>doubts.some(({message})=>message<=after.upTo))))throw Error('read the path again')
  for(const index of [...byPlace.keys()].sort((a,b)=>a-b)){
    const row=path[index]!
    // Whatever two answers say of the same event counts once.
    const own=(byPlace.get(index)??[]).filter(verdict=>{const key=[index,nameKey(verdict.thing!),nameKey(verdict.to!)].join('\n');return !seen.has(key)&&!!seen.add(key)})
    const reply={id:row.id,place:index+1,prose:row.narrator&&!row.void&&!row.hidden?row.text:'',people:setting.cast}
    if(!own.length)continue
    // All that belongs together is tried first, and kept only if the engine takes every one of them.
    const trial=copyWorld(world);stepWorld(trial,{...reply,observations:own.map(verdict=>owner(admittedSource,verdict.thing!,verdict.to!,verdict.evidence![0]))},names)
    const log=recentTransitions(trial).filter(step=>step.message===row.id)
    if(log.some(step=>step.result!=='applied')){dropped.push(...own.map(verdict=>verdict.entry.line));for(const verdict of own)doubt.set(nameKey(verdict.thing!),index);continue}
    world=trial
    for(const verdict of own)if(log.some(step=>nameKey(step.name)===nameKey(verdict.thing!)))applied.push({thing:verdict.thing!,to:verdict.to!,message:index+1,evidence:verdict.evidence!})
    for(const verdict of own)doubt.delete(nameKey(verdict.thing!))
  }
  for(const {doubts} of admissions)for(const {thing,message} of doubts)if(message<=upTo&&!applied.some(one=>nameKey(one.thing)===nameKey(thing)&&one.message>message))doubt.set(nameKey(thing),message-1)
  return {world,applied,dropped,upTo,doubt,holders:new Map(activeSlots(world).filter(slot=>slot.attribute==='owner'&&slot.value).map(slot=>[slot.name,{holder:slot.value!,sure:!slot.waits&&!doubt.has(nameKey(slot.name))}]))}
}
