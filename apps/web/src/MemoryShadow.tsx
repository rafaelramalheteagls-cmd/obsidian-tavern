import {useEffect,useRef,useState} from 'react'
import {sameMemoryShadowContext,type MemoryCatalogReport,type MemoryShadowContext,type MemoryShadowReport,type View} from '@tavern/contracts'
import {api} from './api.ts'
import type {Translator} from './workspace.tsx'

type Validation={context:MemoryShadowContext|null;indexGeneration:number;catalogGeneration:number}
export function MemoryShadow({view,t,catalog}:{view:View;t:Translator;catalog:boolean}){
  const {branch}=view.guard
  const local:MemoryShadowContext|null=view.session?{session:view.session.id,...view.guard,configuration:view.session.configuration.id}:null
  const [query,setQuery]=useState(''),[strategy,setStrategy]=useState<'hybrid'|'deterministic'>('hybrid')
  const [report,setReport]=useState<MemoryShadowReport>(),[busy,setBusy]=useState(false),[error,setError]=useState(false)
  const [stale,setStale]=useState(false)
  const pending=useRef<AbortController>(null)
  const validationPath='inspect/memory-shadow-context/'+branch
  async function matchesLive(result:MemoryShadowReport){
    const current=await api<Validation>(validationPath)
    return result.indexGeneration===current.indexGeneration&&sameMemoryShadowContext(result.context,current.context)
  }
  useEffect(()=>{
    if(!report?.context)return
    let live=true,inProgress=false
    async function revalidate(){
      if(!live||!report||inProgress)return
      inProgress=true
      try{if(await matchesLive(report))return}
      catch{/* The report should not outlive validation. */}
      finally{inProgress=false}
      if(live){setReport(undefined);setStale(true)}
    }
    const interval=window.setInterval(()=>void revalidate(),1000)
    window.addEventListener('focus',revalidate)
    return ()=>{live=false;window.clearInterval(interval);window.removeEventListener('focus',revalidate)}
  },[report,validationPath])
  useEffect(()=>()=>pending.current?.abort(),[])
  async function inspect(rebuild=false){
    pending.current?.abort()
    const request=new AbortController()
    pending.current=request
    setBusy(true);setError(false);setStale(false);setReport(undefined)
    try{
      const result=await api<MemoryShadowReport>('inspect/memory-shadow',{branch,query,strategy,...(rebuild?{rebuild:true as const}:{})},request.signal)
      if(request.signal.aborted||pending.current!==request)return
      // HTTP may deliver a report computed before an operation in another tab.
      const aligned=result.reason!=='stale-view'&&(!result.context||
        sameMemoryShadowContext(local,result.context)&&await matchesLive(result))
      if(!request.signal.aborted&&pending.current===request){
        if(aligned)setReport(result)
        else setStale(true)
      }
    }catch{if(!request.signal.aborted)setError(true)}
    finally{if(!request.signal.aborted)setBusy(false)}
  }
  const labels={
    possession:t('Possession','Posse'),location:t('Location','Localização'),goal:t('Goal','Objetivo'),
    confirmed:t('Asserted in the latest narration','Afirmado na narrativa mais recente'),'last-known':t('Last known / not reconfirmed','Último registro / não reconfirmado'),
    'possibly-stale':t('Possibly outdated','Possivelmente desatualizado'),contradictory:t('Conflicting evidence','Evidências contraditórias'),
    prose:t('Narration','Narrativa'),omp:'OMP',both:t('Narration + OMP','Narrativa + OMP')
  }
  const reasons={
    disabled:t('Shadow mode is disabled.','O modo sombra está desativado.'),
    'unsupported-scope':t('Requires a pinned single-character card.','Requer uma ficha de personagem individual vinculada.'),
    'no-match':t('No eligible match; state unknown for this query.','Nenhum resultado elegível; estado desconhecido para esta consulta.'),
    withheld:t('No current confirmation. Historical observations are not current answers.','Sem confirmação atual. Observações antigas não são respostas atuais.'),
    recovered:t('Narrative evidence found.','Evidências narrativas encontradas.'),
    'stale-view':t('History or settings changed. Refresh the session and retrieve again.','O histórico ou a configuração mudou. Atualize a sessão e consulte novamente.'),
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
    {catalog&&local&&<CatalogDiagnostics local={local} validationPath={validationPath} t={t}/>}
    {stale&&<p role="status">{reasons['stale-view']}</p>}
    {error&&<p role="alert">{reasons.unavailable}</p>}
    {report&&<div aria-live="polite">
      <p>{reasons[report.reason]} · {report.tokens} {t('estimated tokens','tokens estimados')} · {report.elapsedMs.toFixed(1)} ms · {t('Latest assistant turns: up to','Últimos turnos do assistente: até')} {report.window}</p>
      {!!report.evidence.length&&<p>{t('Owner-only narrative evidence. Character knowledge is not verified. The latest assertion is not a guarantee of current state.',
        'Evidência narrativa para o usuário local. O conhecimento do personagem não foi verificado. A última afirmação não garante o estado atual.')}</p>}
      <ul>{report.evidence.map((row,index)=><li key={row.revision+'-'+index}>
        {labels[row.kind]} · <strong>{row.key}{row.value!==null?': '+row.value:''}</strong> · {labels[row.state]} · {labels[row.origin]} · {row.assertedInSource?t('Narrative assertion at source','Afirmação narrativa na origem'):t('Not asserted in narration at source','Sem afirmação narrativa na origem')} · {t('Revision','Revisão')} <code>{row.revision}</code> [{row.span.start}–{row.span.end}]
      </li>)}</ul>
    </div>}
  </details>
}


function CatalogDiagnostics({local,validationPath,t}:{local:MemoryShadowContext;validationPath:string;t:Translator}){
  const [report,setReport]=useState<MemoryCatalogReport>()
  const [busy,setBusy]=useState(false)
  const [status,setStatus]=useState<MemoryCatalogReport['status']>()
  const pending=useRef<AbortController>(null)
  useEffect(()=>()=>pending.current?.abort(),[])
  async function refresh(rebuild=false){
    pending.current?.abort()
    const request=new AbortController()
    pending.current=request
    setBusy(true);setStatus(undefined);setReport(undefined)
    try{
      const result=await api<MemoryCatalogReport|null>('inspect/memory-catalog',{branch:local.branch,...(rebuild?{rebuild:true}:{})},request.signal)
      if(pending.current!==request||request.signal.aborted)return
      if(!result){setStatus('unavailable');return}
      if(result.status!=='ready'){setStatus(result.status);return}
      const current=await api<Validation>(validationPath,undefined,request.signal)
      if(pending.current!==request||request.signal.aborted)return
      if(result.generation!==current.catalogGeneration||!sameMemoryShadowContext(result.context,current.context)||!sameMemoryShadowContext(result.context,local)){
        setStatus('stale');return
      }
      setReport(result)
    }catch{if(!request.signal.aborted)setStatus('unavailable')}
    finally{if(!request.signal.aborted)setBusy(false)}
  }
  const statuses={
    disabled:t('Catalog is off.','Catálogo desativado.'),
    unsupported:t('Catalog unavailable for this session.','Catálogo indisponível para esta sessão.'),
    stale:t('Catalog context changed. Check again.','O contexto do catálogo mudou. Consulte novamente.'),
    unavailable:t('Catalog could not be verified. Chat remains available.','Não foi possível verificar o catálogo. O chat continua disponível.'),
    ready:t('Catalog checked.','Catálogo verificado.')
  }
  const changes={
    none:'',verified:t('Existing catalog verified','Catálogo existente verificado'),built:t('Catalog built','Catálogo criado'),
    rebuilt:t('Catalog rebuilt','Catálogo reconstruído'),appended:t('Catalog updated','Catálogo atualizado')
  }
  const integrity={
    unchecked:t('Not checked','Não verificada'),incremental:t('Canonical additions checked','Acréscimos canônicos verificados'),
    canonical:t('Checked against canonical history','Validada com o histórico canônico'),
    repaired:t('Repaired from canonical history','Reparada a partir do histórico canônico')
  }
  return <details className="budgetDetails">
    <summary>{t('Persistent revision catalog','Catálogo persistente de revisões')}</summary>
    <p>{t('Local references only. The retrieval window is unchanged.','Apenas referências locais. A janela de recuperação não muda.')}</p>
    <button className="outline" type="button" disabled={busy} onClick={()=>void refresh()}>{t('Check catalog','Verificar catálogo')}</button>
    <button className="outline" type="button" disabled={busy} onClick={()=>void refresh(true)}>{t('Rebuild catalog','Reconstruir catálogo')}</button>
    <div aria-live="polite">{busy?t('Checking index…','Verificando o índice…'):status?statuses[status]:report&&<>
      <p>{changes[report.change]} · {report.count} {t('eligible revisions','revisões elegíveis')} · {(report.bytes/1024).toFixed(1)} KiB</p>
      <p>{t('Integrity','Integridade')}: {integrity[report.integrity]} · {t('Last update','Última atualização')}: {report.updated?new Date(report.updated).toLocaleString(t('en','pt-BR')):'—'}</p>
    </>}</div>
  </details>
}
