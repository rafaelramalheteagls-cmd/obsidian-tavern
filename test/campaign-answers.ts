import {fold} from '../packages/memory-engine/src/passages.ts'
import {forkedTurns,replyText,type Campaign,type Change,type Turn} from './fixtures/long-campaigns.ts'
import type {Answer,MemoryRequest} from './campaign-run.ts'

// Answers made from the key, as a careful model could give them, to try the program and its measure without a provider.

/** One mistake, put into the answers where `at` says. */
export type Slip={at:MemoryRequest['kind'];edit:(answer:string,request:MemoryRequest)=>string}
/** The part of the story that says how a matter is now. */
export function sentence(campaign:Campaign,id:string,change:Change,turn:Turn){
  const all=(turn.reply.replace(/["“”]/g,'').match(/[^.!?]+[.!?]+/g)??[turn.reply]).map(row=>row.trim())
  const about=(rows:string[])=>campaign.about[id]!.test(fold(rows.join(' '))),now=(rows:string[])=>change.now.test(fold(rows.join(' ')))
  for(let size=1;size<=all.length;size++)for(let from=0;from+size<=all.length;from++){
    const rows=all.slice(from,from+size)
    if(about(rows)&&now(rows)&&rows.join(' ').length<=450)return rows.join(' ')
  }
  return (turn.user+' '+turn.reply).replace(/["“”]/g,'').slice(0,450)
}
export function carefulAnswer(campaign:Campaign,request:MemoryRequest,slips:readonly Slip[]=[]):Answer{
  const content=request.messages.at(-1)!.content,turns=request.line==='main'?campaign.turns:forkedTurns(campaign)
  const text=request.kind==='review'?'NONE':request.kind==='chapter'?'SUMMARY:\n'+joined():passage()
  return {text:slips.reduce((said,slip)=>slip.at===request.kind?slip.edit(said,request):said,text)}
  function joined(){
    const parts=[...content.matchAll(/<part number="\d+">\n([\s\S]*?)\n<\/part>/g)].map(row=>row[1]!)
    return parts.map(part=>part.slice(0,Math.floor(1900/parts.length))).join('\n')
  }
  function passage(){
    const known=[...content.matchAll(/^F(\d+) \| \w+ \| ([^|]+) \|/gm)].map(row=>({number:Number(row[1]),title:row[2]!.trim()}))
    const changes=new Map<string,{change:Change;turn:Turn;at:number}>(),told:string[]=[]
    turns.slice(request.from/2,request.to/2).forEach((turn,index)=>{for(const [id,change] of Object.entries(turn.sets??{})){
      changes.set(id,{change,turn,at:index*2+2})
      told.push(sentence(campaign,id,change,turn))
    }})
    const everybody=campaign.language==='en'?'all':'todos',people=(change:Change)=>change.knows==='all'?everybody:change.knows.join(', ')
    const lines=known.map(({number,title})=>{
      const found=[...changes].find(([id])=>campaign.titles[id]===title)
      if(!found)return 'KEEP | F'+number
      const [id,{change,turn,at}]=found
      changes.delete(id)
      return change.over?`END | F${number} | ${at}`:`CHANGE | F${number} | ${title} | ${sentence(campaign,id,change,turn)} | ${people(change)} | ${at}`
    })
    for(const [id,{change,turn,at}] of changes)if(!change.over)
      lines.push(`NEW | ${change.knows==='all'?'person':'secret'} | ${campaign.titles[id]} | ${sentence(campaign,id,change,turn)} | ${people(change)} | ${at}`)
    // About as long as real summaries were, so that chapters come as often.
    const rest=turns.slice(request.from/2,request.to/2).map(turn=>replyText(campaign,turn).split('\n').at(-1)!.split('. ')[0]+'.').join(' ')
    return 'SUMMARY:\n'+(told.join(' ')+' '+rest).slice(0,1700)+'\n\nFACTS:\n'+lines.join('\n')
  }
}
