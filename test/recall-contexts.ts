import {MemoryRepository} from '../packages/database/src/index.ts'
import {fallback,guardOf,nextConfiguration,omittedIds,withHistoryTrim,type FactChange,type Gateway,type Line,type Message} from '../packages/core/src/index.ts'
import {findPassages,hiddenSources} from '../packages/memory-engine/src/index.ts'
import {worldStateMessage,type WorldTelling} from '../packages/prompt-engine/src/index.ts'
import {readOmp} from '../packages/world-engine/src/index.ts'
import {gatewaySettings} from '../apps/server/src/bound-planner.ts'
import {CharacterLibraryService} from '../apps/server/src/characters.ts'
import {Narrative} from '../apps/server/src/index.ts'
import {PersonaService} from '../apps/server/src/personas.ts'
import {planWithOrigin} from '../apps/server/src/planner.ts'
import {PresetLibrary} from '../apps/server/src/presets.ts'
import {WorldEngine} from '../apps/server/src/world-engine.ts'
import {utf8} from '../apps/server/src/web.ts'
import {ompPreset} from './fixtures/omp.ts'
import {defaultTrackers} from './fixtures/world-stories.ts'
import {ompTrackers} from '../packages/core/src/index.ts'
import {evidenceMessage,fitting,mayTell,quoted,recall,type Audience,type AudienceRule,type OldMessage,type RecallRules,type Recalled} from './evidence-recall.ts'
import {casts,type CampaignTurn,type Language,type RecallScene} from './recall-scenes.ts'

// Whole requests of the real app over an invented campaign, with and without the trial recall. Nothing is sent and no part of the app is changed.

export type PresetKind='obsidian'|'other'|'none'
export type Setup={preset:PresetKind;memory:boolean}
export const setups:Setup[]=(['obsidian','other','none'] as const).flatMap(preset=>[true,false].map(memory=>({preset,memory})))
export const setupName=({preset,memory}:Setup)=>({obsidian:'Obsidian trackers',other:'other preset',none:'no preset'})[preset]+(memory?', memory on':', memory off')
/** `current`: the search of the app as it is, through the same door. */
export type Variant='A'|'current'|'B'|'C'|'D'

const other=JSON.stringify({temperature:.9,prompts:[{identifier:'main',name:'Main',role:'system',content:'Tell the story of {{char}} for {{user}}, in the past tense.'},
  ...['worldInfoBefore','personaDescription','charDescription','scenario','chatHistory'].map(identifier=>({identifier,name:identifier,system_prompt:true,marker:true})),
  {identifier:'jailbreak',name:'After the history',role:'system',content:'Write one or two paragraphs. Never speak for {{user}}.'}],
prompt_order:[{character_id:100001,order:['main','worldInfoBefore','personaDescription','charDescription','scenario','chatHistory','jailbreak'].map(identifier=>({identifier,enabled:true}))}]})
const blank={kind:'character' as const,description:'',personality:'',scenario:'',firstMessage:'',alternateGreetings:[],exampleDialogue:'',systemPrompt:'',postHistoryInstructions:'',creatorNotes:'',
  privateNotes:'',creator:'',characterVersion:'',lorebook:null,extensions:{},avatar:null,cover:null}
const contract={...defaultTrackers,trackers:ompTrackers.map(row=>row.id)}
const flat=(text:string)=>text.replace(/\s+/g,' ')
export const limit=20_000,output=512,room=600

/** What of a path a request may quote: not what it has already, and nothing hidden, taken out or kept from the memory. */
export const oldMessages=(path:readonly Line[],sent:ReadonlySet<string>,withheld:ReadonlySet<string>=new Set()):OldMessage[]=>path.flatMap((row,index)=>
  row.omitted||sent.has(row.id)||withheld.has(row.id)||row.role==='system'?[]:[{id:row.id,place:index+1,role:row.role,text:row.text}])
/** `bundled`: the text of a real preset with trackers, instead of the invented one. */
export async function openCampaign(turns:readonly CampaignTurn[],language:Language,{preset,memory}:Setup,bundled?:string){
  const repo=new MemoryRepository(),engine=new WorldEngine(repo,()=>false),app=new Narrative(repo,Date.now),{card,player,others}=casts[language]
  const character=new CharacterLibraryService(repo as never,()=>false).save({fields:{...blank,name:card,description:card+', '+others.join(', ')+'.'},tags:[],collections:[]}).revision.id
  const persona=new PersonaService(repo as never,()=>false).save({fields:{name:player,avatar:null,description:'',background:'',appearance:'',personality:'',privateNotes:''},tags:[]}).persona.id
  const branch=app.createSession('trial',{key:'trial',title:'Trial',characterRevision:character,presetFree:true},{sessionOverride:persona})
  if(preset!=='none'){
    const library=new PresetLibrary(repo),own=ompPreset()
    if(preset==='obsidian'&&!bundled)library.save('Trackers',own)
    const saved=preset==='obsidian'&&!bundled?undefined:library.save('Imported',library.stage(utf8(preset==='other'?other:bundled!)))
    const revision=saved?repo.readPresets().presetRevisions[saved.revision]!:own
    library.bindSession(branch,app.view(branch).configuration!.id,{preset:revision.preset,revision:revision.id,order:(revision.orders.find(row=>row.id==='100001')??revision.orders[0]!).id,strategy:'native'})
  }
  repo.write(state=>{
    const session=state.sessions[state.branches[branch]!.story]!
    state.sessionConfigurations.trial={...nextConfiguration(state.sessionConfigurations[session.configuration]!,'trial',Date.now()),model:withHistoryTrim(undefined)!,automaticMemory:memory,worldState:true}
    session.configuration='trial'
  })
  app.execute('trial',{op:'import',key:'turns',guard:app.view(branch).guard,turns:turns.flatMap((turn,index)=>[
    {role:'user' as const,texts:[turn.user],selected:0,at:index*2},{role:'assistant' as const,texts:[turn.reply],selected:0,at:index*2+1}])})
  const ids=app.view(branch).history.map(row=>row.id)
  for(const [index,turn] of turns.entries())if(turn.scene?.hide&&turn.line===0)
    app.execute('trial',{op:'hide',key:'hide'+index,guard:app.view(branch).guard,target:ids[index*2+1]!})
  // Summaries that say nothing of the scenes: what a real one keeps can not be known without a model.
  if(memory)for(let from=0;from+10<=turns.length-15;from+=10){
    const sources=ids.slice(from*2,(from+10)*2),changes:FactChange[]=turns.slice(from,from+10).flatMap(({scene,line},index)=>scene?.recorded&&line===0&&scene.knows?[{set:{id:'fact-'+scene.id,kind:'secret',
      title:scene.id,text:'A matter that is not for everybody ('+scene.id+').',knows:scene.knows,source:ids[(from+index)*2+1]!}}]:[])
    if(app.summarize(branch,{id:'summary-'+from,sources,text:language==='en'?'They stayed at the inn, talked and went about their work.':'Ficaram na estalagem, conversaram e cuidaram do trabalho.',origin:'model'},{id:'facts-'+from,changes})!=='published')throw Error('stale')
  }
  const state=app.story(branch),view=app.view(branch,state)
  engine.follow(state,view);await engine.settled()
  const base=gatewaySettings({capabilities:{model:'trial',contextLimit:limit+output+128,maxOutput:output,streaming:false,maxChoices:1},responseTokens:output} as Gateway)
  const settings={...base,output}
  const summaries=app.summaries(state,view.configuration,view.sent),scene=app.nextScene(view,state)
  const withheld=new Set([...hiddenSources(summaries.automaticMemory??[]),...omittedIds(view.sent)])
  const present=new Map(preset==='obsidian'?view.history.flatMap((row,index)=>{
    if(row.role!=='assistant')return []
    const said=readOmp(row.text,contract).observations.find(one=>one.subject.kind==='scene'&&one.attribute==='present')?.value
    // What the player wrote was heard by whoever the reply to it lists.
    return said?[[row.id,new Set(said.split('; '))] as const,...(index?[[view.history[index-1]!.id,new Set(said.split('; '))] as const]:[])]:[]
  }):[])
  const known=new Map((summaries.facts??[]).map(({fact})=>[fact.source,fact.knows==='*'?['*']:fact.knows]))
  const audience=(id:string):Audience=>({...(present.has(id)?{present:present.get(id)!}:{}),...(known.has(id)?{known:known.get(id)!}:{})})
  const plan=(question:string,world?:WorldTelling)=>{
    const history=[...scene.history,{...view.history[0]!,id:'asked',role:'user' as const,text:question}]
    const context={guard:guardOf(view.guard),story:view.story,coins:view.coins,actor:'guide',...scene,persona:view.persona,preset:view.preset,operation:'normal',mode:'normal',compilation:undefined,
      ...summaries,history,memories:[],base:view.guard.head,prefix:'',resumed:false} as unknown as Parameters<typeof planWithOrigin>[0]
    return {history,...planWithOrigin(context,settings.contextLimit,output,fallback,settings,world)}
  }
  /** Old messages that a request with these messages may quote. */
  const eligible=(sent:ReadonlySet<string>)=>oldMessages(view.sent,sent,withheld)
  /** The request of the app, or the same request with a block of its own. `tokens`: what that block costs, or the old passages of the app. */
  const request=(question:string,here:readonly string[],variant:Variant,rules:RecallRules,audienceRule:AudienceRule)=>{
    const cost=(message:Message)=>fallback.message(message)
    let quotes:Recalled[]=[],state_:ReturnType<WorldTelling>=[],refused=0,block:Message|undefined,ms=0
    const telling=variant==='C'||variant==='D'?engine.telling(state,view,[...view.history,{id:'asked',role:'user',text:question}]):undefined
    const result=plan(question,variant==='A'?undefined:need=>{
      const started=performance.now(),space=Math.min(need.room,room)
      if(variant!=='C'){
        const rows=eligible(need.sent),allowed=rows.filter(row=>mayTell(audience(row.id),here,audienceRule))
        // The search of the app reads everything and takes the best three.
        const found=variant==='current'?plainSearch(allowed,question):recall(allowed,question,rules)
        refused=audienceRule==='open'?0:recall(rows,question,rules).filter(row=>!mayTell(audience(row.id),here,audienceRule)).length
        quotes=fitting(found,space,cost)
      }
      const left=space-(quotes.length?cost(evidenceMessage(quotes.map(quoted))):0)
      state_=telling?.({...need,room:left})??[]
      block=quotes.length?evidenceMessage(quotes.map(quoted)):undefined
      ms+=performance.now()-started
      return [...quotes.map(row=>({text:quoted(row),sources:[row.id]})),...state_]
    })
    const own=result.origin.world??[],told=quotes.length||state_.length?worldStateMessage(own.map(row=>row.text)).content:undefined
    let messages=result.plan.messages.map(row=>row.content)
    const swap=(from:string,to:string)=>{messages=messages.map(text=>text.replace(from,()=>to))}
    if(!own.length){quotes=[];state_=[]}
    if(told&&own.length)swap(told,[...(block?[block.content]:[]),...(state_.length?[worldStateMessage(state_.map(row=>row.text)).content]:[])].join('\n'))
    // The trial takes the place of the old passages, so that both have the same room.
    const old=messages.map(text=>/Exact passages from much older messages[\s\S]*?<\/tavern-memory-\d+>/.exec(text)?.[0]).find(Boolean)
    if(old&&(variant==='B'||variant==='D'||variant==='current'))swap(old,'')
    const passages=variant==='A'?result.origin.passages.map(row=>row.source):quotes.map(row=>row.id)
    const blockTokens=variant==='A'?(old?cost({role:'system',content:old}):0):own.length?[...(block?[block]:[]),...(state_.length?[worldStateMessage(state_.map(row=>row.text))]:[])].reduce((sum,row)=>sum+cost(row),0):0
    return {text:flat(messages.join('\n')),messages,quotes,passages,state:state_.map(row=>row.text),refused,tokens:blockTokens,total:messages.reduce((sum,content)=>sum+cost({role:'system',content}),0),ms,
      eligible:result.plan.dispatchEligible}
  }
  const turnOf=new Map(ids.map((id,index)=>[id,turns[index>>1]!]))
  return {app,repo,branch,view,state,engine,ids,turnOf,request,eligible,audience}
}
/** `findPassages` over the same messages, unchanged. */
export const plainSearch=(rows:readonly OldMessage[],question:string):Recalled[]=>findPassages(rows,question,3).map(({index,text})=>({...rows[index]!,passage:text}))
export const has=(text:string,part:string)=>flat(text).includes(flat(part))
/** What of a scene reached a request. */
export function judge(scene:RecallScene,row:Awaited<ReturnType<Awaited<ReturnType<typeof openCampaign>>['request']>>,turnOf:ReadonlyMap<string,CampaignTurn>){
  const needs=scene.lines.flatMap(line=>line.needs),found=needs.filter(need=>has(row.text,need)),from=row.passages.map(id=>turnOf.get(id)!)
  return {needs:needs.length,found:found.length,whole:needs.length>0&&found.length===needs.length,quoted:from.length,
    // Useful: the message holds something this question needs. Anything else is not, even from the same scene.
    useful:from.filter(turn=>turn.scene===scene&&scene.lines[turn.line!]!.needs.length>0).length,
    /** The last needed thing is missing while an earlier one is there: the reader would think the old state still holds. */
    stale:needs.length>1&&found.length>0&&!has(row.text,needs.at(-1)!)}
}
