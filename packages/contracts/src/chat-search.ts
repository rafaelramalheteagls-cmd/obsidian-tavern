import {z} from 'zod'

/** Text as search compares it: case, spacing and Latin accents do not count, meaningful marks of other scripts do. */
export const foldText=(value:string)=>foldSpaces(value).trim()
// Searching folds whole libraries: most text is plain Latin once its accents are gone, and skips the slower steps.
function foldSpaces(value:string){
  let text=value.normalize('NFD').toLowerCase().replace(/(?<=[a-z])[\u0300-\u036f]+/g,'')
  if(/[^\0-\x7f]/.test(text))text=text.replace(/(\p{Script=Latin})\p{M}+/gu,'$1').replace(/ß/g,'ss').replace(/ς/g,'σ')
  return /\s\s|[^\S ]/.test(text)?text.replace(/\s+/g,' '):text
}

/** The original text around the first of `words` (already folded), split so the UI can mark the match. */
export function textExcerpt(text:string,words:readonly string[],around=90){
  // Fold letter by letter, remembering where each folded unit came from.
  let folded=''
  const from:number[]=[]
  for(const match of text.matchAll(/\P{M}\p{M}*|\p{M}+/gu)){
    const part=foldSpaces(match[0])
    if(part===' '&&(folded.endsWith(' ')||!folded))continue
    for(let unit=0;unit<part.length;unit++)from.push(match.index)
    folded+=part
  }
  from.push(text.length)
  let at=-1,length=0
  for(const word of words){
    const found=folded.indexOf(word)
    if(found>=0&&(at<0||found<at)){at=found;length=word.length}
  }
  const start=at<0?0:from[at]!
  // The whole last letter: several folded units can share one origin.
  let last=at<0?0:at+length
  while(at>=0&&last<from.length-1&&from[last]===from[last-1])last++
  const end=at<0?0:from[last]!
  const low=Math.max(0,start-around),high=Math.min(text.length,end+around)
  // Do not cut a surrogate pair in half.
  const pair=(index:number)=>index>0&&index<text.length&&/[\uDC00-\uDFFF]/.test(text[index]!)&&/[\uD800-\uDBFF]/.test(text[index-1]!)
  const flat=(value:string)=>value.replace(/\s+/gu,' ')
  return {before:(low>0?'…':'')+flat(text.slice(pair(low)?low+1:low,start)),match:flat(text.slice(start,end)),
    after:flat(text.slice(end,pair(high)?high-1:high))+(high<text.length?'…':'')}
}

export const messageSearchLimit=50
export const messageQueryMinimum=2
export const messageSearch=z.strictObject({
  query:z.string().max(120),scope:z.enum(['active','archived','chat']),branch:z.string().regex(/^[a-zA-Z0-9-]{1,80}$/)
})
export type MessageScope=z.infer<typeof messageSearch>['scope']
export type MessageHit={
  session:string;branch:string;title:string;branchName:string
  /** Null for the opening greeting, which is not a stored message. */
  revision:string|null
  role:'user'|'assistant';speaker:string|null;at:number
  excerpt:{before:string;match:string;after:string}
}
/** `results` holds the newest `messageSearchLimit` of `total`. */
export type MessageHits={total:number;results:MessageHit[]}

export const chatExportFormats=['text','sillytavern'] as const
export type ChatExportFormat=typeof chatExportFormats[number]
