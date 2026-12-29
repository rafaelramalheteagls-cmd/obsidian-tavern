// Keeps every request of the long campaigns with what the Inspector says about it, for scripts/exposure-baseline.mts.
// Usage: node --import tsx scripts/capture-exposure.mts <folder outside the repository>    Plays stored answers. Sends nothing to a provider.
import {execFile} from 'node:child_process'
import {mkdirSync,readFileSync,writeFileSync} from 'node:fs'
import {join} from 'node:path'
import {promisify} from 'node:util'
import {longCampaigns} from '../test/fixtures/long-campaigns.ts'
import {campaignPayloads} from '../test/payloads.ts'
import type {Captured} from '../test/exposure-baseline.ts'

const [,script,folder,id,run]=process.argv
if(!folder)throw Error('usage')
if(id){
  const rows:Captured[]=[]
  const {hash}=await campaignPayloads(id,Number(run),true,({report,prompt,history})=>{
    if(report.status!=='ready')throw Error(report.status)
    rows.push({campaign:id,run:Number(run),line:prompt.line,turn:prompt.turn,messages:prompt.messages,summaries:prompt.summaries,spans:prompt.spans,history,report})
  })
  const recorded=JSON.parse(readFileSync('test/fixtures/payloads.json','utf8')).campaigns[id+'/'+run].hash
  if(hash!==recorded)throw Error('not the recorded requests')
  writeFileSync(join(folder,id+'-'+run+'.json'),JSON.stringify(rows))
}else{
  mkdirSync(folder,{recursive:true})
  const waiting=longCampaigns.flatMap(row=>[1,2].map(run=>[row.id,String(run)]))
  await Promise.all(Array.from({length:4},async()=>{for(let next;next=waiting.shift();)await promisify(execFile)(process.execPath,['--import','tsx',script!,folder,...next])}))
  console.log('captured, and all requests are the recorded ones')
}
