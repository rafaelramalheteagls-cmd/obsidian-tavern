import {useEffect,useRef,useState} from 'react'
import {engineCategories,engineStrategies,type EngineBinding,type EngineDraft,type EngineEditor,type EngineLibraryItem,
  type EngineRevision,type EngineTarget,type View} from '@tavern/contracts'
import {api,RequestError} from './api.ts'
import {ActivationPanel,engineError,strategyLabel} from './EnginePanels.tsx'
import {moduleCategories,moduleKinds,quickModuleLock,setEnabled} from './EngineModules.tsx'
import {findSavedDraft,presetEditor,presetLibrary,readSessionBinding,refusedPresetWrite,sameBinding} from './preset-settings.ts'
import type {Translator} from './workspace.tsx'

type Notice={text:string;error?:boolean}
type SaveRead={before:EngineEditor;draft:EngineDraft}
type BindingRead={desired:EngineBinding|null;expected:string;outcome:'committed'|'refused'|'unverified';error?:unknown}

function ModuleGroups({editor,draft,order,t,disabled,change}:{
  editor:EngineEditor;draft:EngineDraft;order:string;t:Translator;disabled:boolean;change:(draft:EngineDraft)=>void
}){
  const [search,setSearch]=useState('')
  const [filter,setFilter]=useState<'all'|'enabled'|'disabled'>('all')
  const query=search.trim().toLocaleLowerCase()
  const modules=new Map(draft.modules.map(module=>[module.id,module]))
  const rows=(draft.orders.find(scope=>scope.id===order)?.entries??[]).flatMap((row,index)=>{
    const module=modules.get(row.module)
    return module?[{row,module,index}]:[]
  })
  const matching=rows.filter(({row,module})=>(filter==='all'||row.enabled===(filter==='enabled'))&&
    (module.name.toLocaleLowerCase().includes(query)||module.id.toLocaleLowerCase().includes(query)))
  const rules=new Map<string,string[]>()
  for(const rule of draft.conflicts){
    const ids=rule.kind==='rank'?rule.shortestFirst:[rule.kind==='prefer'?rule.winner:rule.required,...rule.suppress]
    for(const id of ids)rules.set(id,[...(rules.get(id)??[]),rule.id])
  }
  return <section aria-label={t('Module categories','Categorias de módulos')} className="quickPresetModulePanel">
    <div className="quickPresetGrid">
      <label className="editorField">{t('Search modules','Buscar módulos')}<input type="search" value={search}
        onChange={event=>setSearch(event.target.value)}/></label>
      <label className="editorField">{t('Module status','Estado do módulo')}
        <select value={filter} onChange={event=>setFilter(event.target.value as typeof filter)}>
          <option value="all">{t('All statuses','Todos os estados')}</option>
          <option value="enabled">{t('Enabled','Ativado')}</option><option value="disabled">{t('Disabled','Desativado')}</option>
        </select>
      </label>
    </div>
    <p>{t('Configured enabled','Marcados como ativos')} · {rows.filter(({row})=>row.enabled).length}/{rows.length}
      {' · '}{t('Matching','Correspondências')} · {matching.length}</p>
    {!matching.length&&<p role="status">{rows.length?t('No matching modules.','Nenhum módulo correspondente.'):
      t('This scope has no entries.','Este escopo não possui entradas.')}</p>}
    <div className="engineCategoryList">{engineCategories.map(category=>{
      const listed=matching.filter(({module})=>module.category===category)
      if(!listed.length)return null
      const group=rows.filter(({module})=>module.category===category)
      return <details key={category} data-category={category} open={!!query||category==='style'||category==='uncategorized'}>
        <summary>{t(...moduleCategories[category])}
          <small>{group.filter(({row})=>row.enabled).length}/{group.length} {t('enabled','ativos')}</small></summary>
        <ul className="engineModuleRows quickPresetRows">{listed.map(({row,module,index})=>{
          const reason=quickModuleLock(editor,module,t)
          const conflicts=rules.get(module.id)
          return <li key={module.id}>
            <label className="engineCheck">
              <input type="checkbox" checked={row.enabled} disabled={disabled||!!reason}
                aria-label={t('Enable module','Ativar módulo')+' · '+module.name}
                onChange={event=>change(setEnabled(draft,order,module.id,event.target.checked))}/>
              <span><strong>{module.name}</strong><small>#{index+1} · {module.id} · {t(...moduleKinds[module.kind])}</small></span>
            </label>
            {reason&&<small>{reason}</small>}
            {module.dependencies.map(edge=><small key={edge.kind+edge.module}>
              {edge.kind==='after'?t('After','Depois de'):t('Requires','Requer')} · {modules.get(edge.module)?.name??edge.module}</small>)}
            {conflicts&&<small>{t('Conflict rules','Regras de conflito')} · {conflicts.join(', ')}</small>}
          </li>
        })}</ul>
      </details>
    })}</div>
  </section>
}

export default function QuickPresets({view,t,busy,unverified,close,dirtyChanged,begin,end,acceptView,studio,inspect}:{
  view:View;t:Translator;busy:boolean;unverified:boolean;close:()=>void;dirtyChanged:(dirty:boolean)=>void
  begin:(recover?:true)=>boolean;end:(unverified:boolean)=>void;acceptView:(next:View)=>void
  studio:(selection?:EngineRevision)=>void;inspect:()=>void
}){
  const [items,setItems]=useState<EngineLibraryItem[]>([])
  const [current,setCurrent]=useState<EngineTarget>()
  const [editor,setEditor]=useState<EngineEditor>()
  const [draft,setDraft]=useState<EngineDraft>()
  const [order,setOrder]=useState('')
  const [strategy,setStrategy]=useState<EngineBinding['strategy']>('native')
  const [tab,setTab]=useState<'modules'|'activation'>('modules')
  const [reading,setReading]=useState(true)
  const [notice,setNotice]=useState<Notice>()
  const [libraryRefresh,setLibraryRefresh]=useState(false)
  const [saveRead,setSaveRead]=useState<SaveRead>()
  const [staleHead,setStaleHead]=useState(false)
  const [bindingRead,setBindingRead]=useState<BindingRead>()
  const read=useRef(0)
  const focus=useRef<HTMLSelectElement>(null)
  const focused=useRef(false)
  const currentBinding=current?.binding
  const archived=!!current?.archived||!!view.session?.archived
  const unavailable=!!currentBinding&&view.presetStatus?.available===false
  const selected=editor&&order?{...editor.base,order,strategy}:null
  const dirty=!!editor&&!!draft&&draft.orders.some((scope,index)=>scope.entries.some((row,position)=>
    row.enabled!==editor.draft.orders[index]?.entries[position]?.enabled))
  const locked=reading||busy||unverified
  const readonly=locked||archived||!current||!editor||editor.archived||editor.base.revision!==editor.head||staleHead||!!saveRead
  const noApply=locked||!current||archived||!editor||editor.archived||dirty||!!saveRead||staleHead||
    !selected||sameBinding(selected,currentBinding)
  useEffect(()=>{dirtyChanged(dirty);return()=>dirtyChanged(false)},[dirty,dirtyChanged])
  useEffect(()=>{
    void load()
    return ()=>{read.current++}
  },[])
  useEffect(()=>{
    if(!reading&&!focused.current){focused.current=true;focus.current?.focus({preventScroll:true})}
  },[reading])

  function show(result:EngineEditor,scope?:string){
    setEditor(result)
    setDraft(result.draft)
    setOrder(result.draft.orders.find(item=>item.id===scope)?.id??result.draft.orders[0]!.id)
    setStaleHead(false)
  }
  async function load(){
    const token=++read.current
    setReading(true);setNotice(undefined)
    try{
      const [library,checked]=await Promise.all([presetLibrary(),readSessionBinding(view.guard.branch,view.session?.id)])
      if(token!==read.current)return
      setItems(library);setCurrent(checked.target);acceptView(checked.view)
      if(unverified)end(false)
      const binding=checked.target?.binding
      if(!binding||checked.view.presetStatus?.available===false)return
      setStrategy(binding.strategy)
      const saved=await presetEditor({preset:binding.preset,revision:binding.revision})
      if(token===read.current)show(saved,binding.order)
    }catch(error){
      if(token===read.current)setNotice({text:engineError(error,t),error:true})
    }finally{
      if(token===read.current)setReading(false)
    }
  }
  function discard(){
    return !dirty||window.confirm(t('Discard unsaved module changes?','Descartar alterações de módulos não salvas?'))
  }
  async function open(base:EngineRevision){
    if(locked||!discard())return
    const token=++read.current
    setReading(true);setNotice(undefined)
    try{
      const saved=await presetEditor(base)
      if(token!==read.current)return
      show(saved,editor?.base.preset===base.preset?order:currentBinding?.preset===base.preset?currentBinding.order:undefined)
      setSaveRead(undefined)
    }catch(error){
      if(token===read.current)setNotice({text:engineError(error,t),error:true})
    }finally{
      if(token===read.current)setReading(false)
    }
  }
  async function updateList(){
    try{setItems(await presetLibrary());setLibraryRefresh(false)}
    catch{setLibraryRefresh(true)}
  }
  async function reconcileSave(operation:SaveRead){
    try{
      const library=await presetLibrary()
      setItems(library);setLibraryRefresh(false)
      const verified=await findSavedDraft(operation.before,operation.draft,library)
      if(verified.state==='matched'){
        show(verified.editor,order)
        setSaveRead(undefined)
        setNotice({text:t('Matching saved revision verified. Session binding retained.','Revisão salva correspondente confirmada. O vínculo da sessão foi preservado.')})
      }else if(verified.state==='unchanged'){
        setSaveRead(undefined)
        setNotice({text:t('The original revision is still current. Review the draft before saving again.','A revisão original continua atual. Revise o rascunho antes de salvar novamente.'),error:true})
      }else if(verified.state==='changed'){
        setSaveRead(undefined);setStaleHead(true)
        setNotice({text:t('The preset advanced to a different revision. Reopen the saved head to continue.','O preset avançou para outra revisão. Reabra a revisão atual para continuar.'),error:true})
      }else throw Error('unknown-preset')
    }catch{
      setSaveRead(operation)
      setNotice({text:t('The saved revision could not be identified. Refresh the library before saving or applying.',
        'Não foi possível identificar a revisão salva. Atualize a biblioteca antes de salvar ou aplicar.'),error:true})
    }
  }
  async function save(){
    if(readonly||!dirty||!editor||!draft||!begin())return
    setNotice(undefined)
    try{
      let saved:EngineEditor
      try{saved=await api<EngineEditor>('engine/save',{base:editor.base,draft})}
      catch(error){
        if(refusedPresetWrite(error)){
          setStaleHead(error instanceof RequestError&&['stale','archived-preset'].includes(error.message))
          setNotice({text:engineError(error,t),error:true})
        }else await reconcileSave({before:editor,draft})
        return
      }
      show(saved,order)
      setNotice({text:t('Revision saved. Apply it separately to update this session.','Revisão salva. Aplique-a separadamente para atualizar esta sessão.')})
      await updateList()
    }finally{end(false)}
  }
  async function refreshLibrary(){
    if(locked||!begin())return
    try{
      if(saveRead)await reconcileSave(saveRead)
      else await updateList()
    }finally{end(false)}
  }
  async function reopenHead(){
    if(!editor||locked||!discard())return
    setReading(true)
    const token=++read.current
    try{
      const list=await presetLibrary()
      const head=list.find(item=>item.id===editor.base.preset)
      if(!head)throw Error('unknown-preset')
      const saved=await presetEditor({preset:head.id,revision:head.revision})
      if(token===read.current){show(saved,order);setItems(list);setNotice(undefined);setSaveRead(undefined)}
    }catch(error){if(token===read.current)setNotice({text:engineError(error,t),error:true})}
    finally{if(token===read.current)setReading(false)}
  }
  async function reconcileBinding(operation:BindingRead){
    try{
      const checked=await readSessionBinding(view.guard.branch,view.session?.id)
      const target=checked.target
      if(!target)throw Error('stale')
      setCurrent(target);acceptView(checked.view);setBindingRead(undefined)
      const applied=target.expected!==operation.expected&&sameBinding(target.binding,operation.desired)
      const message=operation.outcome==='refused'?engineError(operation.error,t):
        applied?(operation.outcome==='committed'?t('Session binding applied.','Vínculo aplicado à sessão.'):
          t('The requested session binding is confirmed after the response was lost.','O vínculo solicitado foi confirmado após a perda da resposta.')):
        operation.outcome==='committed'?t('The write was acknowledged. Showing the latest saved session binding.',
          'A gravação foi confirmada. O vínculo salvo mais recente da sessão está exibido.'):
          t('The requested binding could not be confirmed. Review the current binding before applying again.',
          'Não foi possível confirmar o vínculo solicitado. Confira o vínculo atual antes de aplicar novamente.')
      setNotice({text:message,error:operation.outcome==='refused'||!applied})
      end(false)
    }catch{
      setBindingRead(operation)
      setNotice({text:operation.outcome==='committed'?
        t('Binding saved. Refresh to verify the active session before generating.','Vínculo salvo. Atualize para verificar a sessão ativa antes de gerar.'):
        operation.outcome==='refused'?
          t('Binding refused. Refresh the session before generating.','Vínculo recusado. Atualize a sessão antes de gerar.'):
          t('The binding response was lost. Refresh the session before generating.','A resposta do vínculo foi perdida. Atualize a sessão antes de gerar.'),error:true})
      end(true)
    }
  }
  async function bind(desired:EngineBinding|null){
    if(!current||current.expected!==view.session?.configuration.id||archived||locked||dirty||
      sameBinding(desired,current.binding)||desired&&noApply||!begin())return
    setNotice(undefined)
    const operation:BindingRead={desired,expected:current.expected,outcome:'unverified'}
    try{
      await api('engine/bind',{kind:'session',target:current.id,expected:current.expected,binding:desired})
      operation.outcome='committed'
    }catch(error){
      if(refusedPresetWrite(error)){operation.outcome='refused';operation.error=error}
    }
    await reconcileBinding(operation)
  }
  const revisionLabel=(number:number|string)=>t('Revision','Revisão')+' '+number
  return <div className="quickPresets">
    <section className="quickPresetCurrent" aria-label={t('Current session binding','Vínculo da sessão atual')}>
      <strong>{t('Current session binding','Vínculo da sessão atual')}</strong>
      <span>{reading&&!current?t('Reading session…','Lendo sessão…'):unverified?t('Session binding unverified','Vínculo da sessão não verificado'):
        !current&&view.session?t('Session binding unavailable','Vínculo da sessão indisponível'):
        currentBinding?[current?.presetName??currentBinding.preset,revisionLabel(current?.revisionNumber??currentBinding.revision),
          currentBinding.order,strategyLabel(currentBinding.strategy,t)].join(' · '):t('No preset bound','Nenhum preset vinculado')}</span>
      {unavailable&&<small>{t('The pinned revision or order scope is unavailable. Choose a saved revision or clear the binding.',
        'A revisão ou o escopo fixado está indisponível. Escolha uma revisão salva ou remova o vínculo.')}</small>}
      {currentBinding?.changes&&<small>{t('This chat also has switches or texts of its own, which are not shown here. Applying a revision replaces them.',
        'Esta conversa também tem chaves ou textos só dela, que não aparecem aqui. Aplicar uma revisão os substitui.')}</small>}
      {archived&&<small>{t('Archived session · Read-only','Sessão arquivada · Somente leitura')}</small>}
    </section>
    {notice&&<p role={notice.error?'alert':'status'} className="notice">{notice.text}</p>}
    {libraryRefresh&&<p role="status">{t('The revision was saved. The library list could not be refreshed.',
      'A revisão foi salva. Não foi possível atualizar a lista da biblioteca.')}</p>}
    {(saveRead||libraryRefresh)&&<button type="button" className="outline" disabled={locked} onClick={()=>void refreshLibrary()}>
      {t('Refresh preset library','Atualizar biblioteca de presets')}</button>}
    {unverified&&<button type="button" className="outline" disabled={busy||reading} onClick={()=>{
      if(bindingRead&&begin(true))void reconcileBinding(bindingRead)
      else if(!bindingRead)void load()
    }}>{t('Refresh session binding','Atualizar vínculo da sessão')}</button>}
    {!current&&!unverified&&!reading&&<button type="button" className="outline" onClick={()=>void load()}>{t('Refresh session','Atualizar sessão')}</button>}
    <fieldset disabled={locked} className="quickPresetChoices">
      <label className="editorField">{t('Saved preset','Preset salvo')}
        <select ref={focus} value={editor?.base.preset??''} onChange={event=>{
          const preset=items.find(item=>item.id===event.target.value)
          if(preset)void open({preset:preset.id,revision:preset.revision})
        }}>
          <option value="" disabled>{items.length?t('Choose a preset','Escolha um preset'):t('No saved presets','Nenhum preset salvo')}</option>
          {items.filter(item=>!item.archived||item.id===currentBinding?.preset||item.id===editor?.base.preset).map(item=>
            <option key={item.id} value={item.id}>{item.name}{item.archived?' · '+t('Archived','Arquivado'):''}</option>)}
        </select>
      </label>
      {editor&&<>
        <label className="editorField">{t('Saved revision','Revisão salva')}<select value={editor.base.revision}
          onChange={event=>void open({preset:editor.base.preset,revision:event.target.value})}>
          {editor.history.map(item=><option key={item.id} value={item.id}>{revisionLabel(item.number)}
            {item.id===editor.head?' · '+t('Latest','Atual'):' · '+t('Historical','Histórica')}</option>)}
        </select></label>
        <label className="editorField">{t('Order scope','Escopo da ordem')}<select value={order}
          onChange={event=>{if(discard()){setOrder(event.target.value);setDraft(editor.draft)}}}>
          {editor.draft.orders.map(scope=><option key={scope.id} value={scope.id}>{scope.id}</option>)}
        </select></label>
        <label className="editorField">{t('Binding strategy','Estratégia do vínculo')}<select value={strategy}
          onChange={event=>setStrategy(event.target.value as typeof strategy)}>
          {engineStrategies.map(item=><option key={item} value={item}>{strategyLabel(item,t)}</option>)}
        </select></label>
      </>}
    </fieldset>
    {editor&&draft&&<>
      {editor.archived?<p>{t('Archived preset · Read-only','Preset arquivado · Somente leitura')}</p>:
        editor.base.revision!==editor.head&&<p>{t('Historical revision · Read-only. It can still be applied to this session.',
          'Revisão histórica · Somente leitura. Ela pode ser aplicada a esta sessão.')}</p>}
      <p>{dirty?t('Unsaved module changes','Alterações de módulos não salvas'):t('Saved configuration','Configuração salva')}
        {' · '}{editor.draft.name} {' · '}{revisionLabel(editor.number)} {' · '}{order} {' · '}{strategyLabel(strategy,t)}</p>
      <div role="group" className="quickPresetActions" aria-label={t('Preset panel sections','Seções do painel de presets')}>
        <button type="button" className="outline" aria-pressed={tab==='modules'} onClick={()=>setTab('modules')}>{t('Modules','Módulos')}</button>
        <button type="button" className="outline" aria-pressed={tab==='activation'} onClick={()=>setTab('activation')}>{t('Preview activation','Prévia de ativação')}</button>
      </div>
      {tab==='modules'?<ModuleGroups editor={editor} draft={draft} order={order} t={t} disabled={readonly} change={setDraft}/>:
        <ActivationPanel editor={editor} draft={draft} order={order} dirty={dirty} t={t}
          selection={{strategy,change:setStrategy,configuration:current?.expected??''}} disabled={locked}/>}
      <div className="quickPresetActions">
        <button type="button" className="outline" disabled={readonly||!dirty} onClick={()=>void save()}>{t('Save revision','Salvar revisão')}</button>
        <button type="button" className="outline" disabled={locked||!dirty||!!saveRead}
          onClick={()=>setDraft(editor.draft)}>{t('Restore saved modules','Restaurar módulos salvos')}</button>
        {staleHead&&<button type="button" className="outline" disabled={locked} onClick={()=>void reopenHead()}>
          {t('Reopen latest revision','Reabrir revisão atual')}</button>}
        <button type="button" className="primary" disabled={noApply} onClick={()=>void bind(selected)}>
          {t('Apply to this session','Aplicar a esta sessão')}</button>
      </div>
    </>}
    <div className="quickPresetActions quickPresetLinks">
      {currentBinding&&<button type="button" className="outline" disabled={locked||archived||dirty||!!saveRead} onClick={()=>{
        if(window.confirm(t('Clear the preset for this session? Future turns will use the base prompt.',
          'Remover o preset desta sessão? Os próximos turnos usarão o prompt base.')))void bind(null)
      }}>{t('Clear session binding','Remover vínculo da sessão')}</button>}
      <button type="button" className="outline" disabled={busy||unverified} onClick={()=>studio(editor?.base)}>
        {t('Open in the preset editor','Abrir no editor de presets')}</button>
      <button type="button" className="outline" disabled={locked||archived||unavailable} onClick={inspect}>
        {t('Inspect bound prompt','Inspecionar prompt vinculado')}</button>
      <button type="button" className="outline" disabled={busy} onClick={close}>{t('Close presets','Fechar presets')}</button>
    </div>
  </div>
}
