// What the Inspector says about each request of the long campaigns, checked against the request that then went out, and what looking costs.
// Usage: node --import tsx scripts/measure-exposure.mts    Plays stored answers. Sends nothing to a provider.
import {execFile} from 'node:child_process'
import {readFileSync} from 'node:fs'
import {promisify} from 'node:util'
import {factsMessage} from '../packages/prompt-engine/src/manual-memory.ts'
import {fold} from '../packages/memory-engine/src/passages.ts'
import {longCampaigns} from '../test/fixtures/long-campaigns.ts'
import {campaignPayloads} from '../test/payloads.ts'

// The sentence before the list of facts, taken from the app itself.
const heading=factsMessage([]).content.split('\n')[0]!
const [,script,mode,id,run]=process.argv
const none=()=>({looks:0,notReady:0,facts:0,sent:0,listed:0,listedTrue:0,message:0,messageTrue:0,summary:0,summaryTells:0,summaryJudged:0,passage:0,missed:0,conflicts:0,conflictTells:0,conflictJudged:0,notRecorded:0,probes:0,probeExposed:0})
type Counts=ReturnType<typeof none>
type Part={name:string;counts:Counts;ms:number[];own:number[];parts:Record<string,number>;input:number;rss:number;hash:string}
if(mode==='look'||mode==='plain'){
  const campaign=longCampaigns.find(row=>row.id===id)!,counts=none(),ms:number[]=[],own:number[]=[],parts:Record<string,number>={},about=Object.values(campaign.about);let input=0
  const played=await campaignPayloads(id!,Number(run),true,mode==='plain'?undefined:({report,ms:took,prompt,history})=>{
    counts.looks++;ms.push(took)
    if(report.status!=='ready'){counts.notReady++;return}
    own.push(report.elapsedMs);input+=report.budget.input
    for(const part of report.components)parts[part.kind]=(parts[part.kind]??0)+part.tokens
    const contents=prompt.messages.map(row=>row.content),whole=contents.join('\n'),summaries=prompt.summaries.filter(text=>whole.includes(text))
    const list=whole.split(heading)[1]?.split('</')[0]??''
    const tells=(summary:number,text:string)=>{const matter=about.filter(row=>row.test(fold(text)));return matter.length?matter.some(row=>row.test(fold(summaries[summary-1]??''))):undefined}
    for(const fact of report.knowledge.facts){
      const ways=report.sent[fact.id]??[]
      counts.facts++;if(ways.length)counts.sent++
      if(fact.known==='names'&&ways.length)for(const name of campaign.cast)if(!report.knowledge.people.find(row=>row.name===name)?.knows.some(item=>item.fact===fact.id))counts.notRecorded++
      if(!ways.some(way=>way.by==='facts')&&list.includes(fact.text))counts.missed++
      for(const way of ways){
        if(way.by==='facts'){counts.listed++;if(list.includes(fact.text))counts.listedTrue++}
        if(way.by==='message'){counts.message++;if(whole.includes(history[way.place-1]!))counts.messageTrue++}
        if(way.by==='passage')counts.passage++
        if(way.by==='summary'){counts.summary++;const told=tells(way.at!,way.earlier??fact.text);if(told!==undefined){counts.summaryJudged++;if(told)counts.summaryTells++}}
      }
    }
    for(const item of report.conflicts){counts.conflicts++;const told=tells(item.summary,item.text);if(told!==undefined){counts.conflictJudged++;if(told)counts.conflictTells++}}
    // Somebody is asked about a matter: is it in the request although nothing records that they know it?
    const turn=prompt.line==='main'?campaign.turns[prompt.turn]:undefined
    if(turn?.probe){
      const {matter,asked}=turn.probe,mine=report.knowledge.facts.filter(fact=>campaign.about[matter]!.test(fold(fact.title+'. '+fact.text))&&report.sent[fact.id])
      counts.probes++
      if(mine.some(fact=>fact.known==='names'&&!report.knowledge.people.find(row=>row.name===asked)?.knows.some(item=>item.fact===fact.id)))counts.probeExposed++
    }
  })
  console.log(JSON.stringify({name:id+'/'+run,counts,ms,own,parts,input,rss:process.resourceUsage().maxRSS/1024,hash:played.hash} satisfies Part))
}else{
  const waiting=longCampaigns.flatMap(row=>[1,2].map(run=>[row.id,run] as const)).flatMap(name=>(name[1]===1?['look','plain'] as const:['look'] as const).map(kind=>[kind,...name] as const)),done:Record<'look'|'plain',Part[]>={look:[],plain:[]}
  await Promise.all(Array.from({length:4},async()=>{
    for(let next;next=waiting.shift();)done[next[0]].push(JSON.parse((await promisify(execFile)(process.execPath,['--import','tsx',script!,...next.map(String)],{maxBuffer:1<<26})).stdout))
  }))
  const recorded=JSON.parse(readFileSync('test/fixtures/payloads.json','utf8')).campaigns as Record<string,{hash:string}>
  const total=done.look.reduce((sum,row)=>Object.fromEntries(Object.entries(sum).map(([key,value])=>[key,value+row.counts[key as keyof Counts]])) as Counts,none())
  const at=(rows:number[],share:number)=>rows.sort((a,b)=>a-b)[Math.floor((rows.length-1)*share)]!.toFixed(0)+' ms',mean=(rows:Part[])=>(rows.reduce((sum,row)=>sum+row.rss,0)/rows.length).toFixed(0)+' MB'
  console.log('requests as recorded while looking:',done.look.every(row=>recorded[row.name]?.hash===row.hash)?'all the same':'DIFFERENT')
  console.log(total)
  const ms=done.look.flatMap(row=>row.ms),own=done.look.flatMap(row=>row.own)
  console.log('answer of the route: half within',at(ms,.5),'95% within',at(ms,.95),'longest',at(ms,1),'| the reading itself:',at(own,.5),at(own,.95),at(own,1))
  console.log('most memory of a process: with looking',mean(done.look.filter(row=>row.name.endsWith('/1'))),'without',mean(done.plain))
  const input=done.look.reduce((sum,row)=>sum+row.input,0),parts:Record<string,number>={}
  for(const row of done.look)for(const [kind,tokens] of Object.entries(row.parts))parts[kind]=(parts[kind]??0)+tokens
  console.log('tokens of a request:',Math.round(input/(total.looks-total.notReady)),Object.entries(parts).sort((a,b)=>b[1]-a[1]).map(([kind,tokens])=>kind+' '+(tokens/input*100).toFixed(1)+'%').join(', '))
}
