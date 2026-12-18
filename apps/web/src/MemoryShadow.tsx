import {useEffect,useRef,useState} from 'react'
import type {MemoryShadowReport} from '@tavern/contracts'
import {api} from './api.ts'
import type {Translator} from './workspace.tsx'

export function MemoryShadow({branch,t}:{branch:string;t:Translator}){
  const [query,setQuery]=useState(''),[strategy,setStrategy]=useState<'hybrid'|'deterministic'>('hybrid')
  const [report,setReport]=useState<MemoryShadowReport>(),[busy,setBusy]=useState(false),[error,setError]=useState(false)
  const pending=useRef<AbortController>(null)
  useEffect(()=>()=>pending.current?.abort(),[])
  async function inspect(rebuild=false){
    pending.current?.abort()
    const request=new AbortController()
    pending.current=request
    setBusy(true);setError(false);setReport(undefined)
    try{
      const result=await api<MemoryShadowReport>('inspect/memory-shadow',{branch,query,strategy,...(rebuild?{rebuild:true as const}:{})},request.signal)
      if(!request.signal.aborted)setReport(result)
    }catch{if(!request.signal.aborted)setError(true)}
    finally{if(!request.signal.aborted)setBusy(false)}
  }
  const labels={
    possession:t('Possession','Posse'),location:t('Location','Localização'),goal:t('Goal','Objetivo'),
    confirmed:t('Confirmed in narration','Confirmado na narrativa'),'last-known':t('Last known / unconfirmed tracker','Último registro / tracker não confirmado'),
    'possibly-stale':t('Possibly outdated','Possivelmente desatualizado'),contradictory:t('Conflicting evidence','Evidências contraditórias'),
    prose:t('Narration','Narrativa'),omp:'OMP',both:t('Narration + OMP','Narrativa + OMP')
  }
  const reasons={
    disabled:t('Shadow mode is disabled.','O modo sombra está desativado.'),
    'unsupported-scope':t('Requires a pinned single-character card.','Requer uma ficha de personagem individual vinculada.'),
    'no-match':t('No eligible match; state unknown for this query.','Nenhum resultado elegível; estado desconhecido para esta consulta.'),
    withheld:t('No confirmed answer; uncertain values are withheld.','Sem resposta confirmada; valores incertos foram omitidos.'),
    recovered:t('Eligible evidence found.','Evidências elegíveis encontradas.'),
    'stale-view':t('The branch changed. Retrieve evidence again.','A ramificação mudou. Recupere as evidências de novo.'),
    unavailable:t('Local memory index unavailable.','Índice local de memória indisponível.')
  }
  return <details className="budgetDetails">
    <summary>{t('Automatic Memory — Shadow Mode','Memória automática — modo sombra')}</summary>
    <p>{t('Local evidence only. Nothing here is included in a prompt or sent to a provider.',
      'Apenas evidências locais. Nada daqui é incluído no prompt nem enviado ao provedor.')}</p>
    <form className="compileOperation" onSubmit={event=>{event.preventDefault();void inspect()}}>
      <label>{t('Memory query (optional)','Consulta de memória (opcional)')} <input maxLength={240} value={query} onChange={e=>setQuery(e.currentTarget.value)}/></label>
      <label>{t('Strategy','Estratégia')} <select value={strategy} onChange={e=>setStrategy(e.currentTarget.value==='deterministic'?'deterministic':'hybrid')}>
        <option value="hybrid">{t('Lexical + structured','Lexical + estruturada')}</option>
        <option value="deterministic">{t('Deterministic only','Apenas determinística')}</option>
      </select></label>
      <button className="outline" type="submit" disabled={busy}>{t('Retrieve evidence','Recuperar evidências')}</button>
      <button className="outline" type="button" disabled={busy} onClick={()=>void inspect(true)}>{t('Rebuild local index','Reconstruir índice local')}</button>
    </form>
    {error&&<p role="alert">{reasons.unavailable}</p>}
    {report&&<div aria-live="polite">
      <p>{reasons[report.reason]} · {report.tokens} {t('estimated tokens','tokens estimados')} · {report.elapsedMs.toFixed(1)} ms · {t('Latest assistant turns: up to','Últimos turnos do assistente: até')} {report.window}</p>
      <ul>{report.evidence.map((row,index)=><li key={row.revision+'-'+index}>
        {labels[row.kind]} · <strong>{row.key}{row.value!==null?': '+row.value:''}</strong> · {labels[row.state]} · {labels[row.origin]} · {t('Revision','Revisão')} <code>{row.revision}</code> [{row.span.start}–{row.span.end}]
      </li>)}</ul>
    </div>}
  </details>
}
