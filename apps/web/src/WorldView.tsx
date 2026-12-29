import {useEffect,useRef,useState} from 'react'
import type {ActiveWorldView,FactTimelineView,KnowledgeView,StatedWorldView,View,WorldChangeView,WorldRelationValue,WorldShadowReport,WorldSource} from '@tavern/contracts'
import {api} from './api.ts'
import type {Translator} from './workspace.tsx'

type Ready=Extract<WorldShadowReport,{status:'ready'}>
/** The world as the trackers of this chat tell it, at any message, with the message each value came from. */
export function WorldView({view,t}:{view:View;t:Translator}){
  const [report,setReport]=useState<Ready>(),[problem,setProblem]=useState<'stale'|'failed'>(),[busy,setBusy]=useState(false)
  const [at,setAt]=useState(''),[compare,setCompare]=useState(false),[otherBranch,setOtherBranch]=useState(view.guard.branch),[otherAt,setOtherAt]=useState('')
  const pending=useRef<AbortController>(null)
  useEffect(()=>()=>pending.current?.abort(),[])
  async function load(){
    pending.current?.abort()
    const request=new AbortController()
    pending.current=request
    setBusy(true);setProblem(undefined)
    const place=(value:string)=>value.trim()===''?{}:{at:Math.max(0,Math.floor(Number(value))||0)}
    try{
      const result=await api<WorldShadowReport>('inspect/world',{branch:view.guard.branch,...place(at),
        ...(compare?{against:{branch:otherBranch,...place(otherAt)}}:{})},request.signal)
      if(request.signal.aborted)return
      // The screen may be older than the chat.
      const current=result.status==='ready'&&result.guard.head===view.guard.head&&result.guard.epoch===view.guard.epoch
      setReport(current?result:undefined)
      if(!current)setProblem('stale')
    }catch{if(!request.signal.aborted){setReport(undefined);setProblem('failed')}}
    finally{if(!request.signal.aborted)setBusy(false)}
  }
  return <details className="budgetDetails worldView" onToggle={event=>{if(event.target===event.currentTarget&&event.currentTarget.open&&!report&&!busy)void load()}}>
    <summary>{t('Story world (experimental)','Mundo da história (experimental)')}</summary>
    <p>{t('What the trackers in the replies say, and who knows each fact of the automatic memory. Both can be wrong. Looking at it changes no reply and saves nothing.',
      'O que os trackers das respostas dizem, e quem sabe cada fato da memória automática. Os dois podem errar. Olhar aqui não muda nenhuma resposta nem salva nada.')}</p>
    <form className="compileOperation" onSubmit={event=>{event.preventDefault();void load()}}>
      <label>{t('After message (empty: the last)','Depois da mensagem (vazio: a última)')} <input type="number" inputMode="numeric" min={0} max={report?.length} value={at} onChange={e=>setAt(e.currentTarget.value)}/></label>
      <label className="fieldToggle"><input type="checkbox" checked={compare} onChange={e=>setCompare(e.currentTarget.checked)}/>{t('Compare with an earlier point or another branch','Comparar com um ponto anterior ou outra ramificação')}</label>
      {compare&&<>
        <label>{t('Branch','Ramificação')} <select value={otherBranch} onChange={e=>setOtherBranch(e.currentTarget.value)}>
          {(report?.branches??[{id:view.guard.branch,name:t('This branch','Esta ramificação')}]).map(row=><option key={row.id} value={row.id}>{row.name}</option>)}</select></label>
        <label>{t('After its message (empty: the last)','Depois da mensagem dela (vazio: a última)')} <input type="number" inputMode="numeric" min={0} value={otherAt} onChange={e=>setOtherAt(e.currentTarget.value)}/></label>
      </>}
      <button className="outline" type="submit" disabled={busy}>{busy?t('Reading…','Lendo…'):t('Show','Mostrar')}</button>
    </form>
    {problem&&<p role="alert">{problem==='stale'?t('The chat changed. Close the Inspector and open it again.','A conversa mudou. Feche o Inspector e abra de novo.'):
      t('The world could not be read.','Não foi possível ler o mundo.')}</p>}
    {report&&<World report={report} t={t}/>}
    {report&&<Active active={report.active} t={t}/>}
    {report&&<Stated stated={report.stated} t={t}/>}
    {report&&<Timeline timeline={report.timeline} t={t}/>}
    {report&&<Knowledge knowledge={report.knowledge} t={t}/>}
  </details>
}

const attributeNames=(t:Translator):Record<string,string>=>({role:t('role','papel'),rank:t('rank','posto'),level:t('level','nível'),condition:t('condition','condição'),hp:'HP',mp:'MP',stamina:t('stamina','vigor'),xp:'XP',
  quantity:t('quantity','quantidade'),category:t('category','categoria'),rarity:t('rarity','raridade'),notes:t('notes','notas'),state:t('state','estado'),objective:t('objective','objetivo'),
  progress:t('progress','progresso'),reward:t('reward','recompensa'),location:t('place','lugar'),activity:t('activity','atividade'),availability:t('availability','disponibilidade'),
  owner:t('owner','dono'),'party role':t('role in the party','papel no grupo'),affinity:t('affinity','afinidade'),trust:t('trust','confiança'),bond:t('bond','vínculo')})

/** What the world engine keeps by itself. Only for looking: nothing here waits for the owner. */
function Active({active:{counts,held,waiting,recent,quiet,unsaid},t}:{active:ActiveWorldView;t:Translator}){
  if(!held&&!waiting.length)return null
  const names=attributeNames(t),what=(row:{name:string;attribute:string})=><><strong>{row.name}</strong>, {names[row.attribute]??row.attribute}</>
  const message=(place:number)=><small> · {t('message','mensagem')} {place}</small>
  const reasons:Record<ActiveWorldView['waiting'][number]['why'],string>={'two-values':t('one reply said both','uma resposta disse os dois'),
    number:t('the change it wrote does not lead to its number','a mudança escrita não leva ao número'),'not-in-text':t('only the tracker says so, the text does not tell it','só o tracker diz isso, o texto não conta'),
    'not-done':t('the text speaks of it, but not as something that happened','o texto fala disso, mas não como algo que aconteceu'),
    'after-its-end':t('it was over already','já tinha terminado'),'shared-name':t('more than one card or persona has this name','mais de uma ficha ou persona tem este nome')}
  return <section className="timelineView" aria-label={t('Kept up to date by itself','Atualizado sozinho')}><h4>{t('Kept up to date by itself','Atualizado sozinho')}</h4>
    <p>{t('The app follows the replies you accept. What is clear counts at once. What is in doubt waits for a later reply, and you do not have to do anything. The AI gets part of it only in chats where you turned on the state of the story.',
      'O app acompanha as respostas que você aceita. O que está claro vale na hora. O que está em dúvida espera uma resposta posterior, e você não precisa fazer nada. A IA só recebe parte disto nas conversas em que você ligou o estado da história.')}</p>
    <ul>
      <li>{t('Values kept','Valores guardados')}: <strong>{held}</strong></li>
      <li>{t('Changes taken','Mudanças aceitas')}: <strong>{counts.applied}</strong></li>
      <li>{t('Doubts','Dúvidas')}: <strong>{counts.waited}</strong> · {t('confirmed later','confirmadas depois')}: {counts.settled} · {t('turned out to be slips','eram enganos')}: {counts.dropped} · {t('still waiting','ainda esperando')}: {waiting.length}</li>
      {quiet.map(row=><li key={row.messages}>{t(`Not repeated in the last ${row.messages} messages`,`Não repetidos nas últimas ${row.messages} mensagens`)}: <strong>{row.values}</strong></li>)}
    </ul>
    {!!waiting.length&&<details><summary>{t('Still in doubt','Ainda em dúvida')} ({waiting.length})</summary><ul>{waiting.map(row=><li key={row.name+row.attribute+row.place+row.maybe}>{what(row)}: {row.value??t('not known','não se sabe')} → {row.maybe}? {reasons[row.why]}{message(row.place)}</li>)}</ul></details>}
    {!!recent.length&&<details><summary>{t('Latest changes','Últimas mudanças')} ({recent.length})</summary><ul>{recent.map(row=><li key={row.name+row.attribute+row.place}>{what(row)}: {row.from} → {row.to}{message(row.place)}</li>)}</ul></details>}
    {!!unsaid.length&&<details><summary>{t('Kept, but not repeated lately','Guardados, mas não repetidos ultimamente')} ({unsaid.length})</summary><ul>{unsaid.map(row=><li key={row.name+row.attribute+row.value}>{what(row)}: {row.value}{message(row.place)}</li>)}</ul></details>}
  </section>
}

/** People, items and quests as the trackers last described them. */
function Stated({stated:{entities,damaged,limited},t}:{stated:StatedWorldView;t:Translator}){
  if(!entities.length&&!damaged)return null
  type Entity=StatedWorldView['entities'][number];type Value=Entity['values'][number]
  const message=(place:number)=>t('message','mensagem')+' '+place
  const attributes=attributeNames(t)
  const trackers:Record<string,string>={T04:'Status',T05:t('Inventory','Inventário'),T06:t('Quests','Missões'),T12:t('Party','Grupo'),T15:'NPCs'}
  const said=({text,or}:Value['now']['value'])=>[text,...or??[]].join(' / ')
  const source=(row:Value['now'],last=row.place)=>message(row.place)+(last>row.place?t(', again in ',', de novo na ')+last:'')+(row.edited?' · '+t('edited by you','editada por você'):'')
  const value=(row:Value)=><li key={row.by+row.attribute}>{attributes[row.attribute]??row.attribute}: <strong>{said(row.now.value)}</strong><small> · {trackers[row.by]??row.by} · {source(row.now,row.last)}</small>
    {!!row.now.value.or&&<><br/><em>{t('One reply said both. Neither counts more.','Uma resposta disse os dois. Nenhum vale mais.')}</em></>}
    {row.differs&&<><br/><em>{t('Another tracker of that message says something else, or says it in other words.','Outro tracker dessa mensagem diz outra coisa, ou diz com outras palavras.')}</em></>}
    {!!row.before.length&&<details><summary>{t(`Before (${row.changes})`,`Antes (${row.changes})`)}</summary><ul>{[...row.before].reverse().map((old,index)=><li key={index}>{said(old.value)}<small> · {source(old)}</small></li>)}</ul></details>}</li>
  const doubtful=(row:Entity)=>row.values.some(item=>item.now.value.or||item.differs)
  const group=(label:string,kind:Entity['kind'])=>{
    const rows=entities.filter(row=>row.kind===kind).sort((a,b)=>b.last-a.last)
    return !!rows.length&&<details><summary>{label} ({rows.length})</summary>{rows.map(row=><details key={row.id}>
      <summary><strong>{row.name}</strong>{row.kind==='item'&&' · '+t('owner: ','dono: ')+(row.owner??t('not stated','não informado'))}<small> · {t('last in ','por último na ')}{message(row.last)}{doubtful(row)?' · '+t('does not add up','não bate'):''}</small></summary>
      {row.shared&&<p>{t('More than one card or persona has this name. This may be about any of them.','Mais de uma ficha ou persona tem este nome. Isto pode ser sobre qualquer uma.')}</p>}
      {row.others&&<p>{t('Also listed with the owner ','Também listado com o dono ')}{row.others.map(owner=>owner||t('not stated','não informado')).join(', ')}{t('. It may be another one, or it changed hands.','. Pode ser outro igual, ou mudou de dono.')}</p>}
      {row.values.length?<ul>{row.values.map(value)}</ul>:<p>{t('Only the name was stated.','Só o nome foi informado.')}</p>}</details>)}</details>
  }
  return <section className="timelineView" aria-label={t('Stated by the trackers','Declarado pelos trackers')}><h4>{t('Stated by the trackers','Declarado pelos trackers')}</h4>
    <p>{t('What the trackers of people, items and quests last said. You have not confirmed any of it. What a reply leaves out stays here: that is no sign that it is gone. An owner may not be who carries the item.',
      'O que os trackers de pessoas, itens e missões disseram por último. Você não confirmou nada disto. O que uma resposta deixa de citar continua aqui: isso não indica que acabou. O dono pode não ser quem carrega o item.')}</p>
    {!!damaged&&<p>{t(`${damaged} damaged blocks were left out.`,damaged===1?'1 bloco danificado ficou de fora.':`${damaged} blocos danificados ficaram de fora.`)}</p>}
    {group(t('People','Pessoas'),'person')}{group(t('Items','Itens'),'item')}{group(t('Quests','Missões'),'quest')}
    {limited&&<p>{t('There are more than this list can hold. The rest is not shown.','Há mais do que cabe nesta lista. O restante não aparece.')}</p>}
  </section>
}

/** What the memory changed in its facts, and those it holds to be over. */
function Timeline({timeline,t}:{timeline:FactTimelineView;t:Translator}){
  if(!timeline.length)return null
  type Fact=FactTimelineView[number]
  const message=(place:number)=>t('message','mensagem')+' '+place
  const event=(fact:Fact,index:number)=>{
    const row=fact.events[index]!,by=row.owner?' · '+t('by you','por você'):''
    if(row.kind==='ended')return <><em>{t('Over','Terminou')}</em><small> · {row.from===row.place?message(row.place):t(`somewhere in messages ${row.from} to ${row.place}`,`entre as mensagens ${row.from} e ${row.place}`)}{by}</small></>
    if(row.kind==='known')return <><em>{t('Now known by','Agora também sabe')}</em>: {row.people==='everybody'?t('everybody','todos'):row.people.join(', ')}<small> · {message(row.place)}</small></>
    return <>{row.text}<small> · {message(row.place)}{by}</small></>
  }
  const group=(label:string,rows:Fact[])=>!!rows.length&&<details><summary>{label} ({rows.length})</summary>{rows.map(fact=><details key={fact.id}>
    <summary><strong>{fact.title}</strong>: {fact.text}</summary><ol>{fact.events.map((_,index)=><li key={index}>{event(fact,index)}</li>)}</ol></details>)}</details>
  return <section className="timelineView" aria-label={t('What changed','O que mudou')}><h4>{t('What changed','O que mudou')}</h4>
    <p>{t('The facts of the automatic memory that changed or are over, the latest first. The memory can be wrong, and it does not always say how something ended.',
      'Os fatos da memória automática que mudaram ou terminaram, do mais recente ao mais antigo. A memória pode errar e nem sempre diz como algo terminou.')}</p>
    {group(t('Over','Terminaram'),timeline.filter(row=>row.over))}
    {group(t('Changed','Mudaram'),timeline.filter(row=>!row.over))}
  </section>
}

/** Who is recorded as knowing each fact, by person. */
function Knowledge({knowledge:{memory,facts,people},t}:{knowledge:KnowledgeView;t:Translator}){
  const byId=new Map(facts.map(fact=>[fact.id,fact])),fact=(id:string)=>byId.get(id)!
  const message=(place:number)=>t('message','mensagem')+' '+place
  const now=(item:{fact:string;text?:string})=>item.text&&<><br/>{t('Now: ','Agora: ')}{fact(item.fact).text}</>
  const everybody=facts.filter(row=>row.known==='everybody'),unstated=facts.filter(row=>row.known==='unstated')
  const secrets=(count:number)=>count===1?t('1 fact','1 fato'):t(`${count} facts`,`${count} fatos`)
  const group=(label:string,rows:KnowledgeView['facts'])=>!!rows.length&&<details><summary>{label} ({rows.length})</summary><ul>{rows.map(row=><li key={row.id}>{row.text}<small> · {message(row.place)}</small></li>)}</ul></details>
  return <section className="knowledgeView" aria-label={t('Who knows what','Quem sabe o quê')}><h4>{t('Who knows what','Quem sabe o quê')}</h4>
    {!facts.length?<p>{memory?t('The automatic memory has no facts up to here.','A memória automática não tem fatos até aqui.'):
      t('This comes from the facts of the automatic memory, which is off in this chat.','Isto vem dos fatos da memória automática, que está desligada nesta conversa.')}</p>:<>
      <p>{t('A message number says where the memory first named the person, not when they learned it. If somebody is not listed, that is only not recorded.',
        'O número da mensagem diz onde a memória citou a pessoa pela primeira vez, não quando ela soube. Se alguém não aparece, isso só não está registrado.')}</p>
      {people.filter(row=>row.knows.length||row.before.length||row.maybe.length).sort((a,b)=>b.knows.length-a.knows.length).map(row=><details key={row.name}>
        <summary><strong>{row.name}</strong> ({secrets(row.knows.length)})</summary>
        {!!row.similar.length&&<p>{t('May be the same as','Pode ser a mesma pessoa que')} {row.similar.join(', ')}</p>}
        <ul>
          {row.knows.map(item=><li key={'k'+item.fact}>{fact(item.fact).text}<small> · {item.owner?t('written by you','escrito por você'):t('since','desde a')+' '+message(item.place)}{fact(item.fact).unsure?' · '+t('waits for you to confirm the fact','espera você confirmar o fato'):''}</small></li>)}
          {row.before.map(item=><li key={'b'+item.fact}><em>{t('Knew an earlier version','Sabia uma versão anterior')}</em>: {item.text??fact(item.fact).text}<small> · {message(item.place)}</small>{now(item)}</li>)}
          {row.maybe.map(item=><li key={'m'+item.fact}><em>{t('Was in the scene, but not recorded as knowing','Estava na cena, mas não consta que saiba')}</em>: {item.text??fact(item.fact).text}<small> · {message(item.place)}</small>{now(item)}</li>)}
        </ul></details>)}
      {group(t('Everybody, or not said in older records','Todos, ou não dito em registros antigos'),everybody)}
      {group(t('Who knows it: not stated','Quem sabe: não informado'),unstated)}
    </>}
  </section>
}

function World({report,t}:{report:Ready;t:Translator}){
  const {world,replies,changes,against}=report,{scene}=world
  const names=new Map(world.people.map(person=>[person.id,person.name])),name=(id:string)=>names.get(id)??id
  const from=(source:WorldSource<unknown>)=><small> · {t('message','mensagem')} {source.place}{source.edited?' · '+t('edited by you','editada por você'):''}</small>
  const score=({affinity,trust,bond}:WorldRelationValue)=>[affinity===undefined?'':t('affinity','afinidade')+' '+affinity,trust===undefined?'':t('trust','confiança')+' '+trust,bond??''].filter(Boolean).join(' · ')||t('not stated','não informado')
  const readable=replies.read+replies.partial,total=readable+replies.none+replies.unreadable
  const labels={date:t('Date','Data'),time:t('Time','Hora'),location:t('Place','Lugar')}
  const change=(row:WorldChangeView)=>row.kind==='relation'?`${row.from} → ${row.to}: ${row.before?score(row.before):t('none','nenhum')} → ${row.after?score(row.after):t('none','nenhum')}`:
    'person' in row?{arrived:t('Now listed in the scene: ','Agora na cena: '),left:t('No longer listed in the scene: ','Não está mais na cena: '),
      met:t('First mentioned since: ','Citado pela primeira vez: '),unmet:t('Not mentioned here: ','Não citado aqui: ')}[row.kind]+row.person:
    `${labels[row.kind]}: ${row.before??t('not stated','não informado')} → ${row.after??t('not stated','não informado')}`
  const conflicts=world.relations.flatMap(row=>row.conflicts.map(item=>({...item,pair:name(row.from)+' → '+name(row.to)})))
  return <div aria-live="polite">
    <p role="status">{t(`After message ${report.at} of ${report.length}. Trackers read in ${readable} of ${total} replies.`,`Depois da mensagem ${report.at} de ${report.length}. Trackers lidos em ${readable} de ${total} respostas.`)}
      {replies.partial+replies.unreadable>0&&' '+t(`${replies.partial+replies.unreadable} had damaged blocks, which were left out.`,`${replies.partial+replies.unreadable} ${replies.partial+replies.unreadable===1?'tinha':'tinham'} blocos danificados, que ficaram de fora.`)}
      {replies.omitted>0&&' '+t(`${replies.omitted} hidden or removed by you do not count.`,`${replies.omitted} ocultadas ou removidas por você não contam.`)}</p>
    {!readable&&<p>{t('No reply up to here has the World or Relationship trackers. They come from the preset of the chat.','Nenhuma resposta até aqui tem os trackers de Mundo ou Relacionamentos. Eles vêm do preset da conversa.')}</p>}
    {changes&&against&&<section><h4>{against.branch===report.guard.branch?t(`Changes since message ${against.at}`,`Mudanças desde a mensagem ${against.at}`):
        t(`Differences from the other branch after its message ${against.at}`,`Diferenças da outra ramificação depois da mensagem ${against.at}`)}</h4>
      {changes.length?<ul>{changes.map((row,index)=><li key={index}>{change(row)}</li>)}</ul>:<p>{t('Nothing changed.','Nada mudou.')}</p>}</section>}
    {(scene.location||scene.time||scene.date||scene.present)&&<section><h4>{t('Scene','Cena')}</h4><ul>
      {(['location','date','time'] as const).map(kind=>scene[kind]&&<li key={kind}>{labels[kind]}: <strong>{scene[kind].value}</strong>{from(scene[kind])}</li>)}
      {scene.present&&<li>{t('Listed as present','Listados como presentes')}: <strong>{scene.present.value.map(row=>name(row.person)+(row.note?` (${row.note})`:'')).join('; ')||t('nobody','ninguém')}</strong>{from(scene.present)}</li>}
    </ul></section>}
    {!!conflicts.length&&<section><h4>{t('Does not add up','Não bate')}</h4><ul>{conflicts.slice(-20).map((row,index)=><li key={index}><strong>{row.pair}</strong>: {row.kind==='values'?
      t('one reply gave two values','uma resposta deu dois valores'):t('the change it wrote does not lead to its number','a mudança escrita não leva ao número')} ({row.values.map(score).join(' / ')}) · {t('message','mensagem')} {row.place}</li>)}</ul></section>}
    {!!world.relations.length&&<section><h4>{t('Relationships','Relacionamentos')}</h4><ul>{world.relations.map(row=><li key={row.id}><strong>{name(row.from)} → {name(row.to)}</strong>: {score(row.now.value)}{from(row.now)}
      {row.history.length>1&&<details><summary>{t(`${row.history.length} values`,`${row.history.length} valores`)}</summary><ul>{row.history.slice(-50).map((item,index)=><li key={index}>{score(item.value)}{item.value.reason?' · '+item.value.reason:''}{from(item)}</li>)}</ul></details>}</li>)}</ul></section>}
    {!!world.people.length&&<section><h4>{t('People','Pessoas')}</h4><ul>{world.people.map(person=><li key={person.id}><strong>{person.names.join(' / ')}</strong>
      {person.known.map(kind=>' · '+(kind==='persona'?t('persona','persona'):t('character card','ficha de personagem')))}
      {person.shared&&' · '+t('more than one card or persona has this name','mais de uma ficha ou persona tem este nome')}
      {person.seen&&<> · {t('last scene:','última cena:')} {person.seen.value.location??t('a place not stated','lugar não informado')}{person.seen.value.note?` (${person.seen.value.note})`:''}{from(person.seen)}</>}
      {!person.first&&' · '+t('not in any tracker yet','ainda em nenhum tracker')}
      {!!person.similar.length&&<> · {t('may be the same as','pode ser a mesma pessoa que')} {person.similar.map(name).join(', ')}</>}</li>)}</ul></section>}
    {world.limited&&<p>{t('This chat names more people or pairs than this list can hold. The rest is not shown.','Esta conversa cita mais pessoas ou pares do que cabem nesta lista. O restante não aparece.')}</p>}
  </div>
}
