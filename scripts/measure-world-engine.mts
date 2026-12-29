// What following a long chat costs the world engine: from zero, for one more reply, after a swipe, and in memory.
// Usage: node --expose-gc --import tsx scripts/measure-world-engine.mts [messages]    Invented replies. Sends nothing to a provider.
import {mkdtempSync,rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {Narrative} from '../apps/server/src/index.ts'
import {PresetLibrary} from '../apps/server/src/presets.ts'
import {WorldEngine} from '../apps/server/src/world-engine.ts'
import {SqliteRepository} from '../packages/database/src/index.ts'
import {ompPreset} from '../test/fixtures/omp.ts'
import {reply,withRecords} from '../test/fixtures/world-stories.ts'

const size=Number(process.argv[2]??5000),root=mkdtempSync(join(tmpdir(),'world-engine-')),repo=new SqliteRepository(join(root,'stories.sqlite')),app=new Narrative(repo,Date.now)
const text=(i:number)=>{
  const affinity=50+i%3
  return withRecords(reply({at:['Quay','Mill','Inn'][i%3]!,present:'Ana, Rui, Ivo'},`Ivo and Ana carry the lantern ${i}. `+'The rain falls over the quay and the ferry waits. '.repeat(40),
    [['Ana','Rui',affinity,50,i%3?'+1':'0','0'],['Ivo','Rui',50,50,'0','0']]),
  ...Array.from({length:8},(_,k)=>['obs_inventory',[['Owner',k%2?'Ana':'Rui'],['Item','Thing '+(k+i%40)],['Quantity','1'],['Condition','Good'],['Notes','Unknown']]] as const),
  ...['Ivo','Olga'].map(name=>['obs_npc',[['Name',name],['Location',i%2?'Pier':'Mill'],['Activity','Waiting'],['Condition','Well'],['Availability','Free']]] as const))
}
try{
  const branch=app.createSession('owner',{key:'long',title:'Long',presetFree:true}),presets=new PresetLibrary(repo),preset=ompPreset()
  presets.save('Trackers',preset)
  presets.bindSession(branch,app.view(branch).configuration!.id,{preset:preset.preset,revision:preset.id,order:preset.orders[0]!.id,strategy:'native'})
  app.execute('owner',{op:'import',key:'story',guard:app.view(branch).guard,turns:Array.from({length:size},(_,i)=>({role:i%2?'assistant' as const:'user' as const,texts:[i%2?text(i>>1):'Onward.'],selected:0,at:i}))})
  const state=app.story(branch),view=app.view(branch,state),less=(count:number)=>({...view,history:view.history.slice(0,-count),sent:view.sent.slice(0,-count)})
  let last=performance.now(),longest=0
  const beat=setInterval(()=>{const now=performance.now();longest=Math.max(longest,now-last);last=now},1)
  const timed=async(work:()=>Promise<unknown>)=>{last=performance.now();longest=0;const started=last;await work();return {ms:Math.round((performance.now()-started)*10)/10,longestHold:Math.round(longest)}}
  const heap=()=>{(globalThis as {gc?:()=>void}).gc?.();return process.memoryUsage().heapUsed}
  const run=async()=>{
    const engine=new WorldEngine(repo,()=>true),follow=(v:typeof view)=>timed(async()=>{engine.follow(state,v);await engine.settled()}),before=heap()
    const zero=await follow(less(2)),kept=heap()-before,next=await follow(view),same=await follow(view),back=await follow(less(1))
    return {zero,next,same,back,keptMB:Math.round(kept/1e5)/10,work:engine.work}
  }
  await run()
  console.log(JSON.stringify({messages:view.history.length,...await run()},null,1))
  clearInterval(beat)
}finally{repo.close();rmSync(root,{recursive:true,force:true})}
