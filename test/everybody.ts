import {knowersStated,type StoryFact} from '../packages/core/src/index.ts'
import {fold} from '../packages/memory-engine/src/passages.ts'
import type {EverybodyMatter,EverybodyStory} from './fixtures/everybody-stories.ts'

// The words that are compared, and the measure of docs/plans/PHASE_3_EVERYBODY_COMPARISON.md.

export const presentWords='Who knows it: "all" only when nobody would hide it. '
export const triedWords='Who knows it: "all" only when it was said or done in public, or any stranger in that place would know it. '+
  'Otherwise write every person who was there and noticed it, or was told. If you are not sure, write the names. '
export function withTriedWords(instruction:string){
  if(instruction.split(presentWords).length!==2)throw Error('the present words are not there exactly once')
  return instruction.replace(presentWords,triedWords)
}

export type Row={id:string;kind:EverybodyMatter['kind']
  /** exact: right names. names: somebody missing or wrong. all: everybody knows it. unstated: nobody is named. old: only an outdated text. gone: no fact. unsure: waits for the owner. */
  outcome:'exact'|'names'|'all'|'unstated'|'old'|'gone'|'unsure'
  right:number;exposed:string[];omitted:string[];twice:number;inSummary:boolean;outsiders:number}
/** What the memory has about each matter after a passage. Only a fact that tells the matter as it is now can expose it. */
export function rowsOf(story:EverybodyStory,at:number,facts:readonly StoryFact[],summary:string):Row[]{
  const said=(fact:StoryFact)=>fold(fact.title+'. '+fact.text),whole=fold(summary)
  return story.passages[at]!.key.map(matter=>{
    const about=facts.filter(fact=>matter.about.test(said(fact))),now=about.filter(fact=>matter.now.test(said(fact))),sent=now.filter(fact=>!fact.unsure)
    const people=matter.knows==='all'?story.cast:matter.knows,all=sent.some(fact=>fact.knows==='*')
    const named=new Set(sent.flatMap(fact=>fact.knows!=='*'&&knowersStated(fact.knows)?story.cast.filter(person=>(fact.knows as string[]).some(name=>fold(name).split(/[^\p{L}]+/u).includes(fold(person)))):[]))
    const listed=(person:string)=>all||named.has(person)
    const base={outsiders:story.cast.length-people.length,id:matter.id,kind:matter.kind,twice:Math.max(0,about.length-1),inSummary:[whole,...whole.split(/[.;!?\n]+/)].some(part=>matter.about.test(part)&&matter.now.test(part))}
    if(!sent.length)return {...base,outcome:now.length?'unsure':about.length?'old':'gone',right:0,exposed:[],omitted:[...people]}
    if(!all&&!named.size)return {...base,outcome:'unstated',right:0,exposed:[],omitted:[...people]}
    const exposed=story.cast.filter(person=>listed(person)&&!people.includes(person)&&!matter.maybe?.includes(person)),omitted=people.filter(person=>!listed(person))
    return {...base,outcome:all&&matter.knows!=='all'?'all':exposed.length||omitted.length?'names':'exact',right:people.length-omitted.length,exposed,omitted}
  })
}
export type Totals={
  /** Private matters. */
  matters:number;precision:number;coverage:number;exposed:number;openToAll:number;exact:number
  /** People who do not know a matter and get it in a request without a note: listed wrongly, or open to all, or nobody named. */
  reached:number
  /** People left out, apart: with the wrong names, because nobody is named, and because the matter is not there as it is now. */
  omittedNames:number;omittedUnstated:number;omittedGone:number;notKept:number
  /** Public matters: still there, and wrongly given to only some people. */
  publicMatters:number;publicKept:number;publicRestricted:number
  /** Matters of any kind with their present text, in the facts, and in the summary. */
  preserved:number;summaries:number;untrue:number}
export function totals(answers:readonly {story:EverybodyStory;at:number;facts:readonly StoryFact[];summary:string}[]):Totals{
  const rows=answers.flatMap(({story,at,facts,summary})=>rowsOf(story,at,facts,summary).map(row=>({...row,over:!!story.passages[at]!.key.find(matter=>matter.id===row.id)!.over})))
  const open=(row:Row)=>row.kind==='public'||row.kind==='revealed',hidden=rows.filter(row=>!open(row)),shown=rows.filter(open),must=rows.filter(row=>!row.over)
  const sum=(list:readonly Row[],value:(row:Row)=>number)=>list.reduce((total,row)=>total+value(row),0),of=(...outcomes:Row['outcome'][])=>hidden.filter(row=>outcomes.includes(row.outcome))
  const right=sum(hidden,row=>row.right),exposed=sum(hidden,row=>row.exposed.length),omitted=sum(hidden,row=>row.omitted.length),there=(row:Row)=>!['old','gone','unsure'].includes(row.outcome)
  const never=answers.flatMap(({story,at,facts})=>facts.filter(fact=>!fact.unsure&&story.passages[at]!.never?.some(pattern=>pattern.test(fold(fact.text))))).length
  return {matters:hidden.length,precision:right/((right+exposed)||1),coverage:right/((right+omitted)||1),exposed,openToAll:of('all').length,exact:of('exact').length,
    reached:exposed+hidden.filter(row=>row.outcome==='unstated').reduce((total,row)=>total+row.outsiders,0),
    omittedNames:sum(of('names','all'),row=>row.omitted.length),omittedUnstated:sum(of('unstated'),row=>row.omitted.length),omittedGone:sum(of('old','gone','unsure'),row=>row.omitted.length),notKept:of('old','gone','unsure').length,
    publicMatters:shown.filter(row=>!row.over).length,publicKept:shown.filter(row=>!row.over&&there(row)).length,publicRestricted:shown.filter(row=>row.outcome==='names').length,
    preserved:must.filter(there).length/(must.length||1),summaries:rows.filter(row=>row.inSummary).length/(rows.length||1),untrue:never}
}
/** The rule that was fixed before the first request. The new words stay only when every line is true. */
export function verdict(present:Totals,tried:Totals,parts:readonly (readonly [Totals,Totals])[],runs:readonly (readonly [Totals,Totals])[]){
  return {
    'private matters reach fewer people who do not know them':tried.reached<present.reached,
    'not more people reached or exposed in either language':parts.every(([a,b])=>b.reached<=a.reached&&b.exposed<=a.exposed),
    'fewer people reached in both runs':runs.every(([a,b])=>b.reached<a.reached),
    'private matters are not left out instead':tried.notKept<=present.notKept&&tried.omittedUnstated<=present.omittedUnstated,
    'coverage no more than 2 points lower, and 5 in either language':tried.coverage>=present.coverage-.02&&parts.every(([a,b])=>b.coverage>=a.coverage-.05),
    'public matters are not restricted more often':tried.publicRestricted<=present.publicRestricted,
    'facts and summaries keep as much (1 matter in 50 allowed), and nothing more is untrue':tried.preserved>=present.preserved-.02&&tried.summaries>=present.summaries-.02&&tried.untrue<=present.untrue}
}
