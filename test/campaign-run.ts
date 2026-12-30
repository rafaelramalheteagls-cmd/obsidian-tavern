import {randomUUID} from 'node:crypto'
import {mkdirSync} from 'node:fs'
import {join} from 'node:path'
import {defaults,workspaceDefaults,type AutomaticMemoryStatus,type ContextExposureReport} from '../packages/contracts/src/index.ts'
import type {Message,RangeFacts,RangeSummary,StoryFact} from '../packages/core/src/index.ts'
import {SqliteRepository} from '../packages/database/src/index.ts'
import {coveringSummaries,factsAt,parseSummary,replayed,storyText} from '../packages/memory-engine/src/index.ts'
import {CharacterLibraryService} from '../apps/server/src/characters.ts'
import {openLocal} from '../apps/server/src/http.ts'
import {Narrative} from '../apps/server/src/index.ts'
import {PersonaService} from '../apps/server/src/personas.ts'
import {forkedTurns,replyText,type Campaign} from './fixtures/long-campaigns.ts'

// Plays a campaign of test/fixtures/long-campaigns.ts through the real app: its host, database, memory writer and prompts.
// The replies come from the script. Only the requests of the memory go to `answer`, and each is kept with everything that became of it.

export type Answer={text:string;finish?:string}
export type MemoryRequest={kind:'passage'|'review'|'chapter';messages:readonly Message[];line:'main'|'branch'
  /** The turn after which it was sent. */
  turn:number
  /** For a passage and its review: its messages, and the facts right before it. */
  from:number;to:number;before:StoryFact[]
  answer?:Answer
  /** What the records say afterwards: the facts as first saved, and as the review left them. */
  stored?:StoryFact[];reviewed?:StoryFact[];summary?:string}
export type Prompt={line:'main'|'branch';turn:number;messages:readonly Message[];facts:StoryFact[];summaries:string[]
  /** How many messages each summary stands for. */
  spans:number[];covered:number}
export type Trace={campaign:Campaign;requests:MemoryRequest[];prompts:Prompt[]
  /** Facts at the end of each line, and those of the main line once more after the branch went on. */
  end:{main:StoryFact[];branch:StoryFact[];again:StoryFact[]}
  /** The messages by the ID that a fact names, of both lines. */
  texts:Map<string,string>
  /** The memory gave up somewhere. The rest of the story then has none. */
  failed:boolean}
/** Thrown by `answer` when there is none yet: the run ends there and can be started again once it exists. */
export class Unanswered extends Error{}

const kindOf=(messages:readonly Message[])=>{
  const text=messages.map(row=>row.content).join('\n')
  return text.startsWith('You check the list')?'review':!text.startsWith('You keep the memory')?undefined:text.includes('Summaries to join:\n<part')?'chapter':'passage'
}
export async function playCampaign(root:string,campaign:Campaign,answer:(request:MemoryRequest)=>Answer|Promise<Answer>,{context=12_000,output=2_048,branch:both=true,look,after}:{context?:number;output?:number;branch?:boolean
  /** Right after the main line. */
  after?:(seen:{app:Narrative;branch:string})=>void
  /** What the Inspector says about each reply right before it is asked for, and the prompt that then went out. */
  look?:(seen:{report:ContextExposureReport;ms:number;prompt:Prompt;history:readonly string[]})=>void}={}):Promise<Trace>{
  mkdirSync(root,{recursive:true})
  const repo=new SqliteRepository(join(root,'stories.sqlite'),undefined,true),app=new Narrative(repo,Date.now),pt=campaign.language==='pt-BR'
  const cards=new CharacterLibraryService(repo,()=>false),people=new PersonaService(repo,()=>false)
  const card=cards.save({fields:{kind:'character',name:pt?'Narrador':'Narrator',description:(pt?'Conta a história. Pessoas: ':'Tells the story. People: ')+campaign.cast.join(', ')+'.',personality:'',scenario:'',firstMessage:'',alternateGreetings:[],exampleDialogue:'',
    systemPrompt:'',postHistoryInstructions:'',creatorNotes:'',privateNotes:'',creator:'',characterVersion:'',lorebook:null,extensions:{},avatar:null,cover:null},tags:[],collections:[]}).revision.id
  const persona=people.save({fields:{name:campaign.player,avatar:null,description:'',background:'',appearance:'',personality:'',privateNotes:''},tags:[]}).persona.id
  const main=app.createSession('synthetic',{key:'campaign',title:campaign.id,characterRevision:card,presetFree:true},{sessionOverride:persona})
  const trace:Trace={campaign,requests:[],prompts:[],end:{main:[],branch:[],again:[]},texts:new Map(),failed:false}
  let now={branch:main,line:'main' as 'main'|'branch',turn:0,reply:''},missing:unknown
  const history=()=>app.view(now.branch).history
  const seen=()=>{const state=app.story(now.branch),{story,sent}=app.view(now.branch,state);return {state,story,sent,summaries:coveringSummaries(state,story,sent)}}
  const respond=async(messages:Message[]):Promise<Answer>=>{
    const kind=kindOf(messages),{state,story,sent,summaries}=seen(),covered=summaries.reduce((sum,row)=>sum+row.sources.length,0)
    if(!kind){
      trace.prompts.push({line:now.line,turn:now.turn,messages,facts:factsAt(state,story,sent),summaries:summaries.map(row=>row.text),spans:summaries.map(row=>row.sources.length),covered})
      return {text:now.reply}
    }
    const last=trace.requests.at(-1),content=messages.at(-1)!.content
    let from=covered,to=covered
    if(kind==='review')({from,to}=last!)
    else if(kind==='passage')for(let at=content.lastIndexOf('<passage>');to<sent.length;to++){
      const text=storyText(sent[to]!.text),found=content.indexOf(text,at)
      if(found<0)break
      at=found+text.length
    }
    const request:MemoryRequest={kind,messages,line:now.line,turn:now.turn,from,to,before:kind==='review'?last!.before:factsAt(state,story,sent.slice(0,from))}
    trace.requests.push(request)
    return request.answer=await answer(request)
  }
  const host=await openLocal(repo,undefined,false,root,undefined,[],{transport:{async request({body}){
    let given:Answer
    try{given=await respond((JSON.parse(body!) as {messages:Message[]}).messages)}
    catch(error){missing??=error;return new Response('{}',{status:500})}
    return new Response('data: '+JSON.stringify({choices:[{index:0,delta:{content:given.text},finish_reason:given.finish??'stop'}]})+'\n\ndata: [DONE]\n\n',{headers:{'Content-Type':'text/event-stream'}})
  }}})
  try{
    const headers:Record<string,string>={origin:host.origin,'content-type':'application/json'}
    const api=async(route:string,body?:unknown)=>{
      const reply=await fetch(host.origin+'/api/'+route,{headers,...(body?{method:'POST',body:JSON.stringify(body)}:{})}),text=await reply.text()
      if(!reply.ok)throw Error(route+' '+reply.status+' '+text.slice(0,200))
      return {text,cookie:reply.headers.get('set-cookie')}
    }
    const read=async <T>(route:string)=>JSON.parse((await api(route)).text) as T
    headers.cookie=(await api('pair',{code:host.link.split('=')[1]})).cookie!.split(';')[0]!
    headers['x-csrf']=(await read<{csrf:string}>('session')).csrf
    const profile={...defaults(randomUUID()),name:'Campaign',auth:'keyless' as const,base:'https://synthetic.example/v1',model:'synthetic',contextLimit:context,maxOutput:output}
    await api('connections',profile);await api('connections/select',profile.id)
    await api('sessions/automatic-memory',{session:app.view(main).story,branch:main,expectedConfiguration:app.view(main).configuration!.id,enabled:true})
    if(look)await api('workspace/preferences',{...workspaceDefaults,contextExposure:true})
    const access=await read<{version:number;profileId:string}>('access')
    const play=async(turns:Campaign['turns'],start:number)=>{
      for(const [index,turn] of turns.entries()){
        if(index<start)continue
        now={...now,turn:index,reply:replyText(campaign,turn)}
        const view=app.view(now.branch),first=trace.requests.length
        const command={guard:view.guard,mode:'normal',text:turn.user,configuration:view.configuration!.id},started=performance.now()
        const report=look&&JSON.parse((await api('inspect/exposure',{key:randomUUID(),...command})).text) as ContextExposureReport,ms=performance.now()-started
        const {text}=await api('live/direct',{version:access.version,profileId:access.profileId,command:{key:randomUUID(),...command}})
        if(!text.includes('"accepted"'))throw missing??Error('turn '+index+': '+text.slice(-300))
        if(look)look({report:report!,ms,prompt:trace.prompts.at(-1)!,history:[...view.history.map(row=>row.text),turn.user]})
        for(let status;;await new Promise(done=>setTimeout(done,25))){
          status=await read<AutomaticMemoryStatus>('sessions/automatic-memory/'+now.branch)
          if(status.state==='writing')continue
          if(status.state==='failed')trace.failed=true
          break
        }
        if(missing)throw missing
        settle(first)
      }
    }
    /** Looks up what the records made of the answers since `first`. */
    const settle=(first:number)=>{
      const {state,story}=seen(),rows=Object.values(state.memories).filter(row=>'story' in row&&row.story===story),path=history()
      for(const {id,text} of path)trace.texts.set(id,text)
      for(const request of trace.requests.slice(first)){
        if(request.kind==='chapter'){
          const text=parseSummary(request.answer!.text)
          if(rows.some(row=>row.version===2&&row.text===text))request.summary=text!
          continue
        }
        const range=path.slice(request.from,request.to).map(row=>row.id).join()
        const facts=rows.filter((row):row is RangeFacts=>row.version===3&&row.kind==='facts'&&row.sources.join()===range).sort((a,b)=>a.created-b.created)
        const summary=rows.find((row):row is RangeSummary=>row.version===2&&row.sources.join()===range)
        if(summary)request.summary=summary.text
        if(facts[0])request.stored=replayed(request.before,facts[0].changes)
        if(facts[0])request.reviewed=replayed(request.before,facts.at(-1)!.changes)
      }
    }
    const facts=()=>{const {state,story,sent}=seen();return factsAt(state,story,sent)}
    await play(campaign.turns,0)
    trace.end.main=facts()
    after?.({app,branch:main})
    if(both){
      const target=history()[campaign.branch.at*2-1]!.id
      const {branch}=JSON.parse((await api('action',{op:'fork',key:randomUUID(),guard:app.view(main).guard,target})).text) as {branch:string}
      now={...now,branch,line:'branch'}
      await play(forkedTurns(campaign),campaign.branch.at)
      trace.end.branch=facts()
      now={...now,branch:main,line:'main'}
    }
    trace.end.again=facts()
    return trace
  }finally{await host.close()}
}
