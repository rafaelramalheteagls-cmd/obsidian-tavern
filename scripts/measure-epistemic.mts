// Who knows what, against the answer keys of test/fixtures/epistemic-corpus.ts. Only synthetic data, and no provider is asked.
// Usage: node --import tsx scripts/measure-epistemic.mts [--each]
import {added,guards,noScore,rates,scoreCase,together,type Guard,type Score} from '../test/epistemic.ts'
import {corpus} from '../test/fixtures/epistemic-corpus.ts'
import {runs} from '../test/fixtures/epistemic-answers.ts'

const each=process.argv.includes('--each')
const percent=(value:number)=>Math.round(value*100)+'%'
const shown=(row:Score)=>{const {precision,coverage,preserved,...rest}=rates(row);return {precision:percent(precision),coverage:percent(coverage),preserved:percent(preserved),...rest}}
const ideas:Record<string,Guard>={...guards,'the first two together':together(guards['drop unmentioned newcomers']!,guards['no secret for everybody']!)}
for(const kind of ['careful','slips'] as const){
  console.log('\n'+(kind==='careful'?'Careful answers: what the reader keeps of a right answer':'One slip per answer: how much of it gets through'))
  console.table(Object.fromEntries(Object.entries(ideas).map(([name,guard])=>[name,
    shown(corpus.flatMap(row=>Object.values(row[kind]).map(answers=>scoreCase(row,answers,guard))).reduce(added,noScore()))])))
}
for(const language of ['en','pt-BR'])for(const kind of ['careful','slips'] as const)
  console.log(language.padEnd(6),kind.padEnd(8),JSON.stringify(shown(corpus.filter(row=>row.language===language).flatMap(row=>Object.values(row[kind]).map(answers=>scoreCase(row,answers))).reduce(added,noScore()))))
for(const instructions of ['before','after'] as const){
  console.log('\nReal answers of one model to two invented stories, instructions '+instructions+' PR 182')
  console.table(Object.fromEntries(Object.entries(ideas).map(([name,guard])=>[name,shown(runs.filter(run=>run.instructions===instructions).map(run=>scoreCase(run,run.answers,guard)).reduce(added,noScore()))])))
}
if(each)for(const row of corpus)for(const kind of ['careful','slips'] as const)for(const [name,answers] of Object.entries(row[kind])){
  const clean=(value:Score)=>Object.entries(rates(value)).filter(([key,x])=>['precision','coverage','preserved'].includes(key)?x<1:x>0).map(([key,x])=>key+' '+(x<1?percent(x):x)).join(', ')||'ok'
  console.log((row.id+' '+kind+' '+name).padEnd(70),clean(scoreCase(row,answers)))
}
