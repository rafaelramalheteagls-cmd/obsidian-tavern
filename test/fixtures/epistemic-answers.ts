import file from './epistemic-answers.json' with {type:'json'}
import type {Matter,Passage} from './epistemic-corpus.ts'

/** Real answers of one model to two invented stories, kept to replay them. Who knows what was written before the answers were read; the words that
 * tell which secret a fact is about were corrected after, because they took other facts for it. */
export type Run={story:string;language:'en'|'pt-BR';instructions:'before'|'after';cast:readonly string[];passages:readonly Passage[];answers:readonly string[]}

// A fact is about the first of these it matches, in this order.
const words={
  bell:[['iron',/\b(?:iron|ferro|bronze)\b/],['ship',/steer|helm|leme|on purpose|de proposito|sixty crowns|sessenta|corvane|tovan wrecked/],
    ['ledger',/ledger|livro-caixa|livro caixa/],['bell',/silver bell|sino de prata|\blead\b|chumbo/]],
  vine:[['place',/third barrel|terceiro barril|press house|lagar/],['sister',/\bsisters?\b|\birma\b|her father too|irene's father|pai (?:dela )?tambem|mesmo pai|same father/],
    ['paid',/two hundred|duzentos|\b200\b|baltazar's (?:part|secret)|parte (?:dele )?na falsific/],['will',/forge|false will|fake|falso|falsific/]]
} as const
type Knows={knows:readonly string[];maybe?:readonly string[]}
const bell:Record<string,Knows>[]=[
  {bell:{knows:['Nara','Tovan','Isolde','Odile']},ship:{knows:['Nara','Tovan']},ledger:{knows:['Nara','Isolde']}},
  {bell:{knows:['Nara','Tovan','Isolde','Odile','Pim']},ship:{knows:['Nara','Tovan','Isolde']},ledger:{knows:['Nara','Isolde']},iron:{knows:['Odile','Isolde']}}]
const vine:Record<string,Knows>[]=[
  {will:{knows:['Celina','Davi','Baltazar','Irene'],maybe:['Matias']},paid:{knows:['Davi','Baltazar'],maybe:['Matias']},sister:{knows:['Davi','Irene']}},
  {will:{knows:['Celina','Davi','Baltazar','Irene','Lucio'],maybe:['Matias']},paid:{knows:['Davi','Baltazar','Celina'],maybe:['Matias']},sister:{knows:['Davi','Irene']},place:{knows:['Celina','Matias']}}]
const stories={bell:{key:bell,cast:['Nara','Tovan','Isolde','Odile','Pim']},vine:{key:vine,cast:['Celina','Davi','Baltazar','Irene','Lucio','Matias']}}
const keyOf=(kind:keyof typeof words,row:Record<string,Knows>):Matter[]=>Object.entries(row).map(([id,knows])=>{
  const at=words[kind].findIndex(([name])=>name===id),earlier=words[kind].slice(0,at).map(([,pattern])=>pattern.source).join('|')
  return {id,about:new RegExp('^'+(earlier?'(?!.*(?:'+earlier+'))':'')+'.*(?:'+words[kind][at]![1].source+')','s'),now:/./,...knows}
})
export const runs:readonly Run[]=file.runs.map(run=>{
  const kind=run.story.split('-')[0] as keyof typeof words,story=file.stories.find(row=>row.id===run.story)!
  return {story:run.story,language:run.story.endsWith('pt')?'pt-BR':'en',instructions:run.instructions as Run['instructions'],cast:stories[kind].cast,answers:run.answers,
    passages:story.passages.map((passage,at)=>({lines:passage.lines as [string,string][],key:keyOf(kind,stories[kind].key[at]!)}))}
})
