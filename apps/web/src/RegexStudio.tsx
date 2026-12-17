import {useEffect,useRef,useState} from 'react'
import type {EngineEditor,RegexInspection} from '@tavern/contracts'
import {api} from './api.ts'
import type {Translator} from './workspace.tsx'
import './regex-studio.css'

type Rule=RegexInspection['rules'][number]
const empty:Rule[]=[]
type Props={t:Translator;editor:EngineEditor|undefined;dirtyChanged:(value:boolean)=>void}

export function RegexStudio({editor,t,dirtyChanged}:Props){
  const [source,setSource]=useState<RegexInspection>()
  const [failed,setFailed]=useState(false)
  useEffect(()=>{
    if(!editor)return
    let current=true
    void api<RegexInspection>('engine/regex?'+new URLSearchParams(editor.base))
      .then(data=>{if(current)setSource(data)},()=>{if(current)setFailed(true)})
    return ()=>{current=false}
  },[editor])
  if(failed)return <p role="alert">{t('Cannot inspect this revision. Reopen the preset to retry.','Não foi possível analisar esta revisão. Reabra o preset para tentar novamente.')}</p>
  if(editor&&!source)return <p role="status">{t('Reading rules…','Lendo regras…')}</p>
  return <section className="panel regexStudio" aria-label={t('Temporary rules','Regras temporárias')}>
    <div className="characterHeading">
      <div><h3>{editor?editor.draft.name+' · '+t('Revision ','Revisão ')+editor.number:t('Scratchpad','Rascunho')}</h3>
        <p>{editor?t('Temporary copy. Saved rules and pins stay unchanged.','Cópia temporária. Regras salvas e vínculos permanecem intactos.'):
          t('Open a preset in the library to copy its rules.','Abra um preset na biblioteca para copiar as regras.')}</p>
      </div>
      <strong>{t('Validation only','Somente validação')}</strong>
    </div>
    <p>{t('Edits last until you leave this section. Enabled is metadata only. No rule runs in preview or chat.',
      'As alterações duram até você sair desta seção. A ativação é apenas um metadado. Nenhuma regra é executada na prévia ou no chat.')}</p>
    {!!source?.diagnostics.length&&<details>
      <summary>{t('Import warnings','Avisos de importação')} · {source.diagnostics.length}</summary>
      <p>{t('Unsupported data stays in the saved revision. Rules without a valid projection are omitted here. Original positions and diagnostic codes:',
        'Dados incompatíveis permanecem na revisão salva. Regras sem projeção válida ficam fora da lista. Posições originais e códigos de diagnóstico:')}</p>
      <ul>{source.diagnostics.map(({index,code},i)=><li key={i}>{index===null?'—':'#'+(index+1)} · <code>{code}</code></li>)}</ul>
    </details>}
    <Draft t={t} initial={source?.rules??empty} dirtyChanged={dirtyChanged}/>
  </section>
}

function issues(rule:Rule,t:Translator){
  const result:string[]=[]
  const {pattern,flags,placement,min,max}=rule
  if(!pattern||pattern.length>4608||pattern.includes('{{')||['\n','\r','\u2028','\u2029'].some(c=>pattern.includes(c)))
    result.push(t('Use a single nonempty line without macros (up to 4608 characters).','Use uma linha não vazia sem macros (até 4608 caracteres).'))
  if(flags&&(flags.length>5||new Set(flags).size!==flags.length||[...flags].some(c=>!'gimsu'.includes(c))))
    result.push(t('Use each flag at most once: g i m s u.','Use cada opção no máximo uma vez: g i m s u.'))
  if(rule.replacement.length>11264||rule.replacement.includes('{{'))
    result.push(t('Replacement exceeds 11264 characters or contains a macro.','A substituição excede 11264 caracteres ou contém uma macro.'))
  if(!placement.length||placement.length>2||new Set(placement).size!==placement.length||placement.some(p=>p!==1&&p!==2))
    result.push(t('Choose user, assistant or both.','Escolha usuário, assistente ou ambos.'))
  if(min!==null&&(!Number.isSafeInteger(min)||min< -1)||max!==null&&(!Number.isSafeInteger(max)||max<0||min!==null&&min>max))
    result.push(t('Check depth limits and their order.','Confira os limites de profundidade e sua ordem.'))
  if(!rule.displayOnly||!rule.literal||rule.trims)
    result.push(t('Unsupported or unspecified display scope, substitution or trim metadata.',
      'Escopo de exibição, substituição ou recorte incompatível ou não especificado.'))
  return result
}

function Draft({initial,t,dirtyChanged}:{initial:Rule[];t:Translator;dirtyChanged:Props['dirtyChanged']}){
  const [rules,setRules]=useState(initial)
  const [selected,select]=useState(initial[0]?.index)
  const [query,search]=useState('')
  const [sample,setSample]=useState('')
  const [checked,check]=useState(false)
  const next=useRef(-1)
  const name=useRef<HTMLInputElement>(null)
  const term=query.toLowerCase()
  const matches=rules.filter(r=>!term||r.name.toLowerCase().includes(term)||r.pattern.toLowerCase().includes(term))
  const visible=new Set(matches)
  const rule=matches.find(r=>r.index===selected)??matches[0]
  const position=rule?rules.indexOf(rule):-1
  const errors=rule?issues(rule,t):[]
  function change(updated:Rule[]){
    setRules(updated);dirtyChanged(true);check(false)
  }
  function edit(fields:Partial<Rule>){
    if(!rule)return
    search('');select(rule.index)
    change(rules.with(position,{...rule,...fields}))
  }
  function move(by:number){
    if(!rule)return
    change(rules.with(position,rules[position+by]!).with(position+by,rule))
  }
  function add(){
    const index=next.current--
    change([...rules,{index,name:'',pattern:'',flags:'gu',replacement:'',placement:[2],min:null,max:null,
      enabled:false,edit:false,displayOnly:true,literal:true,trims:0}])
    search('');select(index)
    requestAnimationFrame(()=>name.current?.focus())
  }
  return <>
    <div className="engineInline regexSearch">
      <label className="editorField">{t('Search name or pattern','Buscar nome ou padrão')}
        <input type="search" maxLength={120} value={query} onChange={e=>{search(e.target.value);check(false)}}/></label>
      <button className="outline" disabled={rules.length>=1024} onClick={add}>{t('Add rule','Adicionar regra')}</button>
      <button className="outline" disabled={rules===initial} onClick={()=>{
        if(!window.confirm(t('Reset all temporary rules?','Redefinir todas as regras temporárias?')))return
        setRules(initial);select(initial[0]?.index);search('');check(false);dirtyChanged(false)
      }}>{t('Reset rules','Redefinir regras')}</button>
    </div>
    {!rule?<p role="status">{rules.length?t('No rules found.','Nenhuma regra encontrada.'):t('Add a temporary rule to begin.','Adicione uma regra temporária para começar.')}</p>:<>
      <div className="engineInline regexSearch">
        <label className="editorField">{t('Rule order','Ordem das regras')} · {matches.length}/{rules.length}
          <select value={rule.index} onChange={e=>{select(Number(e.target.value));check(false)}}>
            {rules.map((r,i)=>visible.has(r)&&<option key={r.index} value={r.index}>{i+1} · {r.name.slice(0,90)||t('Untitled','Sem título')} · {r.enabled===null?'—':r.enabled?t('Enabled','Ativada'):t('Disabled','Desativada')}</option>)}
          </select></label>
        <button className="outline" disabled={!!query||position===0} onClick={()=>move(-1)}>{t('Move up','Subir')}</button>
        <button className="outline" disabled={!!query||position===rules.length-1} onClick={()=>move(1)}>{t('Move down','Descer')}</button>
      </div>
      <div className="regexFields">
        <label className="editorField">{t('Rule name','Nome da regra')}<input ref={name} maxLength={256} value={rule.name} onChange={e=>edit({name:e.target.value})}/></label>
        <label className="editorField">{t('Flags','Opções')} · g i m s u<input spellCheck={false} maxLength={12} value={rule.flags??''} onChange={e=>edit({flags:e.target.value})}/></label>
        <label className="editorField">{t('Pattern','Padrão')}<textarea spellCheck={false} maxLength={4608} value={rule.pattern} onChange={e=>edit({pattern:e.target.value})}/></label>
        <label className="editorField">{t('Replacement','Substituição')}<textarea spellCheck={false} maxLength={11264} value={rule.replacement} onChange={e=>edit({replacement:e.target.value})}/></label>
        {(['enabled','edit'] as const).map(key=><label className="editorField" key={key}>{key==='enabled'?t('Enabled intent','Intenção de ativação'):t('Run on edit','Executar ao editar')}
          <select value={String(rule[key])} onChange={e=>edit({[key]:e.target.value==='null'?null:e.target.value==='true'})}>
            <option value="null">{t('Unspecified','Não especificado')}</option><option value="true">{t('Yes','Sim')}</option><option value="false">{t('No','Não')}</option>
          </select></label>)}
        {(['min','max'] as const).map(key=><label className="editorField" key={key}>{key==='min'?t('Minimum depth (−1 or higher)','Profundidade mínima (−1 ou mais)'):t('Maximum depth (0 or higher)','Profundidade máxima (0 ou mais)')}
          <input type="number" min={key==='min'?-1:0} value={rule[key]??''} placeholder={t('No limit','Sem limite')} onChange={e=>edit({[key]:e.target.value===''?null:Number(e.target.value)})}/></label>)}
      </div>
      <fieldset className="engineInline"><legend>{t('Placement','Posicionamento')}</legend>
        {[...new Set([1,2,...rule.placement.slice(0,12)])].map(p=><label className="engineCheck" key={p}>
          <input type="checkbox" checked={rule.placement.includes(p)} onChange={e=>edit({placement:e.target.checked?[...rule.placement,p]:rule.placement.filter(v=>v!==p)})}/>
          {p===1?t('User','Usuário'):p===2?t('Assistant','Assistente'):t('Unsupported','Incompatível')+' · '+p}</label>)}
        {rule.placement.length>12&&<span>{t('Additional placements omitted','Outros posicionamentos omitidos')}</span>}
      </fieldset>
      <label className="editorField">{t('Synthetic text only','Somente texto sintético')} · {sample.length}/2048
        <textarea maxLength={2048} value={sample} onChange={e=>{setSample(e.target.value);check(false)}}/></label>
      <button className="primary" disabled={!sample} onClick={()=>check(true)}>{t('Check selected rule','Verificar regra selecionada')}</button>
      {checked&&<div role="status" className="notice">
        <strong>{errors.length?t('Unsupported metadata','Metadados incompatíveis'):t('Basic field checks passed','Campos básicos verificados')}</strong>
        {errors.length>0&&<ul>{errors.map(message=><li key={message}>{message}</li>)}</ul>}
        <p>{t('Syntax and behavior unverified. No match test or replacement was run. Original sample:',
          'Sintaxe e comportamento não verificados. Não houve teste de correspondência nem substituição. Amostra original:')}</p>
        <pre>{sample}</pre>
      </div>}
    </>}
  </>
}
