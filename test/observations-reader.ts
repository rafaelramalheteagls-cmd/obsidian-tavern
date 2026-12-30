import {evidenceIn,nameKey,type EndKind,type Observation,type ObservationSource} from '../packages/world-engine/src/index.ts'

// Reads and checks what a model notes beside its summary and facts. An experiment of docs/plans/P1_2_STRUCTURED_OBSERVATIONS.md:
// no part of the app uses it, and no request asks for it. It would rather use nothing than guess.

export const notedSource:ObservationSource={contract:1,id:'memory-notes',version:1,authority:'witness'}
export const operations=['HAS','GIVE','LEND','RETURN','END'] as const,statuses=['done','offered','refused','planned','claimed','believed','past','unsure'] as const
const ends=['dead','gone','done'] as const
export type Noted={operation:typeof operations[number];thing:string;from:string;to:string;status:typeof statuses[number];knows:string;quotes:{message:number;words:string}[]}

/** What a request would add. Not in the app. */
export const notedInstruction='After FACTS, add a third part.\n\nEVENTS:\nOne line for each important thing that changed hands or ended in this passage, in order:\n'+
  'operation | thing | from | to | status | who knows it | message number | exact words\n'+
  'operation: HAS (only shown to have it), GIVE (also sold, taken, stolen, won), LEND, RETURN, END (from: who had it; to: dead, gone or done)\n'+
  'status: done, offered, refused, planned, claimed, believed, past or unsure. Use done only when the story itself shows that it happened in this passage.\n'+
  'exact words: 3 to 15 words copied from that message, without changes. When it takes two messages to see it, add | message number | exact words.\n'+
  'If nothing changed hands or ended, write only NONE. Keep these words in English.'

/** One row of fields, or nothing when any of it is missing or unknown. */
export function notedRow(fields:readonly string[]):Noted|undefined{
  const [operation,thing,from,to,status,knows,...rest]=fields.map(field=>field.replace(/\s+/g,' ').trim())
  if(!operations.includes(operation as never)||!thing||!statuses.includes(status as never)||!to||rest.length<2||rest.length%2)return undefined
  if(operation==='END'&&!ends.includes(to as never))return undefined
  const quotes=rest.flatMap((_,at)=>at%2?[]:[{message:/^\D{0,12}\d+\D?$/.test(rest[at]!)?Number(/\d+/.exec(rest[at]!)![0]):0,words:rest[at+1]!}])
  return {operation:operation as Noted['operation'],thing,from:from??'',to,status:status as Noted['status'],knows:knows??'',quotes}
}
const rowOf=(line:string)=>line.trim().replace(/^[-*•]\s*/,'').replace(/^\||\|$/g,'').split('|').map(field=>field.trim())
const isNoted=(line:string)=>{const fields=rowOf(line);return fields.length>2&&operations.includes(fields[0] as never)&&!/^F\d+$/.test(fields[1]!)}
/**
 * Takes the new part out of an answer, so that the reader of today gets what it always got. `cut`: whether the summary and
 * the facts themselves were cut. A line that was cut is no row.
 */
export type Form={isRow:(line:string)=>boolean;read:(fields:readonly string[])=>Noted|undefined}
const full:Form={isRow:isNoted,read:notedRow}
export function splitAnswer(text:string,cut=false,{isRow,read}:Form=full):{rest:string;noted:Noted[];cut:boolean;stated:boolean}{
  const lines=text.split('\n'),heading=lines.findIndex(line=>/^[\s#*]*EVENTS[\s*]*:?[\s*]*$/.test(line)),rows=lines.flatMap((line,at)=>isRow(line)?[at]:[])
  if(heading<0&&!rows.length)return {rest:text,noted:[],cut,stated:false}
  const drop=new Set(rows)
  // A translated heading is known by the rows right after it.
  const before=heading>=0?heading:lines.slice(0,rows[0]).findLastIndex(line=>line.trim())
  if(heading>=0||/^[\s#*]*\p{Lu}{4,12}[\s*]*:[\s*]*$/u.test(lines[before]??''))drop.add(before)
  if(heading>=0)for(let at=heading+1;at<lines.length;at++){
    // Up to where another part begins. Whatever else is there is a broken row.
    if(/^[\s#*]*(?:SUMMARY|FACTS)[\s*]*:/.test(lines[at]!)||/^\s*(?:KEEP|CHANGE|NEW)\s*\|/.test(lines[at]!)||/^\s*END\s*\|\s*F\d+\s*\|/.test(lines[at]!))break
    drop.add(at)
  }
  const last=drop.has(lines.length-1)
  const noted=rows.filter(at=>!(cut&&at===lines.length-1)).flatMap(at=>read(rowOf(lines[at]!))??[])
  const rest=lines.filter((_,at)=>!drop.has(at)).join('\n')
  return {rest:last?rest.replace(/\n+$/,''):rest,noted,cut:cut&&!last,stated:true}
}

export type PassageMessage={id:string;narrator:boolean;text:string;
  /** Accepted before its end, or taken away since. */
  void?:true}
export type Why='not-done'|'quote'|'player-only'|'names'|'denied'|'holder'|'two-values'
export type Checked={row:Noted;result:'use'|'doubt'|'left out';why?:Why;
  /** The message in which it is complete, and all that it needs. */
  at?:number;needs:number[];
  /** The words were in another message than the number said. */
  moved?:true;
  /** The text does not say who had it before. */
  unnamed?:true;observation?:Observation}

const flat=(text:string)=>text.normalize('NFKC').toLowerCase().replace(/["'“”‘’«»„]/gu,'').replace(/\s+/g,' ').trim()
const wordsOf=(text:string)=>nameKey(text).match(/[\p{L}\p{N}]{3,}/gu)??[]
const naming=(text:string)=>{const all=new Set(wordsOf(text));return (name:string)=>wordsOf(name).some(word=>all.has(word))}
/** `veto`: what the engine's own check may refuse by: the whole message, only the quoted words, or nothing. */
export type CheckNames={players:ReadonlySet<string>;people:readonly string[];veto?:'message'|'quote'|'none'}
/** What is wrong with a row whatever the state is. */
export function checkRow(row:Noted,passage:readonly PassageMessage[],{players,people,veto='quote'}:CheckNames):Checked{
  const no=(why:Why,result:Checked['result']='left out',needs:number[]=[]):Checked=>({row,result,why,needs})
  if(row.status!=='done')return no('not-done')
  const places:number[]=[];let moved=false
  for(const {message,words} of row.quotes){
    const text=flat(words)
    if((text.match(/[\p{L}\p{N}]+/gu)??[]).length<3||text.replace(/[^\p{L}]/gu,'').length<12)return no('quote')
    const found=passage.flatMap((one,at)=>!one.void&&flat(one.text).includes(text)?[at]:[]),at=found.includes(message-1)?message-1:found.length===1?found[0]:undefined
    if(at===undefined)return no('quote')
    if(at!==message-1)moved=true
    places.push(at)
  }
  const told=places.filter(at=>passage[at]!.narrator)
  if(!told.length)return no('player-only')
  const sides=[row.from,...row.operation==='END'?[]:[row.to]].filter(Boolean),there=naming(places.map(at=>passage[at]!.text).join('\n')),player=(name:string)=>players.has(nameKey(name))
  // Who had it before may be missing in the text. Then it has to be the one who is known to have it: see `holderFits`.
  if(!there(row.thing)||row.operation!=='END'&&!player(row.to)&&!there(row.to))return no('names')
  const unnamed=!!row.from&&!player(row.from)&&!there(row.from)
  if(!row.quotes.every(({words})=>[row.thing,...sides].some(naming(words))))return no('names')
  const at=Math.max(...told),how:EndKind|undefined=row.operation==='END'?row.to as EndKind:undefined
  const claim=how?{kind:'end',how,name:row.thing} as const:{kind:'owner',item:row.thing,to:row.to} as const
  // Its words know no loans: "lends" is a denial for them.
  const tells=veto==='none'||row.operation==='LEND'||row.operation==='RETURN'?[]:(veto==='quote'?row.quotes.map(quote=>quote.words+'.'):told.map(place=>passage[place]!.text)).map(text=>evidenceIn(text,{players,names:()=>[...people]})(claim))
  if(tells.includes('denied')&&!tells.includes('told'))return no('denied','doubt',places)
  const dead=how==='dead',done=how==='done'
  return {row,result:'use',at,needs:[...new Set(places)],...(moved?{moved:true as const}:{}),...(unnamed?{unnamed:true as const}:{}),observation:{source:notedSource,modality:'fact',time:'lasting',span:{start:0,end:0},
    subject:dead?{kind:'person',name:row.thing}:done?{kind:'quest',name:row.thing}:{kind:'item',name:row.thing,...(how?{}:{owner:row.to})},attribute:dead?'condition':done?'status':how?'quantity':'owner',
    value:how==='gone'?'0':how??row.to,...(how?{ends:how}:{}),...(/^all$/i.test(row.knows)?{}:{audience:'doubtful' as const})}}
}
/** All rows of one answer. Two that say different things of one matter in one message are both in doubt; the same one twice counts once. */
export function checkRows(rows:readonly Noted[],passage:readonly PassageMessage[],names:CheckNames):Checked[]{
  const all=rows.map(row=>checkRow(row,passage,names)),kept=new Map<string,Checked>()
  return all.flatMap(one=>{
    if(!one.observation)return [one]
    const key=nameKey(one.row.thing)+'\n'+one.at,other=kept.get(key)
    if(!other){kept.set(key,one);return [one]}
    if(nameKey(other.row.to)===nameKey(one.row.to))return []
    for(const each of [other,one]){each.result='doubt';each.why='two-values';delete each.observation}
    return [one]
  })
}
/** Whether whoever is said to have had it is the one who has it. Nothing known is no contradiction, unless the text leaves it out too. */
export const holderFits=({row,unnamed}:Checked,holder:string|undefined)=>holder===undefined?!unnamed:nameKey(holder)===nameKey(row.to)||!!row.from&&row.operation!=='HAS'&&naming(holder)(row.from)
/**
 * The engine of today believes a witness only where its own words for giving and taking tell it. This sentence stands for
 * "the quote was checked", so that the prototype can use the real engine without changing it.
 */
export const standIn=({subject,attribute,value,ends:how}:Observation)=>{const name=(subject as {name:string}).name
  return attribute==='owner'?`${value} took the ${name}.`:how==='dead'?`${name} died.`:how==='gone'?`The ${name} broke.`:''}

/**
 * The second try, after the first form was followed in one of four real answers: four fields instead of eight, no fixed words
 * for doubt but one word for whatever only was said, and no quote. The app looks for the words itself.
 */
export const simpleOperations=['GIVE','LEND','RETURN','GONE','TALK'] as const
export const simpleInstruction='After FACTS, add a third part.\n\nEVENTS:\nOne short line for each important thing that changed hands or was lost in this passage, in order. Always four fields:\n'+
  'GIVE | thing | who has it now | message number\n'+
  'Instead of GIVE, write LEND for a loan, RETURN when it goes back, GONE when it is broken, lost or used up (then the name is who had it), and TALK when it was only offered, promised, refused, planned, claimed or dreamed. A sale or a theft is GIVE.\n'+
  'The number is the message that shows it happen. If there is nothing to list, write only NONE. Do not translate the words in capitals.'
const simpleWord=(field:string|undefined)=>field?.replace(/[*_`]/g,'').trim().toUpperCase() as typeof simpleOperations[number]
/** Without its proof, which `proven` finds. What comes after the fourth field does not count. */
export const simpleForm:Form={
  isRow:line=>{const fields=rowOf(line);return fields.length>2&&simpleOperations.includes(simpleWord(fields[0]))},
  read:fields=>{
    const [first,thing,who,number]=fields.map(field=>field.replace(/\s+/g,' ').trim()),word=simpleWord(first)
    if(!thing||!who||!/^\D{0,12}\d+\D?$/.test(number??''))return undefined
    const quotes=[{message:Number(/\d+/.exec(number!)![0]),words:''}],base={thing,status:word==='TALK'?'offered' as const:'done' as const,knows:'',quotes}
    return word==='GONE'?{...base,operation:'END',from:who,to:'gone'}:{...base,operation:word==='TALK'?'GIVE':word,from:'',to:who}
  }}
const sentencesOf=(text:string)=>text.split(/(?<=[.!?…]["”»]?)\s+/u)
/**
 * The row with the words that may prove it: in the message it names, the sentences with the thing, or else with the person.
 * Whichever of the two that message leaves out must be in one of the two messages before it.
 */
export function proven(row:Noted,passage:readonly PassageMessage[],players:ReadonlySet<string>):Noted{
  const place=row.quotes[0]!.message-1,here=passage[place],person=row.operation==='END'?row.from:row.to
  if(!here?.narrator||here.void)return {...row,quotes:[{message:place+1,words:''}]}
  const by=(at:number,name:string)=>sentencesOf(passage[at]!.text).filter(part=>naming(part)(name)&&(part.match(/[\p{L}\p{N}]+/gu)??[]).length>2&&part.replace(/[^\p{L}]/gu,'').length>11).map(words=>({message:at+1,words}))
  const earlier=(name:string)=>[place-1,place-2].flatMap(at=>passage[at]&&!passage[at].void?by(at,name).slice(-1):[]).slice(0,1)
  const thing=by(place,row.thing),who=players.has(nameKey(person))?[]:by(place,person),absent=[...thing.length?[]:earlier(row.thing),...who.length||players.has(nameKey(person))||row.operation==='END'?[]:earlier(person)]
  const quotes=[...absent,...thing.length?thing:who]
  return {...row,quotes:quotes.length?quotes:[{message:place+1,words:''}]}
}
/** `holderFits` for a row that does not say who had it before. What it does say, for GONE, has to fit. */
export const simpleFits=(one:Checked,holder:string|undefined)=>one.row.operation!=='END'||holderFits(one,holder)
