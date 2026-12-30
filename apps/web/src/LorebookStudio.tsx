import {TextArea} from './TextArea.tsx'
import {useEffect,useLayoutEffect,useRef,useState,type ReactNode} from 'react'
import {defaultStudioLoreSettings,loreBudgetLimit,studioDialects,studioFilterKinds,studioFilterStates,type StudioFilterItem,studioPositions,studioRoles,studioRuntimeTriggers,studioSources,studioTriggers,unavailableTriggers,type StudioBinding,type StudioCatalog,
  type StudioDialect,type StudioEditor,type StudioEntry,type StudioExport,type StudioLoreSettings,type StudioNotice,type StudioReview,
  type StudioRules,type StudioSummary,type StudioTarget} from '@tavern/contracts'
import {api,RequestError} from './api.ts'
import {saveFile} from './platform.ts'
import {removeItems} from './removal.ts'
import type {Translator} from './workspace.tsx'
import './lorebook-studio.css'
import {LoreSimulator} from './LoreSimulator.tsx'

type Props={t:Translator;toolbar:ReactNode;canLeave:()=>boolean;dirtyChanged:(dirty:boolean)=>void;
  /** The settings of a chat changed; without an id, of any chat. */
  sessionSaved:(id?:string)=>Promise<void>}
type DraftEntry={key:string;value:StudioEntry;advanced?:Record<string,unknown>}
type Draft={name?:string|undefined;description?:string|undefined;entries:DraftEntry[]}
const path='lorebooks/'
const query=(resource:string,params:Record<string,string>)=>path+resource+'?'+new URLSearchParams(params)
const title=(name:string|undefined,t:Translator)=>name||t('Untitled lorebook','Livro sem título')
const format=(dialect:StudioDialect)=>dialect==='sillytavern-1.19.1'?'SillyTavern 1.19.1':dialect==='card-v2'?'Character Card V2':'Character Card V3'
const entryCount=(count:number,t:Translator)=>count+' '+(count===1?t('entry','entrada'):t('entries','entradas'))
const target=(book:StudioSummary)=>({book:book.id,expectedRevision:book.revision,epoch:book.epoch})
const fromEditor=(editor:StudioEditor):Draft=>({name:editor.name,description:editor.description,
  entries:editor.entries.map(({advanced,...value})=>({key:value.id,value,advanced}))})
function move<T>(items:T[],index:number,offset:number){
  const next=[...items],other=index+offset
  const item=next[index]!
  next[index]=next[other]!
  next[other]=item
  return next
}

function Format({dialect,set,t}:{dialect:StudioDialect;set:(value:StudioDialect)=>void;t:Translator}){
  return <label>{t('JSON format','Formato JSON')}<select value={dialect} onChange={event=>set(event.target.value as StudioDialect)}>
    {studioDialects.map(item=><option key={item} value={item}>{format(item)}</option>)}
  </select></label>
}
function Diagnostics({items,t}:{items:StudioNotice[];t:Translator}){
  if(!items.length)return null
  const names:Record<string,string>={
    'unsupported-value':t('Unsupported rule retained as data','Regra incompatível mantida como dado'),
    'inert-default':t('Inactive default retained as data','Padrão inativo mantido como dado'),
    'unmapped-fields':t('Unmapped metadata','Metadados sem mapeamento'),
    'private-data-removed':t('Private data removed','Dados privados removidos'),
    'scripts-removed':t('Scripts removed','Scripts removidos'),
    'no-target-field':t('Field omitted in this format','Campo omitido neste formato'),
    'required-target-field':t('Required field missing','Campo obrigatório ausente'),
    'target-default':t('Default supplied for required field','Valor padrão aplicado a campo obrigatório')
  }
  return <details open={items.length<=5}><summary>{t('Diagnostics','Diagnósticos')} ({items.length})</summary>
    <ul className="loreDiagnostics">{items.map(({path,reason},index)=><li key={index}>{names[reason]} <code>{path}</code></li>)}</ul>
  </details>
}
function Metadata({value,t}:{value:Record<string,unknown>;t:Translator}){
  return <details><summary>{t('Preserved metadata','Metadados preservados')}</summary><pre>{JSON.stringify(value,null,2)}</pre></details>
}
type Status=StudioEditor['runtime'][string]
function RuntimeStatus({status,triggers,t}:{status:Status|undefined;triggers:readonly string[]|undefined;t:Translator}){
  if(!status)return null
  if(!status.unsupported&&unavailableTriggers(triggers))return <small role="note">{t(
    'Saved entry stays inactive: it only runs on impersonate or quiet generations, which do not use runtime lore',
    'Entrada salva permanece inativa: só roda em gerações de interpretar usuário ou silenciosas, que não usam lore em runtime')}</small>
  if(!status.unsupported)return <small>{t('Saved entry: active rules','Entrada salva: regras ativas')}</small>
  if(status.blocking.length===1&&/\/character_?filter$/i.test(status.blocking[0]!))return <small role="note">{t(
    'Saved entry stays inactive: its filter uses SillyTavern tags that cannot be identified here. Choose the tags again in “Who it applies to”.',
    'Entrada salva permanece inativa: o filtro usa etiquetas do SillyTavern que não podem ser identificadas aqui. Escolha as etiquetas de novo em “Para quem vale”.')}</small>
  const kinds={placement:t('placement','posicionamento'),regex:t('regular expression','expressão regular'),
    metadata:t('unknown metadata','metadados desconhecidos'),rule:t('advanced rule','regra avançada')}
  return <small role="note">{t('Saved entry stays inactive','Entrada salva permanece inativa')} ({kinds[status.unsupported]}):
    {' '}{status.blocking.map((path,index)=><code key={path}>{index?', ':''}{path}</code>)}</small>
}
const fold=(name:string)=>name.normalize('NFKC').trim().toLowerCase()
function Filter({items,options,set,t}:{items:readonly StudioFilterItem[];options:StudioCatalog['filters']|undefined;set:(items:StudioFilterItem[])=>void;t:Translator}){
  const kinds={character:t('Character','Personagem'),tag:t('Character tag','Etiqueta do personagem'),persona:t('Persona','Persona')}
  const states={oneOf:t('Any of these','Um destes'),required:t('Required','Obrigatório'),excluded:t('Excluded','Excluído')}
  const first=(type:StudioFilterItem['type'])=>options?.[type][0]?.value
  const start=studioFilterKinds.find(first)
  const change=(index:number,patch:Partial<StudioFilterItem>)=>set(items.map((item,at)=>at===index?{...item,...patch}:item))
  return <fieldset className="loreGroup"><legend>{t('Who it applies to','Para quem vale')}</legend>
    <p>{t('With no filter, the entry works with every character and persona.','Sem filtro, a entrada vale com qualquer personagem e persona.')}</p>
    {items.map((item,index)=>{
      const known=options?.[item.type].find(option=>fold(option.value)===fold(item.name))
      const label=t('Filter','Filtro')+' '+(index+1)
      return <div key={index} className="loreFilter" role="group" aria-label={label}>
        <label>{t('Kind','Tipo')}<select value={item.type} onChange={event=>{
          const type=event.target.value as StudioFilterItem['type']
          change(index,{type,name:first(type)??item.name})
        }}>{studioFilterKinds.map(kind=><option key={kind} value={kind} disabled={kind!==item.type&&!first(kind)}>{kinds[kind]}</option>)}</select></label>
        <label>{t('Name','Nome')}<select value={item.name} onChange={event=>change(index,{name:event.target.value})}>
          {!known&&<option value={item.name}>{item.name} ({t('not in the library','não está na biblioteca')})</option>}
          {options?.[item.type].map(option=><option key={option.value} value={option===known?item.name:option.value}>{option.label}</option>)}
        </select></label>
        <label>{t('Rule','Regra')}<select value={item.state} onChange={event=>change(index,{state:event.target.value as StudioFilterItem['state']})}>
          {studioFilterStates.map(state=><option key={state} value={state}>{states[state]}</option>)}</select></label>
        <button className="outline" type="button" aria-label={t('Remove','Remover')+' '+label} onClick={()=>set(items.filter((_,at)=>at!==index))}>{t('Remove','Remover')}</button>
      </div>
    })}
    {start?<button className="outline" type="button" disabled={items.length>=256}
      onClick={()=>set([...items,{type:start,name:first(start)!,state:'oneOf'}])}>{t('Add filter','Adicionar filtro')}</button>:
      <p>{t('Add a character or persona to the library to use filters.','Adicione um personagem ou uma persona à biblioteca para usar filtros.')}</p>}
  </fieldset>
}
const optionalNumber=(value:string)=>value===''?null:Number(value)
function Rules({entry,change,dialect,options,t}:{options:StudioCatalog['filters']|undefined;entry:StudioEntry;change:(patch:Partial<StudioEntry>)=>void;dialect:StudioDialect;t:Translator}){
  const rules=entry.rules??{}
  const set=(patch:Partial<StudioRules>)=>change({rules:{...rules,...patch}})
  const check=(key:'groupOverride'|'excludeRecursion'|'preventRecursion'|'ignoreBudget'|'useProbability'|typeof studioSources[number],label:string)=>
    <label className="loreCheck"><input type="checkbox" checked={rules[key]===true} onChange={event=>set({[key]:event.target.checked})}/>{label}</label>
  const inherit=(key:'caseSensitive'|'matchWholeWords'|'useGroupScoring',label:string)=><label>{label}
    <select value={rules[key]===undefined||rules[key]===null?'':String(rules[key])}
      onChange={event=>set({[key]:event.target.value===''?null:event.target.value==='true'})}>
      <option value="">{t('Use default','Usar padrão')}</option><option value="true">{t('Yes','Sim')}</option><option value="false">{t('No','Não')}</option>
    </select></label>
  const nullable=(key:'scanDepth'|'sticky'|'cooldown'|'delay',label:string,max:number)=><label>{label}
    <input type="number" min={0} max={max} step={1} value={rules[key]??''} placeholder={t('Default','Padrão')}
      onChange={event=>set({[key]:optionalNumber(event.target.value)})}/></label>
  const triggers=rules.triggers??[]
  const triggerNames=[t('Normal','Normal'),t('Continue','Continuar'),t('Impersonate','Interpretar usuário'),t('Swipe','Alternativa'),
    t('Regenerate','Regenerar'),t('Quiet','Silenciosa')]
  const sourceNames=[t('Persona description','Descrição da persona'),t('Character description','Descrição do personagem'),
    t('Character personality','Personalidade do personagem'),t('Character depth prompt','Prompt de profundidade do personagem'),
    t('Scenario','Cenário'),t('Creator notes','Notas do criador')]
  const logic=[t('Any secondary (AND ANY)','Qualquer secundária (AND ANY)'),t('Not all secondary (NOT ALL)','Nem todas as secundárias (NOT ALL)'),
    t('No secondary (NOT ANY)','Nenhuma secundária (NOT ANY)'),t('All secondary (AND ALL)','Todas as secundárias (AND ALL)')]
  const recursionLevel=rules.delayUntilRecursion===true?1:rules.delayUntilRecursion===false||rules.delayUntilRecursion===undefined?0:rules.delayUntilRecursion
  return <details className="loreAdvanced"><summary>{t('Advanced activation','Ativação avançada')}</summary>
    <p>{t('Keys written as /pattern/flags are regular expressions, checked in linear time. Other keys match literally.',
      'Chaves no formato /padrão/flags são expressões regulares, verificadas em tempo linear. As demais correspondem literalmente.')}</p>
    {dialect==='card-v3'&&<label className="loreCheck"><input type="checkbox" checked={entry.useRegex===true}
      onChange={event=>change({useRegex:event.target.checked})}/>{t('Treat every key as a regular expression','Tratar todas as chaves como expressões regulares')}</label>}
    <Filter items={entry.filter??[]} options={options} set={filter=>change({filter})} t={t}/>
    <fieldset className="loreGroup"><legend>{t('Matching','Correspondência')}</legend><div className="loreFields">
      <label>{t('Secondary logic','Lógica secundária')}<select value={rules.selectiveLogic??0}
        onChange={event=>set({selectiveLogic:Number(event.target.value)})}>{logic.map((label,index)=><option key={index} value={index}>{label}</option>)}</select></label>
      {inherit('caseSensitive',t('Case sensitive','Diferenciar maiúsculas'))}{inherit('matchWholeWords',t('Whole words','Palavras inteiras'))}
      {nullable('scanDepth',t('Scan depth (messages)','Profundidade de busca (mensagens)'),128)}</div>
      <p>{t('Also scan','Buscar também em')}</p><div className="loreFields">{studioSources.map((key,index)=><span key={key}>{check(key,sourceNames[index]!)}</span>)}</div>
      <p>{t('Generation types (none selected means all)','Tipos de geração (nenhum marcado significa todos)')}</p>
      <div className="loreFields">{studioTriggers.map((key,index)=><label key={key} className="loreCheck"><input type="checkbox" checked={triggers.includes(key)}
        onChange={event=>set({triggers:event.target.checked?[...triggers,key]:triggers.filter(item=>item!==key)})}/>{triggerNames[index]}
        {!studioRuntimeTriggers.includes(key)&&<small> ({t('unavailable at runtime','indisponível no runtime')})</small>}</label>)}</div>
      {unavailableTriggers(triggers)&&<p role="note">{t('Only generation types that do not use runtime lore are selected, so this entry will not activate. The setting is kept for export.',
        'Só estão marcados tipos de geração que não usam lore em runtime, então esta entrada não será ativada. A configuração é mantida na exportação.')}</p>}
    </fieldset>
    <fieldset className="loreGroup"><legend>{t('Chance and groups','Chance e grupos')}</legend><div className="loreFields">
      {check('useProbability',t('Use probability','Usar probabilidade'))}
      <label>{t('Probability (%)','Probabilidade (%)')}<input type="number" min={0} max={100} value={rules.probability??100}
        onChange={event=>set({probability:event.target.value===''?100:Number(event.target.value)})}/></label>
      <label>{t('Inclusion groups (comma-separated)','Grupos de inclusão (separados por vírgula)')}<input value={rules.group??''} maxLength={1024}
        onChange={event=>set({group:event.target.value})}/></label>
      <label>{t('Group weight','Peso no grupo')}<input type="number" min={0} value={rules.groupWeight??100}
        onChange={event=>set({groupWeight:event.target.value===''?100:Number(event.target.value)})}/></label>
      {check('groupOverride',t('Prioritize in group','Priorizar no grupo'))}{inherit('useGroupScoring',t('Group scoring','Pontuação do grupo'))}</div>
    </fieldset>
    <fieldset className="loreGroup"><legend>{t('Timing, recursion and budget','Tempo, recursão e orçamento')}</legend><div className="loreFields">
      {nullable('sticky',t('Sticky (messages)','Persistência (mensagens)'),100000)}{nullable('cooldown',t('Cooldown (messages)','Recarga (mensagens)'),100000)}
      {nullable('delay',t('Delay (messages)','Atraso (mensagens)'),100000)}
      <label>{t('Only from recursion level (0 = off)','Só a partir do nível de recursão (0 = desligado)')}<input type="number" min={0} max={10} value={recursionLevel}
        onChange={event=>set({delayUntilRecursion:event.target.value===''?0:Number(event.target.value)})}/></label>
      {check('excludeRecursion',t('Cannot be activated by recursion','Não pode ser ativada por recursão'))}
      {check('preventRecursion',t('Does not trigger recursion','Não dispara recursão'))}
      {check('ignoreBudget',t('Ignore lore budget','Ignorar orçamento de lore'))}</div>
    </fieldset>
  </details>
}
function RuntimeSettings({value,set,t}:{value:StudioLoreSettings;set:(next:StudioLoreSettings)=>void;t:Translator}){
  const {budget,recursion}=value
  const integer=(text:string,fallback:number)=>text===''?fallback:Math.max(0,Math.trunc(Number(text)))
  return <details className="loreAdvanced"><summary>{t('Runtime settings: budget, depth and recursion','Configurações de execução: orçamento, profundidade e recursão')}</summary>
    <div className="loreFields">
      <label>{t('Budget type','Tipo de orçamento')}<select value={budget.kind} onChange={event=>set({...value,budget:event.target.value==='percent'?
        defaultStudioLoreSettings.budget:{kind:'tokens',tokens:2048}})}>
        <option value="tokens">{t('Fixed tokens','Tokens fixos')}</option><option value="percent">{t('Share of available context','Parte do contexto disponível')}</option>
      </select></label>
      {budget.kind==='tokens'?<label>{t('Lore budget (tokens)','Orçamento de lore (tokens)')}<input type="number" min={0} max={loreBudgetLimit} value={budget.tokens}
        onChange={event=>set({...value,budget:{kind:'tokens',tokens:integer(event.target.value,0)}})}/></label>:<>
        <label>{t('Share of available context (%)','Parte do contexto disponível (%)')}<input type="number" min={0} max={100} value={budget.percent}
          onChange={event=>set({...value,budget:{...budget,percent:Math.min(100,integer(event.target.value,0))}})}/></label>
        <label>{t('Token cap (0 = none)','Limite de tokens (0 = nenhum)')}<input type="number" min={0} max={loreBudgetLimit} value={budget.cap}
          onChange={event=>set({...value,budget:{...budget,cap:integer(event.target.value,0)}})}/></label></>}
      <label>{t('Default scan depth (messages)','Profundidade de busca padrão (mensagens)')}<input type="number" min={0} max={128}
        value={value.scanDepth??''} placeholder="6" onChange={event=>set({...value,scanDepth:event.target.value===''?null:Math.min(128,integer(event.target.value,0))})}/></label>
      <label className="loreCheck"><input type="checkbox" checked={recursion.enabled}
        onChange={event=>set({...value,recursion:{enabled:event.target.checked,maxSteps:Math.max(1,recursion.maxSteps)}})}/>{t('Recursive scanning','Busca recursiva')}</label>
      <label>{t('Maximum recursion steps','Máximo de passos de recursão')}<input type="number" min={1} max={10} value={recursion.maxSteps} disabled={!recursion.enabled}
        onChange={event=>set({...value,recursion:{...recursion,maxSteps:Math.min(10,Math.max(1,integer(event.target.value,1)))}})}/></label>
    </div>
    <p>{t('Budget never exceeds the prompt input left after output. Book and entry scan depths take precedence.',
      'O orçamento nunca excede a entrada disponível após a saída. Profundidades do livro e da entrada têm precedência.')}</p>
  </details>
}
function Entry({entry,change,dialect,options,t}:{options:StudioCatalog['filters']|undefined;entry:StudioEntry;change:(patch:Partial<StudioEntry>)=>void;dialect:StudioDialect;t:Translator}){
  const flag=(key:'enabled'|'constant'|'selective',label:string)=><label>{label}
    <select value={entry[key]===undefined?'':String(entry[key])} onChange={event=>change({[key]:event.target.value===''?undefined:event.target.value==='true'})}>
      <option value="">{t('Unspecified','Não definido')}</option><option value="true">{t('Yes','Sim')}</option><option value="false">{t('No','Não')}</option>
    </select></label>
  const number=(key:'order'|'depth',label:string)=><label>{label}<input type="number" step={key==='depth'?1:'any'} min={key==='depth'?0:undefined}
    value={entry[key]??''} onChange={event=>change({[key]:event.target.value===''?undefined:event.target.valueAsNumber})}/></label>
  const choices=[t('Before character','Antes do personagem'),t('After character','Depois do personagem'),t('Start of author’s note','Início da nota do autor'),
    t('End of author’s note','Fim da nota do autor'),t('At depth','Na profundidade'),t('Start of examples','Início dos exemplos'),t('End of examples','Fim dos exemplos')]
  const roles=[t('System','Sistema'),t('User','Usuário'),t('Assistant','Assistente')]
  return <>
    <label>{t('Entry label','Rótulo da entrada')}<input value={entry.comment??''} onChange={event=>change({comment:event.target.value})}/></label>
    <label>{t('Primary keys, one per line','Chaves primárias, uma por linha')}<TextArea t={t} label={t('Primary keys, one per line','Chaves primárias, uma por linha')} rows={2} value={entry.keys.join('\n')}
      onChange={event=>change({keys:event.target.value?event.target.value.split('\n'):[]})}/></label>
    <label>{t('Secondary keys, one per line','Chaves secundárias, uma por linha')}<TextArea t={t} label={t('Secondary keys, one per line','Chaves secundárias, uma por linha')} rows={2} value={entry.secondaryKeys?.join('\n')??''}
      onChange={event=>change({secondaryKeys:event.target.value?event.target.value.split('\n'):[]})}/></label>
    <label>{t('Content','Conteúdo')}<TextArea t={t} label={t('Content','Conteúdo')} rows={5} value={entry.content} onChange={event=>change({content:event.target.value})}/></label>
    <div className="loreFields">{flag('enabled',t('Enable intent','Intenção de habilitar'))}{flag('constant',t('Constant','Constante'))}
      {flag('selective',t('Selective','Seletiva'))}{number('order',t('Order','Ordem'))}
      <label>{t('Placement','Posicionamento')}<select value={entry.position??''} onChange={event=>change({position:(event.target.value||undefined) as StudioEntry['position']})}>
        <option value="">{t('Unspecified','Não definido')}</option>
        {studioPositions.map((item,index)=><option key={item} value={item}>{choices[index]}</option>)}</select></label>
      <label>{t('Role','Papel')}<select value={entry.role??''} onChange={event=>change({role:(event.target.value||undefined) as StudioEntry['role']})}>
        <option value="">{t('Unspecified','Não definido')}</option>{studioRoles.map((item,index)=><option key={item} value={item}>{roles[index]}</option>)}</select></label>
      {number('depth',t('Depth','Profundidade'))}</div>
    {entry.position?.startsWith('authors-note')&&<p>{t(
      'Follows the author’s note of the chat, with its place and role. In a chat without a note it goes 4 messages before the end; with the note turned off it is left out.',
      'Acompanha a nota do autor do chat, com a posição e o papel dela. Em um chat sem nota, entra 4 mensagens antes do fim; com a nota desligada, fica de fora.')}</p>}
    <Rules entry={entry} change={change} dialect={dialect} options={options} t={t}/>
  </>
}

export default function LorebookStudio({t,toolbar,canLeave,dirtyChanged,sessionSaved}:Props){
  const [catalog,setCatalog]=useState<StudioCatalog>()
  const [panel,setPanel]=useState<'library'|'import'|'bindings'|'simulate'>('library')
  const [filter,setFilter]=useState('')
  const [archived,setArchived]=useState(false)
  const [editor,setEditor]=useState<StudioEditor>()
  const [draft,setDraft]=useState<Draft>()
  const [dirty,setDirty]=useState(false)
  const [expanded,setExpanded]=useState('')
  const [file,setFile]=useState<File>()
  const [cardId,setCardId]=useState('')
  const [dialect,setDialect]=useState<StudioDialect>('sillytavern-1.19.1')
  const [review,setReview]=useState<StudioReview>()
  const [attach,setAttach]=useState(true)
  const [replace,setReplace]=useState('')
  const [ack,setAck]=useState(false)
  const [exportDialect,setExportDialect]=useState<StudioDialect>('sillytavern-1.19.1')
  const [projection,setProjection]=useState<StudioExport>()
  const [exportAck,setExportAck]=useState(false)
  const [bindingTarget,setBindingTarget]=useState<StudioTarget>()
  const [binding,setBinding]=useState<StudioBinding>()
  const [picking,setPicking]=useState<StudioEditor>()
  const [pinRevision,setPinRevision]=useState('')
  // The books are read as soon as the screen opens. Until then no button may look ready, or a press on it is lost.
  const [busy,setBusy]=useState(true)
  const [error,setError]=useState('')
  const [status,setStatus]=useState('')
  const mounted=useRef(false),working=useRef(false),heading=useRef<HTMLHeadingElement>(null),alert=useRef<HTMLParagraphElement>(null)
  const focusEditor=useRef(false)
  const refresh=async()=>setCatalog(await api<StudioCatalog>('lorebooks'))
  async function run(task:()=>Promise<void>){
    if(working.current)return
    working.current=true
    setBusy(true);setError('');setStatus('')
    try{await task()}catch(reason){setError(reason instanceof RequestError?reason.message:'invalid-request')}
    finally{working.current=false;setBusy(false)}
  }
  useEffect(()=>{
    mounted.current=true
    void run(refresh)
    return ()=>{mounted.current=false}
  },[])
  useLayoutEffect(()=>{
    dirtyChanged(dirty||!!review||busy)
    return ()=>dirtyChanged(false)
  },[dirty,review,busy,dirtyChanged])
  useLayoutEffect(()=>{if(focusEditor.current&&draft){focusEditor.current=false;heading.current?.focus()}},[draft])
  useEffect(()=>{if(error)alert.current?.focus()},[error])

  const show=(next:typeof panel)=>{
    if(next===panel||!canLeave())return
    setPanel(next);setEditor(undefined);setDraft(undefined);setDirty(false);setReview(undefined);setProjection(undefined)
    setBindingTarget(undefined);setBinding(undefined);setPicking(undefined);setError('');setStatus('')
  }
  const showEditor=(next:StudioEditor)=>{
    focusEditor.current=true
    setPanel('library');setEditor(next);setDraft(fromEditor(next));setDirty(false);setExpanded('')
    setExportDialect(next.dialect);setProjection(undefined);setExportAck(false)
  }
  const open=(id:string,revision?:string)=>{
    if(canLeave())void run(async()=>showEditor(await api<StudioEditor>(query('editor',{book:id,...(revision?{revision}:{})}))))
  }
  const create=()=>{
    if(!canLeave())return
    focusEditor.current=true
    setEditor(undefined);setDraft({entries:[]});setDirty(false);setExpanded('');setError('');setStatus('')
  }
  const edit=(next:Draft)=>{setDraft(next);setDirty(true);setProjection(undefined)}
  /** Says what was saved and which chats it reached, and brings the open chat up to date. */
  const announce=async(done:string,{chats}:StudioEditor)=>{
    if(chats?.updated)await sessionSaved()
    if(!mounted.current)return
    await refresh()
    setStatus([done,...(chats?.updated?[chats.updated===1?t('1 chat now uses this version.','1 conversa já usa esta versão.'):
      chats.updated+' '+t('chats now use this version.','conversas já usam esta versão.')]:[]),
      ...(chats?.waiting?[t('Chats with an unfinished reply keep the previous version.','Conversas com uma resposta por terminar ficam com a versão anterior.')]:[])].join(' '))
  }
  const save=()=>run(async()=>{
    if(!draft)return
    const saved=await api<StudioEditor>(path+'save',{name:draft.name,description:draft.description,entries:draft.entries.map(item=>item.value),
      ...(editor?{target:target(editor.summary)}:{})})
    showEditor(saved);await announce(t('Revision saved.','Revisão salva.'),saved)
  })
  const revert=()=>run(async()=>{
    if(!editor||!window.confirm(t('Save this historical content as a new revision?','Salvar este conteúdo histórico como nova revisão?')))return
    const saved=await api<StudioEditor>(path+'revert',{...target(editor.summary),revision:editor.revision})
    showEditor(saved);await announce(t('Revision saved.','Revisão salva.'),saved)
  })
  const archive=()=>run(async()=>{
    if(!editor)return
    showEditor(await api<StudioEditor>(path+'archive',{...target(editor.summary),archived:!editor.summary.archived}))
    await refresh()
  })
  const remove=()=>run(async()=>{
    if(!editor)return
    const message=await removeItems('lorebooks',[{id:editor.summary.id,name:title(editor.summary.name,t)}],t)
    if(!message)return
    setEditor(undefined);setDraft(undefined);setDirty(false);setProjection(undefined);setStatus(message)
    await refresh()
  })
  const card=catalog?.characters.find(item=>item.id===cardId)
  const stage=(source:'file'|'card')=>run(async()=>{
    setReview(undefined);setReplace('');setAck(false);setAttach(true)
    if(source==='card'&&card){
      setReview(await api<StudioReview>(path+'extract',{character:card.id,revision:card.revision,dialect:card.dialect??dialect}))
      return
    }
    if(!file||file.size>1024*1024)throw new RequestError('lorebook-file-size')
    let text:string
    try{text=new TextDecoder('utf-8',{fatal:true}).decode(await file.arrayBuffer())}
    catch{throw new RequestError('card-json')}
    setReview(await api<StudioReview>(path+'import',{text,dialect}))
  })
  const confirm=()=>run(async()=>{
    if(!review||!ack)return
    const match=review.targetCandidates.find(item=>item.id===replace)
    const linked=!match&&review.attachable&&attach
    const saved=await api<StudioEditor>(path+'confirm',{ticket:review.ticket,accept:true,...(match?{target:target(match)}:{}),
      ...(linked?{attach:true}:{})})
    showEditor(saved)
    setReview(undefined);setFile(undefined);setFilter('');setArchived(false)
    await announce(t('Import saved.','Importação salva.'),saved)
  })
  const exportBook=(accept=false)=>run(async()=>{
    if(!editor)return
    const next=await api<StudioExport>(path+'export',{book:editor.summary.id,revision:editor.revision,dialect:exportDialect,accept})
    if(accept&&next.text!==undefined){
      if(!await saveFile(new Blob([next.text],{type:'application/json'}),'lorebook.json'))return
      setProjection(undefined)
    }else setProjection(next)
    setExportAck(false)
  })
  const chooseTarget=(value:string)=>{
    if(!canLeave())return
    setBinding(undefined);setBindingTarget(undefined);setPicking(undefined);setDirty(false)
    const [kind,id]=value.split(':')
    if(id&&(kind==='character'||kind==='session'))void run(async()=>{
      setBinding(await api<StudioBinding>(query('binding',{kind,id})))
      setBindingTarget({kind,id})
    })
  }
  const changePins=(pins:StudioBinding['pins'])=>{if(binding){setBinding({...binding,pins});setDirty(true)}}
  const choosePin=(id:string)=>{
    setPicking(undefined);setPinRevision('')
    if(id)void run(async()=>{
      const book=await api<StudioEditor>(query('editor',{book:id}))
      setPicking(book);setPinRevision(book.revision)
    })
  }
  const pin=()=>{
    if(!binding||!picking||!pinRevision)return
    const book=picking.summary.id,next={book,revision:pinRevision}
    changePins(binding.pins.some(item=>item.book===book)?binding.pins.map(item=>item.book===book?next:item):[...binding.pins,next])
    setPicking(undefined);setPinRevision('')
  }
  const savePins=(runtime?:boolean)=>run(async()=>{
    if(!binding||!bindingTarget)return
    const saved=await api<StudioBinding>(path+'binding',{...bindingTarget,expectedRevision:binding.revision,pins:binding.pins,runtime,
      ...(bindingTarget.kind==='session'?{settings:binding.settings??defaultStudioLoreSettings}:{})})
    setBinding(saved);setDirty(false);setStatus(t('Bindings saved.','Vínculos salvos.'))
    if(mounted.current&&bindingTarget.kind==='session'&&saved.revision!==binding.revision)await sessionSaved(bindingTarget.id)
    if(mounted.current)await refresh()
  })

  const books=catalog?.books??[]
  const needle=filter.normalize('NFKC').trim().toLowerCase()
  const visible=books.filter(item=>item.archived===archived&&(item.name+' '+item.description).normalize('NFKC').toLowerCase().includes(needle))
  const readOnly=!!editor&&(editor.summary.archived||editor.revision!==editor.summary.revision)
  const errors:Record<string,string>={
    stale:t('This item changed in another window. Reload the current version before trying again.','Este item mudou em outra janela. Recarregue a versão atual antes de tentar novamente.'),
    'lorebook-stage-expired':t('The review expired. Preview the source again.','A revisão expirou. Faça uma nova prévia da fonte.'),
    'lorebook-file-size':t('Choose JSON no larger than 1 MiB.','Escolha um JSON de até 1 MiB.'),
    'card-json-size':t('This lorebook exceeds the supported size.','Este livro excede o tamanho permitido.'),
    'lorebook-edit-redacted':t('Remove credential-like data or script fields before saving.','Remova dados semelhantes a credenciais ou campos de script antes de salvar.'),
    'lorebook-edit-metadata':t('A placement or role change would overwrite imported metadata. Undo that change to save.',
      'Uma alteração de posicionamento ou papel substituiria metadados importados. Desfaça essa alteração para salvar.'),
    'lorebook-library-full':t('The library has reached its storage limit.','A biblioteca atingiu o limite de armazenamento.'),
    'session-busy':t('Finish or close the current generation before updating bindings.','Conclua ou feche a geração atual antes de atualizar os vínculos.')
  }
  const panels=[['library',t('Library','Biblioteca')],['import',t('Import and extract','Importar e extrair')],['bindings',t('Bindings','Vínculos')],
    ['simulate',t('Simulator','Simulador')]] as const
  return <main className="workspace characterWorkspace loreStudio">
    <header>{toolbar}<h1>{t('Lorebooks','Livros de mundo (lorebooks)')}</h1></header>
    <div className="loreBody">
      <p>{t('A lorebook stores facts about your world and adds them to the prompt when their keywords come up. To use one, open a chat, then Session details, and turn it on under Lorebooks in this chat. Bindings is for the order, older versions and limits.',
        'Um livro de mundo guarda fatos do seu mundo e os inclui no prompt quando as palavras-chave aparecem. Para usar, abra uma conversa, depois Detalhes da sessão, e ligue o livro em Lorebooks desta conversa. Vínculos serve para a ordem, versões antigas e limites.')}</p>
      <nav className="loreActions" aria-label={t('Lorebook tools','Ferramentas dos livros de mundo')}>{panels.map(([item,label])=>
        <button key={item} className="outline" type="button" disabled={busy} aria-pressed={panel===item} onClick={()=>show(item)}>{label}</button>)}</nav>
      {error&&<p className="notice" ref={alert} tabIndex={-1} role="alert">{errors[error]??t('Could not complete the request. Check the fields and format.','Não foi possível concluir a solicitação. Verifique os campos e o formato.')}</p>}
      {status&&<p role="status">{status}</p>}
      {!catalog&&!error&&<p role="status">{t('Loading lorebooks…','Carregando livros de mundo…')}</p>}
      {!catalog&&error&&<button type="button" onClick={()=>void run(refresh)}>{t('Retry','Tentar novamente')}</button>}
      {catalog&&panel==='simulate'&&<LoreSimulator t={t} catalog={catalog} refresh={refresh}/>}
      {catalog&&panel==='library'&&<div className="loreLayout">
        <section className="lorePanel loreList" aria-label={t('Lorebook library','Biblioteca de livros de mundo')}>
          <button className="primary" type="button" onClick={create} disabled={busy}>{t('New lorebook','Novo livro de mundo')}</button>
          <label>{t('Search lorebooks','Buscar livros de mundo')}<input type="search" value={filter} onChange={event=>setFilter(event.target.value)}/></label>
          <label className="loreCheck"><input type="checkbox" checked={archived} onChange={event=>setArchived(event.target.checked)}/>{t('Show archived','Mostrar arquivados')}</label>
          <ul>{visible.map(item=><li key={item.id}>
            <button className="outline" type="button" disabled={busy} aria-current={editor?.summary.id===item.id?'true':undefined} onClick={()=>open(item.id)}>{title(item.name,t)}</button>
            <small>{t('Revision','Revisão')} {item.number} · {entryCount(item.count,t)}</small>{item.description&&<small>{item.description}</small>}
          </li>)}</ul>
          {!visible.length&&<p>{filter.trim()?t('No matching lorebooks.','Nenhum livro correspondente.'):archived?t('No archived lorebooks.','Nenhum livro arquivado.'):
            t('No lorebooks yet. Press New lorebook, or bring one in from Import and extract.','Ainda não há livros de mundo. Use Novo livro de mundo ou traga um em Importar e extrair.')}</p>}
        </section>
        {draft&&<section className="lorePanel" aria-labelledby="lore-editor">
          <h2 id="lore-editor" tabIndex={-1} ref={heading}>{editor?title(editor.name,t):t('New lorebook','Novo livro de mundo')}</h2>
          {editor&&<div className="loreActions">
            <label>{t('Revision','Revisão')}<select value={editor.revision} disabled={busy} onChange={event=>open(editor.summary.id,event.target.value)}>
              {editor.history.map(item=><option key={item.id} value={item.id}>{item.number}{item.id===editor.summary.revision?' · '+t('Current','Atual'):''}</option>)}</select></label>
            <button className="outline" type="button" disabled={busy} onClick={()=>open(editor.summary.id)}>{t('Reload current','Recarregar atual')}</button>
            {editor.revision===editor.summary.revision&&<button className="outline" type="button" disabled={busy||dirty} onClick={()=>void archive()}>
              {editor.summary.archived?t('Restore lorebook','Restaurar livro de mundo'):t('Archive lorebook','Arquivar livro de mundo')}</button>}
            <button className="outline danger" type="button" disabled={busy} onClick={()=>void remove()}>{t('Delete lorebook','Excluir livro de mundo')}</button>
          </div>}
          {readOnly&&<p>{t('Read-only revision','Revisão somente para leitura')}</p>}
          {editor&&!editor.summary.archived&&editor.revision!==editor.summary.revision&&
            <button className="outline" type="button" disabled={busy} onClick={()=>void revert()}>{t('Revert to this revision','Reverter para esta revisão')}</button>}
          <form onSubmit={event=>{event.preventDefault();void save()}}>
            <fieldset disabled={busy||readOnly}>
              <label>{t('Name','Nome')}<input value={draft.name??''} onChange={event=>edit({...draft,name:event.target.value})}/></label>
              <label>{t('Description','Descrição')}<TextArea t={t} label={t('Description','Descrição')} rows={2} value={draft.description??''} onChange={event=>edit({...draft,description:event.target.value})}/></label>
            </fieldset>
            <div className="loreActions"><h3>{t('Entries','Entradas')} ({draft.entries.length})</h3>
              <button className="outline" type="button" disabled={busy||readOnly||draft.entries.length>=1024} onClick={()=>{
                const key=crypto.randomUUID()
                edit({...draft,entries:[...draft.entries,{key,value:{keys:[],content:'',enabled:false,order:0}}]});setExpanded(key)
              }}>{t('Add entry','Adicionar entrada')}</button></div>
            <ol className="loreEntries">{draft.entries.map(({key,value,advanced},index)=>{
              const name=value.comment||value.keys[0]||t('Entry','Entrada')+' '+(index+1)
              const update=(entries:DraftEntry[])=>edit({...draft,entries})
              return <li key={key}>
                <div className="loreActions"><button className="outline loreEntryName" type="button" aria-expanded={expanded===key} aria-controls={'lore-'+key}
                  onClick={()=>setExpanded(expanded===key?'':key)}>{name}</button>
                  <RuntimeStatus status={editor?.runtime[key]} triggers={value.rules?.triggers} t={t}/>
                  {!readOnly&&<><button className="outline" type="button" disabled={busy||index===0} aria-label={t('Move up','Mover para cima')+' '+name}
                    onClick={()=>update(move(draft.entries,index,-1))}>↑</button>
                    <button className="outline" type="button" disabled={busy||index===draft.entries.length-1} aria-label={t('Move down','Mover para baixo')+' '+name}
                      onClick={()=>update(move(draft.entries,index,1))}>↓</button>
                    <button className="outline" type="button" disabled={busy} aria-label={t('Remove','Remover')+' '+name}
                      onClick={()=>update(draft.entries.filter(item=>item.key!==key))}>{t('Remove','Remover')}</button></>}</div>
                <div id={'lore-'+key} hidden={expanded!==key}>{expanded===key&&<>
                  <fieldset disabled={busy||readOnly}><Entry entry={value} t={t} options={catalog?.filters} dialect={editor?.dialect??'sillytavern-1.19.1'} change={patch=>
                    update(draft.entries.map(item=>item.key===key?{...item,value:{...value,...patch}}:item))}/></fieldset>
                  {advanced&&<Metadata value={advanced} t={t}/>}</>}</div>
              </li>
            })}</ol>
            {!readOnly&&<div className="loreActions">
              <button className="primary" type="submit" disabled={busy||!!editor&&!dirty}>{t('Save revision','Salvar revisão')}</button>
              <button className="outline" type="button" disabled={busy||!!editor&&!dirty} onClick={()=>{
                setDraft(editor?fromEditor(editor):undefined);setDirty(false);setExpanded('')
              }}>{t('Cancel edits','Cancelar edições')}</button></div>}
          </form>
          {editor&&<><Metadata value={editor.advanced} t={t}/><Diagnostics items={editor.diagnostics} t={t}/>
            <fieldset className="loreExchange" disabled={busy||dirty}><legend>{t('Export saved revision','Exportar revisão salva')}</legend>
              <div className="loreActions"><Format dialect={exportDialect} t={t} set={value=>{setExportDialect(value);setProjection(undefined);setExportAck(false)}}/>
                <button className="outline" type="button" onClick={()=>void exportBook()}>{t('Review export','Revisar exportação')}</button></div>
              {projection&&<><Diagnostics items={projection.diagnostics} t={t}/>
                {!!projection.diagnostics.length&&<label className="loreCheck"><input type="checkbox" checked={exportAck}
                  onChange={event=>setExportAck(event.target.checked)}/>{t('I reviewed the export changes.','Revisei as alterações da exportação.')}</label>}
                <button className="primary" type="button" disabled={!!projection.diagnostics.length&&!exportAck} onClick={()=>void exportBook(true)}>{t('Download JSON','Baixar JSON')}</button></>}
            </fieldset></>}
        </section>}
      </div>}
      {catalog&&panel==='import'&&<section className="lorePanel">
        <h2>{t('Import and extract','Importar e extrair')}</h2>
        <fieldset disabled={busy}>
          <div className="loreFields">
            <label>{t('Local JSON file','Arquivo JSON local')}<input type="file" accept=".json,application/json"
              onChange={event=>{setFile(event.target.files?.[0]);setReview(undefined)}}/></label>
            <label>{t('Character with embedded lorebook','Personagem com livro de mundo incorporado')}<select value={cardId}
              onChange={event=>{setCardId(event.target.value);setReview(undefined)}}>
              <option value="">{t('Choose a character','Escolher personagem')}</option>
              {catalog.characters.filter(item=>item.embedded).map(item=><option key={item.id} value={item.id}>{item.name}</option>)}
            </select></label>
            <Format dialect={dialect} t={t} set={value=>{setDialect(value);setReview(undefined)}}/>
          </div>
          <div className="loreActions">
            <button className="outline" type="button" onClick={()=>void stage('file')} disabled={!file}>{t('Preview JSON','Prévia do JSON')}</button>
            <button className="outline" type="button" onClick={()=>void stage('card')} disabled={!card}>{t('Preview extraction','Prévia da extração')}</button>
          </div>
          {review&&<section className="loreExchange">
            <h3>{title(review.name,t)}</h3><p>{format(review.dialect)} · {entryCount(review.count,t)}</p>
            {review.description&&<p>{review.description}</p>}
            <Diagnostics items={review.diagnostics} t={t}/>
            {review.targetCandidates.length>0&&<label>{t('Matching lorebooks','Livros de mundo correspondentes')}<select value={replace}
              onChange={event=>{setReplace(event.target.value);setAck(false)}}>
              <option value="">{t('Create a separate lorebook','Criar outro livro de mundo')}</option>
              {review.targetCandidates.map(item=><option key={item.id} value={item.id} disabled={item.archived}>{title(item.name,t)} · {t('Replace after revision','Substituir após a revisão')} {item.number}</option>)}
            </select></label>}
            {review.attachable&&!replace&&<label className="loreCheck"><input type="checkbox" checked={attach}
              onChange={event=>setAttach(event.target.checked)}/>
              {t('Attach to this character (reuses an identical existing lorebook)','Vincular a este personagem (reutiliza um lorebook idêntico existente)')}</label>}
            <label className="loreCheck"><input type="checkbox" checked={ack} onChange={event=>setAck(event.target.checked)}/>
              {t('I reviewed this import and its diagnostics.','Revisei esta importação e seus diagnósticos.')}</label>
            <div className="loreActions">
              <button className="primary" type="button" disabled={!ack} onClick={()=>void confirm()}>{t('Confirm import','Confirmar importação')}</button>
              <button className="outline" type="button" onClick={()=>setReview(undefined)}>{t('Cancel import','Cancelar importação')}</button>
            </div>
          </section>}
        </fieldset>
      </section>}
      {catalog&&panel==='bindings'&&<section className="lorePanel">
        <h2>{t('Bindings','Vínculos')}</h2>
        <p>{t('Choose books, their order and, for a chat, an exact revision. New chats with a character start with its books in their latest revision.',
          'Escolha os livros, a ordem e, para uma conversa, uma revisão exata. Conversas novas com um personagem começam com os livros dele na revisão mais recente.')}</p>
        <fieldset disabled={busy}>
          <label>{t('Binding target','Destino do vínculo')}<select value={bindingTarget?bindingTarget.kind+':'+bindingTarget.id:''}
            onChange={event=>chooseTarget(event.target.value)}>
            <option value="">{t('Choose a character or session','Escolher personagem ou sessão')}</option>
            <optgroup label={t('Characters','Personagens')}>{catalog.characters.map(item=><option key={item.id} value={'character:'+item.id}>{item.name}</option>)}</optgroup>
            <optgroup label={t('Sessions','Sessões')}>{catalog.sessions.map(item=><option key={item.id} value={'session:'+item.id}>{item.name}</option>)}</optgroup>
          </select></label>
          {binding&&bindingTarget&&<>
            {bindingTarget.kind==='session'&&<section className="runtimeConsent">
              <strong>{t('Runtime lore','Lore na geração')} · {binding.runtime?t('On','Ativada'):t('Off','Desativada')}</strong>
              <p>{t('Allow these saved revisions in session prompts. Changing pins turns this off. Simulation only estimates inclusion.',
                'Permita estas revisões salvas nos prompts da sessão. Alterar vínculos desativa a opção. A simulação apenas estima a inclusão.')}</p>
              <button type="button" className="outline" disabled={dirty||!binding.pins.length} onClick={()=>void savePins(!binding.runtime)}>
                {binding.runtime?t('Disable runtime lore','Desativar lore na geração'):t('Enable runtime lore','Ativar lore na geração')}
              </button>
              <RuntimeSettings value={binding.settings??defaultStudioLoreSettings} t={t}
                set={settings=>{setBinding({...binding,settings});setDirty(true)}}/>
            </section>}
            <ol className="lorePins">{binding.pins.map((item,index)=>{
              const book=books.find(book=>book.id===item.book),name=title(book?.name,t)
              return <li className="loreActions" key={item.book}><span><span>{name} · {t('Pinned revision','Revisão vinculada')} {catalog.revisions[item.revision]??item.revision.slice(0,8)}</span>
                <small style={{display:'block',overflowWrap:'anywhere'}}>{item.revision}</small>
                {book?.archived?' · '+t('Archived','Arquivado'):''}</span>
                <button className="outline" type="button" disabled={index===0} aria-label={t('Move up','Mover para cima')+' '+name} onClick={()=>changePins(move(binding.pins,index,-1))}>↑</button>
                <button className="outline" type="button" disabled={index===binding.pins.length-1} aria-label={t('Move down','Mover para baixo')+' '+name}
                  onClick={()=>changePins(move(binding.pins,index,1))}>↓</button>
                <button className="outline" type="button" onClick={()=>changePins(binding.pins.filter(pin=>pin.book!==item.book))}>{t('Unbind','Desvincular')} {name}</button></li>
            })}</ol>
            <div className="loreActions">
              <label>{t('Lorebook to pin','Livro de mundo para vincular')}<select value={picking?.summary.id??''} onChange={event=>choosePin(event.target.value)}>
                <option value="">{t('Choose a lorebook','Escolher livro de mundo')}</option>
                {books.map(item=><option key={item.id} value={item.id}>{title(item.name,t)}{item.archived?' · '+t('Archived','Arquivado'):''}</option>)}</select></label>
              {picking&&<><label>{t('Revision to pin','Revisão para vincular')}<select value={pinRevision} onChange={event=>setPinRevision(event.target.value)}>
                {picking.history.map(item=><option key={item.id} value={item.id}>{item.number}</option>)}</select></label>
                <button className="outline" type="button" disabled={binding.pins.length>=32&&!binding.pins.some(item=>item.book===picking.summary.id)} onClick={pin}>{t('Set pin','Definir vínculo')}</button></>}
            </div>
            <div className="loreActions">
              <button className="primary" type="button" disabled={!dirty} onClick={()=>void savePins()}>{t('Save bindings','Salvar vínculos')}</button>
              <button className="outline" type="button" onClick={()=>chooseTarget(bindingTarget.kind+':'+bindingTarget.id)}>{t('Reload bindings','Recarregar vínculos')}</button>
            </div>
          </>}
        </fieldset>
      </section>}
    </div>
  </main>
}
