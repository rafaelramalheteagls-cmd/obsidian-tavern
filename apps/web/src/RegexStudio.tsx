import {TextArea} from './TextArea.tsx'
import {useEffect,useLayoutEffect,useRef,useState} from 'react'
import type {EngineEditor,EngineLibraryItem,RegexInspection} from '@tavern/contracts'
import {RegexSimulation} from './RegexSimulation.tsx'
import {api} from './api.ts'
import type {Translator} from './workspace.tsx'
import './regex-studio.css'

type Rule=RegexInspection['rules'][number]&{copySource?:string|undefined}
const empty:Rule[]=[]
type Props={t:Translator;editor:EngineEditor|undefined;dirtyChanged:(value:boolean)=>void
  blocked:boolean;savingChanged:(value:boolean)=>void;accepted:(editor:EngineEditor)=>void}

export function RegexStudio(props:Props){
  const {editor,t,blocked}=props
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
  const malformed=source?.diagnostics.some(d=>d.code==='invalid-container')
  const locked=!!editor&&(editor.archived||editor.head!==editor.base.revision||blocked||!!malformed)
  return <section className="panel regexStudio" aria-label={t('Regex rules','Regras de regex')}>
    <div className="characterHeading">
      <div><h3>{editor?editor.draft.name+' · '+t('Revision ','Revisão ')+editor.number:t('Scratchpad','Rascunho')}</h3>
        <p>{!editor?t('Temporary only. Open a preset before editing to save rules.','Temporário. Abra um preset antes de editar para salvar regras.'):
          blocked?t('Save or discard preset edits first.','Salve ou descarte primeiro as alterações do preset.'):
          malformed?t('Read only · unsupported rule container','Somente leitura · formato de regras incompatível'):
          locked?t('Read only · archived or historical revision','Somente leitura · revisão arquivada ou histórica'):
          t('Saving creates a revision. Existing pins stay unchanged.','Salvar cria uma revisão. Os vínculos atuais permanecem intactos.')}</p>
      </div>
      <strong>{editor?t('Isolated simulation','Simulação isolada'):t('Validation only','Somente validação')}</strong>
    </div>
    <p>{t('Enabled rules that change the prompt run on every reply. Display rules run in a chat after you allow them there.',
      'Regras ativadas que mudam o prompt rodam em toda resposta. As de exibição rodam em uma conversa depois que você permitir nela.')}</p>
    {!!source?.diagnostics.length&&<details>
      <summary>{t('Import warnings','Avisos de importação')} · {source.diagnostics.length}</summary>
      <p>{t('Unsupported data stays in the saved revision. Rules without a valid projection are omitted here. Original positions and diagnostic codes:',
        'Dados incompatíveis permanecem na revisão salva. Regras sem projeção válida ficam fora da lista. Posições originais e códigos de diagnóstico:')}</p>
      <ul>{source.diagnostics.map(({index,code},i)=><li key={i}>{index===null?'—':'#'+(index+1)} · <code>{code}</code></li>)}</ul>
    </details>}
    <Draft {...props} initial={source?.rules??empty} locked={locked}/>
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
  if(!rule.literal||rule.trims)
    result.push(t('Unsupported or unspecified substitution or trim metadata.',
      'Substituição ou recorte incompatível ou não especificado.'))
  return result
}

function patchRows(initial:Rule[],rules:Rule[]){
  const before=new Map(initial.map(r=>[r.id,r]))
  const sources=new Map(before)
  const rows=rules.map(rule=>{
    const {id,copySource,name,pattern,flags,replacement,enabled,edit,placement,min,max}=rule
    const fields={name,pattern,flags,replacement,enabled,edit,placement,min,max}
    if(rule.index<0&&!copySource)return {create:fields}
    const old=sources.get(copySource??id)!
    const changes=Object.fromEntries(Object.entries(fields).filter(([key,value])=>value!==old[key as keyof Rule]))
    if(copySource)return {copy:copySource,changes}
    before.delete(id)
    return Object.keys(changes).length?{id,changes}:{id}
  })
  return {rows,remove:[...before.keys()]}
}

function Draft({initial,t,dirtyChanged,editor,locked,savingChanged,accepted}:Props&{initial:Rule[];locked:boolean}){
  const [expanded,expand]=useState(false)
  const [pending,setPending]=useState(false)
  const [problem,setProblem]=useState<'stale'|'invalid'|'unknown'>()
  const [rules,setRules]=useState(initial)
  const [selected,select]=useState(initial[0]?.index)
  const [query,search]=useState('')
  const [sample,setSample]=useState('')
  const [checked,check]=useState(false)
  const next=useRef(-1)
  const name=useRef<HTMLInputElement>(null)
  const focusNew=useRef(false)
  useLayoutEffect(()=>{
    if(focusNew.current){focusNew.current=false;name.current?.focus()}
  },[selected])
  const term=query.toLowerCase()
  const matches=rules.filter(r=>!term||r.name.toLowerCase().includes(term)||r.pattern.toLowerCase().includes(term))
  const visible=new Set(matches)
  const rule=matches.find(r=>r.index===selected)??matches[0]
  const position=rule?rules.indexOf(rule):-1
  const errors=rule?issues(rule,t):[]
  const dirty=rules!==initial
  async function persist(reload=false){
    if(!editor||locked||pending)return
    if(reload&&!window.confirm(t('Discard edits and load the latest revision?','Descartar alterações e carregar a revisão mais recente?')))return
    setPending(true);savingChanged(true)
    try{
      if(reload){
        const head=(await api<EngineLibraryItem[]>('engine')).find(item=>item.id===editor.base.preset)
        if(!head)throw Error()
        accepted(await api<EngineEditor>('engine/editor?'+new URLSearchParams({preset:head.id,revision:head.revision})))
      }else accepted(await api<EngineEditor>('engine/regex',{base:editor.base,...patchRows(initial,rules)}))
    }catch(error){
      const code=error instanceof Error?error.message:''
      setProblem(code==='stale'?'stale':['invalid-request','invalid-regex-patch','card-json-size','card-json-complexity'].includes(code)?'invalid':'unknown')
    }finally{setPending(false);savingChanged(false)}
  }
  function change(updated:Rule[]){
    setRules(updated);dirtyChanged(true);check(false)
    if(problem==='invalid')setProblem(undefined)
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
  function add(copy?:Rule){
    const index=next.current--
    // The server copies from the loaded revision, while the draft supplies the current fields.
    const copySource=copy?.copySource||copy?.id||undefined
    change([...rules,{pattern:'',flags:'gu',replacement:'',placement:[2],min:null,max:null,
      enabled:false,edit:false,scope:'display',switchable:true,literal:true,trims:0,...copy,
      copySource,name:copy?copy.name.slice(0,252)+' (2)':'',index,id:'',authored:true,protected:false}])
    search('');select(index)
    focusNew.current=true
  }
  function remove(){
    if(!rule||!window.confirm(t('Delete this rule and its metadata from the draft? Previous revisions remain available.',
      'Excluir esta regra e seus metadados do rascunho? Revisões anteriores permanecem disponíveis.')+'\n'+rule.name.slice(0,120)))return
    const rest=rules.filter(r=>r!==rule)
    change(rest);search('');select(rest[Math.min(position,rest.length-1)]?.index)
  }
  return <fieldset className="regexDraft" disabled={pending}>
    <div className="engineInline">
      <strong aria-live="polite">{pending?t('Loading…','Carregando…'):dirty?t('Unsaved changes','Alterações não salvas'):
        editor?t('Saved revision','Revisão salva'):t('Temporary','Temporário')}</strong>
      {editor&&!locked&&<button className="primary" disabled={!dirty||problem==='stale'} onClick={()=>void persist()}>
        {t('Save rules','Salvar regras')}</button>}
      {problem&&problem!=='invalid'&&<button className="outline" onClick={()=>void persist(true)}>{t('Reload latest','Recarregar versão atual')}</button>}
    </div>
    {problem&&<p role="alert">{problem==='stale'?t('Revision changed. Your draft is intact. Reload to discard it.','A revisão mudou. Seu rascunho está intacto. Recarregue para descartá-lo.'):
      problem==='invalid'?t('Cannot save. Check patterns, flags, depth, placement, protected order and size.','Não foi possível salvar. Confira padrões, opções, profundidade, posicionamento, ordem protegida e tamanho.'):
      t('Save unconfirmed. Reload to verify.','Gravação não confirmada. Recarregue para verificar.')}</p>}
    <div className="engineInline regexSearch">
      <label className="editorField">{t('Search name or pattern','Buscar nome ou padrão')}
        <input type="search" maxLength={120} value={query} onChange={e=>{search(e.target.value);check(false)}}/></label>
      <button className="outline" disabled={locked||rules.length>=1024} onClick={()=>add()}>{t('Add rule','Adicionar regra')}</button>
      <button className="outline" disabled={!dirty} title={t('Discard unsaved changes','Descartar alterações não salvas')} onClick={()=>{
        if(!window.confirm(t('Discard all unsaved rule changes?','Descartar todas as alterações de regras não salvas?')))return
        if(problem==='invalid')setProblem(undefined)
        setRules(initial);select(initial[0]?.index);search('');check(false);dirtyChanged(false)
      }}>{t('Reset rules','Redefinir regras')}</button>
    </div>
    {!rule?<p role="status">{rules.length?t('No rules found.','Nenhuma regra encontrada.'):t('No rules to show.','Nenhuma regra para mostrar.')}</p>:<>
      <div className="engineInline regexSearch">
        <label className="editorField">{t('Rule order','Ordem das regras')} · {matches.length}/{rules.length}
          <select size={Math.min(5,Math.max(2,rules.length))} value={rule.index} onChange={e=>{select(Number(e.target.value));check(false)}}>
            {rules.map((r,i)=>visible.has(r)&&<option key={r.index} value={r.index}>{i+1} · {r.name.slice(0,90)||t('Untitled','Sem título')} · {r.enabled===null?'—':r.enabled?t('Enabled','Ativada'):t('Disabled','Desativada')}</option>)}
          </select></label>
        <button className="outline" disabled={locked||!!query||position===0||rule.protected} onClick={()=>move(-1)}>{t('Move up','Subir')}</button>
        <button className="outline" disabled={locked||!!query||position===rules.length-1||rule.protected} onClick={()=>move(1)}>{t('Move down','Descer')}</button>
      </div>
      <div className="engineInline">
        <strong>{rule.authored?t('Authored','Criada no estúdio'):t('Imported','Importada')}</strong>
        <button className="outline" disabled={locked||rule.protected||rules.length>=1024} onClick={()=>add(rule)}>{t('Duplicate rule','Duplicar regra')}</button>
        <button className="outline" disabled={locked} onClick={remove}>{t('Delete rule','Excluir regra')}</button>
        <button className="outline" aria-pressed={expanded} onClick={()=>expand(!expanded)}>{t('Expand editors','Expandir editores')}</button>
      </div>
      <p>{rule.scope==='prompt'?t('Changes only what the model reads. The chat stays the same.','Muda só o que o modelo lê. A conversa continua igual.'):
        rule.scope==='both'?t('Changes what you see and what the model reads.','Muda o que você vê e o que o modelo lê.'):
        rule.scope==='message'?t('Changes what you see and what the model reads. The saved message keeps its original text.','Muda o que você vê e o que o modelo lê. A mensagem salva mantém o texto original.'):
        t('Changes only what you see.','Muda só o que você vê.')}</p>
      {rule.protected&&<div className="engineInline"><p>{rule.switchable?
        t('Has settings this editor does not show, so it can only be turned on or off.','Tem ajustes que este editor não mostra, então só pode ser ativada ou desativada.'):
        t('Unsupported metadata. This rule is protected from edits.','Metadados incompatíveis. Esta regra está protegida contra edição.')}</p>
        {rule.switchable&&<button className="outline" disabled={locked} onClick={()=>edit({enabled:!rule.enabled})}>
          {rule.enabled?t('Turn off rule','Desativar regra'):t('Turn on rule','Ativar regra')}</button>}</div>}
      <fieldset disabled={locked||rule.protected} className="regexDraft">
      <div className={'regexFields'+(expanded?' regexLarge':'')}>
        <label className="editorField">{t('Rule name','Nome da regra')}<input ref={name} maxLength={256} value={rule.name} onChange={e=>edit({name:e.target.value})}/></label>
        <label className="editorField">{t('Flags','Opções')} · g i m s u<input spellCheck={false} maxLength={12} value={rule.flags??''} onChange={e=>edit({flags:e.target.value})}/></label>
        <label className="editorField">{t('Pattern','Padrão')}<TextArea t={t} label={t('Pattern','Padrão')} spellCheck={false} maxLength={4608} value={rule.pattern} onChange={e=>edit({pattern:e.target.value})}/></label>
        <label className="editorField">{t('Replacement','Substituição')}<TextArea t={t} label={t('Replacement','Substituição')} spellCheck={false} maxLength={11264} value={rule.replacement} onChange={e=>edit({replacement:e.target.value})}/></label>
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
      </fieldset>
      <label className="editorField">{t('Synthetic text only','Somente texto sintético')} · {sample.length}/16384
        <TextArea t={t} label={t('Synthetic text only','Somente texto sintético')} autoComplete="off" spellCheck={false} maxLength={16384} value={sample} onChange={e=>{setSample(e.target.value);check(false)}}/></label>
      <button className="primary" disabled={!sample} onClick={()=>check(true)}>{t('Check selected rule','Verificar regra selecionada')}</button>
      {checked&&<div role="status" className="notice">
        <strong>{errors.length?t('Unsupported metadata','Metadados incompatíveis'):t('Basic field checks passed','Campos básicos verificados')}</strong>
        {errors.length>0&&<ul>{errors.map(message=><li key={message}>{message}</li>)}</ul>}
        <p>{t('Syntax and behavior unverified. No match test or replacement was run. Original sample:',
          'Sintaxe e comportamento não verificados. Não houve teste de correspondência nem substituição. Amostra original:')}</p>
        <pre>{sample}</pre>
      </div>}
      {editor&&(dirty||locked?<p>{dirty?t('Save or reset rules before simulating.','Salve ou redefina as regras antes de simular.'):
        t('Simulation requires the current saved revision.','A simulação exige a revisão salva atual.')}</p>:
        <RegexSimulation key={rule.index} editor={editor} rules={initial} rule={rule} sample={sample} t={t}/>)}
    </>}
  </fieldset>
}
