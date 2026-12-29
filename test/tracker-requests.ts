import {randomUUID} from 'node:crypto'
import {mkdtempSync,rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {defaults} from '../packages/contracts/src/index.ts'
import type {Message} from '../packages/core/src/index.ts'
import {SqliteRepository} from '../packages/database/src/index.ts'
import {nameKey} from '../packages/world-engine/src/index.ts'
import {CharacterLibraryService} from '../apps/server/src/characters.ts'
import {openLocal} from '../apps/server/src/http.ts'
import {Narrative} from '../apps/server/src/index.ts'
import {PersonaService} from '../apps/server/src/personas.ts'
import {writtenReplies,type TrackerStory,type Truth} from './fixtures/tracker-stories.ts'

// Assembles the two forms of docs/plans/OLD_TRACKERS_TEST.md with the real app. Nothing leaves this computer.
/** `lean`: the state for all old trackers. `newest`: old replies without what a newer one lists again. `both`: that, and the state for what fell out. */
export type Form='today'|'lean'|'newest'|'both'
export const fullReplies=6
const extra=['T05','T06'],old='obs_world|obs_world_end|obs_internal|obs_relation|obs_inventory|obs_quest'
const escaped=(text:string)=>text.replace(/[.*+?^${}()|[\]\\/]/g,'\\$&').replaceAll('\n','\\n')
const blocks=(text:string)=>[...text.matchAll(new RegExp(`<(${old})>[\\s\\S]*?</\\1>`,'g'))].map(([block])=>block)
/** A copy of a preset with items and quests on. For `lean` it also has a rule that keeps old trackers but T13 out of the prompt. */
export function presetFor(form:Form,text:string,replies:readonly string[]=[]){
  const preset=JSON.parse(text) as {prompts:{identifier:string;name?:string}[];prompt_order:{order:{identifier:string;enabled:boolean}[]}[];extensions?:{regex_scripts?:unknown[]}}
  const wanted=new Set(preset.prompts.filter(row=>extra.some(id=>row.name?.startsWith(id))).map(row=>row.identifier))
  if(wanted.size!==extra.length)throw Error('the preset has no trackers for items and quests')
  for(const {order} of preset.prompt_order)for(const row of order)if(wanted.has(row.identifier))row.enabled=true
  // The question has depth 0, the last reply 1, the one before it 3.
  if(form==='lean')preset.extensions={...preset.extensions,regex_scripts:[...preset.extensions?.regex_scripts??[],{id:'old-trackers',scriptName:'Old trackers',findRegex:`/<(${old})>[\\s\\S]*?<\\/\\1>\\s*/g`,
    replaceString:'',trimStrings:[],placement:[2],disabled:false,markdownOnly:false,promptOnly:true,runOnEdit:false,substituteRegex:0,minDepth:fullReplies*2,maxDepth:null}]}
  // Which records are repeated depends on the replies, so each old one gets a rule of its own. The app would need its own code for it.
  if(form==='both')preset.extensions={...preset.extensions,regex_scripts:[...preset.extensions?.regex_scripts??[],...replies.slice(0,-fullReplies).map((reply,index)=>{
    const left=new Set(blocks(withoutReplaced(replies)[index]!)),gone=[...new Set(blocks(reply).filter(block=>!left.has(block)))],depth=(replies.length-index)*2-1
    return {id:'repeated-'+index,scriptName:'Repeated '+index,findRegex:'/(?:'+gone.map(escaped).join('|')+')\\s*/g',replaceString:'',trimStrings:[],placement:[2],disabled:false,markdownOnly:false,promptOnly:true,runOnEdit:false,substituteRegex:0,minDepth:depth,maxDepth:depth}
  })]}
  return JSON.stringify(preset)
}
/** The last replies stay as they are. Of older ones, old scenes and thoughts leave, and each record that a newer one replaces. T13 stays. */
export function withoutReplaced(replies:readonly string[]){
  const known=new Set<string>(),names={obs_relation:['From','To'],obs_inventory:['Item'],obs_quest:['Title']} as const
  return replies.toReversed().map((reply,back)=>{
    const now:string[]=[]
    const text=reply.replace(/<(obs_relation|obs_inventory|obs_quest)>\n([\s\S]*?)<\/\1>\s*/g,(whole,tag:keyof typeof names,body:string)=>{
      const key=tag+names[tag].map(field=>new RegExp('^'+field+': (.*)$','m').exec(body)?.[1]).join('\n')
      now.push(key)
      return back>=fullReplies&&(known.has(key)||body.startsWith('State: None'))?'':whole
    })
    for(const key of now)known.add(key)
    return back>=fullReplies?text.replace(/<(obs_world|obs_world_end|obs_internal)>[\s\S]*?<\/\1>\s*/g,''):text
  }).toReversed()
}
export type Seen={story:string;at:number;form:Form;limit:number;ask:string;messages:readonly Message[];
  /** The replies whose text is in the request, the first is 0. */
  sent:number[];state:string}
export const stateTitle='How things last stood'
/** The request after reply `at`, for each of them, with `ask` as the new message of the player. */
export async function requestsOf(story:TrackerStory,form:Form,limit:number,asks:readonly {at:number;ask:string}[],preset:string):Promise<Seen[]>{
  if(form!=='both')return await hostRequests(story,form,limit,asks,presetFor(form,preset))
  const seen:Seen[]=[]
  for(const row of asks)seen.push(...await hostRequests(story,form,limit,[row],presetFor(form,preset,writtenReplies(story).slice(0,row.at+1))))
  return seen
}
async function hostRequests(story:TrackerStory,form:Form,limit:number,asks:readonly {at:number;ask:string}[],preset:string):Promise<Seen[]>{
  const root=mkdtempSync(join(tmpdir(),'old-trackers-')),written=writtenReplies(story),seen:Seen[]=[]
  let sent:Message[]|undefined
  const repo=new SqliteRepository(join(root,'stories.sqlite'),undefined,true),app=new Narrative(repo,Date.now),pt=story.language==='pt-BR'
  const host=await openLocal(repo,undefined,false,root,undefined,[],{bundledPreset:preset,transport:{async request({body}){
    sent=(JSON.parse(body!) as {messages:Message[]}).messages
    return new Response('data: '+JSON.stringify({choices:[{index:0,delta:{content:'Rain.'},finish_reason:'stop'}]})+'\n\ndata: [DONE]\n\n',{headers:{'Content-Type':'text/event-stream'}})
  }}})
  try{
    const headers:Record<string,string>={origin:host.origin,'content-type':'application/json'}
    const api=async(route:string,body?:unknown)=>{
      const reply=await fetch(host.origin+'/api/'+route,{headers,...(body?{method:'POST',body:JSON.stringify(body)}:{})}),text=await reply.text()
      if(!reply.ok)throw Error(route+' '+reply.status+' '+text.slice(0,200))
      return {text,cookie:reply.headers.get('set-cookie')}
    }
    headers.cookie=(await api('pair',{code:host.link.split('=')[1]})).cookie!.split(';')[0]!
    headers['x-csrf']=(JSON.parse((await api('session')).text) as {csrf:string}).csrf
    const profile={...defaults(randomUUID()),name:'Offline',auth:'keyless' as const,base:'https://synthetic.example/v1',model:'synthetic',contextLimit:limit,maxOutput:2000}
    await api('connections',profile);await api('connections/select',profile.id)
    const access=JSON.parse((await api('access')).text) as {version:number;profileId:string}
    const card=new CharacterLibraryService(repo,()=>false).save({fields:{kind:'character',name:pt?'Narrador':'Narrator',description:(pt?'Conta a história e dá voz a ':'Tells the story and speaks for ')+story.cast.join(', ')+'.',personality:'',scenario:'',firstMessage:'',
      alternateGreetings:[],exampleDialogue:'',systemPrompt:'',postHistoryInstructions:'',creatorNotes:'',privateNotes:'',creator:'',characterVersion:'',lorebook:null,extensions:{},avatar:null,cover:null},tags:[],collections:[]}).revision.id
    const persona=new PersonaService(repo,()=>false).save({fields:{name:story.player,avatar:null,description:'',background:'',appearance:'',personality:'',privateNotes:''},tags:[]}).persona.id
    for(const {at,ask} of asks){
      const replies=form==='newest'?withoutReplaced(written.slice(0,at+1)):written
      const branch=app.createSession('mock',{key:'story'+at,title:story.id,characterRevision:card},{sessionOverride:persona})
      app.execute('mock',{op:'import',key:'history'+at,guard:app.view(branch).guard,turns:replies.slice(0,at+1).flatMap((reply,index)=>[
        {role:'user' as const,texts:[story.rows[index]!.user],selected:0,at:index*2},{role:'assistant' as const,texts:[reply],selected:0,at:index*2+1}])})
      if(form==='lean'||form==='both')await api('sessions/world-state',{session:app.view(branch).story,branch,expectedConfiguration:app.view(branch).configuration!.id,enabled:true})
      const view=app.view(branch)
      sent=undefined
      const {text}=await api('live/direct',{version:access.version,profileId:access.profileId,command:{key:randomUUID(),guard:view.guard,mode:'normal',text:ask,configuration:view.configuration!.id}})
      if(!sent)throw Error('no request after reply '+at+': '+text.slice(0,300))
      const messages=sent as Message[],whole=messages.map(row=>row.content).join('\n')
      seen.push({story:story.id,at,form,limit,ask,messages,sent:story.rows.slice(0,at+1).flatMap((row,index)=>whole.includes(row.prose)?[index]:[]),
        state:messages.find(row=>row.content.includes(stateTitle))?.content??''})
    }
  }finally{await host.close();try{rmSync(root,{recursive:true,force:true})}catch{/* Windows may still hold a file for a moment. */}}
  return seen
}

export type Value={kind:'item'|'quest'|'pair';name:string;field:string;value:string}
const tags={obs_inventory:['item','Item',['Owner','Quantity','Condition']],obs_quest:['quest','Title',['State','Objective','Progress']],obs_relation:['pair','From',['Affinity','Trust','Bond']]} as const
/** What the trackers of a text list, read here without the engine. */
export const listed=(text:string):Value[]=>[...text.matchAll(/<(obs_inventory|obs_quest|obs_relation)>\n([\s\S]*?)<\/\1>/g)].flatMap(([,tag,body])=>{
  const [kind,title,fields]=tags[tag as keyof typeof tags],rows=new Map(body!.split('\n').filter(Boolean).map(line=>[line.slice(0,line.indexOf(':')),line.slice(line.indexOf(':')+1).trim()]))
  const name=rows.get(title)
  return name===undefined?[]:fields.map(field=>({kind,name,field:field.toLowerCase(),value:rows.get(field)!}))
})
export const closed=/^(?:Completed|Concluída|Perdida)$/
/** What holds after a reply and is not over. */
export const holding=({things,goals,bonds}:Truth):Value[]=>[
  ...[...things].filter(([,row])=>!closed.test(row.condition)).flatMap(([name,row])=>Object.entries(row).map(([field,value])=>({kind:'item' as const,name,field,value}))),
  ...[...goals].filter(([,row])=>!closed.test(row.state)).flatMap(([name,row])=>Object.entries(row).map(([field,value])=>({kind:'quest' as const,name,field,value}))),
  ...[...bonds].flatMap(([name,row])=>Object.entries(row).map(([field,value])=>({kind:'pair' as const,name,field,value:String(value)})))]
/** The lines of the state, as name and values. */
export const toldLines=(state:string,story:TrackerStory)=>state.split('\n').flatMap(line=>{
  const found=/^\[message (\d+)\] (.+?): ((?:owner|quantity|condition|state|objective|progress|reward|affinity|trust|bond) .*)$/.exec(line.trim())
  if(!found)return line.trim().startsWith('[message')?[{line,name:'?',values:[] as {field:string;value:string}[]}]:[]
  const name=found[2]!.replace(' → '+story.player,'')
  return [{line,name,values:found[3]!.split('; ').map(part=>({field:part.slice(0,part.indexOf(' ')),value:part.slice(part.indexOf(' ')+1)}))}]
})
export const sameValue=(a:string,b:string)=>nameKey(a)===nameKey(b)
export const keyOf=({kind,name,field}:Pick<Value,'kind'|'name'|'field'>)=>[kind,name,field].join('\n')
