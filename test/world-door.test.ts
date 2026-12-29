import {describe,expect,test} from 'vitest'
import {MemoryRepository} from '../packages/database/src/index.ts'
import type {DocumentStore} from '../apps/server/src/platform.ts'
import {gatewaySettings} from '../apps/server/src/bound-planner.ts'
import {plan,planWithOrigin} from '../apps/server/src/planner.ts'
import {fallback,guardOf,type Gateway} from '../packages/core/src/index.ts'
import type {WorldTelling} from '../packages/prompt-engine/src/index.ts'
import {at,worldHost} from './fixtures/world-host.ts'

// The entry of the Context Orchestrator for the state of the story. The app passes no world yet, so here is one that only answers.

const documents=():DocumentStore=>{
  const files=new Map<string,string>()
  return {read:name=>files.get(name)??null,write:(name,text)=>{files.set(name,text)},create:(name,text)=>{files.set(name,text)},exists:name=>files.has(name),remove:name=>{files.delete(name)}}
}
const line='[message 2] Lantern: owner Ana',filler='The rain falls over the quay and the ferry waits. '.repeat(90)
async function chat(plain:boolean,memory:boolean,trim=false){
  const repo=new MemoryRepository(),own=await worldHost(repo,documents(),false,{},plain)
  for(let i=1;i<=8;i++){
    await own.say(plain?`Reply ${i}. ${filler}`:at('Place '+i)+`\nReply ${i}. ${filler}`)
    if(memory&&i===1){await own.memory(true);await own.remember('NEW | secret | lantern | Ana hid the lantern. | Ana | 2')}
  }
  const state=own.app.story(own.branch),view=own.app.view(own.branch,state)
  // The newest message is the player's, as when a reply is asked for.
  const history=view.history.slice(0,-1),head=history.at(-1)!.id,scene=own.app.nextScene(view,state)
  const configuration=scene.configuration&&{...scene.configuration,...(trim?{model:{...scene.configuration.model,longCampaign:{auto:true,protect:2}}}:{})}
  const context={guard:guardOf(view.guard),story:view.story,coins:view.coins,actor:'guide',...scene,configuration,persona:view.persona,preset:view.preset,operation:'normal',mode:'normal',compilation:undefined,
    ...own.app.summaries(state,view.configuration,history),history,memories:[],base:head,prefix:'',resumed:false} as unknown as Parameters<typeof plan>[0]
  const base=gatewaySettings({capabilities:{model:'m',contextLimit:64_000,maxOutput:512,streaming:false,maxChoices:1},responseTokens:256} as Gateway)
  const build=(limit:number,world?:WorldTelling)=>planWithOrigin(context,limit,256,fallback,{...base,contextLimit:limit,output:256},world)
  return {history,build,close:()=>own.host.close()}
}
const texts=(result:ReturnType<Awaited<ReturnType<typeof chat>>['build']>)=>result.plan.messages.map(row=>row.content)

describe.each([[true,false],[true,true],[false,false],[false,true]])('own modules %s, memory %s',(plain,memory)=>{
  test('without a world, or with one that has nothing to say, the request is the same',async()=>{
    const {build,close}=await chat(plain,memory)
    expect(build(64_000,()=>[])).toEqual(build(64_000))
    expect(build(64_000).origin).not.toHaveProperty('world')
    await close()
  })
  test('what it says goes right before the newest message and changes nothing else',async()=>{
    const {history,build,close}=await chat(plain,memory),before=build(64_000)
    let asked:Parameters<WorldTelling>[0]|undefined
    const after=build(64_000,need=>{asked=need;return [{text:line,sources:[history[1]!.id]}]}),messages=texts(after)
    const place=messages.findIndex(text=>text.includes(line))
    expect(place).toBeGreaterThan(-1)
    expect(messages.lastIndexOf('Onward.')).toBe(place+1)
    expect(messages.filter((_,index)=>index!==place)).toEqual(texts(before))
    expect(after.origin).toEqual({...before.origin,world:[{text:line,sources:[history[1]!.id]}]})
    // It is asked only for what the messages in the request do not say.
    expect([...asked!.sent]).toEqual(history.filter(row=>row.role==='assistant'?texts(before).some(text=>text.includes(row.text)):asked!.sent.has(row.id)).map(row=>row.id))
    if(memory)expect(asked!.sent.has(history[1]!.id)).toBe(false)
    expect(asked!.room).toBeLessThanOrEqual(600)
    await close()
  })
})
test.each([true,false])('when messages are left out, it is asked about exactly those, and never costs the reply (own modules %s)',async plain=>{
  const {history,build,close}=await chat(plain,false,true)
  let told=0,shorter=0
  for(let limit=6000;limit<16_000;limit+=230){
    const before=build(limit);let sent:ReadonlySet<string>=new Set()
    const after=build(limit,need=>{sent=need.sent;return Array.from({length:30},(_,i)=>({text:line+' '+i,sources:[history[1]!.id]}))})
    const eligible=(result:typeof before)=>!('dispatchEligible' in result.plan)||result.plan.dispatchEligible
    expect(eligible(after)).toBe(eligible(before))
    if(!after.origin.world){expect(after).toEqual(before);continue}
    told++
    const messages=texts(after),replies=history.filter(row=>row.role==='assistant')
    expect(replies.filter(row=>messages.some(text=>text.includes(row.text))).map(row=>row.id)).toEqual(replies.filter(row=>sent.has(row.id)).map(row=>row.id))
    if(replies.some(row=>!sent.has(row.id)))shorter++
    // The last exchanges stay.
    expect(sent.has(history.at(-1)!.id)&&sent.has(history.at(-2)!.id)).toBe(true)
  }
  expect(told).toBeGreaterThan(5);expect(shorter).toBeGreaterThan(2)
  await close()
})
