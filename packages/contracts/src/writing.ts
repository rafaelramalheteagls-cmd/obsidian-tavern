export const locales=['pt-BR','en-US','en-GB'] as const
export type Locale=typeof locales[number]
export type Word={start:number;end:number;original:string}
export type Check={text:string;locale:Locale;dictionary:string[]}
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
  const tags:string[]=[]
  for(const match of input.text.matchAll(/[^\r\n]+/g)){
    const [line]=match
    const trim=line.trimStart()
    if(fence){
      if(trim.trimEnd().length>=fence.length&&[...trim.trimEnd()].every(c=>c===fence[0]))fence=''
      continue
    }
    const lower=line.toLowerCase()
    if(opaque){
      if(lower.includes(opaque))opaque=''
      continue
    }
    // A closing tag and another opening tag can share a line. Keep a
    // conservative stack so fields in either block stay opaque.
    if(tags.length||line.includes('<')){
      skipped=true
      for(const tag of lower.matchAll(/<(\/?)([a-z][\w:-]*)\b[^>]*(?:>|$)/g)){
        if(tag[1]){
          if(tags.at(-1)===tag[2])tags.pop()
        }else if(!tag[0].endsWith('/>'))tags.push(tag[2]!)
      }
      if(line.includes('<!--')&&!line.includes('-->'))opaque='-->'
      continue
    }
    const block=/^(\x60{3,}|~{3,})/.exec(trim.replace(/^(?:>\s*)+/,''))
    if(block){skipped=true;fence=block[1]!;continue}
    if(/^(?:\/|\\| {4}|\t)/.test(line)||trim.startsWith('/')){skipped=true;continue}
    // OMP, HTML, macro blocks, fenced or inline code and Markdown links.
    if((line.match(/\x60+/g)?.length??0)%2)opaque=String.fromCharCode(96)
    if(line.lastIndexOf('[')>line.lastIndexOf(']'))opaque=']'
    if(line.includes('](')&&line.lastIndexOf('(')>line.lastIndexOf(')'))opaque=')'
    if(line.lastIndexOf('{{')>line.lastIndexOf('}}'))opaque='}}'
    if(opaque||/[<>{}\[\]\x60\\]|(?:https?:|www\.|@|:\/\/|\p{L}\.\p{L}{2})/iu.test(line)){skipped=true;continue}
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


export type GrammarInput=Check & {
  operation:'writing-grammar';profileId:string;billing:'free'|'paid'
  guard:{branch:string;head:string;epoch:number};session:string;configuration:string
}
export type GrammarReview={
  operation:'writing-grammar';key:string;expires:number;name:string;model:string;destination:string
  input:number;output:number;reasoning:number;reserved:number;timeoutMs:number;fragments:string[]
}
export type GrammarEdit=Word & {replacement:string}
export type GrammarOutcome={
  requests:1;reserved:number;usage:{input:number;output:number;total:number}|null
} & ({error:string}|{edits:GrammarEdit[]})

// Only complete consecutive Latin words separated by ordinary spaces can
// participate. Keep a mapping to the original string, never normalized text.
function protectedWord(names:Set<string>,word:string){
  const value=keyOf(word)
  return names.has(value)||value.split(/['-]/).some(piece=>names.has(piece))||
    (value.endsWith("'s")&&names.has(value.slice(0,-2)))
}

export function grammarRuns(input:Check){
  const runs:Word[]=[]
  const words=scan(input).words
  const names=new Set(input.dictionary.map(keyOf))
  for(const word of words){
    if(protectedWord(names,word.original))continue
    const last=runs.at(-1)
    if(last&&input.text.slice(last.end,word.start)===' '){
      last.end=word.end
      last.original=input.text.slice(last.start,last.end)
    }else runs.push({...word})
  }
  return runs
}

export function grammarEdits(input:Check,items:readonly {original:string;replacement:string}[]):GrammarEdit[]{
  const runs=grammarRuns(input)
  const protectedNames=new Set(input.dictionary.map(keyOf))
  if(items.length>16)throw Error('invalid')
  const edits=items.map(({original,replacement})=>{
    const start=input.text.indexOf(original),end=start+original.length
    if(!original||original===replacement||start<0||input.text.indexOf(original,start+1)!==-1||
      !runs.some(r=>start>=r.start&&end<=r.end&&(start===r.start||input.text[start-1]===' ')&&
        (end===r.end||input.text[end]===' ')))throw Error('invalid')
    for(const phrase of [original,replacement]){
      const words=phrase.split(' ')
      if(phrase.length>120||words.length>12||words.some(word=>!validWord(word)||protectedWord(protectedNames,word)))throw Error('invalid')
    }
    return {start,end,original,replacement}
  }).sort((a,b)=>a.start-b.start)
  let end=0,total=input.text.length
  for(const item of edits){
    if(item.start<end)throw Error('invalid')
    end=item.end
    total+=Math.max(0,item.replacement.length-item.original.length)
  }
  if(total>draftLimit)throw Error('length')
  return edits
}
