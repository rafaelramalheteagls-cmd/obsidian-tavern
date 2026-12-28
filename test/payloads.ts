import {createHash,randomUUID} from 'node:crypto'
import {mkdtempSync,readFileSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {MemoryRepository} from '../packages/database/src/index.ts'
import {DesktopDocuments} from '../apps/server/src/desktop-documents.ts'
import {LorebookStudio} from '../apps/server/src/lorebooks.ts'
import type {Message} from '../packages/core/src/index.ts'
import {playCampaign} from './campaign-run.ts'
import {longCampaigns} from './fixtures/long-campaigns.ts'
import {at as scene,worldHost} from './fixtures/world-host.ts'

// What the app sends, as hashes of the exact text, to prove that a change of the code changes no request. See test/payloads.test.ts.

export const digest=(value:unknown)=>createHash('sha256').update(JSON.stringify(value)).digest('hex').slice(0,20)
type Stored={key:string;campaign:string;run:number;text:string|null;finish?:string|null}

/** Every kind of reply, with memory, lore, trackers and a branch, in a chat with one character or a group. */
export async function chatPayloads(group:boolean,plain=false):Promise<Record<string,string>>{
  const repo=new MemoryRepository(),documents=new DesktopDocuments(join(process.env.TAVERN_TEST_ROOT??mkdtempSync(join(tmpdir(),'payloads-')),randomUUID()))
  const chat=await worldHost(repo,documents,group,{Ana:{description:'{{char}} keeps the quay for {{user}}.',scenario:'A storm is near.',exampleDialogue:'<START>\n{{user}}: Hello.\n{{char}}: Mind the ropes.',firstMessage:'{{char}} waves.'},Rui:{description:'Rui sweeps.'}},plain)
  const studio=new LorebookStudio(repo),book=studio.save({name:'Town',entries:[{keys:['quay'],enabled:true,order:10,content:'The mayor owns the quay.'}]}),target={kind:'session' as const,id:(await chat.view()).session!.id}
  const pins=[{book:book.summary.id,revision:book.revision}]
  studio.bind({...target,pins,expectedRevision:studio.binding(target).revision})
  studio.bind({...target,pins,expectedRevision:studio.binding(target).revision,runtime:true})
  // Only a preset explains trackers, and lore refuses to read them without one.
  const at=(...input:Parameters<typeof scene>)=>plain?'Rain at '+input[0]+'.':scene(...input)
  const seen:Record<string,string>={}
  const step=async(name:string,run:()=>Promise<unknown>)=>{
    let end=''
    const before=chat.requests.length
    try{end=(await run() as {status?:string}|undefined)?.status??''}catch(error){end=(error as Error).message}
    const sent=chat.requests.slice(before)
    seen[name]=sent.length?sent.map(digest).join(' '):'nothing sent: '+end
  }
  await step('first',()=>chat.say(at('Quay','Ana, Helena',[['Ana','Helena',70,70,'0','0','Allies']])+'\nAna hides the lantern of the lighthouse.'))
  await chat.memory(true)
  await step('second',()=>chat.say(at('Quay')+'\nAna counts the coins.'))
  await chat.remember('NEW | secret | lantern | Ana hid the lantern. | Ana, Helena | 2\nNEW | object | tide | The tide is low. | all | 2',undefined,'Ana hid something at the quay.')
  for(const name of ['third','fourth'])await step(name,()=>chat.say(at('Tower')+'\nHelena climbs the '+name+' stair.'))
  await chat.remember('NEW | threat | storm | A storm comes. | - | 2',undefined,'They climbed.').catch(()=>undefined)
  for(const mode of ['continue','regenerate','alternative','impersonate'] as const)await step(mode,()=>chat.say('The lantern of the lighthouse swings.',mode))
  // Trackers that are complete can not be continued, so a reply without them comes first.
  await step('prose',()=>chat.say('Helena waits on the stair for the lighthouse'))
  await step('continue the prose',()=>chat.say(' and the lantern.','continue'))
  await step('after them',()=>chat.say(at('Quay')+'\nThe lantern of the lighthouse is gone.'))
  if(group){
    const {session}=await chat.view(),rui=repo.read().sessionConfigurations[session!.configuration.id]!.group![1]!.revision
    await step('other speaker',()=>chat.say('Rui sweeps the quay.','normal',chat.branch,rui))
  }
  const history=(await chat.view()).history,branch=await chat.act('fork',history[history.length-3]!.id)
  await step('branch',()=>chat.say(at('Cellar')+'\nHelena looks for the lantern of the lighthouse.','normal',branch))
  await chat.host.close()
  return seen
}
/** One of the long campaigns with its stored answers: every prompt of it, and every request of the memory. */
export async function campaignPayloads(id:string,run:number,both=true,look?:NonNullable<Parameters<typeof playCampaign>[3]>['look']){
  const rows=(JSON.parse(readFileSync(new URL('./fixtures/campaign-answers.json',import.meta.url),'utf8')) as {answers:Stored[]}).answers.filter(row=>row.campaign===id&&row.run===run)
  const hash=(messages:readonly Message[])=>createHash('sha256').update(JSON.stringify(messages)).digest('hex').slice(0,16)
  const trace=await playCampaign(mkdtempSync(join(tmpdir(),'payloads-')),longCampaigns.find(row=>row.id===id)!,request=>{
    const found=rows.find(row=>row.key===[id,run,request.line,request.turn,request.kind,hash(request.messages)].join('/'))
    if(!found)throw Error('another request than the stored one: '+[id,run,request.line,request.turn,request.kind].join('/'))
    return {text:found.text??'',finish:found.finish??'length'}
  },{context:8000,branch:both,...(look?{look}:{})})
  return {prompts:trace.prompts.length,requests:trace.requests.length,hash:digest([trace.prompts.map(row=>row.messages),trace.requests.map(row=>row.messages)])}
}
