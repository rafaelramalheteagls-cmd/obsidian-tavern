export const locales=['pt-BR','en-US','en-GB'] as const
export type Locale=typeof locales[number]
export type Word={start:number;end:number;original:string}
export type Correction=Word & {category:'spelling';source:'nspell';alternatives:string[]}
export type Check={text:string;locale:Locale;dictionary:string[]}
export type Result={issues:Correction[];skipped:boolean;limited:boolean}
export interface WritingAdapter {
  capabilities:readonly 'spelling'[]
  check:(input:Check,signal:AbortSignal)=>Promise<Result>
}
export const wordLimit=100
export const draftLimit=8000
export const maxIssues=24
export const lookup=(word:string)=>word.normalize('NFC').replaceAll('’',"'")
export const keyOf=(word:string)=>lookup(word).toLowerCase()
export function validWord(word:unknown):word is string{
  return typeof word==='string'&&word.length>0&&word.length<=48&&
    /^\p{Script=Latin}[\p{Script=Latin}\p{M}]*(?:[-'’]\p{Script=Latin}[\p{Script=Latin}\p{M}]*)*$/u.test(word)
}
export function checkInput(input:Check){
  if(!locales.includes(input.locale)||typeof input.text!=='string'||input.text.length>draftLimit||
    !Array.isArray(input.dictionary)||input.dictionary.length>wordLimit||!input.dictionary.every(validWord))throw Error('invalid')
}

// Match on the exact textarea string. Opaque multiline structures may hide the
// rest of the draft if unclosed. Never rebuild the draft from the tokens.
export function scan(input:Check){
  checkInput(input)
  const words:Word[]=[]
  const known=new Set(input.dictionary.map(keyOf))
  let skipped=false,fence='',opaque=''
  for(const match of input.text.matchAll(/[^\r\n]+/g)){
    const [line]=match
    const trim=line.trimStart()
    if(fence){
      if(trim.trimEnd().length>=fence.length&&[...trim.trimEnd()].every(c=>c===fence[0]))fence=''
      continue
    }
    if(opaque){
      if(line.toLowerCase().includes(opaque))opaque=''
      continue
    }
    const block=/^(\x60{3,}|~{3,})/.exec(trim)
    if(block){skipped=true;fence=block[1]!;continue}
    if(/^(?:\/|\\| {4}|\t)/.test(line)||trim.startsWith('/')){skipped=true;continue}
    // OMP, HTML, macro blocks, fenced or inline code and Markdown links.
    const lower=line.toLowerCase()
    for(const tag of lower.matchAll(/<([a-z][\w:-]*)\b[^>]*(?:>|$)/g)){
      const close='</'+tag[1]+'>'
      if(!tag[0].endsWith('/>')&&!lower.includes(close,tag.index)) {opaque=close;break}
    }
    if((line.match(/\x60+/g)?.length??0)%2)opaque=String.fromCharCode(96)
    if(line.lastIndexOf('[')>line.lastIndexOf(']'))opaque=']'
    if(line.includes('](')&&line.lastIndexOf('(')>line.lastIndexOf(')'))opaque=')'
    if(line.includes('<!--')&&!line.includes('-->'))opaque='-->'
    if(line.lastIndexOf('{{')>line.lastIndexOf('}}'))opaque='}}'
    if(opaque||/[<>{}\[\]\x60\\]|(?:https?:|www\.|@|:\/\/)/i.test(line)){skipped=true;continue}
    for(const token of line.matchAll(/[\p{L}\p{M}\p{N}_\u200c\u200d]+(?:['’\-][\p{L}\p{M}\p{N}_\u200c\u200d]+)*/gu)){
      const original=token[0]
      if(known.has(keyOf(original)))continue
      if(!validWord(original)){skipped=true;continue}
      const start=match.index+token.index
      words.push({start,end:start+original.length,original})
    }
  }
  return {words,skipped}
}

// Validate even local worker output against the checkable spans. A future
// adapter cannot target markup, half a grapheme or a protected name.
export function validate(input:Check,value:unknown):Result{
  const result=value as Result
  const {words}=scan(input)
  if(!result||typeof result.skipped!=='boolean'||typeof result.limited!=='boolean'||
    !Array.isArray(result.issues)||result.issues.length>maxIssues)throw Error('invalid')
  const allowed=new Map(words.map(word=>[word.start,word]))
  let previous=0
  for(const issue of result.issues){
    const expected=allowed.get(issue.start)
    if(!expected||issue.start<previous||issue.end!==expected.end||issue.original!==expected.original||
      issue.category!=='spelling'||issue.source!=='nspell'||!Array.isArray(issue.alternatives)||
      issue.alternatives.length>5||!issue.alternatives.every(validWord))throw Error('invalid')
    previous=issue.end
  }
  return result
}
export function correct(input:Check,result:Result,accepted:ReadonlyMap<number,string>){
  let text=input.text
  const {issues}=validate(input,result)
  for(let i=issues.length-1;i>=0;i--){
    const issue=issues[i]!
    const replacement=accepted.get(issue.start)
    if(replacement===undefined)continue
    if(!issue.alternatives.includes(replacement))throw Error('invalid')
    text=text.slice(0,issue.start)+replacement+text.slice(issue.end)
  }
  if(text.length>draftLimit)throw Error('length')
  return text
}
