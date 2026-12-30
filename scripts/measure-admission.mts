import {existsSync} from 'node:fs'
import {admit,project,type PathMessage} from '../test/admission.ts'
import {branches,conditions,interval,least,run,tallyOf,total,type Arm} from '../test/admission-trial.ts'
import {custodyDevelopment} from '../test/fixtures/custody-development.ts'
import type {CustodyScene} from '../test/fixtures/custody-scenes.ts'

// The numbers of docs/plans/F0_ADMISSION.md. Asks no model. --holdout: the reserved scenes, only when nothing changes any more. --rows: every row. --cost: time and memory.
const args=new Set(process.argv.slice(2)),reserved=new URL('../test/fixtures/custody-holdout.ts',import.meta.url)
if(args.has('--cost'))cost()
else{
  let all:CustodyScene[]=custodyDevelopment
  if(args.has('--holdout')){if(!existsSync(reserved))throw Error('no reserved scenes');all=(await import(reserved.href)).custodyHoldout}
  const ways:[string,Arm,Parameters<typeof run>[4]][]=[['A','A',{}],['A, own prose','A',{made:false}],['B','B',{}],['B, own prose','B',{made:false}],['C','C',{}],['C near (diagnosis)','C',{proof:'nearness'}]]
  const percent=(value:number)=>Number.isFinite(value)?Math.round(value*1000)/10+'%':'-',span=(value?:[number,number])=>value?value.map(percent).join('–'):'-'
  for(const language of ['en','pt'] as const){
    const scenes=all.filter(scene=>scene.language===language)
    console.log(`\n${language}: ${scenes.length} scenes, ${scenes.flatMap(scene=>scene.events).filter(event=>event.proven).length} provable events, ${scenes.flatMap(scene=>[...scene.traps,...scene.events.filter(event=>!event.proven)]).length} traps`)
    for(const condition of conditions){
      const table:Record<string,object>={}
      for(const [name,arm,how] of ways){
        const runs=scenes.map((scene,index)=>run(scene,condition,index,arm,how)),rows=runs.map(one=>tallyOf(one,condition)),sum=total(rows)
        // For the diagnosis the engine is left out: its admitted rows are what counts.
        const near=how?.proof==='nearness',good=near?sum.admitted:sum.applied,bad=near?sum.letIn:sum.took
        table[name]={coverage:`${good}/${sum.events} ${percent(good/sum.events)}`,'95%':span(interval(rows,row=>(near?row.admitted:row.applied)/row.events)),false:`${bad}/${sum.traps}`,precision:percent(good/(good+bad)),'at least':percent(least(good,good+bad)),abstained:percent(1-bad/sum.traps),
          holder:`${sum.right} right, ${sum.wrong} wrong, ${sum.unsure} unsure`}
        if(args.has('--rows')&&(name==='C'||near||name==='B'))for(const [index,{outcomes}] of runs.entries())for(const one of outcomes)
          console.log([language,condition,name,scenes[index]!.id,one.row.trap??one.row.event!.way,one.line,one.broken?'broken':'',one.admitted?'admitted':'refused: '+(one.why??'-'),one.applied?'applied':''].join(' ; '))
      }
      console.log('\n'+condition);console.table(table)
    }
    const kinds=scenes.map((scene,index)=>run(scene,'clean',index,'C')),by:Record<string,[number,number]>={}
    for(const {outcomes} of kinds)for(const {row,applied} of outcomes)for(const key of [row.operation,row.event!.way]){const cell=by[key]??=[0,0];cell[1]++;if(applied)cell[0]++}
    console.log('C, clean, applied of all:',JSON.stringify(by))
    const checked=scenes.map(branches);console.log(`branches: ${checked.reduce((sum,row)=>sum+row.checks,0)} checks, ${checked.flatMap(row=>row.faults).length} faults`,checked.flatMap(row=>row.faults).slice(0,5))
    // The rules written before in docs/plans/F0_ADMISSION.md.
    const of=(condition:typeof conditions[number],arm:Arm)=>total(scenes.map((scene,index)=>tallyOf(run(scene,condition,index,arm),condition)))
    const clean=of('clean','C'),careless=of('careless','C'),broken=of('careless, one line broken','C'),broken0=of('careless, one line broken','A'),wrong=[careless,broken,of('kinds','C'),of('turned','C')].reduce((sum,row)=>sum+row.took,0)
    console.log({precision:careless.took/(careless.took+careless.applied)>.05?'fails':careless.applied+careless.took<59?`inconclusive (${careless.applied+careless.took} applied, 59 needed)`:'passes',falseEffects:wrong?'fails: '+wrong:'passes',
      coverage:clean.applied/clean.events>=.6?'passes':'fails',gainOverA:broken.applied>broken0.applied?'passes':'fails',abstention:1-careless.took/careless.traps>=.95?'passes':'fails',branches:checked.some(row=>row.faults.length)?'fails':'passes'})
  }
}

function cost(){
  const steps=['A mill','A road','The rain','A door','The market'],base='Rolf gives Ute the red ledger. ',back='Ute gives Rolf the red ledger. '
  const quantile=(values:number[],q:number)=>Math.round([...values].sort((a,b)=>a-b)[Math.min(values.length-1,Math.floor(values.length*q))]!*100)/100
  for(const size of [100,1000,5000,10000]){
    const path:PathMessage[]=Array.from({length:size},(_,at)=>({id:'r'+at,narrator:at%2===1,text:at%2===0?'I go on.':(at%8===1?base:at%8===5?back:'')+steps[at%5]+' is all there is to see, and nobody speaks for a long while. '.repeat(6)}))
    const setting={cast:['Rolf','Ute','Mira'],player:'Mira',known:[{thing:'red ledger',holder:'Rolf'}]}
    // One answer for each eight messages, as the memory asks for them.
    const ask=(from:number)=>admit('EVENTS:\n'+[1,5].filter(at=>from+at<size).map(at=>`GIVE | red ledger | ${at===1?'Ute':'Rolf'} | ${at+1}`).join('\n'),path.slice(from,from+8),setting)
    const timed=(times:number,work:()=>unknown)=>{const values:number[]=[];for(let time=0;time<times;time++){const start=performance.now();work();values.push(performance.now()-start)}return `${quantile(values,.5)} / ${quantile(values,.95)} ms`}
    global.gc?.();const heap=process.memoryUsage().heapUsed,start=performance.now(),cpu=process.cpuUsage()
    const admissions=Array.from({length:Math.floor(size/8)},(_,at)=>ask(at*8)),full=project(path,setting,admissions),initial=performance.now()-start,used=process.cpuUsage(cpu)
    global.gc?.();const kept=process.memoryUsage()
    const edited=path.map((row,at)=>at===1?{...row,text:row.text+' '}:row),last=Math.floor(size/8)*8-8,nearly=project(path,setting,admissions.slice(0,-1),last)
    console.log(JSON.stringify({messages:size,changes:full.applied.length,initial:Math.round(initial)+' ms',cpu:Math.round((used.user+used.system)/1000)+' ms',
      'append p50/p95':timed(60,()=>{const next=ask(last);project(path,setting,[next],size,nearly)}),'read again':timed(60,()=>project(path,setting,admissions)),'late note':timed(60,()=>project(path,setting,[...admissions.slice(1),admissions[0]!])),
      'old change':timed(60,()=>project(edited,setting,admissions)),fork:timed(60,()=>project(path,setting,admissions,Math.floor(size/2))),'one answer alone':timed(200,()=>ask(last)),
      heap:Math.round((kept.heapUsed-heap)/1024)+' KiB',rss:Math.round(kept.rss/1048576)+' MiB',stored:Math.round(JSON.stringify(admissions).length/1024)+' KiB'}))
  }
}
