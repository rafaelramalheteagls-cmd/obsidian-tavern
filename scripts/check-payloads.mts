// Whether the app still sends exactly what test/fixtures/payloads.json records. Sends nothing to a provider.
// Usage: node --import tsx scripts/check-payloads.mts [record]
import {execFile} from 'node:child_process'
import {existsSync,readFileSync,writeFileSync} from 'node:fs'
import {promisify} from 'node:util'
import {longCampaigns} from '../test/fixtures/long-campaigns.ts'
import {campaignPayloads,chatPayloads} from '../test/payloads.ts'

const file='test/fixtures/payloads.json',[,script,mode,id,run]=process.argv
if(mode==='campaign')console.log(JSON.stringify(await campaignPayloads(id!,Number(run))))
else{
  const names=longCampaigns.flatMap(row=>[1,2].map(run=>[row.id,run] as const)),waiting=[...names],campaigns:Record<string,{prompts:number;requests:number;hash:string}>={}
  // Four at a time: each plays a whole campaign.
  await Promise.all(Array.from({length:4},async()=>{
    for(let next;next=waiting.shift();)campaigns[next.join('/')]=JSON.parse((await promisify(execFile)(process.execPath,['--import','tsx',script!,'campaign',next[0],String(next[1])],{maxBuffer:1<<26})).stdout)
  }))
  const now={alone:await chatPayloads(false),group:await chatPayloads(true),plain:await chatPayloads(false,true),plainGroup:await chatPayloads(true,true),
    campaigns:Object.fromEntries(names.map(name=>[name.join('/'),campaigns[name.join('/')]]))}
  if(mode==='record'){
    if(existsSync(file))throw Error('there is a record already')
    writeFileSync(file,JSON.stringify(now,null,1)+'\n')
  }
  const same=readFileSync(file,'utf8').trim()===JSON.stringify(now,null,1),sum=(key:'prompts'|'requests')=>Object.values(campaigns).reduce((total,row)=>total+row[key],0)
  console.log(same?'the same requests, byte for byte:':'DIFFERENT:',sum('prompts'),'prompts and',sum('requests'),'requests of the memory in the campaigns')
  if(!same){console.log(JSON.stringify(now,null,1));process.exitCode=1}
}
