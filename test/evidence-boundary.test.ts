import {mkdtempSync} from 'node:fs'
import {join} from 'node:path'
import {createRequire} from 'node:module'
import {pathToFileURL} from 'node:url'
import {afterEach,describe,expect,test,vi} from 'vitest'
import {SqlRepository} from '../packages/database/src/repository.ts'
import {SqliteRepository} from '../packages/database/src/index.ts'
import {nextConfiguration,withHistoryTrim,type Mode,type Repository} from '../packages/core/src/index.ts'
import {activeSlots,type ActiveWorld,type ObservationSource} from '../packages/world-engine/src/index.ts'
import {createHost} from '../apps/server/src/host.ts'
import {Narrative} from '../apps/server/src/index.ts'
import {desktopAssets} from '../apps/server/src/desktop-asset-files.ts'
import {WorldEngine} from '../apps/server/src/world-engine.ts'
import type {WorldReader} from '../apps/server/src/world-sources.ts'
import {PresetLibrary} from '../apps/server/src/presets.ts'
import type {DocumentStore} from '../apps/server/src/platform.ts'
import {wasmDatabase,type WasmDb} from '../apps/android/src/worker/wasm-sql.ts'
import {ompPreset} from './fixtures/omp.ts'
import {worldHost} from './fixtures/world-host.ts'
import {reply,withRecords} from './fixtures/world-stories.ts'

// docs/architecture/EVIDENCE_BOUNDARY.md: no preset is needed, and a chat without observations has no invented state.

const wasm=createRequire(new URL('../apps/android/package.json',import.meta.url)).resolve('@sqlite.org/sqlite-wasm')
const sqlite3=await ((await import(pathToFileURL(wasm).href)) as {default:()=>Promise<any>}).default()
const documents=():DocumentStore=>{
  const files=new Map<string,string>()
  return {read:name=>files.get(name)??null,write:(name,text)=>{files.set(name,text)},create:(name,text)=>{files.set(name,text)},
    exists:name=>files.has(name),remove:name=>{files.delete(name)}}
}
const open:Record<string,()=>Repository>={
  Windows:()=>new SqliteRepository(join(mkdtempSync(join(process.env.TAVERN_TEST_ROOT!,'boundary-')),'stories.sqlite')),
  Android:()=>new SqlRepository(wasmDatabase(new sqlite3.oo1.DB(':memory:') as WasmDb))
}
const closing:(()=>unknown)[]=[]
afterEach(async()=>{vi.restoreAllMocks();for(const close of closing.splice(0))await close()})

type Kind='universal'|'generic'|'third-party'|'none'
const slots=['worldInfoBefore','personaDescription','charDescription','charPersonality','scenario','worldInfoAfter','dialogueExamples','chatHistory']
/** A common SillyTavern file, as anybody may import it. */
const common=(rules?:string)=>new TextEncoder().encode(JSON.stringify({temperature:.9,openai_max_context:32000,continue_nudge_prompt:'[Go on.]',impersonation_prompt:'[Write as {{user}}.]',
  prompts:[{identifier:'main',name:'Main',system_prompt:true,role:'system',content:'Tell the story of {{char}}.'},...slots.map(identifier=>({identifier,name:identifier,system_prompt:true,marker:true})),
    ...rules?[{identifier:'own-trackers',name:'Own trackers',role:'system',content:rules}]:[]],
  prompt_order:[{character_id:100001,order:['main',...slots,...rules?['own-trackers']:[]].map(identifier=>({identifier,enabled:true}))}]}))
const own='End each reply with <status>Holder: name</status>.'
const start=async(kind:Kind,platform='Windows')=>{
  const repo=open[platform]!(),follow=vi.spyOn(WorldEngine.prototype,'follow'),chat=await worldHost(repo,documents(),false,{},true)
  closing.push(()=>chat.host.close())
  // The host of these tests has saved the trackers preset already.
  const library=new PresetLibrary(repo),stored=new Map<Kind,ReturnType<typeof ompPreset>>([['universal',ompPreset()]])
  const bind=(next:Kind)=>{
    const session=chat.app.view(chat.branch).story
    if(!stored.has(next)&&next!=='none'){
      const preset=library.stage(common(next==='third-party'?own:undefined))
      library.save(next,preset);stored.set(next,preset)
    }
    const preset=stored.get(next)
    library.bindSession(session,chat.app.view(chat.branch).configuration!.id,preset?{preset:preset.preset,revision:preset.id,order:preset.orders[0]!.id,strategy:'native'}:null)
  }
  if(kind!=='none')bind(kind)
  // As in every new chat of the app, old messages are left out when they no longer fit.
  repo.write(state=>{
    const session=state.sessions[state.branches[chat.branch]!.story]!
    state.sessionConfigurations.trim={...nextConfiguration(state.sessionConfigurations[session.configuration]!,'trim',Date.now()),model:withHistoryTrim(undefined)!}
    session.configuration='trim'
  })
  const engine=()=>follow.mock.contexts.at(-1) as WorldEngine
  return {repo,...chat,bind,engine,
    async tell(enabled:boolean){
      const {session,guard}=await chat.view()
      return chat.call('POST','/sessions/world-state',{session:session!.id,branch:guard.branch,expectedConfiguration:session!.configuration.id,enabled})
    },
    /** What the engine keeps by itself, after it was compared with a reading of the same path from zero. */
    async world(branch=chat.branch):Promise<ActiveWorld>{
      await chat.view(branch);await engine().settled()
      const kept=(engine() as unknown as {kept:Map<string,{world:ActiveWorld}>}).kept.get(branch)!.world,state=chat.app.story(branch)
      const fresh=await new WorldEngine(repo,()=>true).read(state,chat.app.view(branch,state))
      expect({slots:activeSlots(kept),counts:kept.counts}).toEqual({slots:activeSlots(fresh),counts:fresh.counts})
      return kept
    }}
}
const scene={at:'Quay',present:'Ana, Helena'}
const lantern=(owner:string,prose:string)=>withRecords(reply(scene,prose),['obs_inventory',[['Owner',owner],['Item','Lantern'],['Quantity','1'],['Condition','Good'],['Notes','Unknown']]])
const owner=(world:ActiveWorld)=>activeSlots(world).find(row=>row.name==='Lantern'&&row.attribute==='owner')?.value
/** What each preset makes a model write. Text that only looks like a tracker of Obsidian RP comes with all of them. */
const says=(kind:Kind,who:string,prose:string)=>kind==='universal'?lantern(who,prose):prose+(kind==='third-party'?'\n<status>Holder: '+who+'</status>':'')+'\n<obs_inventory>\nOwner: '+who+'\nItem: Lantern\n</obs_inventory>'
const rain='It rains over the quay. '.repeat(1100)

describe.each(['Windows','Android'])('a chat on the %s database',platform=>{
  test.each(['universal','generic','third-party','none'] as const)('plays in every mode with the preset: %s, without another request, and adds text only for what was observed',async kind=>{
    const play=async(on:boolean)=>{
      const chat=await start(kind,platform)
      if(on)await chat.tell(true)
      await chat.say(says(kind,'Ana','Ana holds up the lantern.'))
      for(let i=0;i<10;i++)expect(await chat.say(kind==='universal'?reply(scene,rain):rain)).toMatchObject({status:'accepted'})
      const ends:string[]=[]
      for(const mode of ['normal','regenerate','alternative','continue','impersonate'] as Mode[]){
        // Complete trackers cannot be continued.
        if(mode==='continue')await chat.say('Helena waits on the stair for')
        ends.push(mode+' '+(await chat.say(' Helena waits.',mode)).status)
      }
      if(on){
        const world=await chat.world()
        expect(owner(world)).toBe(kind==='universal'?'Ana':undefined)
        if(kind!=='universal')expect(activeSlots(world)).toEqual([])
        expect(chat.engine().work.failed).toBe(0)
      }
      return {requests:chat.requests,ends}
    }
    const off=await play(false),on=await play(true)
    expect(on.ends).toEqual(off.ends);expect(on.requests).toHaveLength(off.requests.length)
    expect(off.requests.length).toBeGreaterThanOrEqual(15)
    const told=on.requests.map(messages=>messages.filter(row=>row.content.includes('How things last stood')).length)
    if(kind==='universal'){
      expect(told.some(count=>count===1)).toBe(true)
      // Writing for the player goes without.
      expect(told.at(-1)).toBe(0)
    }else expect(on.requests).toEqual(off.requests)
  },60_000)

  test('gives the same state step by step and from zero, through every way a path can change',async()=>{
    const chat=await start('universal',platform)
    await chat.tell(true)
    await chat.say(lantern('Ana','Ana holds up the lantern.'));expect(owner(await chat.world())).toBe('Ana')
    const first=(await chat.view()).history.at(-1)!.id
    await chat.say(lantern('Helena','Ana gives Helena the lantern.'));expect(owner(await chat.world())).toBe('Helena')
    await chat.say(lantern('Ana','Ana offers Helena the lantern.'),'alternative');expect(owner(await chat.world())).toBe('Ana')
    await chat.say(lantern('Helena','Helena takes the lantern.'),'regenerate');expect(owner(await chat.world())).toBe('Helena')
    const taken=(await chat.view()).history.at(-1)!.id
    await chat.say('Helena waits for');await chat.say(' the ferry.','continue');expect(owner(await chat.world())).toBe('Helena')
    await chat.say(lantern('Ana','Ana takes the lantern.'),'impersonate');expect(owner(await chat.world())).toBe('Helena')
    const fork=await chat.act('fork',first);expect(owner(await chat.world(fork))).toBe('Ana')
    const edited=await chat.act('edit',taken,chat.branch,lantern('Ana','Helena only looks at the lantern.'));expect(owner(await chat.world(edited))).toBe('Ana')
    await chat.act('hide',taken);expect(owner(await chat.world())).toBe('Ana')
    await chat.act('unhide',taken);expect(owner(await chat.world())).toBe('Helena')
  })

  test('reads each reply by the preset it was written with when the chat changes its preset',async()=>{
    const chat=await start('universal',platform)
    await chat.tell(true)
    await chat.say(lantern('Ana','Ana holds up the lantern.'))
    const slot=(world:ActiveWorld)=>activeSlots(world).filter(row=>row.kind==='item')
    const before=slot(await chat.world())
    for(const next of ['generic','third-party','none'] as const){
      chat.bind(next)
      expect(slot(await chat.world())).toEqual(before)
      // The new preset asked for no such tracker, so this text states nothing.
      await chat.say(lantern('Helena','Ana gives Helena the lantern.'))
      expect(slot(await chat.world())).toEqual(before)
    }
    chat.bind('universal')
    expect(slot(await chat.world())).toEqual(before)
    await chat.say(lantern('Helena','Ana gives Helena the lantern.'))
    expect(owner(await chat.world())).toBe('Helena')
  })

  test('a backup brings back the same state, with nothing of it stored',async()=>{
    const chat=await start('universal',platform),target=await start('none',platform)
    await chat.tell(true)
    await chat.say(lantern('Ana','Ana holds up the lantern.'));await chat.say(lantern('Helena','It rains.'));await chat.say(lantern('Helena','Helena takes the lantern.'))
    const before=await chat.world(),state=chat.app.story(chat.branch)
    // The hosts of the app, which have a place for images, over the same two libraries. The other hosts close them.
    const [from,to]=[chat.repo,target.repo].map(repo=>{
      const root=mkdtempSync(join(process.env.TAVERN_TEST_ROOT!,'boundary-backup-'))
      const host=createHost(repo,{root,documents:documents(),assets:desktopAssets(root),transport:{async request(){throw Error('no network')}},regex:{run:async payload=>({text:payload})}})
      const session=host.pair('owner')
      return <T,>(method:'GET'|'POST',path:string,body?:unknown)=>host.dispatch({method,path,session:()=>session,body}) as Promise<T>
    }) as [any,any]
    const {ticket,manifest}=await from('POST','/backup/start') as {ticket:string;manifest:{parts:unknown[]}}
    const parts=await Promise.all(manifest.parts.map((_,index)=>from('GET','/backup/part/'+ticket+'/'+index))) as object[]
    const started=await to('POST','/backup/restore/start',manifest) as {ticket:string}
    for(const part of parts)await to('POST','/backup/restore/part',Buffer.from(Object.values(part).find(item=>item instanceof Uint8Array) as Uint8Array))
    await to('POST','/backup/restore/commit',started.ticket)
    const restored=new Narrative(target.repo,Date.now),there=restored.story(chat.branch)
    expect(there.revisions).toEqual(state.revisions)
    const after=await new WorldEngine(target.repo,()=>true).read(there,restored.view(chat.branch,there))
    expect(activeSlots(after)).toEqual(activeSlots(before));expect(after.counts).toEqual(before.counts)
  })
})

test('a reading that comes late does not bring back a path the chat has left',async()=>{
  const chat=await start('universal')
  await chat.tell(true)
  await chat.say(lantern('Ana','Ana holds up the lantern.'));await chat.say(lantern('Helena','Ana gives Helena the lantern.'));await chat.world()
  const state=chat.app.story(chat.branch),view=chat.app.view(chat.branch,state)
  await chat.say(lantern('Ana','Ana keeps the lantern.'),'alternative')
  // An older reading of the same branch arrives after the newer one.
  await chat.view();chat.engine().follow(state,view);await chat.engine().settled()
  expect(owner(await chat.world())).toBe('Ana')
})
test('another source needs no change of the engine, and one that fails costs no reply',async()=>{
  const chat=await start('third-party')
  await chat.say(says('third-party','Ana','Ana holds up the lantern.'));await chat.say(says('third-party','Helena','Ana offers Helena the lantern.'))
  const source:ObservationSource={contract:1,id:'status',version:1,authority:'keeper'}
  const reader:WorldReader=()=>message=>{
    const found=/<status>Holder: (.+?)<\/status>/.exec(message.text),name=found?.[1]
    return {people:name?[name]:[],prose:message.text.replace(/<(status|obs_inventory)>[\s\S]*?<\/\1>/g,' '),observations:name?[{source,subject:{kind:'item',name:'Lantern',owner:name},attribute:'owner',value:name,
      modality:'fact',time:'lasting',span:{start:found!.index,end:found!.index+found![0].length}}]:[]}
  }
  const read=(from:WorldReader)=>{const state=chat.app.story(chat.branch);return new WorldEngine(chat.repo,()=>true,from).read(state,chat.app.view(chat.branch,state))}
  expect(activeSlots(await read(reader))).toMatchObject([{name:'Lantern',value:'Ana',waits:{value:'Helena',why:'not-done'}}])
  await chat.tell(true)
  const broken=new WorldEngine(chat.repo,()=>true,()=>()=>{throw Error('source')}),state=chat.app.story(chat.branch),view=chat.app.view(chat.branch,state)
  expect(broken.telling(state,view,view.sent)).toBeUndefined();expect(broken.work.failed).toBe(1)
  broken.follow(state,view);await broken.settled();expect(broken.work.failed).toBe(2)
})
