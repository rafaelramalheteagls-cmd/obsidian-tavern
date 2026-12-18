import {strict as assert} from 'node:assert'
import {execFileSync} from 'node:child_process'
import {mkdtempSync,readFileSync,rmSync,statSync,writeFileSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {DatabaseSync} from 'node:sqlite'
import {cpus,totalmem} from 'node:os'
import {once} from 'node:events'
import {createServer} from 'node:http'
import {workspaceDefaults} from '../packages/contracts/src/index.ts'
import {adoptChronicle,emptyState,guardOf,type Repository} from '../packages/core/src/index.ts'
import * as chat from '../packages/chat-engine/src/index.ts'
import {reduceTurn} from '../packages/world-engine/src/index.ts'
import {SqliteRepository} from '../packages/database/src/index.ts'
import {LoopbackGateway} from '../packages/provider-gateway/src/index.ts'
import {readMemoryHead,readMemoryReferences} from '../packages/database/src/memory-window.ts'
import {MemoryCatalog} from '../apps/server/src/memory-catalog.ts'
import {CharacterLibraryService} from '../apps/server/src/characters.ts'
import {openLocal} from '../apps/server/src/http.ts'

const branch='bench', steps=24
const p=(values:number[],fraction:number)=>[...values].sort((a,b)=>a-b)[Math.ceil(values.length*fraction)-1]
const stats=(values:number[])=>({n:values.length,p50:p(values,.5),p95:p(values,.95),max:Math.max(...values)})
const rss=()=>process.memoryUsage().rss/2**20
async function timed<T>(f:()=>T|Promise<T>){
  const t=performance.now(), result=await f()
  return {result,ms:performance.now()-t}
}
function seed(file:string,turns:number){
  const repo=new SqliteRepository(file)
  const card=new CharacterLibraryService(repo,()=>false).save({fields:{
    kind:'character',name:'Mira',description:'Synthetic navigator',personality:'Quiet',scenario:'',firstMessage:'',
    alternateGreetings:[],exampleDialogue:'',systemPrompt:'',postHistoryInstructions:'',creatorNotes:'',privateNotes:'',
    creator:'',characterVersion:'',lorebook:null,extensions:{},avatar:null,cover:null
  },tags:[],collections:[]})
  const heads:{head:string;epoch:number}[]=[]
  repo.close()
  // Use the actual chat reducer to generate canonical rows. Bulk-import only the
  // synthetic fixture, outside timed measurements; the app's per-revision
  // validation walks ancestry and is deliberately not a benchmark target here.
  const state=emptyState()
  chat.create(state,branch,'Synthetic Quay',42)
  const story=state.stories[branch]!
  story.characterRevision=card.revision.id
  adoptChronicle(state,story)
  for(let i=0;i<turns;i++){
    const key='bench-'+i
    chat.begin(state,guardOf(state.branches[branch]!), 'normal',key,'fixture',i,'The tide turns.',reduceTurn)
    state.attempts[key]!.configuration=state.sessions[branch]!.configuration
    chat.finish(state,key,'fixture',i%2===0?'Mira is at the wharf.':'Mira is at the station.','stop',false)
    chat.accept(state,key,'fixture',false,i,reduceTurn)
    heads.push(guardOf(state.branches[branch]!))
  }
  // Fixture-load only: avoid quadratic deferred-FK bookkeeping while inserting
  // forward links. Verify every FK after the bulk write, before benchmarking.
  const db=new DatabaseSync(file,{enableForeignKeyConstraints:false})
  try{
    db.exec('BEGIN IMMEDIATE')
    for(const table of Object.keys(state) as (keyof typeof state)[]){
      const insert=db.prepare('INSERT INTO '+table+'(id,data) VALUES (?,?)')
      for(const [id,data] of Object.entries(state[table]))insert.run(id,JSON.stringify(data))
    }
    db.exec('COMMIT')
    assert.equal(db.prepare('PRAGMA integrity_check').get()?.integrity_check,'ok')
    assert.equal(db.prepare('PRAGMA foreign_key_check').get(),undefined)
    return heads
  }finally{db.close()}
}
async function storage(file:string,dir:string,turns:number){
  const seeded=await timed(()=>{
    execFileSync(process.execPath,['--import','tsx','--import','./test/child-guard.ts',
      import.meta.filename,'seed',file,String(turns+steps)],{stdio:'inherit'})
    return JSON.parse(readFileSync(file+'.guards.json','utf8')) as {head:string;epoch:number}[]
  })
  globalThis.gc?.()
  const db=new DatabaseSync(file)
  const guards=seeded.result
  function select(position:number){
    const {head,epoch}=guards[position-1]!
    db.prepare("UPDATE branches SET data=json_set(data,'$.head',?,'$.epoch',?) WHERE id=?").run(head,epoch,branch)
  }
  select(turns)
  // This is the production SQLite read path, isolated from application startup
  // and fixture seeding. Only the synthetic branch pointer moves during append.
  let pages=0, walked=0, cpuPeakObservedRss=0
  const source:Repository={
    read(){throw Error('benchmark: full canonical load not allowed')},
    write(){throw Error('benchmark: catalog cannot write canonical history')},
    close(){},
    readMemoryHead:b=>readMemoryHead(db,b),
    readMemoryReferences(b,c,s){const next=readMemoryReferences(db,b,c,s);pages++;walked+=next?.visited.length??0;return next}
  }
  const catalog=new MemoryCatalog(source,dir,()=>true)
  const timer=setInterval(()=>{cpuPeakObservedRss=Math.max(cpuPeakObservedRss,rss())},2)
  const beforeRss=rss(), beforePeak=process.resourceUsage().maxRSS/1024
  try{
    const cold=await timed(()=>catalog.inspect(branch))
    assert.equal(cold.result.status,'ready')
    assert.equal(cold.result.count,turns)
    catalog.close()
    const reopen=await timed(()=>catalog.inspect(branch))
    assert.equal(reopen.result.change,'verified')
    const rebuild=await timed(()=>catalog.inspect(branch,true))
    assert.equal(rebuild.result.change,'rebuilt')
    const append:number[]=[], pointer:number[]=[]
    pages=0;walked=0
    for(let i=1;i<=steps;i++){
      pointer.push((await timed(()=>select(turns+i))).ms)
      const written=await timed(()=>catalog.enqueue(branch))
      assert.equal(written.result?.change,'appended')
      assert.equal(written.result?.count,turns+i)
      append.push(written.ms)
    }
    const appendPageCalls=pages,appendLinksWalked=walked
    const last=await timed(()=>catalog.inspect(branch))
    assert.equal(last.result.change,'verified')
    assert.equal(last.result.count,turns+steps)
    globalThis.gc?.()
    console.log(JSON.stringify({kind:'catalog',turns,fixtureSeedMs:seeded.ms,coldMs:cold.ms,reopenWithCanonicalVerificationMs:reopen.ms,
      rebuildMs:rebuild.ms,reconcileAfterChurnMs:last.ms,append:stats(append),fixturePointerUpdate:stats(pointer),
      appendPageCalls,appendLinksWalked,
      idleBeforeCatalogMiB:beforeRss,idleAfterCatalogMiB:rss(),sampledPeakDuringCatalogMiB:Math.max(cpuPeakObservedRss,rss()),
      processHighWaterBeforeMiB:beforePeak,wholeProcessHighWaterMiB:process.resourceUsage().maxRSS/1024,
      catalogBytes:last.result.bytes,canonicalFixtureBytes:statSync(file).size,node:process.version,sqlite:db.prepare('SELECT sqlite_version() as v').get()?.v,
      os:process.platform,cpu:cpus()[0]?.model,logicalCores:cpus().length,hostReportedRAMMiB:totalmem()/2**20}))
  }finally{clearInterval(timer);catalog.close();db.close()}
}
async function generation(file:string,dir:string,enabled:boolean){
  seed(file,12)
  const repo=new SqliteRepository(file)
  let calls=0
  const mock=createServer(async(req,res)=>{
    for await(const _ of req){/* never send requests outside the loopback stub */}
    calls++
    res.end('data: {"choices":[{"index":0,"delta":{"content":"Mira is at the station."},"finish_reason":"stop"}]}\n\ndata: [DONE]\n\n')
  })
  mock.listen(0,'127.0.0.1')
  await once(mock,'listening')
  const {port}=mock.address() as {port:number}
  const host=await openLocal(repo,new LoopbackGateway({base:'http://127.0.0.1:'+port+'/v1',approvedPort:port,syntheticKey:'synthetic-catalog-fixture'}),false,dir)
  const headers:Record<string,string>={origin:host.origin,'content-type':'application/json'}
  async function req(route:string,body?:unknown){
    const response=await fetch(host.origin+'/api/'+route,{headers,...(body===undefined?{}:{method:'POST',body:JSON.stringify(body)})})
    assert(response.ok,route+': '+response.status)
    return response
  }
  try{
    const pair=await req('pair',{code:host.link.split('=')[1]})
    headers.cookie=pair.headers.get('set-cookie')!.split(';')[0]!
    headers['x-csrf']=(await (await req('session')).json()).csrf
    await req('workspace/preferences',{...workspaceDefaults,memoryShadow:true,memoryCatalog:enabled})
    const start=await (await req('inspect/memory-catalog',{branch})).json()
    assert.equal(start.status,enabled?'ready':'disabled')
    const durations:number[]=[]
    for(let i=0;i<26;i++){
      const {result,ms}=await timed(async()=> (await req('generate',{key:'00000000-0000-4000-a000-'+String(i).padStart(12,'0'),
        guard:repo.readMemoryHead(branch)!.guard,mode:'normal',text:'The tide turns.'})).text())
      assert(result.includes('"status":"accepted"'))
      if(i>=6)durations.push(ms)
    }
    assert.equal(calls,26)
    console.log(JSON.stringify({kind:'generation',enabled,startedWith:12,warmup:6,loopbackRequests:calls,http:stats(durations),processRssMiB:rss()}))
  }finally{
    await host.close()
    mock.closeAllConnections()
    await new Promise<void>(resolve=>mock.close(()=>resolve()))
  }
}
if(process.argv[2]==='seed'){
  writeFileSync(process.argv[3]!+'.guards.json',JSON.stringify(seed(process.argv[3]!,Number(process.argv[4]))))
  process.exit(0)
}
const dir=mkdtempSync(join(tmpdir(),'rd015-catalog-bench-'))
try{
  const file=join(dir,'canonical.sqlite')
  const count=Number(process.argv[2])
  if(process.argv[2]==='on'||process.argv[2]==='off')await generation(file,dir,process.argv[2]==='on')
  else if([1000,10000,50000].includes(count))await storage(file,dir,count)
  else throw Error('Use 1000, 10000, 50000, on or off')
}finally{rmSync(dir,{recursive:true,force:true})}
