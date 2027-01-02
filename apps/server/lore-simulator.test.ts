import {test,expect} from 'vitest'
import {randomUUID} from 'node:crypto'
import {mkdtempSync} from 'node:fs'
import {join} from 'node:path'
import {MemoryRepository} from '@tavern/database'
import {Narrative} from './src/index.ts'
import {openLocal} from './src/http.ts'
import {LorebookStudio} from './src/lorebooks.ts'
import {prepareGeneration} from './src/prepare-generation.ts'
import {gatewaySettings} from './src/bound-planner.ts'
import {captureGateway} from '../../test/fixtures/compilation.ts'

function setup(){
  const repo=new MemoryRepository(),studio=new LorebookStudio(repo),app=new Narrative(repo,Date.now)
  const session=app.createSession('owner',{key:'story',title:'Port',presetFree:true})
  const first=studio.save({entries:[{keys:['beacon'],order:2,content:'inert-block'},
    {keys:['sibling','discarded','candidate','private','reasoning','alternative'],order:1,content:'other-block'}]})
  const book=first.summary.id,pins=[{book,revision:first.revision}]
  const bound=studio.bind({kind:'session',id:session,expectedRevision:session,pins})
  const next=studio.save({target:{book,expectedRevision:first.revision,epoch:first.summary.epoch},entries:[]})
  studio.archive({book,expectedRevision:next.revision,epoch:next.summary.epoch,archived:true})
  const synthetic={mode:'synthetic',budget:100,pins,text:'beacon'}
  const branch=(id=session)=>({mode:'branch',session,expectedConfiguration:bound.revision,guard:app.view(id).guard,budget:100})
  return {studio,app,repo,session,synthetic,branch}
}

test('paired CSRF-protected simulation rejects invented sources, invalid bounds and revision substitutions',async()=>{
  const {repo,studio,synthetic,branch}=setup()
  const host=await openLocal(repo,undefined,false,mkdtempSync(join(process.env.TAVERN_TEST_ROOT!,'sim-')))
  const headers:Record<string,string>={origin:host.origin,'content-type':'application/json'}
  const post=(input:unknown,path='lorebooks/simulate')=>fetch(host.origin+'/api/'+path,{headers,method:'POST',body:JSON.stringify(input)})
  try{
    expect((await post(synthetic)).status).toBe(401)
    const pair=await post({code:new URL(host.link).hash.slice(6)},'pair')
    headers.cookie=pair.headers.get('set-cookie')!.split(';')[0]!
    expect((await post(synthetic)).status).toBe(403)
    headers['x-csrf']=(await (await fetch(host.origin+'/api/session',{headers})).json()).csrf
    const other=studio.save({entries:[]})
    for(const patch of [{budget:-1},{budget:1.5},{budget:65537},{text:'a'.repeat(8193)},{pins:[]},
      {pins:[...synthetic.pins,...synthetic.pins]},{pins:[{book:other.summary.id,revision:synthetic.pins[0]!.revision}]},
      {pins:[{book:other.summary.id}]},{ancestry:[]}]){
      expect((await post({...synthetic,...patch})).status).toBe(400)
    }
    for(const patch of [{text:'beacon'},{pins:synthetic.pins},{accepted:true},{private:false},{ancestry:['beacon']}]){
      expect((await post({...branch(),...patch})).status).toBe(400)
    }
    expect((await post({...branch(),session:'other'})).status).toBe(409)
    expect(await (await post(synthetic)).json()).toEqual(studio.simulate(synthetic))
    expect(await (await post(branch())).json()).toEqual(studio.simulate(branch()))
  }finally{await host.close()}
})

test('exact archived selections remain deterministic and never return source text or alter prompts and state',()=>{
  const {repo,studio,synthetic,branch,app}=setup()
  const settings=gatewaySettings(captureGateway([]))
  const preview=()=>prepareGeneration(app,'owner',{key:randomUUID(),guard:branch().guard,
    mode:'normal',text:'beacon'},settings).inspection.messages
  const before=preview(),state=repo.read(),library=repo.readLorebooks()
  const result=studio.simulate(synthetic)
  expect(result).toMatchObject({included:1,excluded:1,trace:[{reason:'included',number:1},{reason:'no-match',number:2}]})
  expect(studio.simulate(synthetic)).toEqual(result)
  expect(studio.simulate({...synthetic,budget:0})).toMatchObject({used:0,included:0,excluded:2})
  expect(JSON.stringify(result)).not.toMatch(/beacon|inert-block|other-block/)
  expect(studio.simulate(branch()).included).toBe(0)
  expect(repo.read()).toEqual(state)
  expect(repo.readLorebooks()).toEqual(library)
  expect(preview()).toEqual(before)
  expect(JSON.stringify(before)).not.toContain('inert-block')
})

test('selected ancestry excludes sibling, superseded, discarded, pending, private memory and attempt metadata',()=>{
  const {app,repo,studio,session,branch}=setup()
  function turn(id:string,text:string,mode:'normal'|'alternative',action:'accept'|'discard'|'pending'){
    const attempt=app.execute('owner',{key:randomUUID(),op:'begin',guard:branch(id).guard,mode,text:mode==='normal'?'hello':''})
    app.finish('owner',attempt,text,'stop')
    if(action!=='pending')app.execute('owner',{key:randomUUID(),op:action,attempt})
    return attempt
  }
  const initial=branch()
  turn(session,'alternative','normal','accept')
  turn(session,'beacon','alternative','accept')
  expect(()=>studio.simulate(initial)).toThrow('stale')
  const input=branch()
  const fork=app.execute('owner',{key:randomUUID(),op:'fork',guard:input.guard,target:input.guard.head})
  turn(fork,'sibling','normal','accept')
  turn(session,'discarded','alternative','discard')
  const pending=turn(session,'candidate','alternative','pending')
  repo.write(state=>{
    state.memories.secret={id:'secret',sources:[input.guard.head],audience:'other',text:'private',version:1}
    state.attempts[pending]!.reason='reasoning'
  })
  const state=repo.read()
  expect(studio.simulate(input).trace.map(item=>item.reason)).toEqual(['included','no-match'])
  expect(studio.simulate(branch(fork)).included).toBe(2)
  expect(repo.read()).toEqual(state)
  expect(()=>studio.simulate({...input,guard:{...input.guard,epoch:0}})).toThrow('stale')
  const other=app.createSession('owner',{key:'another',title:'Other',presetFree:true})
  expect(()=>studio.simulate({...input,guard:branch(other).guard})).toThrow('stale')
  expect(()=>studio.simulate({...input,expectedConfiguration:session})).toThrow('stale')
})

test('the simulation of a chat reads the story of a reply and not its trackers',()=>{
  const {app,studio,session,branch}=setup()
  const say=(reply:string)=>{
    const attempt=app.execute('owner',{key:randomUUID(),op:'begin',guard:branch(session).guard,mode:'normal',text:'hello'})
    app.finish('owner',attempt,reply,'stop')
    app.execute('owner',{key:randomUUID(),op:'accept',attempt})
    return studio.simulate(branch()).included
  }
  expect(say('Rain.\n\n<obs_mind>\nbeacon\n</obs_mind>')).toBe(0)
  expect(say('The beacon burns.\n\n<obs_mind>\nRain\n</obs_mind>')).toBe(1)
})

test('aggregate scan work fails closed across individually valid saved revisions',()=>{
  const {studio,synthetic}=setup()
  const pins=Array.from({length:2},()=>{
    const item=studio.save({entries:Array.from({length:16},()=>({keys:Array.from({length:128},(_,i)=>'word'+i),content:'x'}))})
    return {book:item.summary.id,revision:item.revision}
  })
  const input={...synthetic,pins,text:'a'.repeat(8192)}
  expect(studio.simulate({...input,pins:pins.slice(0,1)}).excluded).toBe(16)
  expect(()=>studio.simulate(input)).toThrow('lore-plan-limit')
})
