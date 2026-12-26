import {parseNarrative,type InlineText} from './narrative-markdown.ts'

/** Languages of the app; a voice is chosen for each one. */
export const spokenLanguages=['pt','en'] as const
export type SpokenLanguage=(typeof spokenLanguages)[number]

// Short words that are common in one language and rare in the other.
const words:Record<SpokenLanguage,ReadonlySet<string>>={
  pt:new Set('que não uma você para com ela ele os um na no do da em por mais mas seu sua está isso sem ao se foi é'.split(' ')),
  en:new Set('the and you of to is it she he his her that with was for not on at are this from my your i'.split(' '))
}
/** The language most of the short words belong to, or the fallback when the text does not tell. */
export function languageOf(text:string,fallback:SpokenLanguage):SpokenLanguage{
  const count={pt:0,en:0}
  for(const [word] of text.slice(0,4000).toLowerCase().matchAll(/\p{L}+/gu))for(const key of spokenLanguages)if(words[key].has(word))count[key]++
  return count.pt===count.en?fallback:count.pt>count.en?'pt':'en'
}

const plain=(text:string)=>text.replace(/<[^<>]*>/g,' ').replace(/[*_~`#|\\]+/g,'').replace(/\p{Extended_Pictographic}\uFE0F?/gu,'').replace(/\s+/g,' ').trim()
const line=(parts:readonly InlineText[])=>plain(parts.map(part=>part.text).join(''))
/** What a reader would say of these parts of a message: its story, without marks, code, panels or hidden blocks. */
export function spokenText(parts:readonly string[]):string[]{
  const said:string[]=[]
  for(const part of parts){
    // Blocks no parser took, closed or cut short, and what a reply hides from the page.
    const text=part.replace(/<(obs_\w+|think|thinking|script|style)\b[^>]*>[\s\S]*?(?:<\/\1\s*>|$)/gi,'\n').replace(/<!--[\s\S]*?(?:-->|$)/g,'\n')
    for(const node of parseNarrative(text,false)){
      if(node.kind==='paragraph'||node.kind==='quote')said.push(node.lines.map(line).filter(Boolean).join(' '))
      else if(node.kind==='heading')said.push(line(node.line))
      else if(node.kind==='list')said.push(...node.items.map(item=>line(item.line)))
      else if(node.kind==='literal')said.push(...node.text.split(/\n\s*\n/).map(plain))
    }
  }
  return said.filter(text=>/[\p{L}\p{N}]/u.test(text)).flatMap(text=>pieces(text))
}
const longest=300
/** Whole sentences in pieces a voice takes well. Only a sentence longer than a piece is cut, between words. */
function pieces(text:string){
  const result:string[]=[]
  let piece=''
  const add=(next:string)=>{
    if(piece&&piece.length+next.length>longest){result.push(piece.trim());piece=''}
    piece+=next
  }
  for(const sentence of text.match(/[^.!?…]+(?:[.!?…]+["'”’»)]*\s*|$)|[.!?…]+\s*/g)??[text]){
    if(sentence.length<=longest)add(sentence)
    else for(const word of sentence.match(/\S+\s*/g)??[])for(let at=0;at<word.length;at+=longest)add(word.slice(at,at+longest))
  }
  if(piece.trim())result.push(piece.trim())
  return result
}
