import {useEffect,useMemo,useRef,useState,type ReactNode} from 'react'
import type {EngineBinding,EngineEditor,EngineLibraryItem,EngineModule,EngineRevision,View} from '@tavern/contracts'
import {api,RequestError} from './api.ts'
import {engineError} from './EnginePanels.tsx'
import {Icon} from './icons.tsx'
import {presetName,sectionName} from './preset-names.ts'
import {chatEditor,presetEditor,presetLibrary,readSessionBinding} from './preset-settings.ts'
import {idleReason,presetSections,pressSwitch} from './preset-switches.ts'
import {TextArea} from './TextArea.tsx'
import type {Translator} from './workspace.tsx'
import './chat-preset.css'

type Change={module:string;enabled:boolean}
type Undo={label:string;switches:Change[];texts:{module:string;template:string}[]}

/** Beside the chat on a computer, over it on a phone. */
function Shell({title,sheet,close,children}:{title:string;sheet:boolean;close:()=>void;children:ReactNode}){
  const dialog=useRef<HTMLDialogElement>(null)
  const leave=useRef(close)
  leave.current=close
  useEffect(()=>{
    if(sheet){
      const element=dialog.current!
      element.showModal()
      return()=>element.close()
    }
    const free=()=>!document.querySelector('dialog[open]')
    const escape=(event:KeyboardEvent)=>{if(event.key==='Escape'&&!event.isComposing&&!event.defaultPrevented&&free())leave.current()}
    const back=(event:Event)=>{if(!event.defaultPrevented&&free()){event.preventDefault();leave.current()}}
    window.addEventListener('keydown',escape)
    window.addEventListener('tavernback',back)
    return()=>{window.removeEventListener('keydown',escape);window.removeEventListener('tavernback',back)}
  },[sheet])
  return sheet?<dialog ref={dialog} className="chatPreset" aria-label={title} onCancel={event=>{event.preventDefault();close()}}>{children}</dialog>:
    <aside className="chatPreset" aria-label={title}>{children}</aside>
}

export default function ChatPreset({view,t,sheet,advanced,blocked,begin,end,acceptView,isDefault,useForNewChats,parameters,more,studio,close}:{
  view:View;t:Translator;sheet:boolean;advanced:boolean;blocked:boolean
  /** Holds the message box while a change is being saved. */
  begin:()=>boolean;end:(unverified:boolean)=>void;acceptView:(next:View)=>void
  isDefault:(binding:EngineBinding)=>boolean;useForNewChats:()=>void
  parameters:()=>void;more:()=>void;studio:(revision?:EngineRevision)=>void;close:()=>void
}){
  const binding=view.session?.configuration.preset??null
  const [items,setItems]=useState<EngineLibraryItem[]>([])
  const [stored,setEditor]=useState<EngineEditor>()
  const [pending,setPending]=useState<ReadonlyMap<string,boolean>>(new Map())
  const [saving,setSaving]=useState(false)
  const [note,setNote]=useState('')
  const [error,setError]=useState('')
  const [undo,setUndo]=useState<Undo>()
  const [search,setSearch]=useState('')
  const [onlyOn,setOnlyOn]=useState(false)
  const [open,setOpen]=useState<ReadonlySet<string>>(new Set())
  const [reading,setReading]=useState<string>()
  const [text,setText]=useState<string>()
  const waiting=useRef(new Map<string,boolean>())
  const holding=useRef(false)
  const timer=useRef<number|undefined>(undefined)
  const heading=useRef<HTMLHeadingElement>(null)
  const archived=!!view.session?.archived
  // What the chat uses: its revision with its own changes.
  const editor=useMemo(()=>stored&&binding&&stored.base.revision===binding.revision?chatEditor(stored,binding):undefined,[stored,binding])
  const native=binding?.strategy!=='compatibility'
  const off=blocked||archived||!editor
  const order=binding?.order??''
  const saved=useMemo(()=>new Map(editor?.draft.orders.find(scope=>scope.id===order)?.entries.map(row=>[row.module,row.enabled])),[editor,order])
  const on=useMemo(()=>new Map([...saved,...pending]),[saved,pending])
  const parts=useMemo(()=>editor&&presetSections(editor,order),[editor,order])
  const modules=useMemo(()=>new Map(editor?.draft.modules.map(module=>[module.id,module])),[editor])
  const named=(id:string)=>{const module=modules.get(id);return editor&&module?presetName(editor,module,t):id}

  useEffect(()=>{heading.current?.focus({preventScroll:true});void presetLibrary().then(setItems).catch(()=>{})},[])
  useEffect(()=>{
    let current=true
    if(!binding){setEditor(undefined);return}
    if(stored?.base.revision===binding.revision)return
    void presetEditor({preset:binding.preset,revision:binding.revision}).then(value=>{if(current)setEditor(value)})
      .catch(problem=>{if(current){setEditor(undefined);setError(engineError(problem,t))}})
    return()=>{current=false}
  },[binding?.preset,binding?.revision])

  const current=useRef(stored)
  current.current=stored
  /** The session and its preset as they are saved now. */
  async function reread(){
    const checked=await readSessionBinding(view.guard.branch,view.session?.id)
    const next=checked.target?.binding
    if(next&&next.revision!==current.current?.base.revision)setEditor(await presetEditor({preset:next.preset,revision:next.revision}))
    acceptView(checked.view)
    return checked.target?.expected
  }
  function hold(){
    if(holding.current)return true
    return holding.current=begin()
  }
  function release(unverified=false){
    holding.current=false
    end(unverified)
  }
  /** Something went wrong: show what the app has, not what was pressed. */
  async function failed(problem:unknown,text=false){
    waiting.current.clear()
    setPending(new Map());setNote('');setUndo(undefined)
    setError(problem instanceof Error&&problem.message==='unsupported-macro'?text?
      t('Not saved: the text uses macros the app does not know yet. What you wrote is still here.',
        'Não foi salvo: o texto usa macros que o app ainda não conhece. O que você escreveu continua aqui.'):
      t('This module uses macros the app does not know yet, so it stays off.','Este módulo usa macros que o app ainda não conhece, então continua desligado.'):
      problem instanceof Error&&problem.message==='stale'?
        t('This chat changed meanwhile. Try again.','Esta conversa mudou nesse meio-tempo. Tente de novo.'):engineError(problem,t))
    try{await reread();release()}
    catch{release(true)}
  }
  const expected=useRef(view.session?.configuration.id??'')
  if(!holding.current)expected.current=view.session?.configuration.id??''
  async function store(texts:{module:string;template:string}[]=[]){
    window.clearTimeout(timer.current)
    if(saving)return false
    const writing=!!texts.length
    setSaving(true)
    try{
      do{
        const batch=new Map(waiting.current)
        waiting.current.clear()
        await api('engine/adjust',{session:view.session!.id,expected:expected.current,
          switches:[...batch].map(([module,enabled])=>({module,enabled})),texts})
        texts=[]
        expected.current=await reread()??''
        setPending(new Map(waiting.current))
      }while(waiting.current.size)
      release()
      return true
    }catch(problem){await failed(problem,writing);return false}
    finally{setSaving(false)}
  }
  const storing=useRef(store)
  storing.current=store
  // Closing the panel right after a press keeps the press.
  useEffect(()=>()=>{if(waiting.current.size)void storing.current()},[])

  function change(switches:Change[],message:string,back?:Undo){
    if(off||!switches.length||!hold())return
    for(const row of switches)waiting.current.set(row.module,row.enabled)
    setPending(current=>new Map([...current,...switches.map(row=>[row.module,row.enabled] as const)]))
    setError('');setNote(message);setUndo(back)
    window.clearTimeout(timer.current)
    // Several presses in a row are one change.
    timer.current=window.setTimeout(()=>void storing.current(),500)
  }
  function press(module:EngineModule,enabled:boolean){
    if(!editor)return
    const switches=pressSwitch(editor.draft,on,module.id,enabled,native)
    const also=switches.filter(row=>row.module!==module.id)
    const list=(value:boolean)=>also.filter(row=>row.enabled===value).map(row=>named(row.module)).join(', ')
    const together=[list(false)&&t('Turned off with it','Desligado junto')+': '+list(false),
      list(true)&&t('Turned on with it','Ligado junto')+': '+list(true)].filter(Boolean).join(' · ')
    change(switches,named(module.id)+' · '+(enabled?t('on','ligado'):t('off','desligado'))+(together?'. '+together:''),
      {label:named(module.id),switches:switches.map(row=>({module:row.module,enabled:!!on.get(row.module)})),texts:[]})
  }
  function takeBack(){
    if(!undo)return
    const message=undo.label+' · '+t('undone','desfeito')
    if(undo.texts.length)void write(undo.texts,message)
    else change(undo.switches,message)
  }
  /** Whether it was saved. When it was not, the text stays in its field. */
  async function write(texts:{module:string;template:string}[],message:string,back?:Undo){
    if(off||saving||!hold())return false
    setError('');setNote(message);setUndo(back)
    return store(texts)
  }
  async function keep(){
    if(off||saving||waiting.current.size||!leaveText()||!hold())return
    setError('');setUndo(undefined);setSaving(true)
    try{
      const request={session:view.session!.id,expected:expected.current}
      try{await api('engine/keep',request)}
      catch(problem){
        if(!(problem instanceof RequestError)||problem.message!=='preset-changed')throw problem
        if(!window.confirm(t('The preset was edited after this chat took it. If you go on, the texts changed here replace those of the preset, and this chat takes its other newer texts. Go on?',
          'O preset foi editado depois que esta conversa o pegou. Se continuar, os textos mudados aqui substituem os do preset, e esta conversa recebe os outros textos mais novos dele. Continuar?'))){release();return}
        await api('engine/keep',{...request,replace:true})
      }
      await reread()
      setText(undefined)
      setNote(t('Saved in the preset','Guardado no preset'))
      release()
    }catch(problem){await failed(problem)}
    finally{setSaving(false)}
  }
  async function choose(id:string){
    const item=items.find(value=>value.id===id)
    if(archived||blocked||saving||waiting.current.size||!leaveText()||!hold())return
    setError('');setUndo(undefined);setSaving(true)
    try{
      let next:EngineBinding|null=null
      if(item){
        const value=await presetEditor({preset:item.id,revision:item.revision})
        // SillyTavern keeps the order in use under this ID.
        const scope=value.draft.orders.find(row=>row.id==='100001')??value.draft.orders[0]!
        next={...value.base,order:scope.id,strategy:'native'}
      }
      await api('engine/bind',{kind:'session',target:view.session!.id,expected:expected.current,binding:next})
      if(!next)setEditor(undefined)
      await reread()
      setNote(item?item.name:t('No preset','Sem preset'))
      release()
    }catch(problem){await failed(problem)}
    finally{setSaving(false)}
  }
  const unsaved=reading!==undefined&&text!==undefined&&text!==(modules.get(reading)?.template??'')
  function leaveText(){
    return !unsaved||window.confirm(t('Discard the text you changed?','Descartar o texto que você mudou?'))
  }
  function leave(){if(leaveText())close()}
  function read(id:string){
    if(!leaveText())return
    setReading(current=>current===id?undefined:id);setText(undefined)
  }

  const query=search.trim().toLocaleLowerCase()
  const shown=(module:EngineModule)=>(!onlyOn||!!on.get(module.id))&&
    (!query||[named(module.id),module.name].some(value=>value.toLocaleLowerCase().includes(query)))
  function row(module:EngineModule,fixed=false){
    const enabled=!!on.get(module.id),macros=editor?.unsupported?.[module.id]
    const idle=editor&&!fixed?idleReason(editor.draft,on,module,native):undefined
    const label=named(module.id),expanded=reading===module.id
    const value=expanded&&text!==undefined?text:module.template??''
    const why=[macros&&!enabled&&t('Uses macros the app does not know yet','Usa macros que o app ainda não conhece')+': '+macros.map(name=>'{{'+name+'}}').join(', '),
      idle&&(idle.kind==='needs'?t('Has no effect without','Não tem efeito sem'):t('Has no effect: this one takes its place','Não tem efeito: este vale no lugar'))+': '+named(idle.module)].filter(Boolean).join(' ')
    return <li key={module.id}>
      <div className="presetRow">
        {module.kind==='template'?<button type="button" className="presetRowName" aria-expanded={expanded} onClick={()=>read(module.id)}>{label}</button>:
          <span className="presetRowName">{label}</span>}
        {!fixed&&<label className="presetSwitch"><input type="checkbox" role="switch" checked={enabled} aria-label={label}
          disabled={off||!!macros&&!enabled} onChange={event=>press(module,event.target.checked)}/><i aria-hidden="true"/></label>}
      </div>
      {why&&<small className="presetWhy">{why}</small>}
      {expanded&&<div className="presetText">
        <TextArea t={t} label={t('Text of','Texto de')+' '+label} value={value} maxLength={32768} readOnly={fixed||off} rows={8}
          onChange={event=>setText(event.target.value)}/>
        {!fixed&&<div className="presetTextActions">
          <button type="button" className="primary" disabled={off||saving||!unsaved} onClick={()=>{
            const before=module.template??''
            void write([{module:module.id,template:value}],label+' · '+t('text saved','texto salvo'),
              {label,switches:[],texts:[{module:module.id,template:before}]}).then(saved=>{if(saved)setText(undefined)})
          }}>{t('Save text','Salvar texto')}</button>
          <button type="button" className="outline" disabled={!unsaved} onClick={()=>setText(undefined)}>{t('Cancel','Cancelar')}</button>
        </div>}
      </div>}
    </li>
  }
  const title=t('Preset of this chat','Preset desta conversa')
  const found=parts?.sections.map(section=>({...section,modules:section.modules.filter(shown)})).filter(section=>section.modules.length)??[]
  const choices=items.filter(item=>!item.archived||item.id===binding?.preset)
  return <Shell title={title} sheet={sheet} close={leave}>
    <header className="presetHead"><Icon name="layers"/><h2 ref={heading} tabIndex={-1}>{title}</h2>
      <button type="button" className="icon" aria-label={t('Close preset','Fechar preset')} onClick={leave}><Icon name="close"/></button></header>
    <div className="presetBody">
      <label className="editorField presetPick">{t('Preset','Preset')}<select value={binding?.preset??''} disabled={blocked||archived||saving||!!pending.size}
        onChange={event=>void choose(event.target.value)}>
        <option value="">{t('No preset','Sem preset')}</option>
        {binding&&!choices.some(item=>item.id===binding.preset)&&<option value={binding.preset}>{view.presetStatus?.name??binding.preset}</option>}
        {choices.map(item=><option key={item.id} value={item.id}>{item.name}</option>)}
      </select></label>
      {archived&&<p>{t('This campaign is archived, so its preset can only be read.','Esta campanha está arquivada, então o preset só pode ser lido.')}</p>}
      {blocked&&!archived&&!saving&&!pending.size&&<p role="status">{t('Wait for the reply to finish to change the preset.','Espere a resposta terminar para mudar o preset.')}</p>}
      {error&&<p role="alert" className="notice">{error}</p>}
      {!binding&&<p>{t('Without a preset the AI gets only the basic instructions, the character and the story. Choose one above to have modules to turn on and off.',
        'Sem preset, a IA recebe só as instruções básicas, o personagem e a história. Escolha um acima para ter módulos para ligar e desligar.')}</p>}
      {editor&&parts&&<>
        <div className="presetFind">
          <input type="search" value={search} placeholder={t('Search modules','Buscar módulos')} aria-label={t('Search modules','Buscar módulos')}
            onChange={event=>setSearch(event.target.value)}/>
          <button type="button" className="outline" aria-pressed={onlyOn} onClick={()=>setOnlyOn(!onlyOn)}>{t('Only on','Só ligados')}</button>
        </div>
        {!found.length&&<p role="status">{t('No module found.','Nenhum módulo encontrado.')}</p>}
        {found.map(section=>{
          const all=parts.sections.find(item=>item.id===section.id)!.modules
          const list=<ul className="presetRows">{section.modules.map(module=>row(module))}</ul>
          if(section.title===null)return <div key="first">{list}</div>
          const name=sectionName(editor,section.id,section.title,t),unfolded=!!query||onlyOn||open.has(section.id)
          return <section key={section.id} aria-label={name}>
            <button type="button" className="presetSection" aria-expanded={unfolded} disabled={!!query||onlyOn} onClick={()=>setOpen(current=>{
              const next=new Set(current)
              if(!next.delete(section.id))next.add(section.id)
              return next
            })}><span>{name}</span><small>{all.filter(module=>on.get(module.id)).length} {t('of','de')} {all.length}</small><Icon name="right"/></button>
            {unfolded&&list}
          </section>
        })}
        {!query&&!onlyOn&&!!parts.fixed.length&&<details className="presetFixed"><summary>{t('Fixed parts','Partes fixas')} <small>{parts.fixed.length}</small></summary>
          <p>{t('The character, the history and the rules that keep the replies whole. They have no switch here.',
            'O personagem, o histórico e as regras que mantêm as respostas inteiras. Elas não têm chave aqui.')}</p>
          <ul className="presetRows">{parts.fixed.map(module=>row(module,true))}</ul></details>}
      </>}
      <div className="presetLinks">
        {binding?.changes&&!archived&&<><p>{t('What you changed is kept in this chat only.','O que você mudou fica só nesta conversa.')}</p>
          <button type="button" className="outline" disabled={off||saving||!!pending.size} onClick={()=>void keep()}>
            {t('Save these changes in the preset','Guardar estas mudanças no preset')}</button></>}
        {binding&&!isDefault(binding)&&!archived&&<button type="button" className="outline" disabled={blocked||saving||!!pending.size} onClick={useForNewChats}>
          {t('Use like this in new chats','Usar assim nas novas conversas')}</button>}
        <button type="button" className="outline" disabled={blocked||saving||!!pending.size} onClick={()=>{if(leaveText())parameters()}}>
          <Icon name="sliders"/>{t('Temperature and reply size','Temperatura e tamanho da resposta')}</button>
        {advanced&&<button type="button" className="outline" disabled={blocked||saving||!!pending.size} onClick={()=>{if(leaveText())more()}}>{t('Revisions and preview','Revisões e prévia')}</button>}
        <button type="button" className="outline" disabled={blocked||saving||!!pending.size} onClick={()=>{if(leaveText())studio(editor?.base)}}>{t('Open in the preset editor','Abrir no editor de presets')}</button>
      </div>
    </div>
    <footer className="presetFoot" data-shown={!!note}>
      <p role="status">{note&&<><strong>{note}</strong><small>{saving||pending.size?t('Saving…','Salvando…'):t('Counts from the next message of this chat','Vale a partir da próxima mensagem desta conversa')}</small></>}</p>
      {undo&&<button type="button" className="outline" disabled={off||saving} onClick={takeBack}><Icon name="undo"/>{t('Undo','Desfazer')}</button>}
    </footer>
  </Shell>
}
