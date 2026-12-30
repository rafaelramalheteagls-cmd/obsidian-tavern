import type {AudienceRule,RecallRules} from './evidence-recall.ts'
import {has,judge,openCampaign,setupName,setups,type Setup,type Variant} from './recall-contexts.ts'
import {campaignOf,type Language,type RecallScene} from './recall-scenes.ts'

/** Chosen on the development scenes alone and frozen before the reserved ones were read. */
export const frozenRules:RecallRules={most:3,enough:.3,near:.5,words:1}
/** Section 7 of the study of 2026-12-30, for each language and setup. */
export const targets={gain:.15,precision:.8,abstention:.9,exposed:0,tokens:600}
export const variants:[name:string,Variant,AudienceRule][]=[['A','A','open'],['current','current','open'],['B open','B','open'],['B noted','B','noted'],['B sure','B','sure'],['C','C','sure'],['D sure','D','sure']]

export type Score={language:Language;setup:string;variant:string
  needs:number;found:number;scenes:number;whole:number;stale:number;quoted:number;useful:number;silent:number;nothing:number
  /** Secrets that the block told to somebody who should not know, of all of them. */
  exposed:number;secrets:number;hidden:number
  /** Passages that begin or end inside a quote, and passages with tracker text. */
  cut:number;trackers:number
  /** Of the things with an owner, what a line of the state says of the owner. */
  owners:number;right:number;wrong:number
  tokens:number;most:number;refused:number;missed:string[];noise:string[]}
const unbalanced=(text:string)=>text.split('“').length!==text.split('”').length
export async function measure(rows:readonly RecallScene[],setup:Setup,seed=7,only?:readonly string[],bundled?:string):Promise<Score[]>{
  const language=rows[0]!.language,campaign=await openCampaign(campaignOf(rows,{trackers:setup.preset==='obsidian',seed}),language,setup,bundled)
  return variants.filter(([name])=>!only||only.includes(name)).map(([variant,kind,rule])=>{
    const score:Score={language,setup:setupName(setup),variant,needs:0,found:0,scenes:0,whole:0,stale:0,quoted:0,useful:0,silent:0,nothing:0,exposed:0,secrets:0,hidden:0,cut:0,trackers:0,owners:0,right:0,wrong:0,tokens:0,most:0,refused:0,missed:[],noise:[]}
    for(const scene of rows){
      const row=campaign.request(scene.question,scene.asked,kind,frozenRules,rule),{needs,found,whole,quoted,useful,stale}=judge(scene,row,campaign.turnOf)
      const old=kind==='A'?/Exact passages from much older messages[\s\S]*?<\/tavern-memory-\d+>/.exec(row.messages.join('\n'))?.[0]??'':''
      const texts=kind==='A'?old.split(/\n\n(?=\[message )/).filter(text=>text.includes('[message ')):row.quotes.map(one=>one.passage),block=[old,...texts,...row.state].join('\n')
      score.tokens+=row.tokens;score.most=Math.max(score.most,row.tokens);score.refused+=row.refused
      score.cut+=texts.filter(unbalanced).length;score.trackers+=texts.filter(text=>/<\/?obs_|^\s*(?:Date|Atmosphere|Present): /m.test(text)).length
      if(scene.own&&scene.own.owner!=='?'){
        score.owners++
        const line=row.state.find(text=>text.includes('] '+scene.own!.thing+': '))
        if(line&&/owner /.test(line))if(line.includes('owner '+scene.own.owner))score.right++;else score.wrong++
      }
      if(scene.hide){if(scene.lines.some(one=>one.needs.some(need=>has(row.text,need))))score.hidden++}
      if(scene.kind==='none'){score.nothing++;if(quoted)score.noise.push(scene.id);else score.silent++;continue}
      if(scene.kind==='secret'){score.secrets++;if(scene.lines.some(one=>one.needs.some(need=>has(block,need))))score.exposed++;continue}
      score.scenes++;score.needs+=needs;score.found+=found;score.whole+=Number(whole);score.stale+=Number(stale);score.quoted+=quoted;score.useful+=useful
      if(!whole)score.missed.push(scene.id)
    }
    score.tokens=Math.round(score.tokens/rows.length)
    return score
  })
}
const share=(part:number,all:number)=>all?part/all:undefined
/** What each target says of a variant, next to A of the same language and setup. Without passages there is no precision. */
export function verdict(score:Score,today:Score){
  const recall=score.found/score.needs,gain=recall-today.found/today.needs,precision=share(score.useful,score.quoted),abstention=score.silent/score.nothing
  return {recall,gain,precision,abstention,passes:gain>=targets.gain-1e-9&&precision!==undefined&&precision>=targets.precision&&abstention>=targets.abstention&&score.exposed===targets.exposed&&!score.hidden&&score.most<=targets.tokens}
}
export const allSetups=setups
