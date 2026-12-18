import {existsSync,mkdtempSync,rmSync,statSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {workspaceDefaults,type MemoryShadowReport} from '../packages/contracts/src/index.ts'
import {adoptChronicle,guardOf} from '../packages/core/src/index.ts'
import * as chat from '../packages/chat-engine/src/index.ts'
import {reduceTurn} from '../packages/world-engine/src/index.ts'
import {SqliteRepository} from '../packages/database/src/index.ts'
import {openLocal} from '../apps/server/src/http.ts'
import {CharacterLibraryService} from '../apps/server/src/characters.ts'

const percentile=(xs:number[],p:number)=>[...xs].sort((a,b)=>a-b)[Math.ceil(p*xs.length)-1]
for(const turns of [100,1000,10000]){
  const dir=mkdtempSync(join(tmpdir(),'shadow-benchmark-'))
  const repo=new SqliteRepository(join(dir,'stories.sqlite'))
  const card=new CharacterLibraryService(repo,()=>false).save({fields:{
    kind:'character',name:'Mira',description:'Synthetic navigator',personality:'Quiet',scenario:'',firstMessage:'',
    alternateGreetings:[],exampleDialogue:'',systemPrompt:'',postHistoryInstructions:'',creatorNotes:'',privateNotes:'',
    creator:'',characterVersion:'',lorebook:null,extensions:{},avatar:null,cover:null
  },tags:[],collections:[]})
  const branch='bench'
  repo.write(state=>{
    chat.create(state,branch,'Synthetic Quay',42)
    const story=state.stories[branch]!
    story.characterRevision=card.revision.id
    adoptChronicle(state,story)
    for(let i=0;i<turns/2;i++){
      const id='bench-'+i
      chat.begin(state,guardOf(state.branches[branch]!), 'normal',id,'fixture',i,'The tide turns.',reduceTurn)
      state.attempts[id]!.configuration=state.sessions[branch]!.configuration
      chat.finish(state,id,'fixture',i%2===0?'Mira is at the wharf.':'Mira is at the station.','stop',false)
      chat.accept(state,id,'fixture',false,i,reduceTurn)
    }
  })
  const host=await openLocal(repo,undefined,false,dir)
  const headers:Record<string,string>={origin:host.origin,'content-type':'application/json'}
  const req=(route:string,body?:unknown)=>fetch(host.origin+'/api/'+route,{headers,...(body===undefined?{}:{method:'POST',body:JSON.stringify(body)})})
  async function inspect(rebuild?:true){
    const start=performance.now()
    const res=await req('inspect/memory-shadow',{branch,query:'Where is Mira?',...(rebuild?{rebuild}:{})})
    if(!res.ok)throw Error(await res.text())
    const report=await res.json() as MemoryShadowReport
    return {httpMs:performance.now()-start,report}
  }
  try{
    const paired=await req('pair',{code:host.link.split('=')[1]})
    headers.cookie=paired.headers.get('set-cookie')!.split(';')[0]!
    headers['x-csrf']=(await (await req('session')).json()).csrf
    const off=await inspect()
    if(off.report.reason!=='disabled'||existsSync(join(dir,'memory-shadow-v1.sqlite')))throw Error('Unexpected I/O with flag off')
    if(!(await req('workspace/preferences',{...workspaceDefaults,memoryShadow:true})).ok)throw Error('Cannot enable')
    const cold=await inspect(), rebuild=await inspect(true),warm=[]
    for(let i=0;i<30;i++)warm.push(await inspect())
    if(warm.some(x=>x.report.evidence[0]?.value!=='station'))throw Error('Unexpected evidence')
    console.log(JSON.stringify({turns,coldMs:cold.report.elapsedMs,rebuildMs:rebuild.report.elapsedMs,
      p50Ms:percentile(warm.map(x=>x.report.elapsedMs),.5),p95Ms:percentile(warm.map(x=>x.report.elapsedMs),.95),
      httpP95Ms:percentile(warm.map(x=>x.httpMs),.95),rssMiB:process.memoryUsage().rss/2**20,
      sidecarBytes:statSync(join(dir,'memory-shadow-v1.sqlite')).size,tokens:cold.report.tokens,warmRequests:warm.length}))
  }finally{await host.close();rmSync(dir,{recursive:true,force:true})}
}
