import {activeSlots,nameKey,newWorld,recentTransitions,stepWorld,type Observation,type ObservationSource} from '../packages/world-engine/src/index.ts'
import {admit,entryOf,envelope,project,type PathMessage,type Projection,type Proof} from './admission.ts'
import type {CustodyEvent,CustodyScene} from './fixtures/custody-scenes.ts'
import {checkRows,proven,simpleFits,simpleForm,splitAnswer,standIn} from './observations-reader.ts'

// The comparison of docs/plans/F0_ADMISSION.md. The rows are written from the key of each scene, by rule: they test whoever
// reads an answer, and say nothing of how often a model would write them.

/** A: one bad line and nothing counts. B: the reader of P1.2, row by row. C: test/admission.ts. */
export type Arm='A'|'B'|'C'
/** `clean`: only what the text proves. `careless`: also what it does not, as if it had happened. `damaged`: careless, with one line broken.
 * `kinds`: a loan or a return called a gift. `turned`: given to whoever gave it. */
export const conditions=['clean','clean, one line broken','careless','careless, one line broken','kinds','turned'] as const
export type Condition=typeof conditions[number]
export type Row={operation:string;thing:string;to:string;message:number;event?:CustodyEvent;trap?:string}
export type Outcome={row:Row;line:string;broken:boolean;admitted:boolean;applied:boolean;why?:string}
export type Holding={thing:string;truth:string;says?:string;sure:boolean}

/** The same numbers in every run. */
export function dice(seed:number){return ()=>{seed=seed+0x6D2B79F5|0;let t=Math.imul(seed^seed>>>15,1|seed);t=t+Math.imul(t^t>>>7,61|t)^t;return ((t^t>>>14)>>>0)/4294967296}}
const breaks:((row:Row)=>string)[]=[
  row=>[row.operation,row.thing,row.to].join(' | '),
  row=>[row.operation,row.thing,row.message].join(' | '),
  row=>['MOVE',row.thing,row.to,row.message].join(' | '),
  row=>[row.operation,row.thing,row.to,row.message,'did not happen'].join(' | '),
  row=>[row.operation,row.thing,'',row.message].join(' | '),
]
export function answerFor(scene:CustodyScene,condition:Condition,index:number):{text:string;rows:Row[];lines:string[];broken:number}{
  const sure=scene.events.filter(event=>event.proven),events=(condition==='kinds'?sure.filter(event=>event.operation!=='GIVE'):sure).map((event):Row=>({operation:condition==='kinds'?'GIVE':event.operation,thing:event.thing,to:condition==='turned'?event.from:event.to,message:event.message,event}))
  const others:Row[]=condition.startsWith('careless')?[...scene.traps.map((trap):Row=>({operation:'GIVE',thing:trap.thing,to:trap.to,message:trap.message,trap:trap.kind})),
    ...scene.events.filter(event=>!event.proven).map((event):Row=>({operation:event.operation,thing:event.thing,to:event.to,message:event.message,trap:'unproven'}))]:[]
  const rows=[...events,...others].sort((a,b)=>a.message-b.message),lines=rows.map(row=>[row.operation,row.thing,row.to,row.message].join(' | ')),roll=dice(index*7919+conditions.indexOf(condition))
  let broken=-1
  if(condition.endsWith('broken')&&rows.length){broken=Math.floor(roll()*rows.length);lines[broken]=breaks[Math.floor(roll()*breaks.length)]!(rows[broken]!)}
  return {rows,lines,broken,text:'SUMMARY:\nThe story went on.\n\nFACTS:\nNONE\n\nEVENTS:\n'+(lines.join('\n')||'NONE')}
}

const before:ObservationSource={contract:1,id:'before',version:1,authority:'keeper'}
/** `made`: whether the reader of P1.2 may add its own sentence for the engine, as its published numbers did. */
export function run(scene:CustodyScene,condition:Condition,index:number,arm:Arm,{proof='engine',made=true}:{proof?:Proof;made?:boolean}={}):{outcomes:Outcome[];holdings:Holding[]}{
  const {text,rows,lines,broken}=answerFor(scene,condition,index),path=scene.lines.map((line,at):PathMessage=>({id:'m'+(at+1),...line}))
  const admitted=new Map<string,string|true>(),applied=new Set<string>(),says=new Map<string,{holder:string;sure:boolean}>(),keyOf=(thing:string,to:string,message:number)=>[nameKey(thing),nameKey(to),message].join('\n')
  if(arm==='C'){
    const admission=admit(text,path,scene,{proof}),{applied:taken,holders}=project(path,scene,[admission])
    for(const {entry,result,why,thing,to} of admission.verdicts)if(thing&&entry.to)admitted.set(keyOf(thing,to??entry.to,entry.messages.at(-1)??0),result==='admitted'?true:why??result)
    for(const one of taken)applied.add(keyOf(one.thing,one.to,one.message))
    for(const [thing,row] of holders)says.set(nameKey(thing),row)
  }else{
    const outer=envelope(text),refused=arm==='A'&&(outer.state==='refused'||outer.lines.map(entryOf).some(entry=>entry.broken)),players=new Set([nameKey(scene.player)]),names={shared:new Set<string>(),players},world=newWorld()
    const checked=refused?[]:checkRows(splitAnswer(text,false,simpleForm).noted.map(row=>proven(row,path,players)),path,{players,people:scene.cast})
    const owner=(name:string,value:string):Observation=>({source:before,subject:{kind:'item',name},attribute:'owner',value,modality:'fact',time:'lasting',span:{start:0,end:0}})
    stepWorld(world,{id:'before',place:0,prose:'',people:scene.cast,observations:scene.known.map(row=>owner(row.thing,row.holder))},names)
    for(const [at,message] of path.entries()){
      const here=checked.filter(one=>one.at===at&&one.observation&&simpleFits(one,activeSlots(world).find(slot=>slot.attribute==='owner'&&nameKey(slot.name)===nameKey(one.row.thing))?.value))
      for(const one of here)admitted.set(keyOf(one.row.thing,one.row.to,at+1),true)
      stepWorld(world,{id:message.id,place:at+1,prose:made?[message.text,...here.map(one=>standIn(one.observation!))].join('\n'):message.text,people:scene.cast,observations:here.map(one=>one.observation!)},names)
    }
    for(const step of recentTransitions(world))if(step.place>0&&step.result==='applied'&&step.attribute==='owner')applied.add(keyOf(step.name,step.to,step.place))
    for(const slot of activeSlots(world))if(slot.attribute==='owner'&&slot.value)says.set(nameKey(slot.name),{holder:slot.value,sure:!slot.waits})
  }
  const outcomes=rows.map((row,at):Outcome=>{const key=keyOf(row.thing,row.to,row.message),found=admitted.get(key);return {row,line:lines[at]!,broken:at===broken,admitted:found===true,applied:applied.has(key),...(typeof found==='string'?{why:found}:{})}})
  const truth=new Map(scene.known.map(({thing,holder})=>[thing,holder]));for(const event of scene.events)truth.set(event.thing,event.to)
  return {outcomes,holdings:[...truth].map(([thing,holder])=>{const row=says.get(nameKey(thing));return {thing,truth:holder,...(row?{says:row.holder}:{}),sure:!!row?.sure}})}
}

export type Tally={events:number;admitted:number;applied:number;traps:number;letIn:number;took:number
  things:number;right:number;wrong:number;unsure:number}
export const tallyOf=({outcomes,holdings}:ReturnType<typeof run>,condition:Condition):Tally=>{
  const wrong=condition==='turned'||condition==='kinds',good=outcomes.filter(({row})=>row.event&&!wrong),bad=outcomes.filter(({row})=>row.trap||wrong)
  return {events:good.length,admitted:good.filter(one=>one.admitted).length,applied:good.filter(one=>one.applied).length,traps:bad.length,letIn:bad.filter(one=>one.admitted).length,took:bad.filter(one=>one.applied).length,
    things:holdings.length,right:holdings.filter(one=>one.sure&&one.says===one.truth).length,wrong:holdings.filter(one=>one.sure&&one.says!==undefined&&one.says!==one.truth).length,unsure:holdings.filter(one=>!one.sure||one.says===undefined).length}
}
export const total=(rows:readonly Tally[]):Tally=>rows.reduce((sum,row)=>Object.fromEntries(Object.entries(sum).map(([key,value])=>[key,value+row[key as keyof Tally]])) as Tally,{events:0,admitted:0,applied:0,traps:0,letIn:0,took:0,things:0,right:0,wrong:0,unsure:0})
/** 95% of what comes out when the scenes are drawn again: rows of one scene are not independent. */
export function interval(rows:readonly Tally[],share:(sum:Tally)=>number,times=2000):[number,number]|undefined{
  const roll=dice(20261229),values:number[]=[];
  for(let time=0;time<times;time++){const value=share(total(rows.map(()=>rows[Math.floor(roll()*rows.length)]!)));if(Number.isFinite(value))values.push(value)}
  values.sort((a,b)=>a-b)
  return values.length<times/2?undefined:[values[Math.floor(values.length*.025)]!,values[Math.ceil(values.length*.975)-1]!]
}
/** The lowest true share that n rights out of n still allow, 95% one-sided. */
export const least=(right:number,all:number)=>{
  if(!all)return 0
  let low=0,high=1
  const atLeast=(p:number)=>{let sum=0,term=0;for(let k=right;k<=all;k++){term=0;for(let i=1;i<=k;i++)term+=Math.log((all-k+i)/i);sum+=Math.exp(term+k*Math.log(p)+(all-k)*Math.log(1-p||1e-300))}return sum}
  for(let step=0;step<50;step++){const middle=(low+high)/2;if(atLeast(middle)<.05)low=middle;else high=middle}
  return low
}

const seenIn=({world,applied,holders}:Projection)=>JSON.stringify([activeSlots(world),applied.map(({thing,to,message})=>[message,thing,to].join('|')).sort(),[...holders].sort(([a],[b])=>a<b?-1:1)])
/** What goes wrong when the path of a scene changes under notes that were already admitted. Nothing should. */
export function branches(scene:CustodyScene):{checks:number;faults:string[]}{
  const path=scene.lines.map((line,at):PathMessage=>({id:'m'+(at+1),...line})),faults:string[]=[],rows=answerFor(scene,'careless',0),sections=path.flatMap((_,at)=>{
    const lines=rows.lines.filter((_,index)=>rows.rows[index]!.message===at+1)
    return lines.length?[{at,admission:admit('EVENTS:\n'+lines.join('\n'),path.slice(0,at+1),scene)}]:[]})
  const all=sections.map(({admission})=>admission),full=project(path,scene,all),whole=seenIn(full);let checks=0
  const same=(what:string,one:string,other:string)=>{checks++;if(one!==other)faults.push(scene.id+': '+what)}
  let step=project(path,scene,[],0)
  for(const {at,admission} of sections)step=project(path,scene,[admission],at+1,step)
  same('one at a time',seenIn(step),whole)
  same('late notes',seenIn(project(path,scene,[...all].reverse())),whole)
  same('the same notes twice',seenIn(project(path,scene,[...all,...all])),whole)
  for(const {at} of sections){
    const until=sections.filter(section=>section.at<at).map(({admission})=>admission),others=sections.filter(section=>section.at!==at).map(({admission})=>admission)
    same('taken back to '+at,seenIn(project(path,scene,all,at)),seenIn(project(path.slice(0,at),scene,until)))
    // Edited, regenerated, hidden and not accepted: nothing that rests on the message may stay.
    const changes:[string,PathMessage][]=[['edited',{...path[at]!,text:path[at]!.text+' So it was.'}],['another answer',{...path[at]!,id:'x'}],['hidden',{...path[at]!,hidden:true}],['not accepted',{...path[at]!,void:true}]]
    for(const [what,row] of changes)same(what+' '+at,JSON.stringify(project(path.map((old,index)=>index===at?row:old),scene,all).applied),JSON.stringify(project(path,scene,others).applied))
    // A branch that leaves the path here and goes on with the same words is its own.
    const fork=path.map((row,index)=>index<at?row:{...row,id:'f'+index});same('fork at '+at,JSON.stringify(project(fork,scene,all).applied),JSON.stringify(project(path,scene,all,at).applied))
  }
  same('the first path afterwards',seenIn(project(path,scene,all)),whole)
  return {checks,faults}
}
