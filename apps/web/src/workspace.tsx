import {lazy,Suspense,useRef,useState,type ReactNode} from 'react'
import {applyProfile,builtins,initialLibrary,type AppearanceChange} from './appearance.ts'
import {ChatLook} from './ChatLook.tsx'
import {BackupPanel} from './BackupPanel.tsx'
import {phoneApp} from './platform.ts'
import {alertsOn,chime} from './reply-alert.ts'
import {VoiceSettings} from './read-aloud.tsx'
import {Icon} from './icons.tsx'
import {narrativeFonts,narrativeSizes,narrativeSpacing,workspaceDefaults as defaults,workspaceLayoutDefaults as layoutDefaults,workspacePreferences,type WorkspacePreferences as Preferences,type WritingDictionary,type Locale} from '@tavern/contracts'
import {api} from './api.ts'
import {schemaName,trackerIds} from './omp-copy.ts'

const routes=['home','chronicles','chat','characters','personas','lorebooks','engine','settings'] as const
export type Route=(typeof routes)[number]
export type StudioRoute=Exclude<Route,'chat'>
export type ShellMode='tavern'|'studio'
export type Translator=(english:string,portuguese:string)=>string
export function readRoute():Route {
  const fragment=location.hash.slice(1)
  return routes.find(route=>route===fragment)??'chat'
}

export function ShellSwitch({mode,onTavern,onStudio,t,generating,disabled}:{
  mode:ShellMode;onTavern:()=>void;onStudio:()=>void;t:Translator;generating?:boolean;disabled?:boolean
}){
  return <div className="shellSwitch" role="group" aria-label={t('Workspace mode','Modo do espaço de trabalho')}>
    <button type="button" className="shellSwitchButton" aria-pressed={mode==='tavern'}
      disabled={disabled&&mode!=='tavern'}
      title={generating&&mode==='studio'?t('Return to active generation in Tavern','Voltar à geração ativa na Taverna'):undefined}
      onClick={onTavern}>
      <Icon name="chat"/><span>{t('Tavern','Taverna')}</span>
    </button>
    <button type="button" className="shellSwitchButton" aria-pressed={mode==='studio'}
      disabled={disabled&&mode!=='studio'} onClick={onStudio}>
      <Icon name="sliders"/><span>{t('Studio','Estúdio')}</span>
    </button>
  </div>
}

const widthSteps={left:[216,248,280,312],right:[232,264,296,328]} as const
type Side=keyof typeof widthSteps
const AppearanceStudio=lazy(()=>import('./AppearanceStudio.tsx'))
export type PreferenceUpdate=<K extends keyof Preferences>(key:K,value:Preferences[K])=>void
const storageKey='tavern.workspace.v1'
function withoutDictionary({writingDictionary,...prefs}:Preferences){return prefs}
function readPreferences():Preferences {
  try {
    const language=localStorage.getItem('locale')==='pt-BR'?'pt-BR':'en'
    const saved=JSON.parse(localStorage.getItem(storageKey)??'{}')
    const parsed=workspacePreferences.safeParse({...defaults,language,...saved})
    return parsed.success?withoutDictionary(parsed.data):{...defaults,language}
  } catch {return {...defaults}}
}
type SaveState='idle'|'saving'|'failed'|'conflict'|'saved'
const path='workspace/preferences'
const same=(a:unknown,b:unknown)=>JSON.stringify(a)===JSON.stringify(b)
async function snapshot(){
  const raw=await api<unknown>(path)
  return raw===null?null:workspacePreferences.parse(raw)
}

export function useWorkspacePreferences(){
  const [prefs,setPrefs]=useState(readPreferences)
  const current=useRef(prefs)
  const acknowledged=useRef<Preferences|null|undefined>(undefined)
  const [status,setStatus]=useState<SaveState>('idle')
  const queue=useRef(Promise.resolve())
  const ticket=useRef(0)
  const immediate=useRef(new Map<string,number>())
  function publish(value:Preferences){
    current.current=value
    setPrefs(value)
    try{localStorage.setItem(storageKey,JSON.stringify(withoutDictionary(value)))}catch{/* Server remains authoritative. */}
  }
  async function load(){
    try{
      const saved=await snapshot()
      acknowledged.current=saved
      publish(saved??current.current)
    }catch{setStatus('failed')}
  }
  // UI toggles remain immediate. Explicit profile changes become visible only on acknowledgement.
  // Build each full request inside the queue and only publish the fields it owns.
  function enqueue(change:Partial<Preferences>,explicit=false){
    const sequence=++ticket.current
    const fallback=current.current
    if(!explicit){
      for(const key of Object.keys(change))immediate.current.set(key,sequence)
      publish({...current.current,...change})
    }
    setStatus('saving')
    const result=queue.current.then(async()=>{
      const latest=await snapshot()
      const previous=acknowledged.current
      if(!same(latest,previous)){
        // A prior POST may have landed even if the acknowledgement was lost.
        if(previous===undefined||!latest||!same(workspacePreferences.parse({...(previous??fallback),...change}),latest)){
          if(ticket.current===sequence)setStatus('conflict')
          return false
        }
      }
      const next=workspacePreferences.parse({...(latest??fallback),...change})
      if(!same(next,latest)){
        const body=change.writingDictionary?next:withoutDictionary(next)
        const accepted=workspacePreferences.parse(await api(path,body))
        if(!same(accepted,next))throw Error('unconfirmed')
      }
      acknowledged.current=next
      if(explicit){
        const fields=Object.entries(change).filter(([key])=>(immediate.current.get(key)??0)<sequence)
        publish(workspacePreferences.parse({...current.current,...Object.fromEntries(fields)}))
      }
      if(ticket.current===sequence)setStatus(same(workspacePreferences.parse(current.current),next)?'saved':'failed')
      return true
    }).catch(()=>{
      if(ticket.current===sequence)setStatus('failed')
      return false
    })
    queue.current=result.then(()=>{})
    return result
  }
  function update<K extends keyof Preferences>(key:K,value:Preferences[K]){
    if(current.current[key]!==value)void enqueue({[key]:value})
  }
  function commit(change:AppearanceChange){return enqueue(change,true)}
  function saveDictionary(locale:Locale,words:string[]){
    const saved:WritingDictionary=current.current.writingDictionary??{'pt-BR':[],'en-US':[],'en-GB':[]}
    return enqueue({writingDictionary:{...saved,[locale]:words}},true)
  }
  function reset(section:'appearance'|'workspace'){
    if(section==='appearance')void enqueue({...applyProfile(current.current.appearance??initialLibrary,'classic'),...(current.current.messageStyle?{messageStyle:'lines' as const}:{})},true)
    else void enqueue(layoutDefaults)
  }
  return {prefs,update,load,reset,commit,status,saveDictionary}
}

export function PanelResize({side,value,onChange,label,controls}:{
  side:Side;value:number;onChange:(value:number)=>void;label:string;controls:string
}){
  const widths=widthSteps[side]
  const clamp=(step:number)=>Math.max(0,Math.min(widths.length-1,step))
  const direction=side==='left'?1:-1
  return <div className="panelResize" data-side={side} role="separator" aria-label={label}
    aria-controls={controls} aria-orientation="vertical" aria-valuemin={widths[0]}
    aria-valuemax={widths[widths.length-1]} aria-valuenow={widths[value]} tabIndex={0}
    onKeyDown={event=>{
      const delta=event.key==='ArrowRight'?direction:event.key==='ArrowLeft'?-direction:0
      if(delta){
        event.preventDefault()
        onChange(clamp(value+delta))
      }
    }}
    onPointerDown={event=>{
      if(event.button!==0)return
      event.currentTarget.setPointerCapture(event.pointerId)
    }}
    onPointerMove={event=>{
      if(!event.currentTarget.hasPointerCapture(event.pointerId))return
      const desired=side==='left'?event.clientX:window.innerWidth-event.clientX
      const closest=widths.reduce((best,width,i)=>Math.abs(width-desired)<Math.abs(widths[best]!-desired)?i:best,0)
      onChange(closest)
    }}/>
}

export function PrimaryRoutes({route,choose,t,locked,advanced=true}:{
  route:Route;choose:(route:Route)=>void;t:Translator;locked:boolean;advanced?:boolean
}){
  const items=[
    {route:'home',label:t('Home','Início'),icon:'home'},
    {route:'chronicles',label:t('Campaigns','Campanhas'),icon:'book'},
    {route:'characters',label:t('Characters','Personagens'),icon:'people'},
    {route:'personas',label:t('Personas','Personas'),icon:'persona'},
    {route:'lorebooks',label:t('Lorebooks','Livros de mundo (lorebooks)'),icon:'book'},
    {route:'engine',label:t('Preset editor','Editor de presets'),icon:'spark'},
    {route:'settings',label:t('Settings','Configurações'),icon:'gear'}
  ] as const
  // Simple mode keeps the routes a new owner needs; the advanced ones stay reachable from Settings.
  const shown=advanced?items:items.filter(item=>item.route!=='lorebooks')
  return <div className="primaryRoutes" role="navigation" aria-label={t('Workspace navigation','Navegação do espaço de trabalho')}>
    {shown.map(item=><a key={item.route} href={'#'+item.route}
      aria-label={item.label} title={item.label} aria-current={route===item.route?'page':undefined}
      aria-disabled={locked||undefined} onClick={event=>{
        event.preventDefault()
        if(!locked)choose(item.route)
      }}>
      <Icon name={item.icon}/><span>{item.label}</span>
    </a>)}
  </div>
}

export function WorkspaceSettings({prefs,update,reset,t,language,setLanguage,commit,status,dirtyChanged,section}:{
  /** The part of Settings on screen; the others stay mounted. */
  section:string
  commit:(change:AppearanceChange)=>Promise<boolean>;status:SaveState;dirtyChanged:(value:boolean)=>void
  prefs:Preferences;update:PreferenceUpdate;reset:(section:'appearance'|'workspace')=>void
  t:Translator;language:string;setLanguage:(value:string)=>void
}):ReactNode {
  const [studio,setStudio]=useState(false)
  const trigger=useRef<HTMLButtonElement>(null)
  const library=prefs.appearance??initialLibrary
  const active=[...builtins,...library.profiles].find(item=>item.id===library.active)
  const choice=<K extends 'narrative'|'narrativeFont'|'narrativeSize'|'narrativeSpacing'|'ompDensity'|'ompDiegetic'>(
    key:K,label:string,values:readonly Preferences[K][],labels:readonly string[]
  )=><label>{label}<select aria-label={label} value={prefs[key]} onChange={event=>update(key,event.target.value as Preferences[K])}>
    {values.map((value,index)=><option key={value} value={value}>{labels[index]}</option>)}
  </select></label>
  const panelWidth=(side:Side,label:string)=><label>{label}<select aria-label={label} value={prefs[side]} onChange={event=>update(side,Number(event.target.value))}>
    {widthSteps[side].map((value,index)=><option key={value} value={index}>{value} px</option>)}
  </select></label>
  const advanced=prefs.interfaceMode!=='simple'
  return <>
    <section id="settings-interface" hidden={section!=='interface'} tabIndex={-1} className="panel personalSetting">
      <h3>{t('Interface mode','Modo da interface')}</h3>
      <fieldset className="interfaceMode" aria-label={t('Interface mode','Modo da interface')}>
        <label><input type="radio" name="interface-mode" checked={!advanced} onChange={()=>update('interfaceMode','simple')}/>
          <span><strong>{t('Simple','Simples')}</strong> · {t('Chat, characters, personas, connection and the preset editor. Best for getting started.',
            'Conversa, personagens, personas, conexão e editor de presets. Ideal para começar.')}</span></label>
        <label><input type="radio" name="interface-mode" checked={advanced} onChange={()=>update('interfaceMode','advanced')}/>
          <span><strong>{t('Advanced','Avançado')}</strong> · {t('Adds the Prompt Inspector, quick presets and modules, generation parameters and lorebooks.',
            'Inclui o Inspetor de prompt, presets e módulos rápidos, parâmetros de geração e livros de mundo.')}</span></label>
      </fieldset>
      <p>{t('Switching only shows or hides tools. Nothing is deleted or turned off.',
        'Trocar só mostra ou esconde ferramentas. Nada é apagado nem desativado.')}</p>
      <h3>{t('When a reply is ready','Quando a resposta fica pronta')}</h3>
      <label className="fieldToggle"><input type="checkbox" checked={alertsOn(prefs.replyAlert)} onChange={event=>update('replyAlert',event.target.checked)}/>
        {phoneApp()?t('Notify me while I use another app','Avisar enquanto uso outro aplicativo'):t('Play a sound while I use another window','Tocar um som enquanto uso outra janela')}</label>
      <p>{phoneApp()?t('The notification says only that the reply is ready or failed, never what it says. If it does not appear, allow notifications for Obsidian Tavern in the Android settings.',
        'A notificação diz só que a resposta ficou pronta ou falhou, nunca o que ela diz. Se não aparecer, permita as notificações do Obsidian Tavern nas configurações do Android.'):
        t('There is no sound while this window is in use. A failed reply has a lower sound.','Não há som enquanto esta janela está em uso. Uma resposta que falha tem um som mais grave.')}</p>
      {!phoneApp()&&<button type="button" className="outline" onClick={()=>chime()}>{t('Hear the sound','Ouvir o som')}</button>}
      <VoiceSettings settings={prefs.speech} update={update} shown={section==='interface'} t={t}/>
    </section>
    <section id="settings-appearance" hidden={section!=='appearance'} tabIndex={-1} className="panel personalSetting">
      <h3>{t('Appearance','Aparência')}</h3>
      <div className="appearanceLaunch">
        <button ref={trigger} className="primary" aria-haspopup="dialog" onClick={()=>setStudio(true)}>
          <Icon name="sliders"/>{t('Appearance Studio','Estúdio de aparência')}</button>
        <span>{active?.name}</span>
      </div>
      {studio&&<Suspense fallback={<p>{t('Loading…','Carregando…')}</p>}>
        <AppearanceStudio prefs={prefs} commit={commit} t={t} dirtyChanged={dirtyChanged}
          close={()=>{setStudio(false);requestAnimationFrame(()=>trigger.current?.focus())}}/>
      </Suspense>}
      <p>{t('Reading changes save immediately without editing a profile. Reset restores Classic and reading defaults. Structured responses stay separate.',
        'A leitura é salva de imediato sem editar o perfil. Restaurar recupera Classic e os padrões de leitura. Respostas estruturadas ficam separadas.')}</p>
      {status==='failed'||status==='conflict'?<p role="alert">{status==='failed'?t('Workspace save unavailable or unconfirmed.','Não foi possível confirmar o salvamento.'):
        t('Preferences changed or could not load. Reload before saving.','Preferências alteradas ou indisponíveis. Recarregue antes de salvar.')}</p>:
        status==='saving'&&<p>{t('Saving…','Salvando…')}</p>}
      <div className="fields">
        {choice('narrativeFont',t('Narrative font','Fonte da narrativa'),narrativeFonts,
          [t('Serif','Com serifa'),t('Sans serif','Sem serifa'),t('Monospace','Monoespaçada')])}
        {choice('narrativeSize',t('Narrative font size','Tamanho da fonte narrativa'),narrativeSizes,
          [t('Small','Pequeno'),t('Default','Padrão'),t('Large','Grande'),t('Extra large','Muito grande')])}
        {choice('narrativeSpacing',t('Line height','Altura da linha'),narrativeSpacing,[t('1.45','1,45'),t('1.65','1,65'),t('1.9','1,9')])}
        {choice('narrative',t('Narrative width','Largura da narrativa'),['narrow','standard','wide'],
          [t('Narrow · 640 px','Estreita · 640 px'),t('Standard · 840 px','Padrão · 840 px'),t('Wide · 1020 px','Ampla · 1020 px')])}
      </div>
      <div className="toggles">
        <label><input type="checkbox" checked={prefs.showAvatars} onChange={event=>update('showAvatars',event.target.checked)}/>{t('Show narrative and library avatars','Mostrar avatares na narrativa e nas bibliotecas')}</label>
        <label><input type="checkbox" checked={prefs.showCampaignCovers} onChange={event=>update('showCampaignCovers',event.target.checked)}/>{t('Show campaign covers','Mostrar capas de campanhas')}</label>
        <label><input type="checkbox" checked={prefs.writingBar!==false} onChange={event=>update('writingBar',event.target.checked)}/>{t('Show writing shortcuts and quick replies above the message field','Mostrar atalhos de escrita e respostas rápidas acima do campo de mensagem')}</label>
        <label><input type="checkbox" checked={!!prefs.messageTimes} onChange={event=>update('messageTimes',event.target.checked)}/>{t('Show the time of each message','Mostrar a hora de cada mensagem')}</label>
      </div>
      <ChatLook prefs={prefs} update={update} t={t}/>
      <section className="appearancePreview" aria-labelledby="appearance-preview-title">
        <h4 id="appearance-preview-title">{t('Live preview','Prévia em tempo real')}</h4>
        <div className="previewNarrative">
          <div className="previewCover" aria-hidden="true"/>
          <article className="row"><span className="avatar" aria-hidden="true"><Icon name="anchor"/></span><div>
            <h3>Mira</h3><p className="prose">{t('The blue lantern marks the crossing after dusk. Follow the moonlit stones to the ferry steps.','A lanterna azul marca a travessia após o anoitecer. Siga as pedras iluminadas pela lua até a escada da balsa.')}</p>
          </div></article>
        </div>
      </section>
      {advanced&&<fieldset className="ompPreferences">
        <legend>{t('Structured responses','Respostas estruturadas')}</legend>
        <p>{t('Some presets ask the AI to add scene information to each reply, such as place, time and who is present. The app shows it as panels. Nexus is the panel that gathers these trackers.',
          'Alguns presets pedem que a IA acrescente informações da cena a cada resposta, como lugar, hora e quem está presente. O app as mostra em painéis. O Nexus é o painel que reúne esses rastreadores.')}</p>
        <div className="toggles">
          <label><input type="checkbox" checked={prefs.ompRendering} onChange={e=>update('ompRendering',e.target.checked)}/>{t('Render native panels','Renderizar painéis nativos')}</label>
          <label><input type="checkbox" checked={prefs.autoRepairNexus===true} onChange={e=>update('autoRepairNexus',e.target.checked)}/>
            {t('Automatically repair tracker formatting locally','Reparar formatação dos rastreadores automaticamente no dispositivo')}</label>
          <label><input type="checkbox" checked={prefs.ompNexusOpen} onChange={e=>update('ompNexusOpen',e.target.checked)}/>{t('Expand Nexus by default','Expandir Nexus por padrão')}</label>
        </div>
        {choice('ompDensity',t('Panel density','Densidade dos painéis'),['comfortable','compact'],[t('Comfortable','Confortável'),t('Compact','Compacta')])}
        {choice('ompDiegetic',t('Diegetic presentation','Apresentação diegética'),['unified','immersive'],[t('Unified','Unificada'),t('Immersive','Imersiva')])}
        <details>
          <summary>{t('Tracker visibility','Visibilidade dos rastreadores')}</summary>
          <p>{t('These choices change presentation only. The prompt keeps its configured tracker selection.',
            'Estas escolhas mudam apenas a apresentação. O prompt mantém a seleção configurada de rastreadores.')}</p>
          <div className="ompPreferenceTags toggles">{trackerIds.map(id=><label key={id}>
            <input type="checkbox" checked={!prefs.ompHidden.includes(id)} onChange={e=>update('ompHidden',
              e.target.checked?prefs.ompHidden.filter(item=>item!==id):[...prefs.ompHidden,id])}/>{schemaName(id,t)}
          </label>)}</div>
        </details>
      </fieldset>}
      <button className="outline preferenceReset" onClick={()=>reset('appearance')}>{t('Reset appearance','Restaurar aparência')}</button>
    </section>
    <section id="settings-workspace" hidden={section!=='workspace'} tabIndex={-1} className="panel personalSetting">
      <h3>{t('Workspace','Espaço de trabalho')}</h3>
      <div className="fields">
        {panelWidth('left',t('Navigation width','Largura da navegação'))}
        {panelWidth('right',t('Session details width','Largura dos detalhes da sessão'))}
      </div>
      <div className="toggles">
        <label><input type="checkbox" checked={prefs.leftOpen} onChange={e=>update('leftOpen',e.target.checked)}/>{t('Expand navigation on desktop','Expandir navegação no computador')}</label>
        <label><input type="checkbox" checked={prefs.rightOpen} onChange={e=>update('rightOpen',e.target.checked)}/>{t('Show session details on desktop','Mostrar detalhes da sessão no computador')}</label>
        <label><input type="checkbox" checked={prefs.focus} onChange={e=>update('focus',e.target.checked)}/>{t('Focus mode','Modo foco')}</label>
      </div>
      {advanced&&<>
      <label className="fieldToggle"><input type="checkbox" checked={prefs.worldShadow===true} onChange={e=>update('worldShadow',e.target.checked)}/>
        {t('Story world in the Inspector (experimental)','Mundo da história no Inspector (experimental)')}</label>
      <p>{t('Shows the place, the people and the relationships that the trackers of a chat describe, who knows each fact of the automatic memory, how those facts changed, and where each came from. While it is on, the app also keeps the state of the story up to date by itself as you play. It changes no prompt, sends nothing and saves nothing.',
        'Mostra o lugar, as pessoas e os relacionamentos que os trackers da conversa descrevem, quem sabe cada fato da memória automática, como esses fatos mudaram, e de onde veio cada um. Enquanto está ligado, o app também mantém sozinho o estado da história atualizado enquanto você joga. Não altera prompts, não envia nada e não salva nada.')}</p>
      <label className="fieldToggle"><input type="checkbox" checked={prefs.contextExposure===true} onChange={e=>update('contextExposure',e.target.checked)}/>
        {t('What the AI is told, in the Inspector (experimental)','O que a IA recebe, no Inspector (experimental)')}</label>
      <p>{t('Shows which facts of the automatic memory are in the next request, through which part, and who is recorded as knowing each. It changes no prompt, sends nothing and saves nothing.',
        'Mostra quais fatos da memória automática estão no próximo pedido, por qual parte, e quem consta que sabe cada um. Não altera prompts, não envia nada e não salva nada.')}</p>
      <label className="fieldToggle"><input type="checkbox" checked={prefs.memoryShadow===true} onChange={e=>update('memoryShadow',e.target.checked)}/>
        {t('Automatic Memory — Shadow Mode','Memória automática — modo sombra')}</label>
      <p>{t('Experimental, for single-character sessions. Local Inspector only; no prompt changes or extra requests.',
        'Experimental, para sessões com um personagem. Só no Inspector local; não altera prompts nem faz solicitações extras.')}</p>
      <label className="fieldToggle"><input type="checkbox" checked={prefs.memoryCatalog===true} disabled={!prefs.memoryShadow}
        onChange={e=>update('memoryCatalog',e.target.checked)}/>
        {t('Persistent revision catalog (experimental)','Catálogo persistente de revisões (experimental)')}</label>
      <p>{t('Turning off the catalog pauses indexing; it does not delete existing files. Clearing the Shadow index also deletes the derived catalog.',
        'Desativar o catálogo pausa a indexação, mas não apaga os arquivos. Limpar o índice do modo sombra também apaga o catálogo derivado.')}</p>
      <ClearShadowIndex t={t}/>
      </>}
      <button className="outline preferenceReset" onClick={()=>reset('workspace')}>{t('Reset workspace','Restaurar espaço de trabalho')}</button>
    </section>
    <BackupPanel t={t} language={language} hidden={section!=='backup'}/>
    <section id="settings-language" hidden={section!=='language'} tabIndex={-1} className="panel personalSetting">
      <h3>{t('Language','Idioma')}</h3>
      <label>{t('Interface language','Idioma da interface')}
        <select aria-label={t('Interface language','Idioma da interface')} value={language} onChange={e=>setLanguage(e.target.value)}>
          <option value="en">English</option><option value="pt-BR">Português (BR)</option>
        </select>
      </label>
      <label>{t('Translate messages into','Traduzir mensagens para')}
        <select value={prefs.translateTo??'interface'} onChange={e=>update('translateTo',e.target.value as NonNullable<Preferences['translateTo']>)}>
          <option value="interface">{t('Same as the interface','O mesmo da interface')}</option>
          <option value="en">English</option><option value="pt-BR">Português (BR)</option>
        </select>
      </label>
    </section>
  </>
}


function ClearShadowIndex({t}:{t:Translator}){
  type Cleanup={cleared:boolean;shadowCleared:boolean;catalogCleared:boolean}
  const [confirm,setConfirm]=useState(false),[busy,setBusy]=useState(false),[result,setResult]=useState<Cleanup|null>(null)
  async function clear(){
    setBusy(true)
    try{setResult(await api<Cleanup>('inspect/memory-shadow/clear',{}))}
    catch{setResult({cleared:false,shadowCleared:false,catalogCleared:false})}
    finally{setBusy(false);setConfirm(false)}
  }
  return <div>
    <p>{t('Turning shadow mode off stops indexing but does not erase the local index. Clearing it does not change chat history or manual memory.',
      'Desativar o modo sombra interrompe a indexação, mas não apaga o índice local. Limpar o índice não altera o histórico nem a memória manual.')}</p>
    {confirm?<div>
      <button type="button" className="outline" disabled={busy} onClick={()=>void clear()}>{t('Confirm clear index','Confirmar limpeza do índice')}</button>
      <button type="button" className="outline" disabled={busy} onClick={()=>setConfirm(false)}>{t('Cancel','Cancelar')}</button>
    </div>:<button type="button" className="outline" onClick={()=>{setResult(null);setConfirm(true)}}>{t('Clear shadow index','Limpar índice do modo sombra')}</button>}
    {result!==null&&<p role="status">{result.cleared?t('Shadow index cleared.','Índice do modo sombra limpo.'):
      result.shadowCleared?t('Shadow index cleared. The revision catalog could not be cleared; retry after closing any app using it.',
        'Índice do modo sombra limpo. Não foi possível limpar o catálogo de revisões; tente novamente após fechar o aplicativo que o estiver usando.'):
      result.catalogCleared?t('Revision catalog cleared. The Shadow index could not be cleared; retry after closing any app using it.',
        'Catálogo de revisões limpo. Não foi possível limpar o índice do modo sombra; tente novamente após fechar o aplicativo que o estiver usando.'):
      t('Could not clear either local store.','Não foi possível limpar nenhum dos dois armazenamentos locais.')}</p>}
  </div>
}
