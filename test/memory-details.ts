import {createHash} from 'node:crypto'
import {fallback,guardOf,type Gateway,type StoryFact} from '../packages/core/src/index.ts'
import {factsForReply,findPassages} from '../packages/memory-engine/src/index.ts'
import {fold,stems} from '../packages/memory-engine/src/passages.ts'
import {gatewaySettings} from '../apps/server/src/bound-planner.ts'
import {planWithOrigin} from '../apps/server/src/planner.ts'
import {playCampaign,type MemoryRequest} from './campaign-run.ts'
import {memoryDetails,type Detail} from './fixtures/memory-details.ts'
import type {Campaign} from './fixtures/long-campaigns.ts'

// Follows small details of an invented campaign through the memory of the real app, with stored answers of a real model:
// written down at all, still there at the end, and in the request that asks for it. Sends nothing.

export type StoredAnswer={key:string;text?:string;finish?:string}
export const detailsOf=(campaign:Campaign)=>memoryDetails[campaign.id.split('-')[0] as 'pass'|'voyage']
const keyOf=(campaign:Campaign,run:number,request:MemoryRequest)=>[campaign.id,run,request.line,request.turn,request.kind,createHash('sha256').update(JSON.stringify(request.messages)).digest('hex').slice(0,16)].join('/')

/** Whether a text has the detail: its words, and what it is about in the same or the next sentence. The model writes some memories of a Portuguese story in English. */
export function tells(text:string,detail:Pick<Detail,'en'|'pt'|'near'>,language:'en'|'pt-BR'){
  const parts=fold(text).split(/(?<=[.!?…]["”']?)\s+|\n+/).filter(Boolean),values=language==='en'?[detail.en]:[detail.pt,detail.en]
  return parts.some((part,index)=>values.some(value=>value.test(part))&&detail.near.test([parts[index-1]??'',part,parts[index+1]??''].join(' ')))
}
const saysFact=(fact:StoryFact,detail:Detail,language:'en'|'pt-BR')=>tells(fact.title+': '+fact.text,detail,language)
export type Parts={facts:boolean;summaries:boolean;passages:boolean}
export type Followed={campaign:string;run:number;detail:Detail
  /** Its message is still sent word for word, so the memory is not needed yet. */
  recent:boolean
  /** In the first summary or in any fact when it was new. */
  written:boolean;writtenFact:boolean;unsure:boolean
  keptFact:boolean;keptSummary:boolean
  same:Parts;other:Parts
  /** Place among all facts for a reply, from 1. */
  rank:{same:number;other:number}|undefined
  /** The best three facts for each question, with the place of the message each came from. */
  leads:{same:Lead[];other:Lead[]}}
export type Lead={place:number;text:string}
export type Memory={campaign:string;run:number;facts:StoryFact[];factTokens:number;messages:number;followed:Followed[]}
const contextLimit=32_000,maxOutput=8_192

export async function followDetails(root:string,campaign:Campaign,run:number,answers:readonly StoredAnswer[]):Promise<Memory>{
  const language=campaign.language,at=language==='en'?0:1,followed:Followed[]=[]
  let factTokens=0,messages=0
  const trace=await playCampaign(root,campaign,request=>{
    const found=answers.find(row=>row.key===keyOf(campaign,run,request))
    if(!found)throw Error('no stored answer: '+keyOf(campaign,run,request))
    return {text:found.text??'',finish:found.finish??'length'}
  },{context:8000,branch:false,after:({app,branch})=>{
    const state=app.story(branch),view=app.view(branch,state),summaries=app.summaries(state,view.configuration,view.sent),scene=app.nextScene(view,state)
    const base=gatewaySettings({capabilities:{model:'trial',contextLimit,maxOutput,streaming:false,maxChoices:1},responseTokens:maxOutput} as Gateway),settings={...base,output:maxOutput}
    const covered=(summaries.automaticMemory??[]).reduce((sum,row)=>sum+row.sources.length,0),rows=summaries.facts??[]
    const places=new Map(view.sent.map((row,index)=>[row.id,index+1])),place=(id:string)=>places.get(id)??0
    messages=view.sent.length;factTokens=rows.reduce((sum,{fact})=>sum+fallback.output('[message 100] '+fact.text+(fact.knows==='*'?'':' (known by: '+fact.knows.join(', ')+')')+'\n'),0)
    const ask=(question:string,detail:Detail):Parts=>{
      const history=[...scene.history,{...view.history[0]!,id:'asked',role:'user' as const,text:question}]
      const context={guard:guardOf(view.guard),story:view.story,coins:view.coins,actor:'guide',...scene,persona:view.persona,preset:view.preset,operation:'normal',mode:'normal',compilation:undefined,
        ...summaries,history,memories:[],base:view.guard.head,prefix:'',resumed:false} as unknown as Parameters<typeof planWithOrigin>[0]
      const {origin,plan}=planWithOrigin(context,settings.contextLimit,maxOutput,fallback,settings),sent=plan.messages.map(row=>row.content).join('\n')
      const facts=new Set(origin.facts.map(row=>row.id)),kept=new Set(origin.summaries.map(row=>row.id))
      const quoted=/Exact passages from much older messages[\s\S]*?<\/tavern-memory-\d+>/.exec(sent)?.[0].split('\n').slice(1).join('\n')??''
      return {facts:rows.some(({fact})=>facts.has(fact.id)&&saysFact(fact,detail,language)),
        summaries:(summaries.automaticMemory??[]).some(row=>kept.has(row.id)&&tells(row.text,detail,language)),passages:tells(quoted,detail,language)}
    }
    const recent=scene.history.slice(-4).map(row=>row.text).join('\n')
    for(const detail of detailsOf(campaign)){
      const rank=(question:string)=>factsForReply(rows,recent,question,place).findIndex(fact=>saysFact(fact,detail,language))+1
      const same=rank(detail.same[at])
      const leads=(question:string):Lead[]=>factsForReply(rows,recent,question,place).slice(0,3).map(fact=>({place:place(fact.source),text:fact.title+' '+fact.text}))
      followed.push({campaign:campaign.id,run,detail,recent:detail.turn*2+2>covered,written:false,writtenFact:false,unsure:false,
        keptFact:rows.some(row=>!row.ended&&!row.fact.unsure&&saysFact(row.fact,detail,language)),keptSummary:(summaries.automaticMemory??[]).some(row=>tells(row.text,detail,language)),
        same:ask(detail.same[at],detail),other:ask(detail.other[at],detail),rank:same?{same,other:rank(detail.other[at])}:undefined,leads:{same:leads(detail.same[at]),other:leads(detail.other[at])}})
    }
  }})
  for(const row of followed)for(const request of trace.requests){
    const facts=request.kind==='passage'?request.stored??[]:request.kind==='review'?request.reviewed??[]:[],mine=facts.filter(fact=>saysFact(fact,row.detail,language))
    if(mine.length){row.writtenFact=true;row.written=true}
    if(mine.some(fact=>fact.unsure))row.unsure=true
    if(request.kind==='passage'&&request.summary&&tells(request.summary,row.detail,language))row.written=true
  }
  return {campaign:campaign.id,run,facts:trace.end.main,factTokens,messages,followed}
}
/** The words that a question shares with the message that has the answer, without the names of the cast. */
export function sharedWords(campaign:Campaign,detail:Detail,question:string){
  const turn=campaign.turns[detail.turn]!,said=new Set(stems(turn.user+' '+turn.reply)),names=new Set(campaign.cast.flatMap(stems))
  return [...new Set(stems(question))].filter(word=>said.has(word)&&!names.has(word))
}
/** The old messages of a campaign. `long`: each moment of the story lies in the middle of ordinary text, as in replies of several paragraphs. */
export function oldTexts(campaign:Campaign,long:boolean){
  const quiet=campaign.turns.filter(turn=>!turn.sets&&!turn.probe).map(turn=>turn.reply)
  return campaign.turns.slice(0,-10).flatMap((turn,index)=>{
    const around=(from:number)=>Array.from({length:3},(_,at)=>quiet[(index*6+from+at)%quiet.length]!).join('\n\n')
    return [{text:turn.user},{text:long?around(0)+'\n\n'+turn.reply+'\n\n'+around(3):turn.reply}]
  })
}
/** What ways to choose old passages bring back. `today`: the search of the app. `led`: the messages that the best facts came from, each cut to the part about that fact. */
export function trial(campaign:Campaign,row:Pick<Followed,'detail'|'leads'>,how:'same'|'other',long:boolean){
  const {detail}=row,texts=oldTexts(campaign,long),question=detail[how][campaign.language==='en'?0:1],has=(found:{text:string}[])=>found.some(one=>tells(one.text,detail,campaign.language))
  const words=(most:number)=>findPassages(texts,question,most),seen=new Set<number>()
  const led=row.leads[how].flatMap(({place,text})=>{
    const own=texts[place-1]
    if(!own||seen.has(place))return []
    seen.add(place)
    return findPassages([own],text+' '+question,1)
  })
  const cost=(found:{text:string}[])=>found.reduce((sum,one)=>sum+fallback.output(one.text),0),three=words(3),six=words(6)
  return {today:has(three),six:has(six),led:has(led),both:has([...three,...led]),tokens:{today:cost(three),six:cost(six),both:cost([...three,...led])}}
}
