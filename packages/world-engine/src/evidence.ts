import {nameKey} from './names.ts'
import type {EndKind} from './observations.ts'

/**
 * What the text of a reply proves of a change. Names alone prove nothing: a sentence has to tell that it happened.
 * `told`: it does. `denied`: it speaks of the change, but as refused, wanted, tried, imagined or heard of. `silent`: neither.
 * Reads English and Portuguese by fixed words. It misses much, on purpose: what it misses waits.
 */
export type Evidence='told'|'denied'|'silent'
export type Claimed=
  |{kind:'owner';item:string;to:string}
  |{kind:'end';how:EndKind;name:string}
  |{kind:'value';name:string;value:string}

const list=(...rows:string[])=>new Set(rows.join(' ').split(' '))
const small=list('the a an of to in on at and or with from into for by his her its their my your our this that',
  'o a os as um uma de do da dos das em no na nos nas e ou com para por ao aos seu sua seus suas meu minha este esta esse essa')
const tokens=(text:string)=>nameKey(text).match(/[\p{L}\p{N}]+/gu)??[]
/** The words of a sentence, with its borders inside as "|": "takes the map, folds it" is not about a map fold. */
const clauses=(text:string)=>nameKey(text).match(/[\p{L}\p{N}]+(?:['’]t(?!\p{L}))?|[,:;()—–]/gu)?.map(word=>/[\p{L}\p{N}]/u.test(word)?word:'|')??[]
const content=(text:string)=>{const all=tokens(text),own=all.filter(word=>!small.has(word));return own.length?own:all}

const word=(...rows:string[])=>new RegExp('(?<![\\p{L}\\p{N}])(?:'+rows.join('|')+')(?![\\p{L}\\p{N}])','iu')
/** Said of what comes after it in the sentence. "Ana gives Rui the key without a word" still gives it. */
const refused=word("not|never|cannot|can't|\\p{L}+n['’]t|without|nobody|no one|nothing|neither|nor|no longer|instead of|refus\\p{L}*|declin\\p{L}*|den(?:y|ies|ied)|reject\\p{L}*|until|before",
  'não|nunca|jamais|sem|nem|ninguém|nada|nenhum|nenhuma|em vez de|ao invés de|recus\\p{L}*|neg(?:a|ou|am|aram)|rejeit\\p{L}*|até que|antes')
/** Not said by the narrator as having happened. `se` alone is mostly reflexive in Portuguese, so only its other places count. */
const unreal=word(
  // wanted or announced
  "want\\p{L}*|will|would|shall|\\p{L}+['’]ll|\\p{L}+['’]d|going to|about to|ready to|intend\\p{L}*|plan(?:s|ned|ning)?|mean[st]? to|promis\\p{L}*|offer\\p{L}*|hop(?:es|ed|ing)|wish\\p{L}*|decid\\p{L}*|agre\\p{L}*|ask\\p{L}*|demand\\p{L}*|order(?:s|ed)|tell[s]? \\p{L}+ to|told \\p{L}+ to|beg[sg]?\\p{L}*|reach(?:es|ed|ing)? (?:out |for )|hold(?:s|ing)? out|held out|extend\\p{L}*",
  'quer\\p{L}*|quis|vai \\p{L}+r|vão \\p{L}+r|ia \\p{L}+r|irá|pretend\\p{L}*|planej\\p{L}*|promet\\p{L}*|oferec\\p{L}*|esper(?:a|ava) \\p{L}+r|desej\\p{L}*|decid\\p{L}*|concord\\p{L}*|ped(?:e|iu|em|indo|ir)|exig\\p{L}*|mand(?:a|ou)|orden\\p{L}*|estend\\p{L}*|prestes a|pront[oa]s? (?:a|para)',
  'tomorrow|tonight|soon|later|someday|one day|next (?:day|time|week)|plans?|deal|amanhã|mais tarde|em breve|um dia|algum dia|combinad[oa]|plano',
  // tried
  'try|tries|tried|trying|attempt\\p{L}*|fail(?:s|ed|ing)? to|almost|nearly|struggl\\p{L}*|manag(?:e|es|ed) (?:not|only)|tent(?:a|ou|am|aram|ando|ava|ar|ativa)|quase|falh(?:a|ou) em|por pouco',
  // imagined
  'if|unless|whether|maybe|perhaps|might|may|could|should|can|suppos\\p{L}*|imagin\\p{L}*|dream\\p{L}*|pretend\\p{L}*|as though|seem\\p{L}*|appear(?:s|ed)? to|look(?:s|ed)? (?:like|as)|like',
  'talvez|caso|poderia\\p{L}*|pode(?:m|ria|riam)?|deveria\\p{L}*|deve|imagin\\p{L}*|sonh\\p{L}*|fing\\p{L}*|como se|se (?:ele|ela|eles|elas|você|eu|a|o|as|os|alguém|\\p{L}+(?:sse|ssem|r|rem))|parec\\p{L}*',
  // heard, thought, remembered
  'say|says|said|claim\\p{L}*|tell|tells|told|accord\\p{L}*|rumou?r\\p{L}*|hear\\p{L}*|believ\\p{L}*|think\\p{L}*|thought|remember\\p{L}*|recall\\p{L}*|once|ago|swear\\p{L}*|insist\\p{L}*|suspect\\p{L}*|lie[sd]?|lying|report(?:s|ed)|story|stories|legend|gossip|dreams?|whisper\\p{L}*',
  'diz\\p{L}*|disse\\p{L}*|cont(?:a|am|ou|aram)|afirm\\p{L}*|segundo|boatos?|ouv\\p{L}*|acredit\\p{L}*|ach(?:a|ou|ava|am)|pens(?:a|ou|ava)|lembr\\p{L}*|record\\p{L}*|certa vez|outrora|anos atrás|dias atrás|jur(?:a|ou)|insist\\p{L}*|suspeit\\p{L}*|ment(?:e|iu|ira)|lenda|histórias?|fofoca|sonho|cochich\\p{L}*|corre (?:na|no|pela|pelo)|dá para',
  // lent, not given
  'lend\\p{L}*|lent|loan\\p{L}*|borrow\\p{L}*|empresta\\p{L}*|emprestou|empréstimo'
)
/** Taken back later in the same reply. */
const undone=/(?<!\p{L})(?:(?:it|them|this)(?: \p{L}+){0,2} back|returns?|returned|de volta|devolv\p{L}*|retom\p{L}*)(?!\p{L})/iu

/** What may open a sentence that tells the next event. Anything else, such as "In the version of the postman", may mean that somebody imagines or reports it. */
const opener=/^(?:(?:then|finally|now|and|so|at last|at once|in the end|after that|suddenly|slowly|quietly|without a word|that (?:same )?(?:night|morning|evening|day)|então|finalmente|enfim|por fim|no fim|afinal|agora|em seguida|depois disso|de repente|devagar|sem uma palavra|naquel[ae] (?:mesm[ao] )?(?:noite|manhã|tarde|dia)) (?:\| )?)*/u
const pronouns=list('he she they we i ele ela eles elas nós eu you você')
/** After what is claimed, these make it depend on something else. */
const depends=/(?<!\p{L})(?:when|while|until|once|whenever|provided|except|quando|enquanto|até|assim que|exceto|menos)(?!\p{L})/iu
const particles=list('down out up off over to into')
/** Handed over only to hold or to look at. */
const brief=/(?<!\p{L})(?:to (?:hold|see|look|read|carry|examine|inspect|check|show|try|admire|study)|para (?:ver|segurar|olhar|ler|examinar|mostrar|conferir|carregar)|(?:on|down|back|away|up) again|coloca\p{L}* (?:\p{L}+ )?de novo|for (?:a|the) (?:moment|while|night|day)|por (?:um|uns) (?:momento|instantes?|dias?))(?!\p{L})/iu

/** The sentences the narrator tells: no speech, no questions. Speech that never closes takes its line with it. */
export function narrated(prose:string):string[]{
  const told=prose.replace(/“[^”]*(?:”|$)|«[^»]*(?:»|$)|„[^“”]*(?:[“”]|$)/gu,' … ')
  return told.split(/\n+/).flatMap(line=>{
    // A dash opens speech in Portuguese, and the next one closes it: "— Leve — diz Ana".
    const spoken=/^\s*[—–-]\s*\S/u.test(line)?line.replace(/^\s*[—–-]/u,'').split(/\s[—–]\s|[—–](?=\s)/u).filter((_,index)=>index%2===1).join(' … '):line
    return spoken.replace(/"[^"]*(?:"|$)/g,' … ').match(/[^.!?…;]+[.!?…;]*/gu)??[]
  }).map(row=>row.trim()).filter(row=>/\p{L}/u.test(row)&&!row.includes('?'))
}

const gives=list('gives gave hands handed passes passed sells sold trades traded gifts gifted presents presented entrusts entrusted delivers delivered',
  'dá deu dão deram entrega entregou entregam passa passou vende vendeu presenteia presenteou doa doou')
const gets=list('takes took receives received accepts accepted buys bought gets got wins won inherits inherited steals stole claims acquires acquired pockets pocketed',
  'pega pegou toma tomou recebe recebeu aceita aceitou compra comprou ganha ganhou herda herdou rouba roubou adquire adquiriu')
const keeps=list('keeps kept retains retained holds held guards guarda guardou mantém manteve segura segurou fica ficou')
const acts=(word:string)=>goneSelf.has(word)||deals(word)
const deals=(word:string)=>gives.has(word)||gets.has(word)||keeps.has(word)
const dies=list('dies died dead perishes perished morre morreu morreram morto morta mortos faleceu falece')
const kills=list('kills killed slays slew slain murders murdered executes executed mata matou assassina assassinou executa executou')
const goneSelf=list('breaks broke broken shatters shattered burns burned burnt sinks sank vanishes vanished crumbles crumbled dissolves dissolved melts melted destroyed ruined gone spent lost empty',
  'quebra quebrou quebrada quebrado estilhaça estilhaçou queima queimou queimada queimado afunda afundou desaparece desapareceu derrete derreteu destruída destruído perdida perdido gasta gasto acabou acaba vazia vazio')
const goneBy=list('breaks broke destroys destroyed smashes smashed burns burned loses lost drinks drank eats ate spends spent uses used consumes consumed drops dropped',
  'quebra quebrou destrói destruiu queima queimou perde perdeu bebe bebeu come comeu gasta gastou usa usou consome consumiu')
const done=list('completes completed complete finishes finished fulfills fulfilled fulfils fulfilled done found finds paid pays settled settles delivered delivers solved solves restored restores accomplished recovered rescued',
  'completa completou completada concluída concluído conclui concluiu termina terminou terminada cumprida cumpriu cumpre encontra encontrou encontrada encontrado paga pagou pago quitada quitou entregue entregou resolvida resolveu restaurada restaurou recuperada recuperou resgatada resgatou')
const failed=list('fails failed abandons abandoned lost ruined falha falhou fracassa fracassou fracassada abandona abandonou abandonada perdida perdido')
const numbers:Record<string,readonly string[]>={'0':['zero','none','nenhum'],'1':['one','um','uma'],'2':['two','dois','duas'],'3':['three','três'],'4':['four','quatro'],'5':['five','cinco'],'6':['six','seis'],
  '7':['seven','sete'],'8':['eight','oito'],'9':['nine','nove'],'10':['ten','dez'],'11':['eleven','onze'],'12':['twelve','doze']}

/** What may follow a thing that is really the thing: "the lantern to Rui", and not "the lantern chest". */
const after=list('during after across through around behind beside toward towards by since to from in into on onto at and or with over under for before after while as then is was are were has had he she they you him her it them again away up down out off back too',
  'a ao aos à às de do da dos das em no na nos nas e ou com para por pelo pela sobre sob enquanto que é foi era está ele ela você lhe também até durante depois entre desde antes sem há')
const complement=list('of de do da dos das')
/** May stand between somebody and what they do. */
const between=list('has have had is was are were been be being then now finally suddenly quietly slowly also just and he she they lies falls fell lay',
  'é foi era está estava ser sido então agora finalmente enfim logo já também e ele ela lhe o a os as caiu cai jaz')
const deadState=list('dead slain killed murdered executed morto morta mortos assassinado assassinada'),copula=list('is was are were lies lay falls fell been é foi está estava cai caiu jaz drops dropped')
const toward=list('to a ao à para')
const articles=list('the a an his her its their my your this that o os as um uma seu sua seus suas esse essa este esta')
const joins=list('while but then as when mas então enquanto quando que which who')

/** Reads one reply. `names`: everybody known, so that a name two people share a word of is not taken for either. `players`: whom the text calls "you". */
export function evidenceIn(prose:string,{players,names}:{players:ReadonlySet<string>;names:()=>readonly string[]}){
  let rows:{text:string;words:string[];real:boolean}[]|undefined
  /** Whether nothing up to this word turns the sentence around. */
  const plain=(words:readonly string[],end:number)=>{
    const before=words.slice(0,end+1)
    // "The papers have it that Dora stole it": somebody else tells it.
    return !refused.test(before.join(' '))&&!before.some(word=>word==='that'||word==='que')
  }
  const sentences=()=>rows??=narrated(prose).map(text=>({text,words:clauses(text),real:!unreal.test(text.replace(/(?<!\p{L})(?:without|sem)(?!\p{L})[^,.;:]*/giu,''))}))
  const owned=new Map<string,string[]>()
  let everybody:{key:string;parts:string[]}[]|undefined
  /** The words of a name that nobody else has. */
  const own=(name:string)=>{
    const key=nameKey(name),known=owned.get(key)
    if(known)return known
    everybody??=names().map(other=>({key:nameKey(other),parts:content(other)}))
    const sure=content(name).filter(word=>word.length>1&&!everybody!.some(other=>other.key!==key&&other.parts.includes(word)))
    owned.set(key,sure)
    return sure
  }
  const personAt=(words:readonly string[],name:string):number[]=>{
    const key=nameKey(name),parts=content(name)
    if(players.has(key)){
      const addressed=words.flatMap((word,index)=>['you','você','yourself','te','lhe'].includes(word)?[index]:[])
      if(addressed.length)return addressed
    }
    // "Rui's brother" and "o irmão de Rui" are not Rui.
    const himself=(index:number)=>words[index+1]!=='s'&&!complement.has(words[index-1]??'')
    // Only a word nobody else has names a person: "Maria" is neither Maria Lima nor Maria Souza.
    const sure=own(name)
    if(sure.length)return words.flatMap((word,index)=>sure.includes(word)&&himself(index)?[index]:[])
    return words.flatMap((_,index)=>parts.every((part,step)=>words[index+step]===part)&&himself(index+parts.length-1)?[index+parts.length-1]:[])
  }
  /** Its main word: the last in English, the first in Portuguese and before "of". The whole name counts in either. */
  const thingAt=(words:readonly string[],name:string,person:readonly string[]=[]):number[]=>{
    const all=tokens(name),cut=all.findIndex(word=>complement.has(word)),own=content((cut>0?all.slice(0,cut):all).join(' '))
    const whole=content(name),heads=new Set([own[0]!,own.at(-1)!])
    return words.flatMap((word,index)=>{
      if(!heads.has(word))return []
      const near=words.slice(Math.max(0,index-4),index+5),next=words[index+1],prior=words[index-1]
      // "The lantern case" is a case.
      if(next!==undefined&&next!=='|'&&!after.has(next)&&!whole.includes(next)&&!acts(next)&&!players.has(next)&&!names().some(name=>content(name).includes(next)))return []
      // One word of the name has to stand alone, without another word that says which.
      if(!whole.every(part=>near.includes(part))){
        if(prior!==undefined&&prior!=='|'&&(!small.has(prior)||complement.has(prior)))return []
        // "The key to the cellar" is another key, but "the key to Rui" goes to him.
        if(next!==undefined&&(complement.has(next)||next==='to'||next==='for'||next==='para')&&!words.slice(index+2,index+4).some(word=>person.includes(word)))return []
      }
      return [index]
    })
  }
  /** Whether a sentence is about somebody or something at all. Any word of the name is enough to doubt. */
  const mentions=(words:readonly string[],name:string)=>content(name).some(part=>words.includes(part))||players.has(nameKey(name))&&words.some(word=>word==='you'||word==='você')
  /**
   * Whether the sentence simply tells that somebody does this: it opens with whoever does it, and the verb follows, or a
   * later verb of the same person ("Rolf twists her wrist, takes the knife"). `by`: who it has to be.
   */
  const told=(words:readonly string[],verb:number,by?:string|readonly string[]):boolean=>{
    const line=words.join(' '),skip=opener.exec(line)![0].split(' ').filter(Boolean).length,rest=words.slice(skip,verb)
    if(!rest.length)return false
    let end=0
    if(typeof by==='string'){
      const person=personAt(words.slice(0,verb),by).find(index=>words.slice(skip,index).every(word=>content(by).includes(word)||articles.has(word)))
      if(person===undefined)return false
      end=person-skip+1
    }else{
      const known=new Set(names().flatMap(content))
      while(end<rest.length&&articles.has(rest[end]!))end++
      const start=end
      if(by){while(end<rest.length&&(by.includes(rest[end]!)||articles.has(rest[end]!)||complement.has(rest[end]!)))end++}
      else if(pronouns.has(rest[end]!)||start>0)end++
      else while(end<rest.length&&known.has(rest[end]!))end++
      if(end===start)return false
    }
    const left=rest.slice(end)
    if(left.every(word=>between.has(word)||/(?:ly|mente)$/.test(word)))return true
    const last=left.at(-1)!
    if(by&&typeof by!=='string'||last!=='|'&&last!=='and'&&last!=='e')return false
    const others=new Set(names().filter(name=>name!==by).flatMap(content))
    return !left.some((word,index)=>joins.has(word)||(word==='|'||word==='and'||word==='e')&&(others.has(left[index+1]??'')||pronouns.has(left[index+1]??'')||articles.has(left[index+1]??'')))
  }
  const holds=(words:readonly string[],from:number)=>!depends.test(words.slice(from).join(' '))
  /** Whether a verb is about this thing: nothing between them but its own words, whoever gets it, and one word more. */
  const reaches=(words:readonly string[],verb:number,thing:number,own:readonly string[],person:readonly string[]=[])=>{
    if(thing<=verb)return false
    const rest=words.slice(verb+1,thing).filter(word=>!own.includes(word)&&!person.includes(word)&&!toward.has(word)&&!articles.has(word))
    return rest.length<=1&&!rest.some(word=>word==='|'||small.has(word)||joins.has(word)||deals(word))
  }
  const judge=(about:(words:readonly string[])=>boolean,proves:(words:readonly string[])=>boolean,again?:(words:readonly string[])=>boolean):Evidence=>{
    let result:Evidence='silent'
    for(const {words,real,text} of sentences()){
      if(about(words)){
        if(real&&proves(words))result='told'
        else if(!real||!plain(words,words.length)){if(result==='silent')result='denied'}
        else if(again?.(words)&&result==='told')result='silent'
      }
      if(result==='told'&&again&&undone.test(text))result='silent'
    }
    return result
  }
  let heard:Set<string>|undefined
  return (claim:Claimed):Evidence=>{
    // Most replies do not name the thing at all, and then there is nothing to read.
    const subject=claim.kind==='owner'?claim.item:claim.name
    heard??=new Set(tokens(prose))
    if(!players.has(nameKey(subject))&&!content(subject).some(part=>heard!.has(part)||part.length>4&&[...heard!].some(word=>word.startsWith(part.slice(0,-1)))))return 'silent'
    if(claim.kind==='owner'){
      const {item,to}=claim
      return judge(words=>mentions(words,item),words=>{
        const things=thingAt(words,item,content(to)),own=content(item),person=content(to)
        return words.some((word,verb)=>{
          if(!gives.has(word)&&!gets.has(word)||!plain(words,verb)||!holds(words,verb))return false
          const thing=things.find(index=>reaches(words,verb,index,own,person))
          // What changes hands twice in a sentence ends somewhere else.
          if(thing===undefined||brief.test(words.slice(thing+1).join(' '))||words.slice(thing+1).some((word,at,all)=>(gives.has(word)||gets.has(word))&&!(word==='hands'&&(all[at-1]==='|'?false:!pronouns.has(all[at-1]??'')&&all[at-1]!=='and'))))return false
          if(gets.has(word)&&particles.has(words[thing+1]??''))return false
          if(gives.has(word)&&!told(words,verb))return false
          return gets.has(word)?told(words,verb,to):personAt(words,to).some(index=>index===verb+1&&!person.includes(words[verb]!)||index===verb+person.length||
            index>verb&&words.slice(verb+1,index).some((word,at,all)=>toward.has(word)&&all.slice(at+1).every(word=>person.includes(word)||articles.has(word))))
        })
      },words=>words.some(deals))
    }
    if(claim.kind==='value'){
      const {name,value}=claim,wanted=numbers[value]?[value,...numbers[value]]:undefined,parts=content(value)
      const named=(words:readonly string[])=>mentions(words,name)
      return judge(words=>named(words)&&(wanted?wanted.some(word=>words.includes(word)):parts.every(part=>words.includes(part))),words=>plain(words,words.length))
    }
    const {name,how}=claim
    if(how==='dead')return judge(words=>mentions(words,name)&&words.some(word=>dies.has(word)||kills.has(word)),words=>words.some((word,verb)=>plain(words,verb)&&holds(words,verb)&&(
      dies.has(word)&&!deadState.has(word)?told(words,copula.has(words[verb-1]??'')?verb-1:verb,name):
      deadState.has(word)&&copula.has(words[verb-1]??'')?told(words,copula.has(words[verb-1]??'')?verb-1:verb,name):
      // "Rui kills Ivo", and not "Ivo kills Rui".
      kills.has(word)&&told(words,verb)&&personAt(words,name).some(index=>index===verb+1||index===verb+2&&small.has(words[verb+1]!)))))
    if(how==='gone')return judge(words=>mentions(words,name),words=>{
      const things=thingAt(words,name),own=content(name)
      return words.some((word,verb)=>plain(words,verb)&&holds(words,verb)&&things.some(index=>goneSelf.has(word)&&index<verb&&told(words,verb,own)||
        goneBy.has(word)&&told(words,verb)&&reaches(words,verb,index,own)))
    })
    const verbs=how==='done'?done:failed,parts=content(name).filter(word=>!done.has(word))
    // A title is reworded in the text, so half of its words are enough, but never fewer than one.
    return judge(words=>parts.filter(part=>words.some(word=>word===part||part.length>4&&word.startsWith(part.slice(0,-1)))).length>=Math.max(1,Math.ceil(parts.length/2)),words=>words.some((word,verb)=>verbs.has(word)&&plain(words,verb)&&holds(words,verb)&&(told(words,verb)||told(words,verb,parts))))
  }
}
