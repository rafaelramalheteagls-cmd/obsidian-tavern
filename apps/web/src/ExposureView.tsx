import {useEffect,useRef,useState} from 'react'
import type {ContextExposureReport,ExposureComponent,FactExposureView,Start,View} from '@tavern/contracts'
import {api} from './api.ts'
import {notedIn} from './noted.ts'
import type {Translator} from './workspace.tsx'

type Ready=Extract<ContextExposureReport,{status:'ready'}>
type Fact=Ready['knowledge']['facts'][number]
/** Which facts of the memory are in the next request, seen from one character, and through which part of it. */
export function ExposureView({view,mode,text,t}:{view:View;mode:Start['mode'];text:string;t:Translator}){
  const [report,setReport]=useState<Ready>(),[problem,setProblem]=useState<'stale'|'blocked'|'failed'>(),[busy,setBusy]=useState(false)
  const [speaker,setSpeaker]=useState(''),[person,setPerson]=useState<string>()
  const pending=useRef<AbortController>(null)
  useEffect(()=>()=>pending.current?.abort(),[])
  async function load(){
    pending.current?.abort()
    const request=new AbortController()
    pending.current=request
    setBusy(true);setProblem(undefined)
    try{
      const command:Start={key:crypto.randomUUID(),guard:view.guard,mode,text:mode==='normal'?text:'',configuration:view.session?.configuration.id,...(speaker&&mode==='normal'?{speaker}:{})}
      const result=await api<ContextExposureReport>('inspect/exposure',command,request.signal)
      if(request.signal.aborted)return
      if(result.status==='ready'){setReport(result);return}
      setReport(undefined);setProblem(result.status==='blocked'?'blocked':'stale')
    }catch{if(!request.signal.aborted){setReport(undefined);setProblem('failed')}}
    finally{if(!request.signal.aborted)setBusy(false)}
  }
  return <details className="budgetDetails worldView exposureView" onToggle={event=>{if(event.target===event.currentTarget&&event.currentTarget.open&&!report&&!busy)void load()}}>
    <summary>{t('What the AI is told, by character (experimental)','O que a IA recebe, por personagem (experimental)')}</summary>
    <p>{t('Shows which facts of the automatic memory are in this request and through which part. The same AI writes for everybody, so a fact being here does not mean that a character knows it. Looking changes no reply and sends nothing.',
      'Mostra quais fatos da memória automática estão neste pedido e por qual parte. A mesma IA escreve por todos, então um fato estar aqui não significa que um personagem saiba dele. Olhar não muda nenhuma resposta nem envia nada.')}</p>
    <form className="compileOperation" onSubmit={event=>{event.preventDefault();void load()}}>
      {!!view.group&&mode==='normal'&&<label>{t('Who replies','Quem responde')} <select value={speaker} onChange={e=>setSpeaker(e.currentTarget.value)}>
        <option value="">{t('Whoever is next','Quem for o próximo')}</option>
        {view.group.members.map(row=><option key={row.revision} value={row.revision}>{row.name}</option>)}</select></label>}
      <button className="outline" type="submit" disabled={busy}>{busy?t('Reading…','Lendo…'):t('Read again','Ler de novo')}</button>
    </form>
    {problem&&<p role="alert">{problem==='stale'?t('The chat changed. Close the Inspector and open it again.','A conversa mudou. Feche o Inspector e abra de novo.'):
      problem==='blocked'?t('This request cannot be sent as it is, so there is nothing to show.','Este pedido não pode ser enviado como está, então não há o que mostrar.'):
      t('This could not be read. Replies work as before.','Não foi possível ler isto. As respostas funcionam como antes.')}</p>}
    {report&&<Exposure report={report} view={view} person={person} choose={setPerson} t={t}/>}
  </details>
}

function Exposure({report,view,person,choose,t}:{report:Ready;view:View;person:string|undefined;choose:(name:string)=>void;t:Translator}){
  const {knowledge:{memory,facts,people},sent,conflicts,components,budget}=report
  const names=people.map(row=>row.name),chosen=person!==undefined&&names.includes(person)?person:report.speaker!==undefined&&names.includes(report.speaker)?report.speaker:names[0]
  const row=people.find(item=>item.name===chosen),inside=facts.filter(fact=>sent[fact.id]),knows=new Set(row?.knows.map(item=>item.fact))
  const before=new Map(row?.before.map(item=>[item.fact,item])),maybe=new Set(row?.maybe.map(item=>item.fact))
  const others=(fact:Fact)=>people.filter(item=>item.knows.some(known=>known.fact===fact.id)).map(item=>item.name).join(', ')
  const count=(value:number)=>value.toLocaleString(t('en-US','pt-BR'))
  const group=(label:string,rows:Fact[],note?:(fact:Fact)=>string)=>!!rows.length&&<details open={rows.length<=5}><summary>{label} ({rows.length})</summary>
    <ul>{rows.map(fact=><li key={fact.id}>{fact.text}{note&&note(fact)&&<><br/><em>{note(fact)}</em></>}<Ways ways={sent[fact.id]!} view={view} t={t}/></li>)}</ul></details>
  const unnamed=(fact:Fact)=>[before.has(fact.id)?t('Recorded as knowing an earlier version.','Consta que sabia uma versão anterior.'):maybe.has(fact.id)?t('Was in the scene.','Estava na cena.'):'',
    others(fact)&&t('Recorded as knowing it: ','Consta que sabe: ')+others(fact)].filter(Boolean).join(' ')
  const titles=new Map(facts.map(fact=>[fact.id,fact])),shown=components.filter(part=>!part.inside).sort((a,b)=>b.tokens-a.tokens),within=components.filter(part=>part.inside)
  const share=(tokens:number)=>budget.input?Math.round(tokens/budget.input*100):0
  const line=(part:ExposureComponent)=><tr key={part.kind}><th scope="row">{partName(part.kind,t)}{part.inside?' '+t('(inside the messages)','(dentro das mensagens)'):''}{!!part.names?.length&&<small><br/>{part.names.join(', ')}</small>}</th>
    <td>{count(part.tokens)}</td><td>{share(part.tokens)}%</td><td>{certainty(part.origin,t)}{!!part.places?.length&&<small><br/>{t('messages','mensagens')} {ranges(part.places)}</small>}</td></tr>
  return <div aria-live="polite">
    <section aria-label={t('Facts in this request','Fatos neste pedido')}><h4>{t('Facts in this request','Fatos neste pedido')}</h4>
      {!facts.length?<p>{memory?t('The automatic memory has no facts yet.','A memória automática ainda não tem fatos.'):
        t('This comes from the facts of the automatic memory, which is off in this chat.','Isto vem dos fatos da memória automática, que está desligada nesta conversa.')}</p>:<>
        <p role="status">{t(`${inside.length} of ${facts.length} facts are in this request.`,`${inside.length} de ${facts.length} fatos estão neste pedido.`)}</p>
        {!!names.length&&<label>{t('Character','Personagem')} <select value={chosen} onChange={e=>choose(e.currentTarget.value)}>{names.map(name=><option key={name} value={name}>{name}</option>)}</select></label>}
        {!!row?.similar.length&&<p>{t('May be the same as','Pode ser a mesma pessoa que')} {row.similar.join(', ')}</p>}
        {chosen!==undefined&&<>
          {group(t(`Not recorded that ${chosen} knows`,`Não consta que ${chosen} saiba`),inside.filter(fact=>fact.known==='names'&&!knows.has(fact.id)),unnamed)}
          {group(t(`Recorded that ${chosen} knows`,`Consta que ${chosen} sabe`),inside.filter(fact=>knows.has(fact.id)))}</>}
        {group(t('Who knows it: not stated','Quem sabe: não informado'),inside.filter(fact=>fact.known==='unstated'))}
        {group(t('Everybody, or not said in older records','Todos, ou não dito em registros antigos'),inside.filter(fact=>fact.known==='everybody'))}
        {inside.length<facts.length&&<details><summary>{t('Not found in this request','Não encontrados neste pedido')} ({facts.length-inside.length})</summary>
          <p>{t('A lorebook, a card or other text may still tell them.','Um lorebook, uma ficha ou outro texto ainda pode contá-los.')}</p>
          <ul>{facts.filter(fact=>!sent[fact.id]).map(fact=><li key={fact.id}>{fact.text}</li>)}</ul></details>}
      </>}
    </section>
    {!!conflicts.length&&<section aria-label={t('Summaries that may be out of date','Resumos que podem estar desatualizados')}><h4>{t('Summaries that may be out of date','Resumos que podem estar desatualizados')}</h4>
      <p>{t('These summaries were made from messages with an earlier version. Read them to see if they still tell it.','Estes resumos foram feitos de mensagens com uma versão anterior. Leia para ver se ainda contam assim.')}</p>
      <ul>{conflicts.map((item,index)=><li key={index}>{t('Summary','Resumo')} {item.summary}: {item.text}<br/><small>{item.reason==='ended'?t('You or the memory ended this fact.','Você ou a memória encerrou este fato.'):
        (item.reason==='owner'?t('You corrected it: ','Você corrigiu: '):t('Now: ','Agora: '))+(titles.get(item.fact)?.text??'')}
        {item.later&&' · '+t('the new version is in this request too','a versão nova também está neste pedido')}</small><Source {...item} view={view} t={t}/></li>)}</ul></section>}
    <section aria-label={t('What fills this request','O que ocupa este pedido')}><h4>{t('What fills this request','O que ocupa este pedido')}</h4>
      <p>{count(budget.input)} {t('of','de')} {count(budget.limit)} {t('tokens, an estimate.','tokens, uma estimativa.')}</p>
      <table><thead><tr><th scope="col">{t('Part','Parte')}</th><th scope="col">Tokens</th><th scope="col">%</th><th scope="col">{t('Where it comes from','De onde vem')}</th></tr></thead>
        <tbody>{shown.map(line)}
          {budget.overhead>0&&<tr><th scope="row">{t('Format of the request','Formato do pedido')}</th><td>{count(budget.overhead)}</td><td>{share(budget.overhead)}%</td><td>–</td></tr>}
          {within.map(line)}</tbody></table>
      <p>{t('Unknown: the app does not record what this text reveals, or to whom. The World and Knowledge views are never sent.',
        'Desconhecida: o app não registra o que este texto revela, nem a quem. As visões de Mundo e de Conhecimento nunca são enviadas.')}</p>
    </section>
  </div>
}

/** The parts of the request that have a fact, by the message they come from. */
function Ways({ways,view,t}:{ways:readonly FactExposureView[];view:View;t:Translator}){
  const name=(way:FactExposureView)=>way.by==='facts'?t('List of facts','Lista de fatos')+(way.noted?t(', with who knows it',', com quem sabe'):''):
    way.by==='message'?t('Message in full','Mensagem inteira'):way.by==='summary'?t('Summary','Resumo')+' '+way.at+t(' may tell it',' pode contar'):t('Part of an old message','Trecho de mensagem antiga')
  return <>{[...new Map(ways.map(way=>[way.place+' '+way.from,way])).values()].map(({place,from})=><div className="exposureWays" key={place+' '+from}>
    <small>{ways.filter(way=>way.place===place&&way.from===from).map((way,index)=><span key={index}>{name(way)} · {certainty(way.certainty,t)}{way.earlier!==undefined&&<> · {t('earlier version: ','versão anterior: ')}{way.earlier}</>}</span>)}</small>
    <Source place={place} {...(from===undefined?{}:{from})} view={view} t={t}/></div>)}</>
}
function Source({place,from,view,t}:{place:number;from?:number;view:View;t:Translator}){
  const message=view.history[place-1]
  // Nobody said which message it was, so there is none to show.
  if(from!==undefined)return <small>{notedIn({place,from},t)}</small>
  if(!message)return null
  return <details className="exposureSource"><summary>{t('Message','Mensagem')} {place}</summary><p dir="auto">{message.text}</p></details>
}
const certainty=(value:ExposureComponent['origin'],t:Translator)=>value==='exact'?t('exact','exata'):value==='probable'?t('probable','provável'):t('unknown','desconhecida')
function partName(kind:ExposureComponent['kind'],t:Translator){
  return {history:t('Messages','Mensagens'),trackers:'Trackers',opening:t('First message','Primeira mensagem'),summaries:t('Summaries and chapters','Resumos e capítulos'),facts:t('List of facts','Lista de fatos'),
    passages:t('Parts of old messages','Trechos de mensagens antigas'),world:t('State of the story','Estado da história'),'manual-memory':t('Manual memory','Memória manual'),lorebook:'Lorebooks',character:t('Character card','Ficha do personagem'),persona:'Persona',
    preset:'Preset',app:t('Instructions of the app','Instruções do app'),note:t("Author's note",'Nota do autor'),guidance:t('Guidance','Orientação'),other:t('Other','Outros')}[kind]
}
/** 1, 2, 3, 7 → "1–3, 7". */
function ranges(places:readonly number[]){
  const runs:[number,number][]=[]
  for(const place of places){const last=runs.at(-1);if(last&&place===last[1]+1)last[1]=place;else runs.push([place,place])}
  return runs.map(([from,to])=>from===to?from:`${from}–${to}`).join(', ')
}
