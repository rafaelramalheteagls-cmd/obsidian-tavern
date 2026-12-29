// The world engine of an earlier commit against the one here, over the same invented paths: values, doubts, counters, order of
// changes and what a prompt is told. Used for P0, see docs/architecture/EVIDENCE_BOUNDARY.md.
// Usage: node --import tsx scripts/compare-world-engine.mts    Takes about a minute and needs the history of the repository.
// Of use as long as both engines should give the same. A commit before P0 only: it calls the engine as it was then.
import {spawn,execFileSync} from 'node:child_process'
import {mkdirSync,rmSync,writeFileSync} from 'node:fs'
import {ompTrackers} from '../packages/core/src/index.ts'
import * as now from '../packages/world-engine/src/index.ts'
import {defaultTrackers,reply,withRecords,type Pair} from '../test/fixtures/world-stories.ts'
const contract={...defaultTrackers,trackers:ompTrackers.map(row=>row.id)}
const before='5ff05aa',folder=new URL('../dist/world-engine-'+before+'/',import.meta.url)
/** Seed and number of paths of each part, as in P0, so that the totals are the same. */
const parts:[number,number][]=[[22,2727],[1,2736],[333,2696],[4444,2732]]
if(!process.argv[2]){
  const git=(...args:string[])=>execFileSync('git',args,{encoding:'utf8'}),at='packages/world-engine/src'
  mkdirSync(folder,{recursive:true})
  for(const file of git('ls-tree','--name-only',before,at+'/').trim().split('\n'))
    writeFileSync(new URL(file.slice(at.length+1),folder),git('show',before+':'+file).replaceAll("'@tavern/core'","'../../packages/core/src/index.ts'"))
  const total={turns:0,observed:0,applied:0,waited:0,lines:0}
  const ends=await Promise.all(parts.map(([seed,runs])=>new Promise<number|null>(done=>{
    const child=spawn(process.execPath,['--import','tsx',process.argv[1]!,String(seed),String(runs)],{stdio:['ignore','pipe','inherit']});let text=''
    child.stdout.on('data',part=>{text+=part});child.on('close',code=>{
      if(code===0)for(const [name,value] of Object.entries(JSON.parse(text) as typeof total))total[name as keyof typeof total]+=value
      else console.log(text);done(code)})
  })))
  rmSync(folder,{recursive:true,force:true})
  console.log(ends.every(code=>code===0)?'The same':'NOT the same',total)
  process.exit(ends.every(code=>code===0)?0:1)
}
const old=await import(new URL('index.ts',folder).href) as any,limit=Number(process.argv[3])
const seed0=Number(process.argv[2]);let seed=seed0;const roll=()=>{seed=seed*1664525+1013904223>>>0;return seed/2**32},pick=<T,>(rows:readonly T[])=>rows[Math.floor(roll()*rows.length)]!,maybe=(p:number)=>roll()<p
const people=['Ana','Rui','Ivo','Avó','Maria Lima','Maria Souza','Unknown'],things=['Lantern','Rope','Chave de prata','Map'],places=['Pier','Mill','Unknown','Moinho'],conds=['Well','Dead','morta','Hurt','lost','Paid','used up']
const proses=['Rain.','Ana gives Rui the rope.','Rui takes the lantern from Ana.','Ivo dies.','The debt is paid.','Ana offers Rui the lantern.','Rui does not take the map.','Ivo walks to the mill.','Ana entrega a chave de prata a Rui.','You take the map.','Maria Lima buys a rope.','Ana and Rui find the ferry. The ferry is found.','“Ivo is dead,” says Ana.','Ana loses the lantern. The lantern breaks.','Rui becomes the captain.','Avó morre.']
const step=()=>pick(['0','+2','-3','+20','+21','-40','unchanged'])
const records=():any[]=>[
  ...maybe(.5)?[['obs_npc',[['Name',pick(people)],['Location',pick(places)],['Activity',pick(['Sleeping','Unknown'])],['Condition',pick(conds)],['Availability',pick(['Busy','Unknown'])]]]]:[],
  ...maybe(.4)?[['obs_party',[['Name',pick(people)],['Role',pick(['Scout','Captain'])],['Condition',pick(conds)],['Location',pick(places)]]]]:[],
  ...maybe(.4)?[['obs_status',[['Name',pick(people)],['HP',pick(['10','7'])],['Condition',pick(conds)],['Role',pick(['Captain','Cook'])]]]]:[],
  ...Array.from({length:Math.floor(roll()*4)},()=>['obs_inventory',[['Owner',pick(people)],['Item',pick([...things,'None'])],['Quantity',pick(['1','2','0','Unknown'])],['Condition',pick(['Good','Worn','destroyed'])],['Notes',pick(['Secret','Unknown'])]]]),
  ...maybe(.5)?[['obs_quest',[['Title',pick(['The debt','Find the ferry'])],['State',pick(['Active','Paid','Completed','Failed','abandonada'])],['Objective',pick(['Pay','Unknown'])],['Progress',pick(['Half','Done'])],['Reward','Unknown']]]]:[]]
const pairs=():Pair[]=>Array.from({length:Math.floor(roll()*3)},()=>[pick(people),pick(people),pick([48,50,52,70,100,0,'Unknown'] as const),pick([50,53,'Unknown'] as const),step(),step(),pick(['Friends','Rivals','Unknown'])] as any)
const names={shared:new Set(maybe(.3)?['ivo']:[]),players:new Set(maybe(.5)?['rui']:[])}
const legacy=(w:any,m:any)=>JSON.stringify({s:m.activeSlots(w).map(({untold,waits,...r}:any)=>({...r,...(waits?{waits:{value:waits.value,place:waits.place,message:waits.message,why:waits.why},over2:m.mayBeOver({...r,waits})}:{})})),c:w.counts,l:w.limited,v:[...w.several],t:m.recentTransitions(w).map(({origin,...r}:any)=>r)})
let turns=0,applied=0,waited=0,lines=0,observed=0
for(let run=0;run<limit;run++){
  let a:any=old.newWorld(),b:any=now.newWorld()
  for(let i=1;i<=25;i++){
    const prose=pick(proses)+' '+pick(proses);let text=withRecords(reply({at:pick(places),present:pick(['Ana, Rui','Ivo (far away); Ana','None','Unknown'])},prose,pairs()),...records())
    if(maybe(.08))text=text.slice(0,Math.floor(text.length*roll()))
    if(maybe(.04))text=text.replace('</obs_','<obs_')
    const has=maybe(.95)?contract:undefined,base={id:'m'+i,place:i,...(maybe(.05)?{cut:true as const}:{}),...(maybe(.1)?{edited:true as const}:{})}
    old.stepWorld(a,{...base,claims:old.readWorld(text,has),prose:old.proseOf(text)},names)
    const read=now.readOmp(text,has);observed+=read.observations.length;now.stepWorld(b,{...read,...base},names)
    if(maybe(.1)){old.undoWorld(a);now.undoWorld(b)}
    turns++
    if(legacy(a,old)!==legacy(b,now)){console.log('DIFFERENT',seed0,run,i,'\n'+legacy(a,old)+'\n'+legacy(b,now));process.exit(1)}
    const from=Math.floor(roll()*i),need={sent:(p:number)=>p>from,asked:pick(proses),players:names.players,room:pick([60,200,600]),cost:(t:readonly string[])=>t.join('').length/4}
    const x=old.tellState(a,need),y=now.tellState(b,need);lines+=y.length
    if(JSON.stringify(x)!==JSON.stringify(y)){console.log('TOLD DIFFERENT',seed0,run,i,x,y);process.exit(1)}
  }
  applied+=b.counts.applied;waited+=b.counts.waited
}
console.log(JSON.stringify({turns,observed,applied,waited,lines}))
