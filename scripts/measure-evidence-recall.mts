// Compares the context of the app with the trial recall of original passages. See docs/plans/EVIDENCE_RECALL.md.
// Usage: node --import tsx scripts/measure-evidence-recall.mts [development|reserved] [--save] [--orders]
//        node --expose-gc --import tsx scripts/measure-evidence-recall.mts --cost [messages] [--long]
//        node --import tsx scripts/measure-evidence-recall.mts [set] --preset=FILE   with a real preset that has trackers
// Invented stories. Sends nothing to a provider.
import {readFileSync,writeFileSync} from 'node:fs'
import {findPassages} from '../packages/memory-engine/src/index.ts'
import {recall} from '../test/evidence-recall.ts'
import {openCampaign} from '../test/recall-contexts.ts'
import {allSetups,frozenRules,measure,verdict,type Score} from '../test/recall-measure.ts'
import {campaignOf,scenes} from '../test/recall-scenes.ts'

const args=process.argv.slice(2),set=args.includes('reserved')?'reserved':'development',percent=(value:number|undefined)=>value===undefined?'-':Math.round(value*1000)/10+'%'
const table=(rows:readonly Score[])=>{
  for(const today of rows.filter(row=>row.variant==='A')){
    console.log(`\n${today.language} · ${today.setup}`)
    console.table(Object.fromEntries(rows.filter(row=>row.language===today.language&&row.setup===today.setup).map(row=>{
      const {recall:found,gain,precision,abstention,passes}=verdict(row,today)
      return [row.variant,{evidence:percent(found),gain:percent(gain),precision:percent(precision),silent:percent(abstention),exposed:row.exposed+'/'+row.secrets,hidden:row.hidden,'old only':row.stale,'cut speech':row.cut,
        trackers:row.trackers,owner:`${row.right}+${row.wrong}/${row.owners}`,tokens:row.tokens,most:row.most,passes}]
    })))
  }
}
if(args.includes('--cost')){
  const size=Number(args.find(arg=>/^\d+$/.test(arg))??10_000),rows=scenes.development.en,turns=campaignOf(rows,{between:size/2-35})
  const gc=()=>{(globalThis as {gc?:()=>void}).gc?.();return process.memoryUsage()},campaign=await openCampaign(turns,'en',{preset:'none',memory:false})
  const old=campaign.eligible(new Set()).map(row=>args.includes('--long')?{...row,text:Array(4).fill(row.text).join('\n\n')}:row),characters=old.reduce((sum,row)=>sum+row.text.length,0),before=gc(),times:Record<string,number[]>={now:[],trial:[]}
  let peak=before.heapUsed
  for(let round=0;round<21;round++)for(const {question} of rows)for(const [name,run] of [['now',()=>findPassages(old,question,3)],['trial',()=>recall(old,question,frozenRules)]] as const){
    const started=performance.now();run();const ms=performance.now()-started
    if(round)times[name]!.push(ms)
    peak=Math.max(peak,process.memoryUsage().heapUsed)
  }
  const after=gc(),at=(values:number[],share:number)=>Math.round(values.toSorted((a,b)=>a-b)[Math.floor(values.length*share)]!*10)/10,mb=(value:number)=>Math.round(value/1e5)/10
  console.log(JSON.stringify({messages:old.length,characters,...Object.fromEntries(Object.entries(times).map(([name,values])=>[name,{runs:values.length,p50:at(values,.5),p95:at(values,.95),worst:at(values,.999)}])),
    heapKeptMB:mb(after.heapUsed-before.heapUsed),heapPeakMB:mb(peak-before.heapUsed),rssMB:mb(after.rss-before.rss),diskBytes:0},null,1))
}else{
  const file=args.find(arg=>arg.startsWith('--preset='))?.slice(9),bundled=file&&readFileSync(file,'utf8'),used=bundled?allSetups.filter(row=>row.preset==='obsidian'):allSetups
  const results=(await Promise.all((['en','pt'] as const).flatMap(language=>used.map(setup=>measure(scenes[set][language],setup,7,undefined,bundled))))).flat()
  table(results)
  if(args.includes('--save'))writeFileSync(new URL('../test/fixtures/recall-results.json',import.meta.url),JSON.stringify(results,null,1)+'\n')
  // The place of a scene in the story is chance. Other orders show how much it matters.
  if(args.includes('--orders'))for(const language of ['en','pt'] as const)for(const setup of allSetups){
    const seen=await Promise.all([1,2,3,4,5].map(seed=>measure(scenes[set][language],setup,seed,['A','B open','B sure'])))
    console.log(language,seen[0]![0]!.setup,['A','B open','B sure'].map(name=>name+' '+seen.map(rows=>percent(verdict(rows.find(row=>row.variant===name)!,rows[0]!).recall)).join(' ')).join(' | '))
  }
}
