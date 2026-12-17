import {useLayoutEffect,useRef,useState} from 'react'
import type {EngineEditor,RegexInspection,RegexSimulationResult} from '@tavern/contracts'
import type {Translator} from './workspace.tsx'
import {api} from './api.ts'

type Rules=RegexInspection['rules']
type Reason=RegexSimulationResult['trace'][number]['reason']|'stale'
const labels:Record<Reason,[string,string]>={
  applied:['Applied','Aplicada'],'no-match':['No match','Sem correspondência'],
  disabled:['Disabled','Desativada'],'unknown-intent':['Enable intent missing','Ativação não especificada'],
  'unsupported-scope':['Unsupported scope','Escopo incompatível'],'prompt-only':['Prompt only','Somente prompt'],
  'dual-scope':['Dual scope excluded','Escopo duplo excluído'],
  'unsupported-placement':['Unsupported placement','Posicionamento incompatível'],
  'other-placement':['Other placement','Outro posicionamento'],
  'unsupported-flags':['Unsupported flags','Opções incompatíveis'],
  'unsupported-syntax':['Unsupported syntax','Sintaxe incompatível'],
  'unsupported-substitution':['Unsupported substitution','Substituição incompatível'],
  'unsupported-trim':['Unsupported trim','Recorte incompatível'],
  'unsupported-replacement':['Unsupported replacement text','Texto de substituição incompatível'],
  depth:['Outside depth range','Fora da faixa de profundidade'],edit:['Edit excluded','Edição excluída'],
  'budget-exceeded':['Simulation limit exceeded','Limite da simulação excedido'],
  timeout:['Time limit reached','Tempo esgotado'],cancelled:['Cancelled','Cancelada'],
  'queue-full':['Queue full. Try again.','Fila cheia. Tente novamente.'],
  'internal-failure':['Simulation failed','Falha na simulação'],
  'invalid-request':['Check selection and import warnings.','Confira a seleção e os avisos de importação.'],
  stale:['Revision changed. Reopen the preset.','A revisão mudou. Reabra o preset.']
}

export function RegexSimulation({editor,rules,rule,sample,t}:{
  editor:EngineEditor;rules:Rules;rule:Rules[number];sample:string;t:Translator
}){
  const [batch,setBatch]=useState(false)
  const [placement,setPlacement]=useState('2')
  const [operation,setOperation]=useState('display')
  const [depth,setDepth]=useState('0')
  const [result,setResult]=useState<RegexSimulationResult>()
  const [status,setStatus]=useState<Reason|'running'>()
  const active=useRef<AbortController|null>(null)
  useLayoutEffect(()=>{
    setResult(undefined);setStatus(undefined)
    return ()=>{active.current?.abort();active.current=null}
  },[sample,batch,placement,operation,depth])
  async function run(){
    if(active.current)return
    const controller=new AbortController()
    active.current=controller
    setStatus('running');setResult(undefined)
    try{
      const response=await api<RegexSimulationResult>('engine/regex/simulate',{
        base:editor.base,consent:true,input:sample,selection:batch?'all':{id:rule.id},
        placement:Number(placement),depth:Number(depth),operation
      },controller.signal)
      if(controller.signal.aborted)return
      setResult(response)
      setStatus(response.status==='ok'?undefined:response.status)
    }catch(error){
      if(controller.signal.aborted)return
      const code=error instanceof Error?error.message:''
      setStatus(code==='stale'||code==='invalid-request'?code:'internal-failure')
    }finally{if(active.current===controller)active.current=null}
  }
  const running=status==='running'
  const names=new Map(rules.map(r=>[r.index,r.name.slice(0,90)]))
  return <fieldset className="simulation">
    <legend>{t('Simulate saved revision','Simular revisão salva')} · {editor.number}</legend>
    <p>{t('One run on the synthetic text above. Nothing is saved or sent to chat.',
      'Uma execução no texto sintético acima. Nada é salvo ou enviado ao chat.')}</p>
    <div className="regexFields">
      <label className="editorField">{t('Rules to simulate','Regras a simular')}
        <select value={batch?'all':'one'} onChange={e=>setBatch(e.target.value==='all')}>
          <option value="one">{t('Selected','Selecionada')} · {names.get(rule.index)}</option>
          <option value="all">{t('All in saved order','Todas na ordem salva')} · {rules.length}</option>
        </select></label>
      <label className="editorField">{t('Sample speaker','Autor da amostra')}
        <select value={placement} onChange={e=>setPlacement(e.target.value)}>
          <option value="1">{t('User','Usuário')}</option><option value="2">{t('Assistant','Assistente')}</option>
        </select></label>
      <label className="editorField">{t('Operation','Operação')}
        <select value={operation} onChange={e=>setOperation(e.target.value)}>
          <option value="display">{t('Display','Exibição')}</option><option value="edit">{t('Edit','Edição')}</option>
        </select></label>
      <label className="editorField">{t('Sample depth','Profundidade da amostra')}
        <input type="number" min="0" value={depth} onChange={e=>setDepth(e.target.value)}/></label>
    </div>
    <div className="engineInline">
      <button className="primary" disabled={running||!sample||!depth||!Number.isSafeInteger(Number(depth))||Number(depth)<0}
        onClick={()=>void run()}>{t('Run simulation once','Simular uma vez')}</button>
      {running&&<button className="outline" onClick={()=>{
        active.current?.abort();active.current=null;setStatus('cancelled')
      }}>{t('Cancel simulation','Cancelar simulação')}</button>}
    </div>
    {status&&<p role="status">{status==='running'?t('Running…','Executando…'):t(...labels[status])}</p>}
    {result&&<div className="notice">
      {result.status==='ok'&&<><strong role="status">{t('Literal output','Resultado literal')}</strong>
        <pre tabIndex={0}>{result.text}</pre></>}
      {!!result.trace.length&&<><strong>{t('Rule outcomes · matches','Resultados por regra · correspondências')}</strong>
        <ul>{result.trace.map(({index,reason,matches})=><li key={index}>
          #{index+1} · <bdi>{names.get(index)}</bdi> · {t(...labels[reason])} · {matches}
        </li>)}</ul></>}
    </div>}
  </fieldset>
}
