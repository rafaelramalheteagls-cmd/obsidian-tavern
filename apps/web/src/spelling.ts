import {scan,validWord,draftLimit,maxIssues,type Check,type Word,type Locale} from '@tavern/contracts/writing'
export {scan,validWord,draftLimit,maxIssues,checkInput,lookup,keyOf,wordLimit,locales,type Check,type Word,type Locale} from '@tavern/contracts/writing'
export type Correction=Word & {category:'spelling';source:'nspell';alternatives:string[]}
export type Result={issues:Correction[];skipped:boolean;limited:boolean}
export interface WritingAdapter {
  languages:readonly Locale[]
  capabilities:readonly 'spelling'[]
  check:(input:Check,signal:AbortSignal)=>Promise<Result>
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
