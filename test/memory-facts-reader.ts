import type {StoryFact} from '../packages/core/src/index.ts'
import {nameKey,type Observation,type ObservationSource} from '../packages/world-engine/src/index.ts'

// Reads who has a thing, and what is gone for good, out of the sentence of a fact. An experiment of
// docs/plans/P1_1_MEMORY_EVIDENCE.md: no part of the app uses it. It would rather read nothing than guess.

export const memorySource:ObservationSource={contract:1,id:'memory',version:1,authority:'witness'}
type Fact=Pick<StoryFact,'text'|'knows'|'unsure'>
type Change={modality:Observation['modality'];name:string;to?:string;ends?:'dead'|'gone'}

const L='[\\p{L}\\p{N}\'’-]'
/** One or more capitalised words, with a title before them. */
const title='(?:(?:[Cc]aptain|[Cc]apit[ãa]o?|[Pp]adre|[Ff]ather|[Ll]ady|[Oo]ld|[Vv]elh[oa]|[Dd]ona) )?'
const who=`(?:(?:a|o) )?(${title}\\p{Lu}\\p{Ll}+(?: \\p{Lu}\\p{Ll}+)?)`
const thing=`((?:${L}+ ){0,7}?${L}+)`
const until='(?=$|[,;.]| (?:to|for|from|at|in|on|before|after|until|when|as|so|and|because|which|that|with|under|inside|para|por|pel[oa]|d[eoa]|n[oa]|em|antes|depois|até|quando|como|e|que|com|sob|dentro|diante)(?= |$))'
const re=(text:string)=>new RegExp(text,'u')
/** `to` and `name` tell which group is the person who has it now and which the thing. */
const patterns:{find:RegExp;to?:number;name:number;ends?:'dead'|'gone'}[]=[
  // English
  {find:re(`(?:gave|handed|lent|returned|sold|passed) ${who} (?:back )?${thing}${until}`),to:1,name:2},
  {find:re(`(?:gave|handed|lent|returned|sold|passed) ${thing} (?:back |over )?to ${who}`),to:2,name:1},
  {find:re(`${who} (?:now |secretly |alone )*(?:has|stole|took|bought|won|received|inherited|borrowed|seized|kept) ${thing}${until}`),to:1,name:2},
  {find:re(`${who} (?:died|is dead|was killed)`),name:1,ends:'dead'},
  {find:re(`${thing} (?:broke|was broken|was destroyed|was burned|was used up|is destroyed|has been broken)`),name:1,ends:'gone'},
  // Portuguese
  {find:re(`(?:deu|entregou|emprestou|devolveu|vendeu) (?:a|ao|à|para) ${who} ${thing}${until}`),to:1,name:2},
  {find:re(`(?:deu|entregou|emprestou|devolveu|vendeu) ${thing} (?:a|ao|à|para) ${who}`),to:2,name:1},
  {find:re(`${who} (?:agora )?(?:está agora com|está com|tem|roubou|pegou|comprou|ganhou|recebeu|herdou|tomou) ${thing}${until}`),to:1,name:2},
  {find:re(`${who} (?:morreu|está mort[oa]|foi mort[oa])`),name:1,ends:'dead'},
  {find:re(`${thing} (?:quebrou|foi quebrad[oa]|foi destruíd[oa]|foi queimad[oa])`),name:1,ends:'gone'}
]
/** Anything here makes the sentence something other than what happened. */
const intends=/\b(?:will|would|wants?|wanted|plans?|planned|promised?|offer(?:s|ed)?|tried|going to|swore|if|once|bet|agreed|vai|quer|queria|planej\p{L}+|promet\p{L}+|oferec\p{L}+|tentou|jurou|se|assim que|apostou|combin\p{L}+)(?!\p{L})/iu
const believes=/\b(?:believes?|thinks?|suspects?|fears?|seems?|perhaps|maybe|dream\p{L}*|acredita\p{L}*|acha\p{L}*|suspeita\p{L}*|teme\p{L}*|parece|talvez|sonh\p{L}*)(?!\p{L})/iu
const claims=/\b(?:claims?|says?|said|told|lied|falsely|according|rumou?r\p{L}*|afirm\p{L}+|diz|disse|contou|mentiu|segundo|boato\p{L}*)(?!\p{L})/iu
/** Without "nobody": who was not told says nothing about what happened. */
const refuses=/\b(?:not|never|refused?|turned|didn't|não|nunca|recus\p{L}+|nem)(?!\p{L})/iu
const modalityOf=(clause:string):Change['modality']|undefined=>refuses.test(clause)?undefined:intends.test(clause)?'intention':believes.test(clause)?'belief':claims.test(clause)?'claim':'fact'

const own=/^(?:(?:the|a|an|his|her|their|its|old|o|a|os|as|um|uma|seu|sua) )+/iu
/** "Oskar's leather map" and "the leather map" are the leather map. */
const nameOf=(words:string)=>words.replace(/^.*['’]s? (?=\p{Ll})/u,'').replace(/^the /iu,'').replace(own,'').trim()

/** `trusting` takes every sentence for a fact, to see what the engine stops by itself. */
export function changesIn(text:string,trusting=false):Change[]{
  const found:Change[]=[]
  // A doubt anywhere before a clause covers it: "Marta believes that Edric took it, and that ...".
  for(const sentence of text.split(/(?<=[.!?])\s+|;\s*/u)){
    const clause=sentence.trim(),modality=trusting?'fact':modalityOf(clause)
    if(!modality)continue
    for(const {find,to,name,ends} of patterns){
      const match=find.exec(clause)
      if(!match)continue
      const item=ends==='dead'?match[name]!:nameOf(match[name]!)
      if(!item||found.some(row=>nameKey(row.name)===nameKey(item)))continue
      found.push({modality,name:item,...(to?{to:match[to]!}:{}),...(ends?{ends}:{})})
      break
    }
  }
  return found
}
/** `known`: the names the state already has, so that "key" and "silver key" become one thing only where nothing else fits. */
export function memoryObservations(fact:Fact,known:readonly string[]=[],trusting=false):Observation[]{
  if(fact.unsure)return []
  const words=(name:string)=>new Set(nameKey(name).match(/[\p{L}\p{N}]{3,}/gu)??[])
  const same=(name:string)=>{
    const mine=words(name),fits=known.filter(other=>{const theirs=words(other);return theirs.size>0&&([...theirs].every(word=>mine.has(word))||mine.size>0&&[...mine].every(word=>theirs.has(word)))})
    return fits.length===1?fits[0]!:name
  }
  return changesIn(fact.text,trusting).map(({modality,name,to,ends})=>({source:memorySource,modality,span:{start:0,end:0},
    subject:ends==='dead'?{kind:'person',name:same(name)}:{kind:'item',name:same(name),...(to?{owner:to}:{})},attribute:ends==='dead'?'condition':ends?'quantity':'owner',
    value:ends==='dead'?'dead':ends?'0':to!,time:'lasting',...(ends?{ends}:{}),...(fact.knows==='*'?{}:{audience:'doubtful' as const})}))
}
