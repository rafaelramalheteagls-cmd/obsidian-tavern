import { useEffect,useRef,useState, type FormEvent, type ReactNode } from 'react'
import { defaults, detectProvider, parameters, presetBase, providerPreset, providerPresets, suggestModel, sortModels, isPriced, modelOrders, type ModelOffer, type ModelOrder, type Catalog, type Connection, type CredentialChange, type Review } from '@tavern/contracts'
import { api, renew } from './api.ts'
import {saveConnectionSettings} from './connection-settings.ts'
import {costLabel,costNote,fetchOffers,keepOrder,savedOrder,usualChat} from './model-offers.ts'
import { LiveAccess } from './LiveAccess.tsx'
import { noConnection, phoneApp, scriptedReplies } from './platform.ts'
import type { Access, AccessReason } from '@tavern/contracts'
import { Icon } from './icons.tsx'

export type SettingsSection='connections'|'generation'|'models'|'appearance'|'workspace'|'interface'|'language'|'backup'|'advanced'

export function Connections({initial:catalog,language,onChange,back,access,setAccess,personalSettings,modelSettings,toolbar,
  selectConnection,selectionBusy,selectionNotice,section,setSection,chatTokens,startProvider,onStarted,
  supervised,setSupervised,restricted,connectionReason,connectionError,exposedReasoning,setExposedReasoning,advanced=true}:{
  selectConnection:(id:string)=>Promise<boolean>;selectionBusy:boolean;selectionNotice:ReactNode
  /** Simple mode hides generation parameters, response handling, model profiles and session tools. */
  advanced?:boolean
  /** The part on screen. Without one, a phone shows the list of parts and a wider screen the connections. */
  section:SettingsSection|undefined;setSection:(value:SettingsSection|undefined)=>void
  /** What the open chat sends with each reply, when it is known. */
  chatTokens:number|undefined
  /** Opens a new profile prefilled for this provider preset, e.g. from the first-run guide. */
  startProvider?:string|undefined;onStarted?:()=>void
  personalSettings:ReactNode;modelSettings:(apply:(catalog:Catalog)=>void)=>ReactNode;toolbar:ReactNode;access:Access|null;setAccess:(value:Access|null,reason?:AccessReason)=>void
  supervised:boolean;setSupervised:(value:boolean)=>void;restricted:boolean;connectionReason:string;connectionError:string
  exposedReasoning:boolean;setExposedReasoning:(value:boolean)=>void
  initial:Catalog;language:string;onChange:(data:Catalog)=>void;back:()=>void
}) {
  const t=(a:string,b:string)=>language==='en'?a:b
  const [dirty,setDirty]=useState(false)
  const [selected,setSelected]=useState(catalog.selected)
  const [status,setStatus]=useState('')
  const [working,setBusy]=useState(false)
  const busy=working||selectionBusy
  const [probeError,setProbeError]=useState(false)
  const keyInput=useRef<HTMLInputElement>(null)
  const manualModel=useRef<HTMLInputElement>(null)
  const modelList=useRef<HTMLSelectElement>(null)
  const suggestButton=useRef<HTMLButtonElement>(null)
  const revealing=useRef(false)
  const [suggested,setSuggested]=useState<string>()
  const [showKey,setShowKey]=useState(false)
  const [draft,setDraft]=useState<Pick<Connection,'base'|'auth'|'protocol'>&{provider?:string;name?:string}>()
  const saved=catalog.profiles.find(p=>p.id===selected)
  const demo=selected==='demo'
  // New profiles leave room for models that reason before answering: on OpenRouter and similar providers the
  // response limit also covers reasoning tokens, and 512 is often spent before any visible text.
  const p=saved??{...defaults(selected),timeoutMs:180000,discovery:true,contextLimit:32000,maxOutput:8192}
  const {base,protocol}=draft??p
  // The provider is inferred from the base URL, so saved profiles need no new field; an explicit pick wins while editing.
  const provider=draft?.provider?providerPreset(draft.provider):detectProvider(base)
  // Local backends never receive a stored key, so a local URL is always keyless.
  const local=base.startsWith('http:')
  const auth=local?'keyless':(draft??p).auth
  const native=protocol==='anthropic-messages'||protocol==='gemini-generate-content'
  const anthropicNative=protocol==='anthropic-messages',geminiNative=protocol==='gemini-generate-content'
  const credentialAllowed=auth!=='keyless'&&!local
  const canProbe=!!saved&&!dirty&&catalog.selected===selected&&(saved.auth!=='required'||saved.provisioned)
  const [offers,setOffers]=useState<ModelOffer[]>([])
  const [choosing,setChoosing]=useState(false)
  const [order,setOrder]=useState<ModelOrder>(savedOrder)
  const priced=offers.some(isPriced)
  // Providers that publish no prices keep their own order.
  const models=sortModels(offers,priced||order!=='price'?order:'provider')
  const listed=(id:string)=>offers.some(offer=>offer.id===id)
  const shown=section??'connections'
  const page=useRef<HTMLElement>(null),index=useRef<HTMLDivElement>(null)
  const previous=useRef<SettingsSection>(undefined)
  useEffect(()=>{
    if(page.current)page.current.scrollTop=0
    if(section)document.getElementById('settings-'+section)?.focus({preventScroll:true})
    else if(previous.current)index.current?.querySelector<HTMLElement>('[data-section='+previous.current+']')?.focus({preventScroll:true})
    previous.current=section
  },[section])
  useEffect(()=>{
    if(!startProvider)return
    const preset=providerPreset(startProvider)
    choose(crypto.randomUUID(),false)
    setDraft({provider:preset.id,base:preset.base,auth:preset.auth,protocol:preset.protocol==='openai-compatible'?undefined:preset.protocol,
      ...(preset.id==='custom'?{}:{name:preset.name})})
    setStatus(preset.id==='custom'?t('Enter the address of your endpoint and save. Its models load next.','Informe o endereço do seu endpoint e salve. Os modelos carregam em seguida.'):
      preset.group==='local'?t('Start '+preset.name+' on this device and save. Its models load next.','Abra o '+preset.name+' neste aparelho e salve. Os modelos carregam em seguida.'):
      t('Paste your '+preset.name+' API key and save. The model list loads next.','Cole sua chave de API do '+preset.name+' e salve. A lista de modelos carrega em seguida.'))
    onStarted?.()
  },[startProvider])
  /** The form spans several parts. A value that needs attention brings its own part on screen. */
  function showInvalid(event:FormEvent<HTMLFormElement>){
    const field=event.target
    if(!(field instanceof HTMLElement)||!field.closest('[hidden]'))return
    event.preventDefault()
    if(revealing.current)return
    const part=field.closest('#settings-generation')?'generation':field.closest('#settings-advanced-profile')?'advanced':'connections'
    revealing.current=true
    setSection(part)
    setTimeout(()=>{
      revealing.current=false
      if(field instanceof HTMLInputElement||field instanceof HTMLSelectElement)field.reportValidity()
    })
  }
  // Once the list is on screen and ready for use, however long that takes.
  useEffect(()=>{
    const target=suggested?suggestButton.current:modelList.current
    if(!choosing||busy||!target)return
    target.focus()
    setChoosing(false)
  },[choosing,busy,offers,suggested])
  async function listModels(id:string,chooseNext:boolean,prefix=''){
    const found=await fetchOffers(id),ids=found.map(({id})=>id)
    setOffers(found)
    // A model list means the endpoint and the key answered: that is the connection check, at no cost.
    const hint=chooseNext&&ids.length&&!manualModel.current?.value.trim()?suggestModel(provider,ids):undefined
    setSuggested(hint)
    setStatus(prefix+t('Connection works','Conexão funcionando')+' · '+t('Models found','Modelos encontrados')+' · '+ids.length+(chooseNext&&ids.length?
      ' · '+(hint?t('use the suggested model or choose one in Model.','use o modelo sugerido ou escolha um em Modelo.'):
        t('choose one in Model.','escolha um em Modelo.')):''))
    if(chooseNext&&ids.length)setChoosing(true)
  }
  const probe=(operation:'models'|'test')=>void perform(async()=>{
    const path=operation==='models'?'live/models':'connections/test'
    if(operation==='models')await listModels(selected,false)
    else{
      const {key,revision}=await api<Pick<Review,'key'|'revision'>>(path+'/review',selected)
      const result=await api<{status:number}>(path+'/confirm',{key,revision})
      setStatus(t('Models endpoint responded','O endpoint de modelos respondeu')+' · HTTP '+result.status)
    }
    setProbeError(false)
  },true)
  const title=t('Settings','Configurações')
  const offline=noConnection(t)
  const label:Record<string,string>={
    temperature:t('Temperature','Temperatura'),top_p:'Top P',top_k:'Top K',
    frequency_penalty:t('Frequency penalty','Penalidade de frequência'),
    presence_penalty:t('Presence penalty','Penalidade de presença'),
    reasoning_effort:t('Reasoning effort','Esforço de raciocínio'),min_p:'Min P',
    repetition_penalty:t('Repetition penalty','Penalidade de repetição')
  }
  const update=onChange
  // `kept` stays in front of the outcome, so an automatic step after a save does not hide that the save worked.
  async function perform(fn:()=>Promise<void>,probed=false,kept=''){
    setBusy(true);setStatus(kept)
    try{await fn()}catch(error){
      if(probed)setProbeError(true)
      const issues:Record<string,string>={
        'delete-credential-first':t('Delete the bound credential before changing destination.','Exclua a credencial vinculada antes de mudar o destino.'),
        'credential-storage':t('This device could not update the encrypted credential.','Este aparelho não conseguiu atualizar a credencial criptografada.'),
        'credential-unavailable':t('Save or replace the encrypted credential for this destination.','Salve ou substitua a credencial criptografada deste destino.'),
        'authorization-required':t('The approval expired or the connection changed. Review the saved profile and try again.','A aprovação expirou ou a conexão mudou. Revise o perfil salvo e tente novamente.'),
        'stale':t('The saved connection changed. Refresh the page before trying again.','A conexão salva mudou. Atualize a página antes de tentar novamente.'),
        'permission':t('The endpoint rejected authentication or access. Check the API key and account permissions.','O endpoint recusou a autenticação ou o acesso. Confira a chave e as permissões da conta.'),
        'upstream':t('The provider rejected the models request. You can still enter a model ID manually.','O provedor recusou a consulta de modelos. Ainda é possível informar o ID do modelo manualmente.'),
        'protocol':t('The provider returned an unsupported model list. Enter a model ID manually.','O provedor retornou uma lista incompatível. Informe o ID do modelo manualmente.'),
        'timeout':t('The endpoint did not respond before the timeout.','O endpoint não respondeu dentro do prazo.'),
        'rate-limit':t('The provider limited the request.','O provedor limitou a solicitação.'),
        'quota':t('The provider reported an exhausted quota.','O provedor indicou que a cota se esgotou.'),
        'tls':t('The secure connection could not be verified.','Não foi possível verificar a conexão segura.'),
        'redirect':t('The provider redirected the request. Check the saved endpoint.','O provedor redirecionou a solicitação. Confira o endpoint salvo.'),
        'dns':t('The provider address could not be resolved.','Não foi possível resolver o endereço do provedor.'),
        'network':t('The network connection failed.','A conexão de rede falhou.')
      }
      if(error instanceof Error&&error.message==='selection-unverified')return
      setStatus((kept?kept+' ':'')+((error instanceof Error?issues[error.message]:undefined)??
        t('Action refused. Check the URL, parameter ranges and profile.','Ação recusada. Confira a URL, os valores e o perfil.')))
    }finally{setBusy(false)}
  }
  function clearKey(){
    if(keyInput.current)keyInput.current.value=''
    setShowKey(false)
  }
  function approvedKey(value:string,target:string,replacing:boolean){
    if(!/^[!-~]{8,1024}$/.test(value)){
      setStatus(t('Enter an API key of 8–1,024 characters without spaces.','Informe uma chave de API de 8 a 1.024 caracteres, sem espaços.'))
      return false
    }
    return window.confirm((replacing?t('Replace the credential for this saved destination?','Substituir a credencial deste destino salvo?'):
      t('Save an encrypted credential for this destination?','Salvar uma credencial criptografada para este destino?'))+'\n'+target)
  }
  async function changeCredential(data:Catalog,profile:Catalog['profiles'][number],value?:string){
    const target={profileId:profile.id,base:profile.base,provisioned:profile.provisioned}
    const change:CredentialChange=value===undefined?{...target,operation:'delete'}:{...target,operation:'save',key:value}
    update(await api<Catalog>('connections/credential',change))
    if(data.selected===profile.id)setAccess(null,'credential-changed')
    clearKey()
    const message=value===undefined?t('Credential deleted.','Credencial excluída.'):profile.provisioned?
      t('Credential replaced.','Credencial substituída.'):t('Credential saved.','Credencial salva.')
    setStatus(message)
    return message
  }
  function save(e:FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const f=new FormData(e.currentTarget)
    const number=(k:string)=>f.get(k)===''?undefined:Number(f.get(k))
    const supported=f.getAll('supported')
    const model=String(f.get('model'))
    const data={id:p.id,name:f.get('name'),base,model,modelProfile:model===p.model?p.modelProfile:undefined,
      auth,...(native?{protocol}:{}),...(anthropicNative&&!f.has('promptCache')?{promptCache:false}:{}),inputCeiling:number('inputCeiling'),discovery:f.has('discovery'),streaming:f.has('streaming'),supported,fields:f.getAll('fields'),
      inline:f.get('inline'),terminal:f.get('terminal'),contextLimit:number('contextLimit'),maxOutput:number('maxOutput'),
      timeoutMs:number('timeoutMs'),temperature:number('temperature'),top_p:number('top_p'),top_k:number('top_k'),
      frequency_penalty:number('frequency_penalty'),presence_penalty:number('presence_penalty'),
      reasoning_effort:f.get('reasoning_effort')||undefined,custom:{
        min_p:supported.includes('min_p')?number('min_p'):undefined,
        repetition_penalty:supported.includes('repetition_penalty')?number('repetition_penalty'):undefined}}
    if(saved?.provisioned&&saved.base!==base){
      setStatus(t('Delete the bound credential before changing destination.','Exclua a credencial vinculada antes de mudar o destino.'))
      return
    }
    const value=credentialAllowed?keyInput.current?.value:''
    if(value&&!approvedKey(value,base,!!saved?.provisioned))return
    let discover=false,savedStatus=''
    void perform(async()=>{
      const updated=await saveConnectionSettings(data)
      update(updated);setAccess(null,'profile-changed');setDirty(false);setProbeError(false)
      if(saved?.base!==base)setOffers([])
      let target=updated.profiles.find(item=>item.id===p.id)
      if(value){
        if(target)savedStatus=await changeCredential(updated,target,value)
        target=target&&{...target,provisioned:true}
      }else{
        savedStatus=t('Profile saved locally.','Perfil salvo localmente.')
        setStatus(savedStatus)
      }
      // Like connecting in SillyTavern: once the profile can reach the provider, its model list is loaded for the owner to pick.
      discover=!!target?.discovery&&(target.auth!=='required'||target.provisioned)&&(!!value||!model||saved?.base!==base)
    }).then(()=>{
      if(discover)void perform(async()=>{
        await selectProfile(p.id)
        await listModels(p.id,true,savedStatus+' ')
      },true,savedStatus)
    })
  }
  function choose(value:string,ask=true){
    if(value===selected)return
    // Unsaved edits, or a typed key that was not saved, are lost when another profile opens.
    const unsaved=dirty||!!keyInput.current?.value
    if(ask&&unsaved&&!window.confirm(t('Discard unsaved changes to this profile?','Descartar as alterações não salvas deste perfil?')))return
    clearKey();setDraft(undefined);setDirty(false);setSelected(value);setStatus('');setOffers([]);setProbeError(false);setSuggested(undefined)
  }
  async function selectProfile(id=selected){
    if(!await selectConnection(id))throw Error('selection-unverified')
  }
  const input=(name:string,text:string,value:string|number|undefined,min?:number,max?:number,step=1)=>
    <label>{text}<input name={name} type={min===undefined?'text':'number'} min={min} max={max} step={step}
      required={name!=='inputCeiling'&&value!==undefined} defaultValue={value} autoComplete="off"/></label>
  // A section asked for by name (a tool that opens Generation or Model Profiles) shows even in Simple mode.
  const shows=(id:'generation'|'models'|'advanced')=>advanced||section===id
  const sections=([
    ['connections',t('Connections','Conexões')],['generation',t('Generation','Geração')],['models',t('Model Profiles','Perfis de modelo')],
    ['appearance',t('Appearance','Aparência')],['workspace',t('Workspace','Espaço de trabalho')],['interface',t('Interface mode','Modo da interface')],
    ['language',t('Language','Idioma')],['backup',t('Backup','Backup')],
    ['advanced',t('Advanced','Avançado')]
  ] as const).filter(([id])=>!(id==='generation'||id==='models'||id==='advanced')||shows(id))
  // Generation and Advanced edit the same saved connection, so they show which one it is.
  const ofConnection=shown==='connections'||shown==='generation'||shown==='advanced'
  return <main ref={page} className="connections" data-index={!section||undefined}>
    <header>{toolbar}<h1>{title}</h1>
      <button className="icon settingsBack" onClick={back} aria-label={t('Back to chat','Voltar à conversa')}><Icon name="left"/></button>
    </header>
    <div ref={index} className="settingsSections" role="navigation" aria-label={t('Settings sections','Seções de configurações')}>
      {sections.map(([id,label])=><button className="outline" key={id} data-section={id} aria-current={shown===id?'page':undefined}
        onClick={()=>setSection(id)}>{label}<Icon name="right"/></button>)}
    </div>
    <button className="settingsList" onClick={()=>setSection(undefined)}><Icon name="left"/>{t('All settings','Todas as configurações')}</button>
    <div className="settings" data-single={shown!=='connections'||undefined}>
      <section className="profiles" hidden={shown!=='connections'} aria-label={t('Provider profiles','Perfis de provedores')}>
        <button className="new" disabled={busy} onClick={()=>choose(crypto.randomUUID())}><Icon name="plus"/>{t('New profile','Novo perfil')}</button>
        {[{id:'demo',name:offline},...catalog.profiles].map(item=>
          <button key={item.id} disabled={busy} aria-current={selected===item.id?'page':undefined} onClick={()=>choose(item.id)}>
            <span className="truncate">{item.name}</span>{item.id===catalog.selected&&<i aria-label={t('Selected','Selecionado')}/>}
          </button>)}

      </section>
      <div className="editor">
        <div id="settings-connections" tabIndex={-1} className="connectionTitle" hidden={!ofConnection}><h2>{demo?offline:saved?.name??t('New profile','Novo perfil')}</h2>
          {(demo||saved)&&<button className="outline" disabled={busy||dirty||catalog.selected===selected}
            onClick={()=>void perform(async()=>{await selectProfile(selected)
              setStatus(demo?offline:t('Profile selected. Connect when ready.','Perfil selecionado. Conecte quando estiver pronto.'))})}>{catalog.selected===selected?t('Selected','Selecionado'):t('Select profile','Selecionar perfil')}</button>}</div>
        {/* Its key differs from the one of the form below, which is a sibling. */}
        {saved&&<div key={'access-'+saved.id} hidden={shown!=='connections'}><LiveAccess profile={saved} t={t} selected={catalog.selected===selected}
          access={access?.profileId===saved.id?access:null} dirty={dirty} busy={busy} setBusy={setBusy} restricted={restricted}
          supervised={catalog.selected===selected&&supervised} setSupervised={setSupervised} chosen={selectProfile}
          reason={catalog.selected===selected?connectionError||connectionReason:t('Connect to use this saved profile.','Conecte para usar este perfil salvo.')}
          error={probeError||catalog.selected===selected&&!!connectionError} update={value=>{
            setStatus('');setProbeError(false);setAccess(value)
          }}/></div>}
        {selectionNotice}
        <div role="status" hidden={!ofConnection}>{status}</div>
        {demo&&!scriptedReplies()?<section id="settings-generation" className="panel" tabIndex={-1} hidden={!ofConnection}>
          <p>{t('Without a connection you can read, edit and organize your chats, but no character replies.',
            'Sem uma conexão, você pode ler, editar e organizar suas conversas, mas nenhum personagem responde.')}</p>
          <button type="button" className="primary" disabled={busy} onClick={()=>choose(crypto.randomUUID())}>{t('Connect an AI','Conectar uma IA')}</button></section>:
        demo?<section id="settings-generation" className="panel" tabIndex={-1} hidden={!ofConnection}><h3>{t('River demo','Demonstração do rio')}</h3><button className="outline" disabled={busy} onClick={()=>void perform(async()=>{
          const models=await api<string[]>('connections/models','demo')
          setStatus(offline+' · '+models.join(', '))
        })}>{t('List demo models','Listar modelos de demonstração')}</button></section>:
        <form key={selected} onChange={event=>{if(!keyInput.current?.isSameNode(event.target))setDirty(true)}} onSubmit={save} onInvalidCapture={showInvalid}>
          <section className="panel connectionSetup" hidden={shown!=='connections'} aria-label={t('Connection setup','Configuração da conexão')}>
            <h3>{t('Connection setup','Configuração da conexão')}</h3>
            <div className="fields">
              {input('name',t('Display name','Nome de exibição'),draft?.name??p.name)}
              <label>{t('Provider','Provedor')}<select aria-label={t('Provider','Provedor')} aria-describedby="provider-protocol" value={provider.id} onChange={e=>{
                const next=providerPreset(e.target.value)
                // Fill only defaults: the endpoint stays editable, and a custom pick clears it for the owner's URL.
                if(next.auth==='keyless')clearKey()
                setDraft({provider:next.id,base:next.base,auth:next.auth,protocol:next.protocol==='openai-compatible'?undefined:next.protocol})
                // Replace the name only while it is empty or still a suggestion from an earlier pick.
                const name=e.currentTarget.form?.elements.namedItem('name')
                if(name instanceof HTMLInputElement&&next.id!=='custom'&&(!name.value.trim()||providerPresets.some(item=>item.name===name.value)))
                  name.value=next.name
              }}>
                {/* Local backends are kept only when the saved profile already uses one, so it still shows. */}
                {(['cloud','local','custom'] as const).filter(group=>group!=='local'||!phoneApp()||provider.group==='local').map(group=><optgroup key={group}
                  label={group==='cloud'?t('Cloud providers','Provedores na nuvem'):group==='local'?t('Local backends','Back-ends locais'):t('Other','Outro')}>
                  {providerPresets.filter(item=>item.group===group).map(item=><option key={item.id} value={item.id}>
                    {item.id==='custom'?t('Custom endpoint','Endpoint personalizado'):item.name}</option>)}
                </optgroup>)}
              </select></label>
              {(provider.protocols?.length??0)>1||native?<label>{t('Protocol','Protocolo')}<select name="protocol" aria-label={t('Protocol','Protocolo')} aria-describedby="provider-protocol"
                value={protocol??'openai-compatible'} onChange={e=>{
                  const value=e.target.value
                  const next=value==='anthropic-messages'||value==='gemini-generate-content'?value:undefined
                  // Follow the protocol's own endpoint while the URL is still a preset default.
                  const presetBases=(provider.protocols??[]).map(item=>presetBase(provider,item))
                  setDraft({...draft,base:presetBases.includes(base)?presetBase(provider,next??'openai-compatible'):base,auth,protocol:next})
                }}>
                {(provider.protocols?.includes('anthropic-messages')||anthropicNative)&&
                  <option value="anthropic-messages">{t('Native Anthropic Messages API','API nativa Anthropic Messages')}</option>}
                {(provider.protocols?.includes('gemini-generate-content')||geminiNative)&&
                  <option value="gemini-generate-content">{t('Native Gemini API','API nativa do Gemini')}</option>}
                <option value="openai-compatible">{t('OpenAI-compatible Chat Completions','Chat Completions compatível com OpenAI')}</option>
              </select></label>:null}
              <div className="connectionType" id="provider-protocol"><span>{t('Protocol','Protocolo')}</span>
                <strong>{anthropicNative?t('Native Anthropic Messages API','API nativa Anthropic Messages'):
                  geminiNative?t('Native Gemini API','API nativa do Gemini'):
                  t('OpenAI-compatible Chat Completions','Chat Completions compatível com OpenAI')}</strong>
                {geminiNative&&<span>{t('System instruction, separate thinking and cache usage. Temperature, Top P and Top K are sent only to Gemini models that accept them (3.1 and earlier); Reasoning effort becomes the model\'s thinking level when it supports that level.',
                  'Instrução de sistema, raciocínio separado e uso de cache. Temperatura, Top P e Top K só são enviados aos modelos Gemini que os aceitam (3.1 e anteriores); o esforço de raciocínio vira o nível de raciocínio do modelo quando ele aceita esse nível.')}</span>}
                {anthropicNative&&<span>{t('System prompt, prompt caching and separate thinking. Temperature, Top P and Top K are sent only to Claude models that accept them (4.6 and earlier); Continue asks newer models to resume instead of prefilling.',
                  'Prompt de sistema, cache de prompt e raciocínio separado. Temperatura, Top P e Top K só são enviados aos modelos Claude que os aceitam (4.6 e anteriores); Continuar pede aos modelos mais novos que retomem em vez de pré-preencher.')}</span>}
                {provider.id==='anthropic'&&!native&&<span>{t('Leave Temperature and Top P unchecked for recent Claude models; the compatibility endpoint rejects them. It also omits thinking and prompt caching.',
                  'Deixe Temperatura e Top P desmarcados em modelos Claude recentes; o endpoint de compatibilidade os recusa. Ele também omite raciocínio e cache de prompt.')}</span>}
                {provider.id==='gemini'&&!native&&<span>{t('Google\'s OpenAI-compatible endpoint. Thinking stays hidden and cache usage is not reported.',
                  'Endpoint compatível com OpenAI do Google. O raciocínio fica oculto e o uso de cache não é informado.')}</span>}
                {provider.group==='local'&&<span>{t('Runs on this device. No API key is sent.','Roda neste aparelho. Nenhuma chave de API é enviada.')}</span>}
                {provider.note&&<span>{t(provider.note.en,provider.note.pt)}</span>}</div>
              <label>{t('API base URL','URL base da API')}<input required name="base" maxLength={256} value={base} autoComplete="off"
                placeholder={provider.id==='custom'?'https://api.example.com/v1':undefined}
                onChange={e=>setDraft({auth:(draft??p).auth,protocol,base:e.target.value,...(draft?.provider==='custom'?{provider:'custom'}:{})})}/></label>
              <label>{t('Authentication','Autenticação')}<select name="auth" value={auth} disabled={local} onChange={e=>{
                const auth=e.target.value as Connection['auth']
                if(auth==='keyless')clearKey()
                setDraft({...draft,base,auth})
              }}>
                <option value="required">{t('API key required','Chave obrigatória')}</option>
                <option value="optional">{t('Use key if saved','Usar chave se salva')}</option>
                <option value="keyless">{t('No credential','Sem credencial')}</option>
              </select></label>

            </div>
            <fieldset className="credentialControls">
              <legend>{t('API Key','Chave de API')}</legend>
              <p>{saved?.provisioned?t('Encrypted record present','Registro criptografado presente'):t('No encrypted record','Sem registro criptografado')}</p>
              {credentialAllowed?<div className="credentialInput">
                <input ref={keyInput} aria-label={t('API Key','Chave de API')} type={showKey?'text':'password'} maxLength={1024}
                  autoComplete="off" autoCapitalize="none" spellCheck={false} disabled={busy}
                  onKeyDown={event=>{if(event.key==='Enter')event.preventDefault()}}/>
                <button type="button" className="outline" disabled={busy} aria-pressed={showKey} onClick={()=>setShowKey(!showKey)}>
                  {showKey?t('Hide key','Ocultar chave'):t('Show key','Mostrar chave')}</button>
              </div>:<p>{local?t('Local backends on this device are used without an API key.','Back-ends locais neste aparelho são usados sem chave de API.'):
                t('Keyless requests omit authorization.','Solicitações sem chave omitem a autorização.')}</p>}
              {credentialAllowed&&!saved&&<p>{t('Save the connection to store the key for this URL.','Salve a conexão para guardar a chave desta URL.')}</p>}
              {(saved?.provisioned||saved&&credentialAllowed)&&<div className="connectionActions">
                {credentialAllowed&&<button type="button" className="outline" disabled={busy||saved!.base!==base||saved!.auth!==auth} onClick={()=>{
                  const value=keyInput.current?.value??''
                  if(saved&&approvedKey(value,saved.base,saved.provisioned))void perform(async()=>{await changeCredential(catalog,saved,value)})
                }}>{saved?.provisioned?t('Replace credential','Substituir credencial'):t('Save credential','Salvar credencial')}</button>}
                {saved?.provisioned&&<button type="button" className="outline" disabled={busy} onClick={()=>{
                  if(window.confirm(t('Delete the credential for this saved destination?','Excluir a credencial deste destino salvo?')+'\n'+saved.base))
                    void perform(async()=>{await changeCredential(catalog,saved)})
                }}>{t('Delete credential','Excluir credencial')}</button>}
              </div>}
            </fieldset>
            <div className="fields">
              {models.length>0&&<label>{t('Model','Modelo')}<select ref={modelList} aria-label={t('Model selection','Seleção de modelo')}
                value={listed(manualModel.current?.value??p.model)?manualModel.current?.value??p.model:''} onChange={event=>{
                if(manualModel.current)manualModel.current.value=event.target.value
                // Picking from the list saves at once; no second step.
                event.currentTarget.form?.requestSubmit()
              }}><option value="" disabled>{t('Choose a model','Escolha um modelo')}</option>
                {models.map(offer=><option key={offer.id} value={offer.id}>{[offer.id,costLabel(offer,chatTokens||usualChat.input,t)].filter(Boolean).join(' · ')}</option>)}</select></label>}
              {models.length>1&&<label>{t('Sort models by','Ordenar modelos por')}<select value={priced||order!=='price'?order:'provider'} onChange={event=>{
                // Only a view of the list: the profile does not change, so the form stays saved.
                event.stopPropagation()
                const next=modelOrders.find(item=>item===event.target.value)??'provider'
                setOrder(next);keepOrder(next)
              }}><option value="provider">{t('Provider order','Ordem do provedor')}</option><option value="name">{t('Name','Nome')}</option>
                {priced&&<option value="price">{t('Lowest price (free first)','Menor preço (grátis primeiro)')}</option>}</select>
                {priced&&<small>{costNote(chatTokens,t)}</small>}</label>}
              {suggested&&listed(suggested)&&<div className="modelSuggestion">
                <span>{t('Suggested for roleplay','Sugerido para roleplay')}: <strong>{suggested}</strong></span>
                <button ref={suggestButton} type="button" className="primary" disabled={busy} onClick={event=>{
                  if(manualModel.current)manualModel.current.value=suggested
                  setSuggested(undefined)
                  event.currentTarget.form?.requestSubmit()
                }}>{t('Use suggested model','Usar modelo sugerido')}</button>
              </div>}
              <label>{t('Manual model ID','ID manual do modelo')}<input ref={manualModel} name="model" defaultValue={p.model} maxLength={128} autoComplete="off"
                placeholder={models.length?t('Or type a model ID','Ou digite o ID de um modelo'):t('e.g. ','ex.: ')+provider.example}/></label>
            </div>
            <div className="toggles">
              <label><input type="checkbox" name="discovery" defaultChecked={p.discovery}/>{t('Allow discovery after approval','Permitir descoberta após aprovação')}</label>
            </div>
            <p>{!saved||dirty?t('Save the connection: the model list loads right after, so you can pick one.','Salve a conexão: a lista de modelos carrega logo em seguida para você escolher.'):
              catalog.selected!==selected?t('Select this profile to test or fetch models.','Selecione este perfil para testar ou consultar modelos.'):
              !canProbe?t('Save the required API key to test or fetch models.','Salve a chave de API obrigatória para testar ou consultar modelos.'):
              t('Test Connection checks the models endpoint. Fetch Models also reads its list. Both require approval and neither sends a chat request.',
                'Testar conexão verifica o endpoint de modelos. Buscar modelos também lê a lista. Ambas exigem aprovação e nenhuma envia uma mensagem de chat.')}</p>
            <div className="connectionActions">
              <button type="button" className="outline" disabled={busy||!canProbe||!saved?.discovery} onClick={()=>probe('models')}>{t('Fetch models','Buscar modelos')}</button>
              <button type="button" className="outline" disabled={busy||!canProbe} onClick={()=>probe('test')}>{t('Test connection','Testar conexão')}</button>
              <button className="primary" disabled={busy}>{t('Save connection','Salvar conexão')}</button>
            </div>
          </section>
          {/* Hidden, not removed: the profile form saves these values from every part, and in Simple mode. */}
          <section id="settings-generation" className="panel" tabIndex={-1} hidden={shown!=='generation'}>
            <h3>{t('Generation parameters','Parâmetros de geração')}</h3>
            <div className="fields">
              {input('contextLimit',t('Context limit','Limite de contexto'),p.contextLimit,512,2000000)}
              {input('maxOutput',t('Response limit','Limite da resposta'),p.maxOutput,1,131072)}
            </div>
            <div className="toggles"><label><input type="checkbox" name="streaming" defaultChecked={p.streaming}/>Streaming</label>
              {anthropicNative&&<label><input type="checkbox" name="promptCache" defaultChecked={p.promptCache!==false}/>
                {t('Prompt caching (cache reads are cheaper; writes cost slightly more)','Cache de prompt (leituras custam menos; gravações custam um pouco mais)')}</label>}</div>
            <div className="toggles"><label><input type="checkbox" checked={exposedReasoning} onChange={event=>{
              event.stopPropagation()
              setExposedReasoning(event.target.checked)
            }}/>{t('Show provider-exposed reasoning during streaming','Mostrar raciocínio fornecido pelo provedor durante a transmissão')}</label></div>
            <p>{t('Only checked options can be sent. Min P and repetition penalty are optional extensions.','Somente opções marcadas podem ser enviadas. Min P e penalidade de repetição são extensões opcionais.')}</p>
            <div className="fields">{parameters.map(k=><div key={k}>
              <label className="param"><input name="supported" type="checkbox" value={k} defaultChecked={p.supported.includes(k)}/>{label[k]}</label>
              {k==='reasoning_effort'?<select aria-label={label[k]} name={k} defaultValue={p[k]??''}>
                <option value="">—</option><option value="low">{t('Low','Baixo')}</option><option value="medium">{t('Medium','Médio')}</option><option value="high">{t('High','Alto')}</option>
              </select>:<input name={k} aria-label={label[k]} type="number" step={k==='top_k'?1:'any'}
                required={!['top_k','min_p','repetition_penalty'].includes(k)}
                defaultValue={k==='min_p'||k==='repetition_penalty'?p.custom[k]:p[k]}/>}
            </div>)}</div>
          </section>
          <section id="settings-advanced-profile" className="panel" hidden={shown!=='advanced'}>
            <h3>{t('Response handling','Tratamento da resposta')}</h3>
            <div className="fields">
              {input('inputCeiling',t('Input ceiling (optional)','Limite de entrada (opcional)'),p.inputCeiling,1,2000000)}
              {input('timeoutMs',t('Timeout without a response (ms)','Tempo limite sem resposta (ms)'),p.timeoutMs,1000,180000)}
              <label>{t('Stream ending','Fim do fluxo')}<select name="terminal" defaultValue={p.terminal}><option value="done">[DONE]</option><option value="finish-eof">finish_reason + EOF</option></select></label>
              <label>{t('Inline reasoning filter','Filtro de raciocínio embutido')}<select name="inline" defaultValue={p.inline}><option value="none">{t('None','Nenhum')}</option><option value="think">&lt;think&gt;</option><option value="reasoning">&lt;reasoning&gt;</option></select></label>
            </div>
            <p>{t('Reasoning storage is off. Detect signals in these fields. Optional live display lasts only during generation.','O raciocínio não é armazenado. Detectar sinais nestes campos. A exibição opcional dura apenas durante a geração.')}</p>
            <div className="toggles">{(['reasoning','reasoning_content','reasoning_details','thinking'] as const).map(k=>
              <label key={k}><input name="fields" type="checkbox" value={k} defaultChecked={p.fields.includes(k)}/>{k}</label>)}</div>
          </section>
          {(shown==='generation'||shown==='advanced')&&<div className="connectionActions">
            <button className="primary" disabled={busy}>{t('Save connection','Salvar conexão')}</button></div>}
        </form>}
        {shows('models')&&<section id="settings-models" className="panel modelSettings" tabIndex={-1} hidden={shown!=='models'}>{modelSettings(update)}</section>}
        {personalSettings}
        {shows('advanced')&&<section id="settings-advanced" className="panel" tabIndex={-1} hidden={shown!=='advanced'}>
          <h3>{t('Advanced','Avançado')}</h3>
          <button className="outline" disabled={busy} onClick={()=>void perform(async()=>{
            await renew()
            setStatus(t('Session renewed','Sessão renovada'))
          })}>{t('Renew session','Renovar sessão')}</button>
        </section>}
      </div>
    </div>
  </main>
}
