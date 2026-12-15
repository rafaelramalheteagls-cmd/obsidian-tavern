import nspell from 'nspell'
import {scan,lookup,maxIssues,validWord,type Check,type Result} from './spelling.ts'

// VERO 3.2 expands too many forms eagerly. Retain every base entry and
// special flag. Use an inverse superset of the pinned affix rules to select
// roots. Only nspell decides whether a rule actually applies.
function portuguese(aff:string,dic:string,words:Set<string>){
  const suffix=new Map<string,Set<string>>(),prefix=new Map<string,Set<string>>()
  for(const line of aff.split('\n')){
    if(!/^[SP]FX /.test(line))continue
    const [,,strip,add,test]=line.trim().split(/\s+/)
    if(!test||!add||!strip)continue
    const key=add==='0'?'':add
    const table=line[0]==='S'?suffix:prefix
    if(!table.has(key))table.set(key,new Set())
    table.get(key)!.add(strip==='0'?'':strip)
  }
  const roots=new Set<string>()
  function endings(word:string){
    for(let i=0;i<=word.length;i++){
      const remove=suffix.get(word.slice(i))
      if(remove)for(const value of remove){
        const stem=word.slice(0,i)
        roots.add(stem+value)
        // A dropped vowel at the stem boundary otherwise hides the very
        // inflection being sought. Expand candidates, never emit our own edits.
        if(value&&i>=3&&word.length-i>=2){
          for(const vowel of 'aeiou')roots.add(stem+vowel+value)
        }
      }
    }
  }
  for(const word of words){
    endings(word)
    for(let i=1;i<word.length;i++){
      const remove=prefix.get(word.slice(0,i))
      if(remove)for(const value of remove){
        const stem=value+word.slice(i)
        roots.add(stem)
        endings(stem)
      }
    }
    if(roots.size>50000)throw Error('capacity')
  }
  let count=0
  return dic.replace(/^([^/\n]+)\/(.*)$/gm,(line,word:string,flags:string)=>{
    if(roots.has(word)){
      if(++count>512)throw Error('capacity')
      return line
    }
    const special=flags.replace(/[^Ýý~]/g,'')
    return special?word+'/'+special:word
  })
}

export function checkSpelling(input:Check,aff:string,dic:string):Result{
  const {words,skipped}=scan(input)
  const roots=new Set<string>()
  for(const word of words){
    const value=lookup(word.original)
    roots.add(value)
    roots.add(value.toLowerCase())
  }
  const engine=nspell(aff,input.locale==='pt-BR'?portuguese(aff,dic,roots):dic)
  const result:Result={issues:[],skipped,limited:false}
  const memo=new Map<string,string[]>()
  for(const word of words){
    const value=lookup(word.original)
    if(engine.correct(value))continue
    // Do not replace parts of a compound or collapse its punctuation.
    if(/[-']/.test(value)){result.skipped=true;continue}
    if(result.issues.length===maxIssues){result.limited=true;break}
    let alternatives=memo.get(value)
    if(!alternatives){
      if(value.length>16||memo.size>=10){result.limited=true;alternatives=[]}
      else{
        alternatives=engine.suggest(value).filter(validWord).slice(0,5)
        memo.set(value,alternatives)
      }
    }
    result.issues.push({...word,alternatives,source:'nspell',category:'spelling'})
  }
  return result
}
