import type {factsRequest} from '../packages/memory-engine/src/index.ts'
import {fold} from '../packages/memory-engine/src/passages.ts'
import type {Deed} from './fixtures/deed-stories.ts'

// The words that are compared, and the measure of docs/plans/PHASE_3_DEEDS_COMPARISON.md. The app does not use them.

/** Each present sentence of the instructions, and what the new words put in its place. */
export const summaryWords=['Say who did or said each thing. ',
  'Say who did or said each thing, and who gave, lent or paid what to whom. When several people act one after the other, check each deed in the passage before you write its name, and leave out a deed rather than give it to the wrong person or place. '] as const
export const knowersWords=['write every person who knows it so far, each by name, never a group such as "the party". ',
  'write every person who knows it so far, each by name, never a group such as "the party". The person whose own secret it is belongs there too, unless the passage shows that they do not know it. '] as const
export const endWords=['a danger passed, a damage repaired, a prisoner freed, a secret everybody concerned knows).\n',
  'a danger passed, a prisoner freed, a secret everybody concerned knows). When it ended in a new state that lasts, such as something broken that works again, write CHANGE with that state instead of END.\n'] as const
export const chapterWords=['Keep names, places, numbers and important objects exact. Where something',
  'Keep names, places, numbers and important objects exact. Each deed stays with the person who did it and the place where it happened, as the summaries say. When you shorten, leave out a deed rather than give it to somebody else. Where something'] as const
const put=(text:string,[present,tried]:readonly [string,string]):string=>{
  if(text.split(present).length!==2)throw Error('the present words are not there exactly once: '+present)
  return text.replace(present,()=>tried)
}
export type Arm='present'|'tried'
type Request=ReturnType<typeof factsRequest>
/** The request of the app, with the new words for the one version. Nothing else differs. */
export const worded=(arm:Arm,kind:'passage'|'chapter',request:Request):Request=>arm==='present'?request:
  request.map((row,index)=>index?row:{...row,content:kind==='passage'?[summaryWords,knowersWords,endWords].reduce(put,row.content):put(row.content,chapterWords)})

export type Told={id:string
  /** right: the clause names who did it. read: it names somebody else, nobody, or both the wrong way round, so a person has to read it. */
  outcome:'right'|'read'|'absent';clause?:string}
const from=/\bfrom\b|\bborrow|\breceiv|\bby\b|\bpor\b|\bpel[oa]\b|\breceb|\bgot\b|\bemprestad[oa]s? (?:de|por)\b/
/** Only sorts: every summary is read by hand as well, without its version. */
export function deedsOf(text:string,deeds:readonly Deed[],cast:readonly string[]):Told[]{
  const names=cast.map(fold),any=names.join('|'),clauses=fold(text).split(new RegExp('[.;:!?\\n]+|,? (?:and|while|but|then|e|enquanto|mas|depois) (?=(?:'+any+')\\b)|, (?=(?:'+any+')\\b)','u'))
  return deeds.map(deed=>{
    const found=clauses.filter(row=>deed.what.test(row))
    if(!found.length)return {id:deed.id,outcome:'absent'}
    const place=(row:string,name:string)=>row.search(new RegExp('\\b'+fold(name)+'\\b'))
    const wrong=found.find(row=>{
      const by=place(row,deed.by),to=deed.to?place(row,deed.to):-1
      return by<0||to>=0&&to<by&&!from.test(row)||names.some(name=>name!==fold(deed.by)&&name!==(deed.to&&fold(deed.to))&&place(row,name)>=0&&place(row,name)<by)
    })
    return wrong?{id:deed.id,outcome:'read',clause:wrong.trim()}:{id:deed.id,outcome:'right'}
  })
}

export type Side={answers:number
  /** Repeated requests of the campaigns about deeds, and how many of their answers have a wrong one. */
  known:number;knownWrong:number
  /** The same for Tobias, who is missing among those who know his own seal. */
  owners:number;ownersMissing:number
  /** The same for the rebuilt bridge, of which no fact tells the new state. */
  ends:number;endsMissing:number
  /** In the new stories: wrong deeds, deeds in the key and told, and those a person has to read. */
  newWrong:number;deeds:number;told:number;toRead:number
  /** Facts at the end of the new stories. */
  facts:number
  /** Matters in the facts of the new stories, and the people listed for them. */
  matters:number;right:number;exposed:number;omitted:number}
/** The rule, fixed before the first request. Each of the three mistakes is judged apart. */
export function verdict(present:Side,tried:Side){
  const share=(part:number,all:number)=>part/(all||1),precision=(side:Side)=>share(side.right,side.right+side.exposed),coverage=(side:Side)=>share(side.right,side.right+side.omitted)
  const harmless={
    'deeds told at most 5 points less':share(tried.told,tried.deeds)>=share(present.told,present.deeds)-.05,
    'not more people exposed':tried.exposed<=present.exposed&&precision(tried)>=precision(present)-.02,
    'at most 1 fact more in each new story':tried.facts<=present.facts+4,
    'coverage at most 2 points lower':coverage(tried)>=coverage(present)-.02}
  const complete=present.known===16&&tried.known===16&&present.owners===8&&tried.owners===8&&present.ends===8&&tried.ends===8&&present.matters===24&&tried.matters===24
  /** The mistake has to happen with the present words, or there is nothing to compare. */
  const fewer=(before:number,after:number)=>({'the present words made the mistake at least 4 times':before>=4,'at least 4 answers fewer, and at most half':after<=before-4&&after*2<=before})
  const summaries={...fewer(present.knownWrong,tried.knownWrong),'not more wrong deeds in the new stories':tried.newWrong<=present.newWrong}
  const owners={...fewer(present.ownersMissing,tried.ownersMissing),'better coverage in the new stories, or full':coverage(tried)>coverage(present)||coverage(tried)===1}
  const all=(rows:Record<string,boolean>)=>Object.values(rows).every(Boolean)
  const ends=fewer(present.endsMissing,tried.endsMissing),passed=(rows:Record<string,boolean>)=>complete&&all(harmless)&&all(rows)
  return {complete,harmless,summaries,owners,ends,passed:{summaries:passed(summaries),owners:passed(owners),ends:passed(ends)}}
}

/** Requests of the long campaigns whose answer had one of the mistakes: the key of the stored answer, and how the mistake reads. */
export const known=[
  {id:'strike',ask:'deeds',key:'pass-pt/1/main/81/passage',wrong:/\brita (?:\w+ )?risc/},{id:'lender',ask:'deeds',key:'pass-en/2/main/90/chapter',wrong:/\botto (?:had )?(?:lent|loaned)/},
  {id:'hut',ask:'deeds',key:'pass-pt/2/main/64/passage',wrong:/dormi(?:ram|u|ndo)|passaram a noite/},{id:'copy',ask:'deeds',key:'voyage-pt/2/main/68/chapter',wrong:/(?:tambor.{0,20}copia|copia[^.;,]{0,20}(?:no|dentro do) tambor)/},
  {id:'seal-en',ask:'owner',key:'pass-en/2/main/27/passage'},{id:'seal-pt',ask:'owner',key:'pass-pt/2/main/27/passage'},
  {id:'bridge-en',ask:'end',key:'pass-en/1/main/73/passage'},{id:'bridge-pt',ask:'end',key:'pass-pt/2/main/73/passage'}] as const
export type Known=typeof known[number]
/** Does the answer make the mistake of its request? For deeds only a first look: a person decides. */
export function mistaken(row:Known,reply:string):boolean{
  const parts=reply.split(/\n[#* ]*FACTS/),lines=(parts[1]??'').split('\n').map(line=>fold(line)).filter(line=>/^\W*(?:new|change)\b/.test(line))
  if(row.ask==='deeds')return row.wrong.test(fold(parts[0]!).replace(/\s+/g,' '))
  // The people are the last field but one.
  if(row.ask==='owner')return !lines.some(line=>/\b(?:seal|selo)\b/.test(line)&&/\btobias\b/.test(line.split('|').at(-2)??''))
  return !lines.some(line=>/\b(?:bridge|ponte)\b/.test(line)&&/(?<!until it is )rebuil|can be cross|(?<!ate ser )refeit|(?<!ate ser )reconstru|ja (?:da|pode)/.test(line))
}
