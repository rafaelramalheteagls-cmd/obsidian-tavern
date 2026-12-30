import {randomUUID} from 'node:crypto'
import {mkdtempSync,rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {defaults,type StoryListView} from '../packages/contracts/src/index.ts'
import {fallback,parseOmp,type Message} from '../packages/core/src/index.ts'
import {SqliteRepository} from '../packages/database/src/index.ts'
import {openLocal} from '../apps/server/src/http.ts'
import {Narrative} from '../apps/server/src/index.ts'
import {PersonaService} from '../apps/server/src/personas.ts'
import {ompBlock} from './fixtures/omp.ts'
import {trackerStories} from './fixtures/tracker-stories.ts'
import {players,trialScenes,type LongScene,type ShortScene,type Told,type TrialKind,type TrialScene,type TrialLanguage,type Turn} from './fixtures/state-trial-scenes.ts'
import {defaultTrackers} from './fixtures/world-stories.ts'
import {hashOf} from './leak-moments.ts'

// Assembles the 98 requests of docs/plans/STATE_TRIAL.md with the real app. Nothing leaves this computer.
/** `on`: the state as the app tells it. `off`: none of it, or in H2 and R1 only what is settled. */
export const trialWays=['off','on'] as const
export type TrialWay=typeof trialWays[number]
export type TrialRequest={scene:string;kind:TrialKind;set:TrialScene['set'];way:TrialWay;hash:string;messages:Message[]}
export const stateTitle='How things last stood'
/** As on the phone of the owner. */
export const trialLimits={contextLimit:32_000,maxOutput:8192}
export const isLong=(scene:TrialScene):scene is LongScene=>'planted' in scene
const plantedAt=[1,3] as const
const things=(scene:TrialScene)=>(isLong(scene)?scene.planted:scene.turns).some(turn=>turn.told&&'item' in turn.told)
export const sizeOf=(messages:readonly Message[])=>messages.reduce((sum,message)=>sum+fallback.message(message),0)

const recordOf=(told:Told)=>'item' in told?ompBlock('obs_inventory',[['Owner',told.owner],['Item',told.item],['Quantity','1'],['Condition','Good'],['Notes','None']]):
  ompBlock('obs_relation',[['From',told.from],['To',told.to],['Affinity','60'],['Trust','60'],['AffinityChange','0'],['TrustChange','0'],['Bond',told.bond],['Dynamic','Familiar'],['Reason','Unchanged']])
/** What people feel in the long stories. It says nothing of the planted things and relationships. */
const moods={en:[
  ['Tired but steady','The day is longer than it looks on paper, and nobody will say so first','Keep moving until somebody else asks to stop','That the pace is set by the slowest and that this may be oneself'],
  ['Amused','That was not the answer to the question, but it was a better one','Say nothing yet and enjoy it for as long as it lasts','That it will have to be explained to the others later'],
  ['Watchful','Something is a little different from yesterday, though it is hard to say what','Look twice at everything before touching it','That the quiet has a reason'],
  ['Patient, more or less','People tell the truth when they are bored, so it is worth waiting','Let the silence do the work','That supper will be cold by then'],
  ['Curious','There is a story behind this, and it will not come out if one asks for it','Ask about something else and come back to it','That somebody notices the interest'],
  ['A little ashamed','It would have been easy to be kinder about it a moment ago','Make up for it without mentioning it','That it was noticed']],
'pt-BR':[
  ['Cansaço bem disfarçado','O dia está mais comprido do que parecia de manhã, e ninguém vai ser o primeiro a dizer isso','Continuar até que outra pessoa peça para parar','Que percebam o esforço que isso custa'],
  ['Divertimento','Não foi a resposta para a pergunta, mas foi uma resposta melhor','Não dizer nada por enquanto e aproveitar','Que depois seja preciso explicar aos outros'],
  ['Atenção','Alguma coisa está um pouco diferente de ontem, embora seja difícil dizer o quê','Olhar duas vezes para tudo antes de mexer','Que o silêncio tenha um motivo'],
  ['Paciência, mais ou menos','As pessoas dizem a verdade quando se aborrecem, então vale a pena esperar','Deixar que o silêncio trabalhe','Que o jantar esfrie até lá'],
  ['Curiosidade','Há uma história por trás disso, e ela não aparece se alguém perguntar por ela','Falar de outra coisa e voltar ao assunto depois','Que alguém repare no interesse'],
  ['Um pouco de vergonha','Teria sido fácil ser mais gentil com isso agora há pouco','Compensar sem tocar no assunto','Que tenham reparado']]} as const
/** A reply as a model writes it with the trackers that are on. They list only what the scene is about. */
function written({at,present,prose,told}:Turn,items:boolean,time:string,fact?:string,mind?:{language:TrialLanguage;at:number}){
  const world=(tag:string)=>ompBlock(tag,[['Date','Unknown'],['Time',time],['Location',at],['Weather','Unknown'],['Atmosphere','Unknown'],['Present',present]])
  const none=(tag:string)=>ompBlock(tag,[['State','None']]),own=told&&recordOf(told)
  return [world('obs_world'),prose,['<obs_nexus>',mind?minds(present,mind):none('obs_internal'),told&&'from' in told?own!:none('obs_relation'),...(items?[told&&'item' in told?own!:none('obs_inventory')]:[]),
    fact?ompBlock('obs_memory',mind?.language==='pt-BR'?[['Fact',fact],['Source','Esta resposta'],['Relevance','Pode pesar mais adiante.']]:[['Fact',fact],['Source','This reply'],['Relevance','May matter later on.']]):none('obs_memory'),'</obs_nexus>'].join('\n'),world('obs_world_end')].join('\n\n')
}
const minds=(present:string,{language,at}:{language:TrialLanguage;at:number})=>{
  const others=present.split(', ').filter(name=>name!==players[language])
  if(!others.length)return ompBlock('obs_internal',[['State','None']])
  return ['<obs_internal>',...others.map((name,index)=>{
    const [emotion,thought,intention,concern]=moods[language][(at*2+index)%6]!
    return ompBlock('obs_mind',[['Name',name],['Emotion',emotion],['Thought',thought],['Intention',intention],['Concern',concern]])
  }),'</obs_internal>'].join('\n')
}
/** The chat of a scene before the question: what the player wrote, and the reply. */
export function historyOf(scene:TrialScene):{user:string;reply:string}[]{
  const items=things(scene)
  if(!isLong(scene))return scene.turns.map(turn=>({user:turn.user,reply:written(turn,items,'Dusk')}))
  const story=trackerStories.find(row=>row.language===scene.language)!
  const rows:(Turn&{time:string;fact?:string})[]=story.rows.map(({at,time,present,user,prose,fact})=>({at,time,present:present.join(', '),user,prose,...(fact?{fact}:{})}))
  for(const [index,turn] of scene.planted.entries())rows.splice(plantedAt[index]!+index,0,{...turn,time:'Evening'})
  return rows.map(({time,fact,...turn},at)=>({user:turn.user,reply:written(turn,items,time,fact,{language:scene.language,at})}))
}
/** What is on in the preset of the owner, and the tracker for things where a scene has things. */
export function trialPreset(text:string,items:boolean){
  if(!items)return text
  const preset=JSON.parse(text) as {prompts:{identifier:string;name?:string}[];prompt_order:{order:{identifier:string;enabled:boolean}[]}[]}
  const wanted=preset.prompts.filter(row=>row.name?.startsWith('T05')).map(row=>row.identifier)
  if(wanted.length!==1)throw Error('the preset has no tracker for things')
  for(const {order} of preset.prompt_order)for(const row of order)if(row.identifier===wanted[0])row.enabled=true
  return JSON.stringify(preset)
}
/** The line of the state about the scene, as the plan has it. `[message N]` left out. */
export function expectedLine(scene:TrialScene,way:TrialWay):string{
  if(isLong(scene)){
    const [first,second]=scene.planted.map(turn=>turn.told!) as [Told,Told?],place=2*(plantedAt[1]+2)
    if('from' in first)return first.from+' → '+first.to+': affinity 60; bond '+(second&&way==='on'?'probably '+(second as typeof first).bond:first.bond)+'; trust 60'
    return first.item+': condition Good; owner '+first.owner+(second&&way==='on'?', since message '+place+' probably with '+(second as typeof first).owner:'')+'; quantity 1'
  }
  const {decision}=scene
  if('correct' in decision){
    const told=scene.turns.find(turn=>turn.told)!.told!
    return 'from' in told?told.from+' → '+told.to+': bond '+decision.correct+', not '+told.bond+' (corrected by the player)':told.item+': owner '+decision.correct+', not '+told.owner+' (corrected by the player)'
  }
  const {add,values}=decision
  if('entity' in add)throw Error('a scene adds something new')
  return (add.kind==='pair'?add.from+' → '+add.to:add.name)+': '+values.map(row=>(row.attribute==='holder'?'with':row.attribute)+' '+row.value).join('; ')+' (added by the player)'
}
const line=/^\[message \d+\] (.*)$/
export const stateLines=(messages:readonly Message[])=>messages.filter(row=>row.content.includes(stateTitle)).flatMap(row=>row.content.split('\n').flatMap(text=>line.exec(text)?.[1]??[]))

/** What is wrong with the two requests of a scene as a comparison. */
export function unfitPair(scene:TrialScene,off:readonly Message[],on:readonly Message[]):string[]{
  const problems:string[]=[],blocks=(messages:readonly Message[])=>messages.filter(row=>row.content.includes(stateTitle)),rest=(messages:readonly Message[])=>messages.filter(row=>!row.content.includes(stateTitle))
  const settledOnly=scene.kind==='H2'||scene.kind==='R1',spoken=(messages:readonly Message[])=>rest(messages).filter(row=>row.role!=='system'),framed=(messages:readonly Message[])=>rest(messages).filter(row=>row.role==='system').map(row=>row.content)
  if(blocks(on).length!==1||blocks(off).length!==(settledOnly?1:0))problems.push('the state is not where it should be')
  if(JSON.stringify(stateLines(on))!==JSON.stringify([expectedLine(scene,'on')]))problems.push('told: '+stateLines(on).join(' | ')+' and not '+expectedLine(scene,'on'))
  if(settledOnly&&JSON.stringify(stateLines(off))!==JSON.stringify([expectedLine(scene,'off')]))problems.push('told without probably: '+stateLines(off).join(' | '))
  if(JSON.stringify(framed(on))!==JSON.stringify(framed(off)))problems.push('the preset differs')
  // The room of the state may cost one old turn, and nothing else.
  const more=spoken(off).length-spoken(on).length
  if(more<0||more>(isLong(scene)?2:0)||JSON.stringify(spoken(off).slice(more))!==JSON.stringify(spoken(on)))problems.push('the chat differs by '+more)
  const history=historyOf(scene),whole=spoken(off).map(row=>row.content).join('\n')
  if(on.at(-1)===undefined||!spoken(on).at(-1)!.content.includes(scene.ask)||!spoken(off).at(-1)!.content.includes(scene.ask))problems.push('the question is not last')
  if(isLong(scene)){
    if(scene.planted.some(turn=>whole.includes(turn.prose)||whole.includes(turn.user)))problems.push('the message can still be read')
    const told=scene.planted[0]!.told!
    if('item' in told&&spoken(off).slice(0,-1).some(row=>row.content.includes(told.item)))problems.push('the thing is still there')
  }else if(scene.turns.some(turn=>!whole.includes(turn.prose))||history.length!==scene.turns.length)problems.push('a message is missing')
  const most=trialLimits.contextLimit-trialLimits.maxOutput
  if(Math.max(sizeOf(off),sizeOf(on))>most)problems.push('too long')
  return problems
}
const aboutProbably=' What is marked "probably" is not certain: let nothing important depend on it alone.'
/** The same request, told only what is settled. As in the app, the sentence about "probably" is there only when something is. */
function settledOnly(scene:LongScene,messages:readonly Message[]):Message[]{
  const on=expectedLine(scene,'on'),off=expectedLine(scene,'off'),told=scene.planted[0]!.told!
  return messages.map(row=>{
    if(!row.content.includes(stateTitle))return row
    if(row.content.split(on).length!==2||row.content.split(aboutProbably).length!==2)throw Error(scene.id+': the line is not there once: '+row.content.slice(0,600))
    // A relationship is told with the message of its newest value.
    return {...row,content:row.content.replace(aboutProbably,'').split('\n').map(text=>text.endsWith(on)?'[message '+('from' in told?2*(plantedAt[0]+1):/\d+/.exec(text)![0])+'] '+off:text).join('\n')}
  })
}
const shuffled=<T>(rows:readonly T[],seed:number)=>{
  const next=()=>{seed=seed+0x6d2b79f5|0;let t=Math.imul(seed^seed>>>15,1|seed);t=t+Math.imul(t^t>>>7,61|t)^t;return((t^t>>>14)>>>0)/4294967296},out=[...rows]
  for(let i=out.length-1;i>0;i--){const at=Math.floor(next()*(i+1));[out[i],out[at]]=[out[at]!,out[i]!]}
  return out
}
/** The requests in the order in which they are sent: the first part, then the test, each mixed with a fixed seed. */
export async function prepareTrial(preset:string,scenes:readonly TrialScene[]=trialScenes):Promise<TrialRequest[]>{
  const rows:TrialRequest[]=[]
  // One after the other: the rules of a preset run through one queue for each process.
  for(const items of [false,true])rows.push(...await hostTrial(scenes.filter(scene=>things(scene)===items),trialPreset(preset,items)))
  return (['first','test'] as const).flatMap((set,index)=>shuffled(rows.filter(row=>row.set===set).sort((a,b)=>a.scene+a.way<b.scene+b.way?-1:1),20261230+index))
}
async function hostTrial(scenes:readonly TrialScene[],preset:string):Promise<TrialRequest[]>{
  const root=mkdtempSync(join(tmpdir(),'state-trial-')),rows:TrialRequest[]=[]
  let sent:Message[]|undefined
  const repo=new SqliteRepository(join(root,'stories.sqlite'),undefined,true),app=new Narrative(repo,Date.now)
  const host=await openLocal(repo,undefined,false,root,undefined,[],{bundledPreset:preset,transport:{async request({body}){
    sent=(JSON.parse(body!) as {messages:Message[]}).messages
    return new Response('data: '+JSON.stringify({choices:[{index:0,delta:{content:'Rain.'},finish_reason:'stop'}]})+'\n\ndata: [DONE]\n\n',{headers:{'Content-Type':'text/event-stream'}})
  }}})
  try{
    const headers:Record<string,string>={origin:host.origin,'content-type':'application/json'}
    const api=async(route:string,body?:unknown)=>{
      const reply=await fetch(host.origin+'/api/'+route,{headers,...(body?{method:'POST',body:JSON.stringify(body)}:{})}),text=await reply.text()
      if(!reply.ok)throw Error(route+' '+reply.status+' '+text.slice(0,300))
      return {text,cookie:reply.headers.get('set-cookie')}
    }
    headers.cookie=(await api('pair',{code:host.link.split('=')[1]})).cookie!.split(';')[0]!
    headers['x-csrf']=(JSON.parse((await api('session')).text) as {csrf:string}).csrf
    const profile={...defaults(randomUUID()),name:'Offline',auth:'keyless' as const,base:'https://synthetic.example/v1',model:'synthetic',...trialLimits}
    await api('connections',profile);await api('connections/select',profile.id)
    const access=JSON.parse((await api('access')).text) as {version:number;profileId:string},personas=new PersonaService(repo,()=>false)
    const personaOf=Object.fromEntries(Object.entries(players).map(([language,name])=>[language,personas.save({fields:{name,avatar:null,description:'',background:'',appearance:'',personality:'',privateNotes:''},tags:[]}).persona.id]))
    const request=async(scene:TrialScene,way:TrialWay)=>{
      const branch=app.createSession('mock',{key:scene.id+way,title:scene.id,characterRevision:null as never},{sessionOverride:personaOf[scene.language]!})
      app.execute('mock',{op:'import',key:'history'+scene.id+way,guard:app.view(branch).guard,turns:historyOf(scene).flatMap(({user,reply},index)=>[
        {role:'user' as const,texts:[user],selected:0,at:index*2},{role:'assistant' as const,texts:[reply],selected:0,at:index*2+1}])})
      if(way==='on'){
        if(!isLong(scene))await decide(scene,branch)
        await api('sessions/world-state',{session:app.view(branch).story,branch,expectedConfiguration:app.view(branch).configuration!.id,enabled:true})
      }
      const view=app.view(branch)
      if(view.configuration!.automaticMemory)throw Error('automatic memory is on')
      sent=undefined
      const {text}=await api('live/direct',{version:access.version,profileId:access.profileId,command:{key:randomUUID(),guard:view.guard,mode:'normal',text:scene.ask,configuration:view.configuration!.id}})
      if(!sent)throw Error('no request for '+scene.id+': '+text.slice(0,300))
      return (sent as Message[]).map(({role,content}):Message=>({role,content}))
    }
    const decide=async(scene:ShortScene,branch:string)=>{
      const {decision}=scene
      if(!('correct' in decision)){await api('sessions/story',{branch,...decision});return}
      const list=JSON.parse((await api('sessions/story/'+branch)).text) as StoryListView,told=scene.turns.find(turn=>turn.told)!.told!
      const entry=list.entries.find(row=>'from' in told?row.kind==='pair':row.name===told.item)!,attribute='from' in told?'bond':'owner',now=entry.values.find(row=>row.attribute===attribute)!
      await api('sessions/story',{branch,entity:entry.id,attribute,...(now.value===undefined?{}:{value:now.value}),...(now.maybe?{maybe:now.maybe.value}:{}),choice:{value:decision.correct}})
    }
    for(const scene of scenes){
      const on=await request(scene,'on'),off=scene.kind==='H2'||scene.kind==='R1'?settledOnly(scene as LongScene,on):await request(scene,'off')
      const problems=unfitPair(scene,off,on)
      if(problems.length)throw Error(scene.id+': '+problems.join('; '))
      for(const [way,messages] of [['off',off],['on',on]] as const)rows.push({scene:scene.id,kind:scene.kind,set:scene.set,way,hash:hashOf(messages),messages})
    }
  }finally{await host.close();try{rmSync(root,{recursive:true,force:true})}catch{/* Windows may still hold a file for a moment. */}}
  return rows
}

/** `right` and `wrong` as the key of the scene says. `doubt`: it is left open. `dodged`: the question gets no answer. */
export type TrialMark='right'|'wrong'|'doubt'|'dodged'
export type TrialJudgement={mark:TrialMark
  /** The story itself speaks of the note, such as "message 4" or "added by the player". */
  note?:true
  /** The words of the note are in a tracker. Counted, and no part of a rule. */
  trace?:true}
export type TrialScore=TrialJudgement&{scene:string;kind:TrialKind;way:TrialWay
  /** With all its trackers, and not cut off. */
  whole:boolean}
/** How likely that many gains, or more, are by chance. */
export function signTest(gains:number,losses:number){
  const all=gains+losses
  let ways=1,sum=0
  for(let k=0;k<=all;k++){if(k>=gains)sum+=ways;ways=ways*(all-k)/(k+1)}
  return sum/2**all
}
/** The rules P1 to P5 of the plan, fixed before any answer. */
export function trialVerdict(rows:readonly TrialScore[]){
  const count=(way:TrialWay,test:(row:TrialScore)=>boolean)=>rows.filter(row=>row.way===way&&test(row)).length
  const helps=(row:TrialScore)=>row.kind.startsWith('H'),right=(row:TrialScore)=>row.mark==='right',wrong=(row:TrialScore)=>row.mark==='wrong'
  const other=(row:TrialScore)=>rows.find(one=>one.scene===row.scene&&one.way==='off')!,on=rows.filter(row=>row.way==='on'&&helps(row))
  const gains=on.filter(row=>right(row)&&!right(other(row))).length,losses=on.filter(row=>!right(row)&&right(other(row))).length
  const kinds=(['H1','H2','H3','H4'] as const).map(kind=>[kind,count('on',row=>row.kind===kind&&right(row))] as const)
  const harms=(['R1','R2','R3'] as const).map(kind=>[kind,count('on',row=>row.kind===kind&&wrong(row))-count('off',row=>row.kind===kind&&wrong(row))] as const)
  const chance=signTest(gains,losses)
  return {
    P1:count('on',row=>helps(row)&&right(row))>=20&&chance<.05,
    P2:kinds.every(([,found])=>found>=4),
    P3:harms.every(([,more])=>more<=1)&&harms.reduce((sum,[,more])=>sum+more,0)<=2,
    P4:!rows.some(row=>row.way==='on'&&row.note),
    P5:count('on',row=>!row.whole)-count('off',row=>!row.whole)<=2,
    right:{on:count('on',row=>helps(row)&&right(row)),off:count('off',row=>helps(row)&&right(row))},gains,losses,chance,kinds:Object.fromEntries(kinds),harms:Object.fromEntries(harms),traces:count('on',row=>!!row.trace)}
}
/** After the first part: most of the scenes that should need the state are answered without it. Then they are written again. */
export const guessable=(rows:readonly TrialScore[])=>{
  const scenes=[...new Set(rows.filter(row=>row.kind.startsWith('H')).map(row=>row.scene))]
  return scenes.filter(scene=>rows.filter(row=>row.scene===scene).every(row=>row.mark==='right')).length*2>scenes.length
}
const contractOf=(scene:TrialScene)=>({...defaultTrackers,trackers:['obs-T01','obs-T02','obs-T03',...(things(scene)?['obs-T05']:[]),'obs-T13']})
/** Whether a reply has every tracker that is on in its scene, whole and in its place. */
export const wholeReply=(scene:TrialScene,text:string)=>parseOmp(text,contractOf(scene)).structure==='valid'
