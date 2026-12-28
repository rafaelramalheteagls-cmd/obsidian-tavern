import {fold} from './passages.ts'

const values=new Map<string,number>()
const list=(words:string,from:number,step:number)=>words.split(' ').forEach((name,index)=>{for(const word of name.split('/'))values.set(word,from+index*step)})
list('one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen',1,1)
list('twenty thirty forty fifty sixty seventy eighty ninety',20,10)
list('um/uma dois/duas tres quatro cinco seis sete oito nove dez onze doze treze quatorze/catorze quinze dezesseis/dezasseis dezessete/dezassete dezoito dezenove/dezanove',1,1)
list('vinte trinta quarenta cinquenta sessenta setenta oitenta noventa',20,10)
list('cem/cento duzentos/duzentas trezentos/trezentas quatrocentos/quatrocentas quinhentos/quinhentas seiscentos/seiscentas setecentos/setecentas oitocentos/oitocentas novecentos/novecentas',100,100)

/** Whether a word is a number, in digits or in words. */
export const isNumber=(word:string)=>/\p{N}/u.test(word)||values.has(fold(word))||/^(?:hundred|thousand|mil)$/.test(fold(word))

/** "12,000" and "12.000" are the number 12000. */
export const joined=(text:string)=>text.replace(/(?<=\p{N})[.,](?=\p{N}{3}(?!\p{N}))/gu,'')

/** The numbers from ten up that a text writes as words, in English or Portuguese: "thirty-four" gives "34" and "seven-fifty" gives "750". */
export function writtenNumbers(text:string):string[]{
  const found:string[]=[]
  let total=0,part=0
  const end=()=>{
    if(total+part>9)found.push(String(total+part))
    total=part=0
  }
  // Only spaces and hyphens join the words of one number.
  for(const [token] of fold(text).matchAll(/[\p{L}\p{N}]+|[^\p{L}\p{N}\s-]/gu)){
    const value=values.get(token)
    if(value!==undefined){
      const fits=!part||value<10?!part||part%100===0||part%10===0&&part%100>=20:value<100&&(part%100===0||part<10)
      if(!fits)end()
      part=part&&part<10?part*100+value:part+value
    }else if(token==='hundred'&&part<100)part=(part||1)*100
    else if(token==='thousand'||token==='mil'){
      if(total)end()
      total=(part||1)*1000;part=0
    }else if(token!=='and'&&token!=='e'||!total&&!part)end()
  }
  end()
  return found
}
