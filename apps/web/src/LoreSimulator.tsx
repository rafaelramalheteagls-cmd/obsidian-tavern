import {TextArea} from './TextArea.tsx'
import {useEffect,useRef,useState} from 'react'
import {simulationBudgetLimit,type SimulationInput,type SimulationResult,type StudioCatalog,type StudioPin} from '@tavern/contracts'
import {api,RequestError} from './api.ts'
import type {Translator} from './workspace.tsx'

function Decision({item,t}:{item:SimulationResult['trace'][number];t:Translator}){
  const {reason,placement,cost,unsupported,evidence:e}=item
  const reasons={
    included:t('Included','Incluída'),disabled:t('Disabled','Desativada'),unsupported:t('Unsupported','Incompatível'),
    'no-match':t('No primary match','Sem correspondência primária'),
    'selective-mismatch':t('Secondary condition failed','Condição secundária não atendida'),
    'budget-excluded':t('Over budget','Acima do orçamento'),
    'trigger-mismatch':t('Not for this generation type','Não se aplica a este tipo de geração'),
    filtered:t('Not for this character or persona','Não vale para este personagem ou persona'),
    delayed:t('Delayed until more messages','Atrasada até haver mais mensagens'),
    cooldown:t('Cooling down','Em recarga'),
    'recursion-delayed':t('Waits for recursive scanning','Aguarda a busca recursiva'),
    probability:t('Probability roll failed','Sorteio de probabilidade não passou'),
    'group-lost':t('Another group entry was chosen','Outra entrada do grupo foi escolhida')
  }
  const matches={constant:t('Constant','Constante'),keyword:t('Keyword','Palavra-chave'),sticky:t('Sticky','Persistente'),
    recursion:t('Recursion','Recursão')}
  const warnings={placement:t('Placement','Posicionamento'),regex:t('Regular expression','Expressão regular'),
    metadata:t('Unknown metadata','Metadados desconhecidos'),rule:t('Advanced rule','Regra avançada')}
  const positions={'before-character':t('Before character','Antes do personagem'),'after-character':t('After character','Depois do personagem'),
    'at-depth':t('At depth','Na profundidade')+' '+placement?.depth,'examples-start':t('Start of examples','Início dos exemplos'),
    'examples-end':t('End of examples','Fim dos exemplos'),
    'authors-note-start':t('Start of author’s note','Início da nota do autor'),'authors-note-end':t('End of author’s note','Fim da nota do autor')}
  const roles={system:t('System','Sistema'),user:t('User','Usuário'),assistant:t('Assistant','Assistente')}
  const yes=(value:boolean)=>value?t('yes','sim'):t('no','não')
  const logic=[t('any','qualquer'),t('not all','nem todas'),t('none','nenhuma'),t('all','todas')]
  return <>
    <strong>{reasons[reason]}</strong>{item.match&&' · '+matches[item.match]+(item.step?' · '+t('step','passo')+' '+item.step:'')}
    {' · '}{cost===null?t('Cost unavailable','Custo indisponível'):cost+' tokens'}
    {unsupported&&<p>{t('Unsupported rule','Regra incompatível')} — {warnings[unsupported]}
      {item.blocking.length>0&&<>{' · '}{t('Blocking fields','Campos bloqueantes')}: {item.blocking.map((path,index)=>
        <code key={path}>{index?', ':''}{path}</code>)}</>}</p>}
    <div>{placement?positions[placement.position]+' · '+roles[placement.role]:t('Placement unavailable','Posição indisponível')}
      {' · '}{t('Order','Ordem')} {item.order}</div>
    <div>{e.constant?t('Constant','Constante'):t('Primary match','Correspondência primária')+' — '+
      (e.primaryMatched===null?t('untested','não testada'):yes(e.primaryMatched))}
      {e.secondaryMatches!==null&&' · '+t('Secondary','Secundárias')+' ('+logic[e.logic]+') '+e.secondaryMatches+'/'+e.secondaryCount}</div>
    <details><summary>{t('Rule details','Detalhes da regra')}</summary>
      {t('Scan depth','Profundidade de busca')} {e.scanDepth} · {t('Case sensitive','Diferenciar maiúsculas')} — {yes(e.caseSensitive)}
      {' · '}{t('Whole words','Palavras inteiras')} — {yes(e.whole)} · {t('Selective','Seletiva')} — {yes(e.selective)}
      <div>ID {item.entry}</div>
    </details>
  </>
}

export function LoreSimulator({catalog,t,refresh}:{catalog:StudioCatalog;t:Translator;refresh:()=>Promise<void>}){
  const [branch,setBranch]=useState(''),[pins,setPins]=useState<StudioPin[]>([])
  const [text,setText]=useState(''),[budget,setBudget]=useState('2048'),[recursion,setRecursion]=useState(false)
  const [result,setResult]=useState<SimulationResult>(),[error,setError]=useState(''),[busy,setBusy]=useState(false)
  const selected=catalog.branches.find(item=>item.guard.branch===branch)
  const session=catalog.sessions.find(item=>item.id===selected?.session)
  const active=session?.pins??pins
  const feedback=useRef<HTMLParagraphElement>(null)
  useEffect(()=>{if(result||error)feedback.current?.focus()},[result,error])
  const describe=({book,revision}:StudioPin)=>{
    const item=catalog.books.find(value=>value.id===book)
    return (item?.name||t('Untitled','Sem título'))+' · '+t('Revision','Revisão')+' '+catalog.revisions[revision]+
      (item?.archived?' · '+t('Archived','Arquivado'):'')
  }
  function clear(){setResult(undefined);setError('')}
  async function run(reload=false){
    clear();setBusy(true)
    try{
      if(reload){await refresh();setBranch('');setPins([]);return}
      const input:SimulationInput=selected&&session?
        {mode:'branch',session:session.id,guard:selected.guard,expectedConfiguration:session.revision,budget:Number(budget)}:
        {mode:'synthetic',pins,text,budget:Number(budget),...(recursion?{recursion}:{})}
      setResult(await api<SimulationResult>('lorebooks/simulate',input))
    }catch(reason){setError(reason instanceof RequestError?reason.message:'failed')}
    finally{setBusy(false)}
  }
  return <section className="lorePanel loreSimulation">
    <h2>{t('Activation preview','Prévia da ativação')}</h2>
    <p>{t('Read only. No generation or prompt changes.','Somente leitura. Sem geração ou alterações no prompt.')}</p>
    <form onSubmit={event=>{event.preventDefault();void run()}} onChange={clear}>
      <fieldset disabled={busy}>
        <div className="loreFields">
          <label>{t('Scan source','Fonte da busca')}<select value={branch} onChange={event=>setBranch(event.target.value)}>
            <option value="">{t('Synthetic text','Texto sintético')}</option>
            {catalog.branches.map(({session,name,guard})=><option key={guard.branch} value={guard.branch}>
              {catalog.sessions.find(value=>value.id===session)?.name} · {name==='Main'?t('Main','Principal'):name==='Branch'?t('Branch','Ramificação'):name} · {guard.branch.slice(-8)}
            </option>)}
          </select></label>
          <label>{t('Lore budget (tokens)','Orçamento de lore (tokens)')}<input type="number" required min={0} max={simulationBudgetLimit}
            value={budget} onChange={event=>setBudget(event.target.value)}/></label>
          {!selected&&<label className="loreCheck"><input type="checkbox" checked={recursion} onChange={event=>setRecursion(event.target.checked)}/>
            {t('Recursive scanning (3 steps)','Busca recursiva (3 passos)')}</label>}
        </div>
        {selected?<p>{t('Selected history, session pins and session scanning settings only.',
          'Apenas histórico selecionado, vínculos e configurações de busca da sessão.')}</p>:<>
          <label>{t('Add saved revision','Adicionar revisão salva')}<select value="" disabled={pins.length>=32}
            onChange={event=>{const revision=event.target.value;setPins([...pins,{revision,book:catalog.revisionBooks[revision]!}])}}>
            <option value="" disabled>{t('Choose a revision…','Escolha uma revisão…')}</option>
            {Object.entries(catalog.revisionBooks).map(([revision,book])=>
              <option key={revision} value={revision} disabled={pins.some(item=>item.book===book)}>{describe({revision,book})} · {revision.slice(0,8)}</option>)}
          </select></label>
          <label>{t('Scan text','Texto para busca')}<TextArea t={t} label={t('Scan text','Texto para busca')} rows={2} maxLength={8192} value={text} onChange={event=>setText(event.target.value)}/></label>
        </>}
        {!active.length&&<p>{selected?t('No pinned lorebooks.','Nenhum livro vinculado.'):t('Select at least one revision.','Selecione pelo menos uma revisão.')}</p>}
        {active.map(pin=><div key={pin.book} className="loreActions"><span>{describe(pin)} · {pin.revision.slice(0,8)}</span>
          {!selected&&<button className="outline" type="button" aria-label={t('Remove ','Remover ')+describe(pin)}
            onClick={()=>{clear();setPins(pins.filter(item=>item!==pin))}}>{t('Remove','Remover')}</button>}</div>)}
        <div className="loreActions">
          <button type="submit" className="primary" disabled={!active.length}>{t('Run simulation','Simular')}</button>
          <button type="button" className="outline" onClick={()=>void run(true)}>{t('Reload selections','Recarregar seleções')}</button>
        </div>
      </fieldset>
    </form>
    {busy&&<p role="status">{t('Loading…','Carregando…')}</p>}
    {error&&<p ref={feedback} tabIndex={-1} role="alert">{error==='stale'?t('Selection changed. Reload selections.','A seleção mudou. Recarregue as seleções.'):
      error==='lore-plan-limit'?t('Simulation limit exceeded. Reduce the input.','Limite da simulação excedido. Reduza a entrada.'):
      t('Cannot simulate. Check the revisions and budget.','Não foi possível simular. Confira as revisões e o orçamento.')}</p>}
    {result&&<>
      <p ref={feedback} tabIndex={-1} role="status">{t('Included','Incluídas')} {result.included} · {t('Excluded','Excluídas')} {result.excluded}
        {' · '}{result.used} / {result.budget} {t('estimated tokens','tokens estimados')}</p>
      <ol className="loreEntries">{result.trace.map(item=><li key={item.entry}>
        <h3>{describe(item)} · {t('Entry','Entrada')} {item.number}</h3>
        <Decision item={item} t={t}/>
      </li>)}</ol>
    </>}
  </section>
}
