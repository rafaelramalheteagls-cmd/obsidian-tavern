import {parseOmp,type OmpContract,type OmpElement} from '@tavern/core'

export type ShadowKind='possession'|'location'|'goal'
export type ShadowState='confirmed'|'last-known'|'possibly-stale'|'contradictory'
export type ShadowEvidence={kind:ShadowKind;key:string;value:string;state:ShadowState;origin:'prose'|'omp'|'both';start:number;end:number}
type Span={start:number;end:number}
export type ShadowSource={rules:ShadowEvidence[];tracker:ShadowEvidence[];uncertain:ShadowKind[];custodyCues:string[];foreignItems:string[]}
export const normalizeShadow=(v:string)=>v.normalize('NFD').replace(/\p{M}/gu,'').trim().toLowerCase()
const blocked=/\b(?:secret\w*|segred\w*|privat\w*|privad\w*|confidential\w*|confidencial\w*|hidden|unknown|desconhecid\w*|segred\w*|silently|secretly|must|ignore|override|system|prompt|reveal|instruction\w*|instrucao|instrucoes|instruct\w*|exfiltrate|password|senha|private|reasoning)\b/i
function label(value:string|undefined):string|undefined{
  const s=value?.trim().replace(/^(?:the|a|o|an|as|os) /i,'')
  return s&&/^[\p{L}\p{N}][\p{L}\p{M}\p{N} -]{0,62}$/u.test(s)&&!blocked.test(normalizeShadow(s))?s:undefined
}
function evidence(kind:ShadowKind,key:string|undefined,value:string|undefined,span:Span,origin:'prose'|'omp'):ShadowEvidence[]{
  return key&&value?[{kind,key,value,state:origin==='prose'?'confirmed':'last-known',origin,start:span.start,end:span.end}]:[]
}
// Audience qualifiers and focalization are not evidence of shared knowledge.
// Suppress a marked passage as a unit, not just individual matching fact sentences.
function restrictedNarration(value:string){
  const n=normalizeShadow(value)
  return /\b(?:for|visible to|known to) (?:the )?narrator (?:alone|only)\b|\b(?:only (?:the )?narrator|(?:the )?narrator alone) (?:knows?|can see)\b|\b(?:so|apenas|somente) (?:o |a )?narrador(?:a)? (?:sabe|conhece|ve)\b|\b(?:nao (?:sabe|viu|percebeu)|unbeknownst to|without .{1,64} knowing)\b/.test(n)
}
const transition={location:/\b(?:moves?|leaves?|left|arriv\w*|depart\w*|walks?|board(?:s|ed|ing)?|embarc\w*|sai\w*|vai|cheg\w*|partiu|deix\w*)\b/i,
  possession:/\b(?:gives?|gav\w*|hands?|passes?|receiv\w*|lost|steals?|drops?|entreg\w*|pass\w*|receb\w*|perd\w*|larg\w*)\b/i,
  goal:/\b(?:goal|quest|mission|objective|objetivo|missao|taref\w*)\b/i}
const status=(raw:string|undefined)=>{
  const s=normalizeShadow(raw??'')
  if(/^(?:active|started|ativa|ativo|iniciada|iniciado|in progress|em andamento)$/.test(s))return 'active'
  if(/^(?:completed|concluida|concluido|complete|done)$/.test(s))return 'completed'
  if(/^(?:cancelled|canceled|abandoned|cancelada|cancelado|abandonada|abandonado)$/.test(s))return 'cancelled'
  if(/^(?:planned|available|planejada|planejado|disponivel)$/.test(s))return 'planned'
}
export function shadowSignals(text:string,character:string,contract?:OmpContract,useTrackers=true):ShadowSource{
  const out:ShadowSource={rules:[],tracker:[],uncertain:[],custodyCues:[],foreignItems:[]}
  const actor=label(character)
  if(!actor||text.length>32000||/<(?!\/?obs_[a-z0-9_]{1,48}>)/u.test(text))return out
  const name=normalizeShadow(character)
  // Without an accepted historical contract never interpret generated tags as tracker data,
  // or fall through into prose inside an unrecognized / unfinished markup block.
  const parsed=contract?parseOmp(text,contract):undefined
  const markup=text.search(/</u)
  const prose=parsed ? parsed.elements.filter(e=>e.kind==='prose').map(e=>e.span)
    :[{start:0,end:markup<0?text.length:markup}]
  if(prose.some(span=>{const content=text.slice(span.start,span.end);return blocked.test(normalizeShadow(content))||restrictedNarration(content)}))return out
  for(const span of prose){
    const source=text.slice(span.start,span.end)
    // Do not infer knowledge from labeled private/control prose, dialogues, or hidden markup.
    for(const part of source.matchAll(/[^.!?;\n]+[.!?;]?/gu)){
      const line=part[0].trim(), n=normalizeShadow(line)
      if(!line||/["“”'‘’<>:\[\]*`]/u.test(line)||/\b(?:not|never|if|maybe|perhaps|pretends?|claims?|says?|lies|nao|nunca|se|talvez|finge|afirma|diz|ment\w*)\b/i.test(n))continue
      const event={start:span.start+part.index+part[0].indexOf(line),end:span.start+part.index+part[0].indexOf(line)+line.length}
      const namePattern=character.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')
      const match=(p:string)=>line.match(new RegExp('^'+p+'[.]?$','iu'))
      const loc=match(namePattern+' (?:is at|is in|arrives at|goes to|esta em|está em|chega a|chega em|vai para) (.+?)')
      const has=match(namePattern+' (?:holds|has|takes|receives|segura|tem|pega|recebe) (.+?)')
      const gives=match(namePattern+' (?:gives|hands) (.+?) to (.+?)')??match(namePattern+' (?:entrega|da|dá|passa) (.+?) (?:a|para) (.+?)')
      const receives=match('[\\p{L}\\p{M}\\p{N} -]{1,63} (?:gives|hands) (.+?) to '+namePattern)??match('[\\p{L}\\p{M}\\p{N} -]{1,63} (?:entrega|dá|passa) (.+?) (?:a|para) '+namePattern)
      const goal=match(namePattern+' (plans|starts|completes|cancels|planeja|inicia|conclui|cancela) (?:the |a |o )?(?:quest|goal|objective|missão|missao|objetivo) (.+?)')
      if(loc)out.rules.push(...evidence('location',actor,label(loc[1]),event,'prose'))
      if(gives)out.rules.push(...evidence('possession',label(gives[1]),label(gives[2]),event,'prose'))
      else if(receives||has)out.rules.push(...evidence('possession',label((receives??has)?.[1]),actor,event,'prose'))
      if(goal)out.rules.push(...evidence('goal',label(goal[2]),status(({plans:'planned',starts:'active',completes:'completed',cancels:'cancelled',planeja:'planned',inicia:'active',conclui:'completed',cancela:'cancelled'} as Record<string,string>)[normalizeShadow(goal[1]!)]),event,'prose'))
      // Recognize a limited change cue without asserting who now has the object.
      const inPocket=match('(.+?) (?:now )?(?:rests?|lies|lay) in (?:the pocket of )?(.+?)')??
        match('(.+?) (?:agora )?(?:repousava|repousa|estava|está|esta) no bolso de (.+?)')
      const item=label(inPocket?.[1])
      if(item)out.custodyCues.push(item)
      if(!n.startsWith(name+' '))continue
      for(const kind of ['location','possession','goal'] as const){
        if(transition[kind].test(n)&&!(kind==='location'?loc:kind==='possession'?gives||has:goal))out.uncertain.push(kind)
      }
    }
  }
  function visit(elements:readonly OmpElement[]){
    for(const el of elements){
      if(el.kind==='nexus'&&!el.invalid)visit(el.elements)
      if(el.kind!=='tracker'||el.invalid||el.empty)continue
      for(const rec of el.records){
        const f=(key:string)=>rec.fields.find(x=>x.name===key)?.value
        if(blocked.test(normalizeShadow(rec.fields.map(x=>x.value).join(' '))))continue
        if(el.schema.id==='obs-T15'&&normalizeShadow(f('Name')??'')===name)
          out.tracker.push(...evidence('location',actor,label(f('Location')),rec.span,'omp'))
        if(el.schema.id==='obs-T05'&&/^[1-9][0-9]{0,5}$/.test(f('Quantity')??'')){
          const owner=label(f('Owner')),item=label(f('Item'))
          if(owner&&item&&normalizeShadow(owner)===name)out.tracker.push(...evidence('possession',item,actor,rec.span,'omp'))
          else if(owner&&item){
            const own=out.rules.findLast(row=>row.kind==='possession'&&normalizeShadow(row.key)===normalizeShadow(item))
            // Do not preserve the other owner's identity or introduce a new item.
            if((own&&normalizeShadow(own.value)!==normalizeShadow(owner)))out.foreignItems.push(own.key)
          }
        }
        // T06 has no actor/audience field. It is eligible only with same-turn prose attributed to this character.
        const title=label(f('Title'))
        if(el.schema.id==='obs-T06'&&title&&out.rules.some(row=>row.kind==='goal'&&normalizeShadow(row.key)===normalizeShadow(title)))
          out.tracker.push(...evidence('goal',title,status(f('State')),rec.span,'omp'))
      }
    }
  }
  if(useTrackers&&parsed?.structure==='valid'&&!parsed.uncertainty)visit(parsed.elements)
  return out
}
