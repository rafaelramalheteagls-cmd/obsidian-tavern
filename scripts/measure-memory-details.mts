// Where does the automatic memory lose small details? docs/plans/MEMORY_DETAILS.md. Only invented stories, and stored answers of a real model.
// Usage: node --import tsx scripts/measure-memory-details.mts [list]    Sends nothing to a provider.
import {mkdtempSync,readFileSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {detailsOf,followDetails,sharedWords,trial,type Followed,type Memory,type Parts,type StoredAnswer} from '../test/memory-details.ts'
import {longCampaigns} from '../test/fixtures/long-campaigns.ts'

const answers=(JSON.parse(readFileSync(new URL('../test/fixtures/campaign-answers.json',import.meta.url),'utf8')) as {answers:StoredAnswer[]}).answers
for(const campaign of longCampaigns)for(const detail of detailsOf(campaign)){
  const at=campaign.language==='en'?0:1,shared=sharedWords(campaign,detail,detail.other[at])
  if(shared.length||!sharedWords(campaign,detail,detail.same[at]).length)console.log('question to correct',campaign.id,detail.id,shared.join())
}
const memories:Memory[]=await Promise.all(longCampaigns.flatMap(campaign=>[1,2].map(run=>followDetails(mkdtempSync(join(tmpdir(),'details-')),campaign,run,answers))))
const all=memories.flatMap(row=>row.followed),old=all.filter(row=>!row.recent),any=(parts:Parts)=>parts.facts||parts.summaries||parts.passages
const count=(rows:readonly Followed[],test:(row:Followed)=>boolean)=>`${rows.filter(test).length} of ${rows.length} (${Math.round(100*rows.filter(test).length/rows.length)}%)`
function show(name:string,rows:readonly Followed[]){
  console.log('\n'+name)
  console.log('  written down at all '+count(rows,row=>row.written)+', as a fact '+count(rows,row=>row.writtenFact)+', held back as unsure '+count(rows,row=>row.unsure))
  console.log('  still in the memory at the end '+count(rows,row=>row.keptFact||row.keptSummary)+': facts '+count(rows,row=>row.keptFact)+', summaries '+count(rows,row=>row.keptSummary))
  for(const how of ['same','other'] as const)console.log(`  asked in ${how} words, in the request `+count(rows,row=>any(row[how]))+': facts '+count(rows,row=>row[how].facts)+', summaries '+count(rows,row=>row[how].summaries)+', passages '+count(rows,row=>row[how].passages))
}
show('all',old)
for(const language of ['en','pt'])show(language,old.filter(row=>row.campaign.endsWith(language)))
for(const run of [1,2])show('run '+run,old.filter(row=>row.run===run))
for(const kind of ['number','place','object','deed'])show(kind,old.filter(row=>row.detail.kind===kind))
console.log('\nstill sent word for word: '+(all.length-old.length))
for(const row of memories)console.log(`${row.campaign} ${row.run}: ${row.facts.length} facts after ${row.messages} messages, ${row.factTokens} tokens`)
const ranks=old.flatMap(row=>row.rank?[row.rank]:[])
for(const how of ['same','other'] as const)console.log(`rank of the fact, ${how} words: `+ranks.map(row=>row[how]).sort((a,b)=>a-b).join(' '))
if(process.argv[2]==='list')for(const row of old)console.log([row.campaign,row.run,row.detail.id,row.written?'written':'NEVER',row.keptFact?'fact':'-',row.keptSummary?'summary':'-',...(['same','other'] as const).map(how=>how+':'+(Object.entries(row[how]).filter(([,yes])=>yes).map(([part])=>part).join('+')||'NOTHING'))].join(' | '))

// Ways to choose old passages, tried beside the app. `gain`: in the request with today's facts and summaries, and this choice of passages.
const byId=new Map(longCampaigns.map(row=>[row.id,row]))
for(const long of [false,true])for(const how of ['same','other'] as const){
  const rows=old.map(row=>({row,found:trial(byId.get(row.campaign)!,row,how,long)})),without=({row}:typeof rows[number])=>row[how].facts||row[how].summaries
  console.log(`\n${long?'long':'short'} replies, ${how} words. Facts and summaries alone ${rows.filter(without).length} of ${rows.length}`)
  for(const way of ['today','six','led','both'] as const)console.log(`  ${way}: passages ${rows.filter(({found})=>found[way]).length}, whole request ${rows.filter(one=>without(one)||one.found[way]).length}`+
    (way==='led'?'':`, ${Math.round(rows.reduce((sum,{found})=>sum+found.tokens[way],0)/rows.length)} tokens`))
}
