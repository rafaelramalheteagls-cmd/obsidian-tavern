import {TextArea} from './TextArea.tsx'
import {StorageNotice} from './StorageNotice.tsx'
import { lazy,Suspense,useCallback,useEffect,useLayoutEffect,useMemo,useRef,useState,type ComponentProps,type ReactNode } from 'react'
import { createRoot } from 'react-dom/client'
import { flushSync } from 'react-dom'
import type { Catalog, ChatItem, View, Start, Inspection, Review, Access, AccessState, AttemptTransport,AttemptInspection,Connection,EngineRevision,AuthorNoteReceipt,ManualMemoryReceipt } from '@tavern/contracts'
import {messageTextLimit,personaTitle,projectNames} from '@tavern/contracts'
import {OmpStream,placeTranslation,translatableParts,withoutTrackers,type OmpContract,type ParsedOmpResponse} from '@tavern/contracts/omp'
import { api, pair, RequestError, stream } from './api.ts'
import {WritingControl} from './WritingControl.tsx'
import { Icon, Brand } from './icons.tsx'
import { en, pt } from './copy.ts'
import type {EngineContext} from './EngineWorkspace.tsx'
import {PanelResize,PrimaryRoutes,ShellSwitch,WorkspaceSettings,readRoute,useWorkspacePreferences,type Route,type StudioRoute} from './workspace.tsx'
import {ChronicleWorkspace} from './ChronicleWorkspace.tsx'
import {PersonaWorkspace} from './PersonaWorkspace.tsx'
import {CharacterLibrary} from './CharacterLibrary.tsx'
import {assetUrl} from './CharacterEditor.tsx'
import {continueNote} from './omp-copy.ts'
import {AttemptDetails,attemptExplanation} from './AttemptDetails.tsx'
import { QuickConnectionPicker } from './QuickConnectionPicker.tsx'
import {canList} from './model-offers.ts'
import type {SettingsSection} from './Connections.tsx'
import {connectionSettings,sameConnectionSettings,saveConnectionSettings,type SavedConnection} from './connection-settings.ts'
import {sameBinding} from './preset-settings.ts'
import {useLocalDisplay} from './LocalDisplay.tsx'
import {useChatPanels} from './semantic/ChatPanels.tsx'
import {NarrativeText} from './NarrativeText.tsx'
import {MessageActions,ListenButton,TranslateButton} from './MessageActions.tsx'
import {TranslationNote,translateLabel,useMessageTranslations} from './translation.tsx'
import {EmptyChat} from './EmptyChat.tsx'
import {StoryMap} from './StoryMap.tsx'
import {NewChat} from './NewChat.tsx'
import {ChatList,RenameChat,messageTime} from './ChatList.tsx'
import {flushDrafts,readDraft,saveDraft} from './drafts.ts'
import {ChatBackdrop,ChatLookDialog,imageBehind} from './ChatLook.tsx'
import {ChatScenario} from './ChatScenario.tsx'
import {GuideReply} from './GuideReply.tsx'
import {QuickReplies,WritingBar} from './WritingBar.tsx'
import {useSwipes} from './swipes.ts'
import {around,latest,newer,older,overgrown,useChatSpan,type Span} from './chat-span.ts'
import {PersonaFace,PersonaPicker} from './PersonaPicker.tsx'
import {CharacterSheet,type ChatCharacter} from './CharacterSheet.tsx'
import {createExample} from './example.ts'
import {alertsOn,endReply,expectReply} from './reply-alert.ts'
import {listenLabel,useReadAloud} from './read-aloud.tsx'
import {markScriptedReplies,noConnection,scriptedReplies} from './platform.ts'
import type {SearchDestination} from './LibrarySearch.tsx'
import './style.css'
import {applied,classicSurfaces,paletteStyle} from './appearance.ts'
import {campaignTitle} from './campaign-title.ts'
import {Modal} from './Modal.tsx'
import {Welcome} from './Welcome.tsx'
import {ChatExport} from './ChatExport.tsx'
import {removeChat} from './removal.ts'
import {LorebookChoicePanel} from './LorebookChoices.tsx'
import {ThinkingAdvice,withLowReasoning} from './ThinkingHint.tsx'
import {largerContext,MemoryNotice,MemoryPanel,TightNotice,useAutomaticMemory} from './AutomaticMemory.tsx'
import {StoryStatePanel} from './StoryState.tsx'
import {GroupBar,GroupPanel,withoutName} from './GroupChat.tsx'
import {EngineDetails,SessionDetails} from './DetailsPanel.tsx'
import './palette.css'

const LorebookStudio=lazy(()=>import('./LorebookStudio.tsx'))
const LibrarySearch=lazy(()=>import('./LibrarySearch.tsx'))

const key=()=>crypto.randomUUID()
const SceneDashboard=lazy(()=>import('./SceneDashboard.tsx'))
const AuthorNotePanel=lazy(()=>import('./AuthorNotePanel.tsx'))
const ManualMemory=lazy(()=>import('./ManualMemory.tsx'))
const StructuredResponse=lazy(()=>import('./OmpResponse.tsx'))
const InspectorPro=lazy(()=>import('./InspectorPro.tsx'))
const QuickGeneration=lazy(()=>import('./QuickGeneration.tsx'))
const QuickPresets=lazy(()=>import('./QuickPresets.tsx'))
const ChatPreset=lazy(()=>import('./ChatPreset.tsx'))
const ModelProfiles=lazy(()=>import('./ModelProfiles.tsx'))
const Connections=lazy(()=>import('./Connections.tsx').then(module=>({default:module.Connections})))
const EngineWorkspace=lazy(()=>import('./EngineWorkspace.tsx').then(module=>({default:module.EngineWorkspace})))
function OmpResponse(props:ComponentProps<typeof StructuredResponse>){
  return <Suspense fallback={<p role="status">{props.t('Loading response…','Carregando resposta…')}</p>}>
    <StructuredResponse {...props}/>
  </Suspense>
}
/** Asks one member of a group to reply. `alone` does not go on to the others. */
/** `talk`: the characters talk among themselves, and this many replies come after this one. */
type GroupTurn={speaker:string;alone?:true;talk?:number}
type ConnectionSync='ready'|'selecting'|'committed'|'unverified'|'rejected'
type ParameterSave={from:'generation'|'picker'|'limit'|'reasoning'|'memory';base:SavedConnection;settings:Connection;outcome:'preflight'|'stale'|'committed'|'unverified'|'rejected'}
type ParameterEdit={base:SavedConnection|undefined;stale?:boolean;notice?:{text:string;kind:'error'|'status'}}
type StreamedOmp={contract:OmpContract;text:string;parsed:ParsedOmpResponse}
function App(){
  const {prefs,update,reset,commit,status:workspaceStatus,load:loadWorkspace,saveDictionary}=useWorkspacePreferences()
  // Absent means Advanced: owners from before the modes keep every tool in view.
  const advanced=prefs.interfaceMode!=='simple'
  const language=prefs.language
  const setLanguage=(value:string)=>update('language',value==='pt-BR'?'pt-BR':'en')
  const t=language==='en'?en:pt
  const [route,setRoute]=useState(readRoute)
  const [lastStudioRoute,setLastStudioRoute]=useState<StudioRoute>(()=>route==='chat'?'home':route)
  const mode=route==='chat'?'tavern':'studio'
  const [campaignId,setCampaignId]=useState<string>()
  const [settingsSection,setSettingsSection]=useState<SettingsSection|undefined>(()=>globalThis.tavernStart)
  // Back on a phone returns to the list of parts only when the owner came from it.
  const fromSettingsList=useRef(false)
  const [startProvider,setStartProvider]=useState<string>()
  const [startMigration,setStartMigration]=useState(false)
  const [searchTarget,setSearchTarget]=useState<SearchDestination>()
  const [destinationKey,setDestinationKey]=useState(0)
  const searchTrigger=useRef<HTMLButtonElement|null>(null)
  const resumingSearch=useRef(false)
  const [studioPreset,setStudioPreset]=useState<EngineRevision>()
  const [presetWork,setPresetWork]=useState<'idle'|'writing'|'unverified'>('idle')
  const presetWorkNow=useRef(presetWork)
  const freshPresetBranches=useRef(new Set<string>())
  const presetsDirty=useRef(false)
  const presetDirtyChanged=useCallback((dirty:boolean)=>{presetsDirty.current=dirty},[])
  const libraryDirty=useRef(false)
  const dirtyChanged=useCallback((value:boolean)=>{libraryDirty.current=value},[])
  const [detailsDrawer,setDetailsDrawer]=useState(false)
  const [presetPanel,setPresetPanel]=useState<'side'|'sheet'>()
  const navClose=useRef<HTMLButtonElement>(null)
  const detailsClose=useRef<HTMLButtonElement>(null)
  const drawerTrigger=useRef<HTMLButtonElement|null>(null)
  /** A message from the search that the feed must show next; null is the opening greeting. */
  /** Renaming was asked for in the story map, so it goes back there. */
  const [mapReturn,setMapReturn]=useState(false)
  const jumpTo=useRef<string|null|undefined>(undefined)
  const chatScroll=useRef<{branch:string;top:number;follow:boolean}|null>(null)
  const [catalog,setCatalog]=useState<Catalog>({selected:'demo',profiles:[]})
  const selectedProfile=useRef(catalog.selected)
  const accessRead=useRef(0)
  const connectionRevision=useRef(0)
  const [connectionSync,setConnectionSync]=useState<ConnectionSync>('ready')
  const sync=useRef<ConnectionSync>('ready')
  const parameterSave=useRef<ParameterSave|null>(null)
  const remote=catalog.selected!=='demo'
  // Nothing can answer: no connection is selected, and no scripted replies stand in for one.
  const unconnected=!remote&&!scriptedReplies()
  const [started,setStarted]=useState(false)
  const [connecting,setConnecting]=useState(false)
  const connectButton=useRef<HTMLButtonElement>(null)
  const profile=catalog.profiles.find(p=>p.id===catalog.selected)
  const missingModel=!!profile&&!profile.model
  const tr=useCallback((a:string,b:string)=>language==='en'?a:b,[language])
  const [access,setAccess]=useState<Access|null>(null)
  const [accessReason,setAccessReason]=useState<AccessState['reason']>('not-enabled')
  const [reviewProfile,setReviewProfile]=useState<string>()
  const [connectionError,setConnectionError]=useState('')
  const [continuing,setContinuing]=useState<string>()
  const [exposed,setExposed]=useState('')
  const [drafting,setDrafting]=useState(false)
  const live=connectionSync==='ready' && access && access.profileId===profile?.id ? access:null
  const supervised=connectionSync==='ready'&&remote&&(accessReason==='restricted'||!!profile&&reviewProfile===profile.id)
  const exposedReasoning=prefs.exposedReasoning??live?.transient??false
  const hasRestrictions=!!live&&(live.remaining!==null||live.available!==null||live.expires!==null||live.operations.length<6)
  const insufficientAllowance=!!(live&&profile&&live.available!==null&&live.available<=profile.maxOutput)
  const allowed=(mode:Access['operations'][number])=>remote?!insufficientAllowance&&!!live?.operations.includes(mode):!unconnected
  const operationNames:Record<Access['operations'][number],string>={
    normal:t.send,continue:t.more,regenerate:tr('Regenerate','Regenerar'),alternative:t.alt,
    impersonate:tr('Draft a user turn','Rascunhar mensagem do usuário'),resume:tr('Resume partial','Retomar parcial')
  }
  const inactiveReasons:Record<NonNullable<AccessState['reason']>,string>={
    'not-enabled':tr('Connect this profile to chat.','Conecte este perfil para conversar.'),
    expired:tr('The connection expired. Reconnect to chat.','A conexão expirou. Reconecte para conversar.'),
    revoked:tr('Disconnected. Reconnect to chat.','Desconectado. Reconecte para conversar.'),
    'requests-exhausted':tr('Request allowance exhausted.','Limite de solicitações esgotado.'),
    'tokens-exhausted':tr('Estimated token allowance exhausted.','Limite estimado de tokens esgotado.'),
    'profile-changed':tr('Profile changed. Reconnect to use the saved settings.','O perfil mudou. Reconecte para usar as configurações salvas.'),
    'credential-changed':tr('Credential changed or is unavailable. Review the profile.','A credencial mudou ou está indisponível. Revise o perfil.'),
    restricted:tr('This validation profile uses per-message review.','Este perfil de validação usa revisão por mensagem.')
  }
  const missingCredential=profile?.auth==='required'&&!profile.provisioned&&profile.base.startsWith('https:')
  const inactiveReason=missingCredential?tr('Save the required API key in API Connections.','Salve a chave de API obrigatória em Conexões de API.'):inactiveReasons[accessReason??'not-enabled']
  const parameterProblem=parameterSave.current
    ?parameterSave.current.outcome==='committed'
      ?parameterSave.current.from==='limit'?tr('Limit saved. Connection status could not be verified.','Limite salvo. Não foi possível verificar o estado da conexão.'):
        parameterSave.current.from==='picker'?tr('Model saved. Connection status could not be verified.','Modelo salvo. Não foi possível verificar o estado da conexão.'):
        tr('Parameters saved. Connection status could not be verified.','Parâmetros salvos. Não foi possível verificar o estado da conexão.')
      :parameterSave.current.outcome==='rejected'
        ?tr('Save refused. Connection status could not be verified.','Gravação recusada. Não foi possível verificar o estado da conexão.')
        :['preflight','stale'].includes(parameterSave.current.outcome)
          ?tr('Refresh the saved profile before attempting a save.','Atualize o perfil salvo antes de tentar salvar.')
          :tr('The save could not be confirmed. Refresh connection status before generating.',
            'Não foi possível confirmar a gravação. Atualize o estado da conexão antes de gerar.')
    :''
  const syncProblem=connectionSync!=='ready'&&connectionSync!=='selecting'&&parameterProblem?parameterProblem:connectionSync==='committed'
    ?tr('Profile selected. Connection status could not be verified.','Perfil selecionado. Não foi possível verificar o estado da conexão.')
    :connectionSync==='rejected'
      ?tr('Selection refused. Connection status could not be verified.','Seleção recusada. Não foi possível verificar o estado da conexão.')
      :connectionSync==='unverified'
        ?tr('Selection could not be confirmed. Refresh the connection status before generating.','Não foi possível confirmar a seleção. Atualize o estado da conexão antes de gerar.')
        :''
  const connectionLabel=connectionSync==='selecting'?tr('Checking connection…','Verificando conexão…'):
    syncProblem?tr('Status unverified','Estado não verificado'):
    unconnected?noConnection(tr):!remote?tr('Demo','Demonstração'):connectionError?tr('Connection error','Erro de conexão'):
    live?tr('Connected','Conectado'):supervised?tr('Per-message review','Revisão por mensagem'):tr('Disconnected','Desconectado')
  const denied=(mode:Access['operations'][number])=>allowed(mode)?undefined:unconnected?tr('Connect an AI to use this.','Conecte uma IA para usar isto.'):
    insufficientAllowance?tr('Estimated tokens remaining cannot cover the configured output limit.','Os tokens estimados restantes não cobrem o limite de saída.'):live?tr('This operation is outside the authorization.','Esta operação não faz parte da autorização.') : inactiveReason
  const sendBlocked=remote?(live?!allowed('normal'):!supervised):unconnected
  const offlineName=noConnection(tr)
  function showSettings(section:SettingsSection){
    if(!navigate('settings'))return false
    setSettingsSection(section)
    return true
  }
  function showConnections(){showSettings('connections')}
  /** Picks a saved connection, or the service to create the first one. */
  function connectAI(){
    if(catalog.profiles.length){setPickerError('');setDialog('picker')}
    else setConnecting(true)
  }
  function setSync(state:ConnectionSync){
    sync.current=state
    setConnectionSync(state)
  }
  async function refreshAccess(reconcile=false){
    if(!reconcile&&sync.current!=='ready')return
    const expected=selectedProfile.current
    const read=++accessRead.current
    const state=await api<AccessState>('access/status')
    if(read!==accessRead.current||expected!==selectedProfile.current){
      if(reconcile)throw Error('stale')
      return
    }
    if(state.scope&&state.scope.profileId!==expected){
      setAccess(null)
      if(reconcile)throw Error('stale')
      return
    }
    setAccess(state.scope)
    setAccessReason(state.reason)
  }
  function applyCatalog(data:Catalog){
    if(selectedProfile.current!==data.selected){
      accessRead.current++
      selectedProfile.current=data.selected
      clearSelectionContext()
    }
    setCatalog(data)
  }
  const [review,setReview]=useState<Review>()
  const [phase,setPhase]=useState('')
  const [seconds,setSeconds]=useState(0)
  const controller=useRef<AbortController|null>(null)
  const alerts=useRef(false)
  alerts.current=alertsOn(prefs.replyAlert)
  const [reviewing,setReviewing]=useState(false)
  const labels:Record<string,string>={
    ready:tr('Review the candidate before adding it to the story.','Revise a opção antes de incluí-la na história.'),
    draft:tr('Draft ready · Edit before sending','Rascunho pronto · Edite antes de enviar'),
    'operation-not-authorized':tr('This operation is outside the authorization.','Esta operação não faz parte da autorização.'),
    'budget-exhausted':tr('Token allowance exhausted. Check the connection limits.','Limite de tokens esgotado. Confira os limites da conexão.'),
    partial:tr('Partial reply · Not published','Resposta parcial · Não publicada'),
    connecting:tr('Connecting','Conectando'),waiting:tr('Waiting for provider','Aguardando provedor'),
    reasoning:tr('Reasoning signal received','Sinal de raciocínio recebido'),
    streaming:tr('Receiving narrative','Recebendo narrativa'),accepted:tr('Completed','Concluído'),
    cancelled:tr('Cancelled','Cancelado'),timeout:tr('Request timed out','Tempo esgotado'),
    length:tr('Output limit reached. Reply discarded.','Limite atingido. Resposta descartada.'),
    interrupted:tr('Incomplete stream. Reply discarded.','Fluxo incompleto. Resposta descartada.'),
    'authorization-required':supervised?tr('Review expired or already used. Review again.','Revisão expirada ou já usada. Revise de novo.'):
      tr('Reconnect in API Connections before sending.','Reconecte em Conexões de API antes de enviar.'),
    'credential-unavailable':tr('Check the saved credential.','Verifique a credencial salva.'),
    'compilation-blocked':tr('Compilation blocked. Check the Prompt Inspector.','Compilação bloqueada. Confira o Inspetor de prompt.'),
    'message-limit':tr('An emitted message exceeds 32,000 characters. Shorten the active prompt content.','Uma mensagem do prompt ultrapassa 32.000 caracteres. Encurte o conteúdo ativo.'),
    'lore-plan-limit':tr('Runtime lore exceeded its scan limit. Shorten the input or disable runtime lore in Bindings.',
      'A lore excedeu o limite de busca. Encurte a entrada ou desative a lore na geração em Vínculos.'),
    'invalid-lore-input':tr('The selected history or lore cannot be scanned safely. Check Bindings.',
      'Não foi possível analisar o histórico ou a lore com segurança. Confira os vínculos.'),
    'input-ceiling-overflow':tr('The retained input exceeds the configured input ceiling.','A entrada retida excede o teto de entrada configurado.'),
    'output-reservation-overflow':tr('The output reservation exceeds the active budget.','A reserva de saída excede o orçamento ativo.'),
    'manual-memory-overflow':tr('Shorten or disable Manual memory before sending.','Encurte ou desative a memória manual antes de enviar.'),
    'reasoning-only':tr('The model only reasoned and wrote no reply','O modelo só raciocinou e não escreveu a resposta'),
    'rate-limit':tr('Provider rate limit reached','Limite de requisições atingido'),
    tls:tr('TLS verification failed. Check the saved provider URL.','A verificação TLS falhou. Confira a URL salva do provedor.'),
    dns:tr('The provider address could not be resolved.','Não foi possível resolver o endereço do provedor.'),
    network:tr('The network connection failed.','A conexão de rede falhou.'),
    'campaign-unavailable':tr('This campaign is unavailable or archived.','Esta campanha está indisponível ou arquivada.'),
    'campaign-archived':tr('Restore the campaign before changing the conversation.','Restaure a campanha antes de alterar a conversa.'),
    example:tr('This example was written in advance. The arrows below the last reply show another version, and the branch in Conversations takes the story another way.',
      'Este exemplo já veio escrito. As setas abaixo da última resposta mostram outra versão, e a ramificação em Conversas leva a história por outro caminho.'),
    'connection-required':tr('Connect an AI to get replies.','Conecte uma IA para receber respostas.'),
    'chat-deleted':tr('Chat deleted.','Conversa excluída.'),'session-busy':tr('Wait for the reply to finish and try again.','Espere a resposta terminar e tente de novo.'),
    permission:tr('Provider denied access','Acesso negado pelo provedor'),stale:t.stale,'context-overflow':t.limit
  }
  const connectionTitle=language==='en'?'API Connections':'Conexões de API'
  const [chats,setChats]=useState<ChatItem[]>([])
  const refreshSequence=useRef(0)
  const [viewStatus,setViewStatus]=useState<'loading'|'ready'|'failed'>('loading')
  const [view,setView]=useState<View>()
  const memoryDirty=useRef(false)
  const noteDirty=useRef(false)
  const markNoteDirty=useCallback((value:boolean)=>{noteDirty.current=value},[])
  const memorySavingNow=useRef(false)
  const [memorySaving,setMemorySaving]=useState(false)
  const markMemoryDirty=useCallback((value:boolean)=>{memoryDirty.current=value},[])
  const markMemorySaving=useCallback((value:boolean)=>{memorySavingNow.current=value;setMemorySaving(value)},[])
  const [blocked,setBlocked]=useState(false)
  const [engineContext,setEngineContext]=useState<EngineContext>()
  const [menu,setMenu]=useState(false)
  const [dialog,setDialog]=useState<'map'|'new'|'prompt'|'edit'|'raw'|'picker'|'generation'|'presets'|'search'|'persona'|'character'|'rename'|'guide'|'quickReplies'|'scenario'|'look'|null>(null)
  const [renaming,setRenaming]=useState<ChatItem>()
  const [sheet,setSheet]=useState<ChatCharacter>()
  const [parameterEdit,setParameterEdit]=useState<ParameterEdit>()
  const generationTitle=tr('Generation parameters','Parâmetros de geração')
  const selectingProfile=connectionSync==='selecting'
  const [pickerError,setPickerError]=useState('')
  const pickerTrigger=useRef<HTMLButtonElement|null>(null)
  const parametersTrigger=useRef<HTMLButtonElement|null>(null)
  const presetsTrigger=useRef<HTMLButtonElement|null>(null)
  const toolbarDialog=useRef<'map'|'picker'|'generation'|'presets'|null>(null)
  const [roleplayDefault,setRoleplayDefault]=useState<{name:string;binding:NonNullable<Inspection['binding']>}|null>(null)
  const [edit,setEdit]=useState({target:'',text:''})
  const [text,setBox]=useState('')
  /** The branch whose text is in the message field. */
  const written=useRef<string>(undefined)
  function setText(value:string){
    setBox(value)
    if(written.current)saveDraft(written.current,value)
  }
  const [preview,setPreview]=useState('')
  const [ompPreview,setOmpPreview]=useState<StreamedOmp>()
  const [pending,setPending]=useState('')
  const [run,setRun]=useState('')
  // Group chats. `voice` writes now and `next` follows; `chain` is the chat whose round goes on after an accepted reply.
  const [round,setRound]=useState<{voice?:{name:string;avatar:string|null}|undefined;next:string[]}>()
  const [chain,setChain]=useState<string>()
  // The characters talk among themselves: how many replies are still to come, and whether the next one is due.
  const [talk,setTalk]=useState<{branch:string;left:number;due?:true}>()
  // The branch whose edited message waits for its reply.
  const [resend,setResend]=useState<string>()
  // Why the last message could not go out, for the connection it was meant for.
  const [tight,setTight]=useState<{code:string;branch:string;profile:string|undefined;limit:number;prompt:number;reply:number;larger:number|undefined}>()
  const stopRound=useRef(false)
  const reviewTurn=useRef<GroupTurn>(undefined)
  const [message,setMessage]=useState('')
  const [inspection,setInspection]=useState<Inspection>()
  const [failed,setFailed]=useState<{id:string;transport:AttemptTransport}>()
  const [completedAttempt,setCompletedAttempt]=useState<string>()
  const [initialAttempt,setInitialAttempt]=useState<AttemptInspection>()
  const [raw,setRaw]=useState('')
  const [messageMenu,setMessageMenu]=useState<string>()
  const messageReturn=useRef<HTMLButtonElement|null>(null)
  const composing=useRef(false)
  const [ime,setIme]=useState(false)
  function composition(active:boolean){composing.current=active;setIme(active)}
  const [budgetSummary,setBudgetSummary]=useState<Inspection['budget']|null>(null)
  const [quick,setQuick]=useState(false)
  const [quickData,setQuickData]=useState<{budget:Inspection['budget'];last:boolean;status:string;messages:number;diagnostics:number;remaining?:number;reasoning?:number}>()
  const [inspectorProblem,setInspectorProblem]=useState('')
  const [lastPlan,setLastPlan]=useState(false)
  const inspectedDraft=useRef<{command:Start;digest:string}|undefined>(undefined)
  const input=useRef<HTMLTextAreaElement>(null)
  const feed=useRef<HTMLDivElement>(null)
  const current=chats.find(c=>c.branch===view?.guard.branch)
  const tail=view?.history.at(-1)
  const count=view?.history.length??0
  const {start:firstRow,end:lastRow,move:moveSpan}=useChatSpan(view?.guard.branch,count)
  const nothingCut=view?.ompContinue==='ambiguous'&&(view.tailImported||view.tailFinished)
  const continuationStatus=nothingCut?view.tailImported?tr('The AI did not write this message here, so there is nothing to continue.',
    'A IA não escreveu esta mensagem aqui, então não há o que continuar.'):
    tr('This reply is complete, so there is nothing to continue.','Esta resposta está completa, então não há o que continuar.'):continueNote(view?.ompContinue,tr)
  const continuationBlocked=view?.ompContinue==='ambiguous'||view?.ompContinue==='structurally-complete'
  const choices=view?.alternatives??[]
  const index=choices.indexOf(view?.guard.head??'')
  const locked=!!run||reviewing||memorySaving
  const profileSwitchBlocked=locked||!!review||selectingProfile||presetWork!=='idle'
  const archived=!!view?.session?.archived
  const generationLocked=locked||viewStatus==='loading'||archived||connectionSync!=='ready'||presetWork!=='idle'
  const configuration=view?.session?.configuration.id
  const messageActionReason=archived?tr('Archived campaign · Read-only','Campanha arquivada · Somente leitura'):
    locked?tr('Wait for the current generation or review.','Aguarde a geração ou revisão atual.'):
    generationLocked?tr('Verify the active configuration before making changes.','Verifique a configuração ativa antes de fazer alterações.'):undefined
  function canLeaveLibrary(){
    return !libraryDirty.current&&!presetsDirty.current||window.confirm(tr('Discard unsaved changes?','Descartar alterações não salvas?'))
  }
  function canLeaveMemory(){
    return !memorySavingNow.current&&(!memoryDirty.current||window.confirm(tr('Discard unsaved memory edits?',
      'Descartar as edições não salvas da memória?')))&&(!noteDirty.current||window.confirm(tr('Discard unsaved author’s note edits?',
      'Descartar as edições não salvas da nota do autor?')))
  }
  function rememberChatScroll(el:HTMLDivElement,end=lastRow){
    if(view)chatScroll.current={branch:view.guard.branch,top:el.scrollTop,
      follow:end===Infinity&&el.scrollHeight-el.scrollTop-el.clientHeight<120}
  }
  /** Draws an earlier or later part of the chat. What the reader sees stays where it is. */
  function moveThrough(turn:typeof older|typeof newer){
    const el=feed.current
    if(!el||!view)return
    const rows=[...el.querySelectorAll<HTMLElement>('.row[data-message]:not([data-message=opening])')]
    const stays=(span:Span)=>rows.filter((_,index)=>firstRow+index>=span.start&&firstRow+index<span.end)
    const span=(keep:boolean)=>turn({start:firstRow,end:lastRow},count,keep)
    let next=span(false),kept=stays(next)
    // A message with the focus or with selected text is not taken away.
    if(getSelection()?.isCollapsed===false||rows.some(row=>row.contains(document.activeElement)&&!kept.includes(row))){next=span(true);kept=stays(next)}
    const top=el.getBoundingClientRect().top
    const still=kept.find(row=>row.getBoundingClientRect().bottom>top)??kept.at(-1),before=still?.getBoundingClientRect().top??0
    flushSync(()=>moveSpan(next))
    if(still)el.scrollTop+=still.getBoundingClientRect().top-before
    rememberChatScroll(el,next.end)
  }
  function scrolled(el:HTMLDivElement){
    rememberChatScroll(el)
    if(firstRow>0&&el.scrollTop<1200)moveThrough(older)
    else if(lastRow<count&&el.scrollHeight-el.scrollTop-el.clientHeight<1200)moveThrough(newer)
  }
  /** The buttons at both ends, for the keyboard and screen readers. The focus goes on from the message at that end. */
  function showMore(where:'older'|'newer'|'latest'){
    const el=feed.current,next=where==='older'?view?.history[firstRow-1]:where==='newer'?view?.history[lastRow]:tail
    if(!el||!view||!next)return
    if(where==='latest'){
      chatScroll.current={branch:view.guard.branch,top:0,follow:true}
      flushSync(()=>moveSpan(latest(count)))
    }else moveThrough(where==='older'?older:newer)
    const row=el.querySelector<HTMLElement>('[data-message="'+CSS.escape(next.id)+'"]')
    if(row){row.tabIndex=-1;row.focus({preventScroll:where==='latest'})}
  }
  function navigate(next:Route,confirmed=false){
    if(reviewing||sync.current==='selecting'||presetWorkNow.current!=='idle'||
      (!confirmed&&next!==route&&(!canLeaveLibrary()||!canLeaveMemory())))return false
    if(next!==route)setSearchTarget(undefined)
    if(route==='chat'&&next!=='chat'&&feed.current){
      rememberChatScroll(feed.current)
    }
    if(next!=='chat')setLastStudioRoute(next)
    if(next==='settings'){setSettingsSection(undefined);fromSettingsList.current=false}
    if(next==='engine')setStudioPreset(undefined)
    if(next!=='chat'&&dialog==='presets'){presetsDirty.current=false;setDialog(null)}
    if(next!=='chat'&&dialog==='generation'){setDialog(null);setParameterEdit(undefined)}
    if(route!==next)history.pushState(null,'','#'+next)
    setRoute(next)
    setMenu(false)
    setDetailsDrawer(false)
    if(menu)requestAnimationFrame(()=>{
      const heading=document.querySelector<HTMLElement>('.workspaceCenter main>header h1')
      heading?.setAttribute('tabindex','-1')
      heading?.focus({preventScroll:true})
    })
    return true
  }
  const close=()=>{
    if(review)void api('live/dismiss',{key:review.key,revision:review.revision}).catch(report)
    setDialog(null);setReview(undefined);setInitialAttempt(undefined);setRaw('');setPickerError('')
    setParameterEdit(undefined)
    const returnTo=messageReturn.current
    messageReturn.current=null
    if(returnTo)requestAnimationFrame(()=>returnTo.focus({preventScroll:true}))
  }
  useEffect(()=>{
    if(dialog==='picker'||dialog==='generation'||dialog==='presets'){
      toolbarDialog.current=dialog
      return
    }
    if(toolbarDialog.current){
      const trigger=toolbarDialog.current==='picker'?pickerTrigger:toolbarDialog.current==='generation'?parametersTrigger:presetsTrigger
      toolbarDialog.current=null
      if(route==='chat')requestAnimationFrame(()=>trigger.current?.focus({preventScroll:true}))
    }
  },[dialog,route])
  useEffect(()=>{
    if(!access||access.expires===null)return
    const timer=setTimeout(()=>void refreshAccess().catch(report),Math.min(2147483647,Math.max(0,access.expires-Date.now())))
    return ()=>clearTimeout(timer)
  },[access])
  useEffect(()=>{
    if(!run)return
    const start=Date.now()
    const timer=setInterval(()=>setSeconds(Math.floor((Date.now()-start)/1000)),500)
    return ()=>clearInterval(timer)
  },[run])
  function report(e:unknown){
    const code=e instanceof Error?e.message:''
    if(code==='unauthorized')setBlocked(true)
    setMessage(labels[code]??(remote?tr('Request refused. Check the profile and review again.','Solicitação recusada. Confira o perfil e revise novamente.'):t.fail))
  }
  useEffect(()=>{
    const leaving=()=>{if(document.visibilityState==='hidden')void flushDrafts()}
    const closing=()=>void flushDrafts()
    document.addEventListener('visibilitychange',leaving)
    window.addEventListener('pagehide',closing)
    return()=>{document.removeEventListener('visibilitychange',leaving);window.removeEventListener('pagehide',closing)}
  },[])
  async function refresh(branch:string){
    const sequence=++refreshSequence.current
    setViewStatus('loading')
    try{
      const other=written.current!==branch
      const [items,v,draft]=await Promise.all([api<ChatItem[]>('chats'),api<View>('chats/'+branch),other?readDraft(branch):''])
      if(sequence!==refreshSequence.current)return
      setChats(items);setView(v)
      if(other){
        written.current=branch
        setBox(draft)
      }
      localStorage.setItem('branch',branch)
      setViewStatus('ready')
      return v
    }catch(error){
      if(sequence!==refreshSequence.current)return
      setViewStatus('failed')
      throw error
    }
  }
  function clearChat(){
    setMenu(false);setMessageMenu(undefined);setMessage('');setFailed(undefined);setCompletedAttempt(undefined);setInspection(undefined);setLastPlan(false);setQuick(false)
  }
  /** Opens a branch. What was being written stays with the one it leaves. */
  async function change(branch:string,memoryChecked=false) {
    if(presetWorkNow.current!=='idle')return
    if(branch!==view?.guard.branch&&!memoryChecked&&!canLeaveMemory())return
    clearChat()
    try {await refresh(branch)}catch(e){report(e)}
  }
  /** Leaves the chat page empty, with a way to start. */
  function showEmpty(){
    refreshSequence.current++
    setChats([]);setView(undefined);setViewStatus('ready')
    written.current=undefined;setBox('')
    localStorage.removeItem('branch')
  }
  const [preparing,setPreparing]=useState(false)
  async function openExample(){
    if(preparing)return
    setPreparing(true);setMessage('')
    try{
      navigate('chat')
      await change(await createExample(language))
      setMessage('example')
    }catch(e){report(e)}finally{setPreparing(false)}
  }
  /** After a chat is deleted: moves on from it when it is the one on screen. */
  async function chatDeleted(session:string){
    const items=await api<ChatItem[]>('chats')
    if(view?.session?.id!==session){setChats(items);return}
    memoryDirty.current=false;noteDirty.current=false
    clearChat()
    if(items[0])await refresh(items[0].branch)
    else showEmpty()
  }
  async function deleteChat({session,title}:ChatItem){
    try{
      if(!await removeChat({session,title,branches:chats.filter(item=>item.session===session).length},tr))return
      await chatDeleted(session)
      setMessage('chat-deleted')
    }catch(e){report(e)}
  }
  async function labelChat(item:ChatItem,change:{title?:string;pinned?:boolean}){
    try{
      await api('chats/label',{branch:item.branch,...change})
      // A new branch name moves the branch on; everything else only shows in the list.
      if(change.title&&item.branch!==item.session&&item.branch===view?.guard.branch)await refresh(item.branch)
      else setChats(await api<ChatItem[]>('chats'))
    }catch(e){report(e)}
  }
  /** A new chat with the same people, persona, preset and lorebooks. */
  async function startAgain(session:string){
    try{
      const {branch}=await api<{branch:string}>('chats/again',{session,key:key()})
      if(navigate('chat'))await change(branch)
    }catch(e){report(e)}
  }
  function removeMessage(id:string,last:boolean,summarized:boolean){
    const question=last?tr('Delete this message? The current version stays in Conversations as “Recovery”.','Apagar esta mensagem? A versão atual fica guardada em Conversas como “Recuperação”.'):
      tr('Delete this message? Only it leaves the chat. You can bring it back in Session details.','Apagar esta mensagem? Só ela sai da conversa. Dá para trazer de volta em Detalhes da sessão.')
    if(window.confirm(question+(summarized?'\n\n'+tr('A memory summary still tells what it says. To take that out, edit the summary.','Um resumo da memória ainda conta o que ela diz. Para tirar isso, edite o resumo.'):'')))
      void action('remove',id)
  }
  /** The scripted chat that tests and the practice commands open on. */
  async function createSample(){
    const {branch}=await api<{branch:string}>('chats',{key:key(),title:t.title,sample:true})
    await change(branch,true)
    navigate('chat')
    close()
    requestAnimationFrame(()=>input.current?.focus())
  }
  useEffect(()=>{
    void (async()=>{
      await pair()
      if((await api<{scripted:boolean}>('replies')).scripted)markScriptedReplies()
      await loadWorkspace()
      applyCatalog(await api<Catalog>('connections'))
      await refreshAccess()
      setRoleplayDefault(await api<typeof roleplayDefault>('roleplay/default'))
      const items=await api<ChatItem[]>('chats')
      const saved=localStorage.getItem('branch')
      const selected=items.find(c=>c.branch===saved)??items[0]
      if(selected) await refresh(selected.branch)
      else if(scriptedReplies())await createSample()
      else showEmpty()
      setStarted(true)
    })().catch(()=>setBlocked(true))
  },[])
  useEffect(()=>{document.documentElement.lang=language;localStorage.setItem('locale',language)},[language])
  useEffect(()=>{
    let alive=true
    setBudgetSummary(null)
    const revision=connectionRevision.current
    if(presetWork==='idle'&&connectionSync==='ready'&&view&&(view.model||view.session?.configuration.preset||profile?.modelProfile)){
      const budget=needsFreshPreset(view)?previewBoundPrompt(view,'').then(result=>result.budget):
        api<Inspection['budget']|null>('budget/'+view.guard.branch)
      void budget.then(value=>{
        if(alive&&revision===connectionRevision.current)setBudgetSummary(value)
      }).catch(()=>{})
    }
    return ()=>{alive=false}
  },[view,profile,connectionSync,presetWork])
  function fitComposer(){
    const element=input.current
    if(!element)return
    element.style.height='auto'
    element.style.height=element.scrollHeight+'px'
  }
  useLayoutEffect(fitComposer,[text,route])
  /** Draws the part of the chat with the message to go to, when it is another part. */
  function drawTarget(){
    if(jumpTo.current===undefined||!view)return
    const target=jumpTo.current===null?0:view.history.findIndex(item=>item.id===jumpTo.current)
    if(target>=0&&(target<firstRow||target>=lastRow))moveSpan(around(target,count))
  }
  function restoreFeed(el:HTMLDivElement,branch:string){
    if(jumpTo.current!==undefined){
      const row=el.querySelector<HTMLElement>('[data-message="'+CSS.escape(jumpTo.current??'opening')+'"]')
      if(row){
        jumpTo.current=undefined
        el.scrollTop+=row.getBoundingClientRect().top-el.getBoundingClientRect().top-16
        chatScroll.current={branch,top:el.scrollTop,follow:false}
        row.classList.add('found')
        row.addEventListener('animationend',()=>row.classList.remove('found'),{once:true})
        requestAnimationFrame(()=>{row.tabIndex=-1;row.focus({preventScroll:true})})
        return
      }
    }
    const saved=chatScroll.current
    if(saved?.branch!==branch||saved.follow){
      el.scrollTop=el.scrollHeight
      chatScroll.current={branch,top:el.scrollTop,follow:true}
    }else{
      el.scrollTop=saved.top
    }
  }
  useLayoutEffect(()=>{
    const el=feed.current
    const branch=view?.guard.branch
    if(route!=='chat'||!el||!branch)return
    if(chatScroll.current?.follow&&overgrown({start:firstRow,end:lastRow},count))moveSpan(latest(count))
    drawTarget()
    restoreFeed(el,branch)
  },[view,preview,ompPreview,pending,continuing,route,text,firstRow,lastRow])
  useLayoutEffect(()=>{
    const el=feed.current
    const branch=view?.guard.branch
    if(route!=='chat'||!el||!branch)return
    let width=el.clientWidth
    const observer=new ResizeObserver(()=>{
      if(width!==el.clientWidth){
        width=el.clientWidth
        fitComposer()
      }
      restoreFeed(el,branch)
    })
    observer.observe(el)
    if(el.firstElementChild)observer.observe(el.firstElementChild)
    return ()=>observer.disconnect()
  },[route,view?.guard.branch])
  /** Goes to a message of the open chat. */
  function showMessage(id:string){
    drawerTrigger.current=null
    setDetailsDrawer(false)
    jumpTo.current=id
  }
  // Once the panel is gone, which keeps the focus from the chat.
  useEffect(()=>{
    const el=feed.current,branch=view?.guard.branch
    if(!detailsDrawer&&jumpTo.current!==undefined&&el&&branch){drawTarget();restoreFeed(el,branch)}
  },[detailsDrawer])
  /** From the story map: opens a path where it stopped, or at one of its messages. */
  async function openPath(branch:string,message?:string){
    if(branch!==view?.guard.branch){
      if(presetWorkNow.current!=='idle'||!canLeaveMemory())return
      clearChat()
      try{if(!await refresh(branch))return}catch(e){close();report(e);return}
    }
    close()
    if(message===undefined)closeDrawer()
    else showMessage(message)
  }
  function closeDrawer(){
    const toggle=drawerTrigger.current??document.querySelector<HTMLButtonElement>(menu?'.navToggle':'.detailsToggle')
    drawerTrigger.current=null
    setMenu(false)
    setDetailsDrawer(false)
    requestAnimationFrame(()=>toggle?.focus())
  }
  useEffect(()=>{
    if(menu)navClose.current?.focus()
    if(detailsDrawer)detailsClose.current?.focus()
    const escape=(event:KeyboardEvent)=>{
      if(event.key==='Escape'&&!event.isComposing&&!document.querySelector('dialog[open]')&&(menu||detailsDrawer))closeDrawer()
    }
    // The Android Back button (apps/android/src/back.ts); preventDefault says a drawer was open.
    const back=(event:Event)=>{
      if(menu||detailsDrawer){event.preventDefault();closeDrawer()}
      else if(route==='settings'&&settingsSection&&fromSettingsList.current&&matchMedia('(max-width: 760px)').matches){
        event.preventDefault()
        setSettingsSection(undefined)
      }
    }
    const width=matchMedia('(max-width: 900px)')
    const closeOnDesktop=()=>{if(mode==='studio'&&!width.matches){setMenu(false);setDetailsDrawer(false)}}
    window.addEventListener('keydown',escape)
    window.addEventListener('tavernback',back)
    width.addEventListener('change',closeOnDesktop)
    return()=>{
      window.removeEventListener('keydown',escape)
      window.removeEventListener('tavernback',back)
      width.removeEventListener('change',closeOnDesktop)
    }
  },[menu,detailsDrawer,mode,route,settingsSection])
  // The notification of a reply was pressed.
  useEffect(()=>{
    const show=()=>{if(route!=='chat')navigate('chat')}
    window.addEventListener('tavernreply',show)
    return()=>window.removeEventListener('tavernreply',show)
  })
  useEffect(()=>{
    const pop=()=>{
      const next=readRoute()
      if(next===route)return
      if(resumingSearch.current||reviewing||sync.current==='selecting'||presetWorkNow.current!=='idle'||!canLeaveLibrary()||!canLeaveMemory()){history.replaceState(null,'','#'+route);return}
      if(route==='chat'&&next!=='chat'&&feed.current){
        rememberChatScroll(feed.current)
      }
      if(dialog==='search')setDialog(null)
      setSearchTarget(undefined)
      if(next!=='chat')setLastStudioRoute(next)
      if(next==='settings'){setSettingsSection(undefined);fromSettingsList.current=false}
      if(next==='engine')setStudioPreset(undefined)
      if(next!=='chat'&&dialog==='presets'){presetsDirty.current=false;setDialog(null)}
      if(next!=='chat'&&dialog==='generation'){setDialog(null);setParameterEdit(undefined)}
      setRoute(next)
      setMenu(false)
      setDetailsDrawer(false)
    }
    const unload=(event:BeforeUnloadEvent)=>{if(libraryDirty.current||presetsDirty.current||memoryDirty.current||noteDirty.current||memorySavingNow.current||presetWorkNow.current==='writing')event.preventDefault()}
    window.addEventListener('beforeunload',unload)
    window.addEventListener('popstate',pop)
    window.addEventListener('hashchange',pop)
    return()=>{window.removeEventListener('beforeunload',unload);window.removeEventListener('popstate',pop);window.removeEventListener('hashchange',pop)}
  },[route,reviewing,language,view?.guard.branch,dialog])
  const [changingRevision,setChangingRevision]=useState(false)
  async function action(op:'edit'|'correct'|'fork'|'rollback'|'select'|'repair-nexus'|'hide'|'unhide'|'remove'|'restore',target:string,content='',reply=false){
    if(!view||generationLocked)return
    if((op==='edit'||op==='fork')&&!canLeaveMemory())return
    const sequence=refreshSequence.current
    try {
      setChangingRevision(true)
      const {branch}=await api<{branch:string}>('action',{op,key:key(),guard:view.guard,target,text:content})
      if(sequence!==refreshSequence.current)return
      await change(branch,true);close()
      if(reply)setResend(branch)
    }catch(e){
      if(sequence!==refreshSequence.current)return
      report(e)
      await refresh(view.guard.branch)
    }finally{setChangingRevision(false)}
  }
  function showBlocked(error:unknown){
    if(error instanceof RequestError&&error.inspection?.status==='blocked'){
      setReview(undefined);setInspection(error.inspection);setLastPlan(false)
      const budgetCode=error.inspection.diagnostics?.find(item=>['manual-memory-overflow','input-ceiling-overflow',
        'output-reservation-overflow','context-overflow'].includes(item.code))?.code
      if(!budgetCode||!view){setDialog('prompt');return}
      // Running out of space is ordinary in a long story, so the chat explains it and offers the way out.
      const {budget,ledger,budgetAssessment}=error.inspection
      const prompt=(ledger?.assessment??budgetAssessment)?.requiredInput??budget.input,reply=budget.output+budget.margin+(ledger?.reasoning??0)
      const custom=profile?.modelProfile||view.model?.profile
      setMessage('')
      setTight({code:budgetCode,branch:view.guard.branch,profile:profile?.id,limit:budget.contextLimit,prompt,reply,
        larger:budgetCode==='context-overflow'&&profile&&!custom&&budget.contextLimit===profile.contextLimit?
          largerContext(profile.contextLimit,(prompt+reply)*1.2):undefined})
    }
  }
  async function prepare(retryTurn?:string,turn?:GroupTurn){
    if(!view||!profile||!supervised||missingModel||(!retryTurn&&!turn&&!text.trim())||generationLocked)return
    reviewTurn.current=turn
    setReviewing(true);setMessage('')
    try {
      const result=await api<Review>('live/review',{profileId:profile.id,command:{guard:view.guard,key:key(),mode:'normal',
        text:retryTurn||turn?'':text,...(retryTurn?{retryTurn}:{}),...(turn?{speaker:turn.speaker}:{}),configuration}})
      if(live)await api('live/dismiss',{key:result.key,revision:result.revision})
      else setReview(result)
      setInspection(result.inspection);setLastPlan(false);setDialog('prompt')
    } catch(e){report(e);showBlocked(e);await refresh(view.guard.branch)}
    finally{setReviewing(false)}
  }
  async function decide(decision:'accept'|'discard'){
    if(!view?.candidate||generationLocked)return
    setReviewing(true)
    try{
      await api('candidate',{key:key(),attempt:view.candidate.attempt,decision})
      setMessage(decision==='accept'?'accepted':tr('Discarded','Descartado'))
      await refresh(view.guard.branch)
    }catch(e){report(e)}finally{setReviewing(false)}
  }
  // A group where nobody replies until the player asks.
  const silent=view?.group?.order==='asked'
  /** Only stores the message: in this group nobody replies until the player asks. */
  async function post(body:string){
    if(!view||generationLocked||!body.trim())return
    const {branch}=view.guard,token=key()
    setChangingRevision(true);setMessage('');setBox('')
    saveDraft(branch,body,'u-op-'+token)
    try{
      await api('action',{op:'say',key:token,guard:view.guard,target:view.guard.head,text:body})
      await refresh(branch)
    }catch(e){
      report(e)
      const saved=await refresh(branch).catch(()=>undefined)
      if(!saved?.history.some(item=>item.id==='u-op-'+token))setText(body)
    }finally{setChangingRevision(false);requestAnimationFrame(()=>input.current?.focus())}
  }
  async function send(mode:Start['mode']='normal',body=text,approved?:Review,resume?:string,retryTurn?:string,completeTrackers?:true,turn?:GroupTurn,guidance?:string){
    if(silent&&mode==='normal'&&!approved&&!retryTurn&&!turn)return post(body)
    if(!view||missingModel||view.presetStatus?.available===false||generationLocked||sync.current!=='ready'||presetWorkNow.current!=='idle'||controller.current||
      (mode==='normal'&&!body.trim()&&!retryTurn&&!approved&&!turn))return
    // The text stays in the box; the button above it is the next step.
    if(unconnected){setMessage('');requestAnimationFrame(()=>connectButton.current?.focus());return}
    if(remote&&!approved&&!live){if(supervised&&mode==='normal')await prepare(retryTurn,turn);return}
    if(!approved&&live&&!allowed(resume?'resume':mode))return
    if(mode==='continue'&&!resume&&!completeTrackers&&continuationBlocked)return
    const sent=mode==='normal'?body:''
    const prior=inspectedDraft.current
    const checked=!remote&&!resume&&!completeTrackers&&prior?.command.mode===mode&&prior.command.text===sent&&prior.command.configuration===configuration&&
      prior.command.guard.branch===view.guard.branch&&prior.command.guard.head===view.guard.head&&prior.command.guard.epoch===view.guard.epoch?prior:undefined
    const token=approved?.key??checked?.command.key??key()
    inspectedDraft.current=undefined
    const control=new AbortController()
    controller.current=control
    setExposed('');setConnectionError('');setFailed(undefined);setCompletedAttempt(undefined);setDrafting(mode==='impersonate')
    setDialog(null);setReview(undefined);setTight(undefined);setSeconds(0);setPhase('connecting')
    setContinuing(mode==='continue'&&!resume&&!completeTrackers&&tail?.role==='assistant'?tail.id:undefined)
    setRun('op-'+token);setMessage('');setPreview('');setOmpPreview(undefined);setPending(sent)
    // Kept until the chat has the message, also when the app closes meanwhile.
    if(sent){setBox('');saveDraft(view.guard.branch,sent,'u-op-'+token)}
    const {group}=view
    if(group){
      const order=mode!=='normal'?[]:turn?[turn.speaker,...(turn.alone?[]:group.waiting.filter(item=>item!==turn.speaker))]:
        // Who fits is known once the reply begins.
        sent?group.order==='list'?group.members.filter(member=>!member.muted).map(member=>member.revision):[]:group.waiting
      setRound({voice:mode==='normal'?group.members.find(member=>member.revision===order[0]):tail?.speaker,next:order.slice(1)})
    }
    setTalk(turn?.talk===undefined?undefined:{branch:view.guard.branch,left:turn.talk})
    stopRound.current=false
    let accepted=false,more=false,talks=false
    if(alerts.current)expectReply(tr)
    let ended='failed' as 'ready'|'failed'|'stopped'
    let draft=''
    let structured:{parser:OmpStream;contract:OmpContract;prefix:string}|undefined
    try {
      const command={key:token,guard:view.guard,mode,text:sent,configuration,...(retryTurn?{retryTurn}:{}),...(turn?{speaker:turn.speaker}:{}),...(guidance?{guidance}:{}),
        ...(checked?{inspectionDigest:checked.digest}:{}),...(completeTrackers?{completeTrackers}:{})}
      await stream(approved?{key:token,revision:approved.revision}:live?{version:live.version,profileId:live.profileId,command,resume,exposedReasoning}:command,item=>{
        if(item.type==='exposed'){if(exposedReasoning)setExposed(prev=>prev+item.text);return}
        if(item.type==='phase'){setPhase(item.phase);return}
        if(item.type==='round'){
          if(group)setRound({voice:group.members.find(member=>member.revision===item.speaker),next:turn?.alone?[]:item.next})
          return
        }
        if(item.type==='omp'){
          const parser=new OmpStream(item.contract)
          parser.append(item.prefix)
          structured={parser,contract:item.contract,prefix:item.prefix}
          setOmpPreview({contract:item.contract,text:item.prefix,parsed:parser.snapshot()})
          return
        }
        if(item.type==='text'){
          setPhase('streaming')
          draft+=item.text
          if(completeTrackers)return
          if(mode==='impersonate')setText(withoutTrackers(draft))
          else {
            if(structured){
              structured.parser.append(item.text)
              setOmpPreview({contract:structured.contract,text:structured.prefix+draft,parsed:structured.parser.snapshot()})
            }
            setPreview(draft)
          }
        }else{
          accepted=item.status==='accepted'
          const halted=stopRound.current&&['accepted','partial'].includes(item.status)
          ended=item.status==='cancelled'||halted?'stopped':['accepted','draft','ready','length'].includes(item.status)?'ready':'failed'
          setInspection(undefined);setLastPlan(false)
          if(item.hasInspection&&item.status==='accepted')freshPresetBranches.current.delete(view.guard.branch)
          if(item.transport&&!halted&&!['accepted','draft','ready','cancelled'].includes(item.status))
            setFailed({id:'op-'+token,transport:item.transport})
          else if(item.hasInspection)setCompletedAttempt('op-'+token)
          if(remote&&['timeout','permission','rate-limit','quota','tls','dns','network','redirect','destination','upstream','failed'].includes(item.status))
            setConnectionError(labels[item.status]??tr('Provider error. Check the saved connection.','Erro do provedor. Confira a conexão salva.'))
          if(mode==='impersonate'&&item.status!=='draft')setText('')
          if(halted)setMessage(tr('Stopped. What was already written is kept.','Interrompida. O que já estava escrito foi guardado.'))
          else if(approved||live)setMessage(live&&mode!=='impersonate'&&['length','interrupted','timeout'].includes(item.status)&&draft?({length:tr('Output limit','Limite de saída'),interrupted:tr('Interrupted','Interrompido'),timeout:labels.timeout} as Record<string,string>)[item.status]+' · '+labels.partial:
            labels[item.status]?item.status:attemptExplanation(item.status,tr,item.transport?.httpStatus)??tr('Provider error. No reply saved.','Erro do provedor. Nenhuma resposta salva.'))
          else if(item.status==='cancelled')setMessage(t.stopped)
          else if(!['accepted','draft'].includes(item.status))report(Error(item.status))
        }
      },control.signal)
    }catch(e){
      if(control.signal.aborted)setMessage(approved?labels.cancelled!:t.stopped)
      else {report(e);showBlocked(e)
        if(remote&&e instanceof Error&&['credential-unavailable','network','tls','dns','permission'].includes(e.message))
          setConnectionError(labels[e.message]??tr('Check the saved connection.','Confira a conexão salva.'))}
    }
    finally{
      setExposed('');setDrafting(false)
      try{
        const saved=await refresh(view.guard.branch)
        more=!!saved?.group?.waiting.length
        talks=!!turn?.talk&&accepted&&!stopRound.current&&!!saved?.group?.talker&&!saved.candidate
        if(sent&&saved){
          // A partial reply waiting for a decision keeps its message.
          if(!saved.candidate&&!saved.history.some(item=>item.id==='u-op-'+token))setText(sent)
          else setText('')
        }
        if(remote){applyCatalog(await api<Catalog>('connections'));await refreshAccess()}
      }catch(e){report(e)}
      controller.current=null;setContinuing(undefined);setPending('');setPreview('');setOmpPreview(undefined);setRun('');setRound(undefined)
      const goesOn=group&&accepted&&mode==='normal'&&!turn?.alone&&!stopRound.current
      if(goesOn)setChain(view.guard.branch)
      setTalk(talks?{branch:view.guard.branch,left:turn!.talk!,due:true}:undefined)
      // A round of a group tells once, when its last member replied.
      endReply(alerts.current&&!control.signal.aborted&&ended!=='stopped'&&!(goesOn&&more)&&!talks?ended:null,tr)
      // The keyboard of a phone would open between two replies.
      if(!talks)requestAnimationFrame(()=>input.current?.focus())
    }
  }
  // The rest of the round: one reply per member, each from the history the one before left.
  useEffect(()=>{
    if(!chain||run||reviewing)return
    const speaker=view?.guard.branch===chain&&!view.candidate?view.group?.waiting[0]:undefined
    if(!speaker){setChain(undefined);return}
    if(generationLocked)return
    setChain(undefined)
    void send('normal','',undefined,undefined,undefined,undefined,{speaker})
  })
  // The next reply of a talk. Anything the player does instead of waiting ends it.
  useEffect(()=>{
    if(!talk?.due||run||reviewing)return
    const speaker=view?.guard.branch===talk.branch&&!view.candidate&&!text&&route==='chat'&&!review&&!dialog?view.group?.talker:undefined
    if(!speaker){setTalk(undefined);return}
    if(generationLocked)return
    // Replaced once the request begins; when it can not, the talk is over.
    setTalk(undefined)
    void send('normal','',undefined,undefined,undefined,undefined,{speaker,alone:true,talk:talk.left-1})
  })
  // An edited message goes out once the chat shows it.
  useEffect(()=>{
    if(!resend||run||reviewing)return
    const turn=view?.guard.branch===resend?view.retryTurn:undefined
    if(!turn){setResend(undefined);return}
    if(generationLocked)return
    setResend(undefined)
    void send('normal','',undefined,undefined,turn)
  })
  const editing=view?.history.find(item=>item.id===edit.target)
  const canResend=!silent&&editing?.role==='user'&&!sendBlocked&&!missingModel&&view?.presetStatus?.available!==false
  function needsFreshPreset(current:View){
    const produced=current.session?.generationConfiguration
    return freshPresetBranches.current.has(current.guard.branch)||!!produced&&!sameBinding(produced.preset,current.session?.configuration.preset)
  }
  function previewBoundPrompt(current:View,body:string,command?:Start){
    return api<Inspection & {last?:boolean;attempt?:string}>('inspect/preview',command??{
      key:key(),guard:current.guard,mode:'normal',text:body,configuration:current.session?.configuration.id
    })
  }
  async function inspect(fresh=false){
    if(!view||connectionSync!=='ready'||presetWorkNow.current!=='idle')return
    const revision=connectionRevision.current
    setInspectorProblem('')
    try{
      const command:Start|undefined=text.trim()?
        {key:key(),guard:view.guard,mode:'normal',text,configuration}:undefined
      const result=command||fresh||needsFreshPreset(view)?await previewBoundPrompt(view,text.trim()?text:'',command):
        await api<Inspection & {last?:boolean;attempt?:string}>('inspect/'+view.guard.branch)
      const detail=result.attempt?await api<AttemptInspection>('inspect/history/'+view.guard.branch+'/'+result.attempt):undefined
      if(revision!==connectionRevision.current)return
      inspectedDraft.current=!remote&&command&&result.status!=='blocked'&&result.dispatchEligible!==false?{command,digest:result.digest}:undefined
      setLastPlan(!!result.last)
      setInitialAttempt(detail)
      setInspection(result)
      setDialog('prompt')
    }catch(e){report(e)}
  }
  async function inspectFailure(copy=false){
    await inspectAttempt(failed?.id,copy)
  }
  async function inspectAttempt(attempt:string|undefined,copy=false){
    if(!view||!attempt||locked||presetWorkNow.current!=='idle')return
    const revision=connectionRevision.current
    try{
      const detail=await api<AttemptInspection>('inspect/history/'+view.guard.branch+'/'+attempt)
      if(copy){
        const {safeInspectorExport}=await import('./inspector-export.ts')
        await navigator.clipboard.writeText(safeInspectorExport(undefined,detail))
        setMessage(tr('Diagnostic copied','Diagnóstico copiado'))
        return
      }
      const plan=detail.inspection??await api<Inspection>('inspect/'+view.guard.branch)
      if(revision!==connectionRevision.current)return
      setInspection(plan)
      setInitialAttempt(detail);setLastPlan(false);setInspectorProblem('');setDialog('prompt')
    }catch(e){report(e)}
  }
  async function inspectOperation(mode:Start['mode'],activation=false){
    if(!view||generationLocked||review)return
    setReviewing(true)
    setInspectorProblem('')
    const command:Start={key:key(),guard:view.guard,mode,text:mode==='normal'?text:'',configuration}
    try{
      const result=await api<Inspection>(activation?'inspect/activation':'inspect/preview',command)
      inspectedDraft.current=!activation&&!remote&&result.status!=='blocked'&&result.dispatchEligible!==false?{command,digest:result.digest}:undefined
      setInspection(result);setLastPlan(false)
    }catch(e){setInspectorProblem(e instanceof Error?e.message:'invalid-request');showBlocked(e)}
    finally{setReviewing(false)}
  }
  async function toggleQuick(){
    if(!view||connectionSync!=='ready'||presetWorkNow.current!=='idle')return
    const revision=connectionRevision.current
    setQuick(!quick)
    if(quick)return
    setQuickData(undefined)
    try{
      if(needsFreshPreset(view)){
        const plan=await previewBoundPrompt(view,text.trim()?text:'')
        if(revision===connectionRevision.current)setQuickData({budget:plan.budget,last:false,status:plan.status??'compiled',
          messages:plan.messages.length,diagnostics:plan.diagnostics?.length??0})
      }else{
        const data=await api<NonNullable<typeof quickData>>('inspect/quick/'+view.guard.branch)
        if(revision===connectionRevision.current)setQuickData(data)
      }
    }catch(e){report(e)}
  }
  // Reuse the accepted rows during composer and drawer updates. Event handlers
  // still dispatch through the latest committed render and its branch guards.
  const messageOperations=useRef({action,send,report,removeMessage})
  useLayoutEffect(()=>{messageOperations.current={action,send,report,removeMessage}})
  const reportMessageAction=useCallback((error:unknown)=>messageOperations.current.report(error),[])
  useSwipes(feed,tail?.role==='assistant'&&choices.length>1?tail.id:undefined,route==='chat'&&!generationLocked&&!view?.candidate&&!review,step=>{
    const next=choices[index+step]
    if(next)void action('select',next)
    else if(step>0)setMessage(tr('This is the newest version. Alternative or Regenerate asks for another one.','Esta é a versão mais nova. Alternativa ou Regenerar pede outra.'))
  })
  /** The last request, offered again while the same turn is being rewritten. */
  const asked=useRef<{turn:string;text:string}>(undefined)
  const guideTurn=(view?.guard.branch??'')+' '+(view?.history.at(-2)?.id??'')
  const canRegenerate=allowed('regenerate'),canAlternate=allowed('alternative'),canContinue=allowed('continue')
  const regenerateDenied=denied('regenerate'),alternativeDenied=denied('alternative'),continueDenied=denied('continue')
  const displayReady=route==='chat'&&viewStatus==='ready'&&!generationLocked&&!blocked
  const {display,row:displayRow,controls,granted,...permission}=useLocalDisplay(view,displayReady,feed,tr,firstRow+' '+lastRow)
  const {project,present,settings,active}=useChatPanels(view,displayReady&&!changingRevision&&dialog!=='edit',feed,language,
    JSON.stringify(applied(prefs)),JSON.stringify([prefs.narrative,prefs.narrativeFont,prefs.narrativeSize,prefs.narrativeSpacing]),permission,tr)
  useLayoutEffect(()=>{
    const root=feed.current
    if(!active||!root?.firstElementChild||!view)return
    const resize=new ResizeObserver(()=>{
      if(chatScroll.current?.follow)restoreFeed(root,view.guard.branch)
    })
    resize.observe(root.firstElementChild)
    return ()=>resize.disconnect()
  },[active,view])
  const translations=useMessageTranslations(view?.guard.branch,!prefs.translateTo||prefs.translateTo==='interface'?language:prefs.translateTo,view?.session?.openingText??view?.character?.firstMessage,view?.history,tr)
  const canTranslate=remote&&!generationLocked
  const aloud=useReadAloud(view?.guard.branch,route==='chat',prefs.speech,language==='pt-BR'?'pt':'en',tr)
  const translatedTo=translations.language==='pt-BR'?'pt' as const:'en' as const
  /** The card behind a reply: in a group, the member with that name. */
  const cardOf=(name?:string):ChatCharacter|undefined=>{
    if(view?.group)return view.group.members.flatMap(({character:id,revision,name:own})=>own===name?[{id,revision,name:own}]:[])[0]
    const revision=view?.session?.configuration.characterRevision
    return view?.character&&revision?{id:view.character.id,revision,name:view.character.name}:undefined
  }
  const face=(kind:string,content:ReactNode,card:ChatCharacter|undefined)=>card?
    <button type="button" className={'avatar '+kind} title={tr('See card','Ver ficha')} aria-label={tr('Card of ','Ficha de ')+card.name}
      onClick={()=>{setSheet(card);setDialog('character')}}>{content}</button>:<span className={'avatar '+kind}>{content}</span>
  // Mira is of the sample chat only.
  const unnamed=view?.character||view?.session&&view.session.configuration.opening!=='original'?tr('Narrator','Narrador'):'Mira'
  // Only a reply that goes on inside its message changes the rows while it arrives.
  const continued=continuing?preview:'',continuedOmp=continuing?ompPreview:undefined
  const historyRows=useMemo(()=>{
    if(!view||route!=='chat')return null
    const choices=view.alternatives
    return view.history.slice(firstRow,lastRow).map((m,at)=>{const i=firstRow+at,translated=m.id===continuing&&run?undefined:translations.texts(m.id)
      const place=translated&&((text:string)=>placeTranslation(text,translatableParts(m.text,m.omp),translated))
      const look=displayRow(m.id);return <article className="row" key={m.id} data-message={m.id} data-hidden={m.hidden}>
      {face(m.role,m.speaker?.avatar?<img className="avatarImage" src={assetUrl(m.speaker.avatar)} alt=""/>:
        m.role==='user'||view.group&&m.speaker?(m.speaker?[...m.speaker.name][0]:'R'):<Icon name="anchor"/>,m.role==='assistant'?cardOf(m.speaker?.name):undefined)}
      <div className="messageBody" data-display-id={m.displayEligible?m.id:undefined} data-display-steady={m.omp?true:undefined}><MessageActions
        speaker={m.speaker?.name??(m.role==='user'?t.me:unnamed)}
        time={prefs.messageTimes&&m.at!==undefined?{at:m.at,text:messageTime(m.at,language)}:undefined}
        labels={{group:t.actions,more:tr('More message actions','Mais ações da mensagem'),copy:tr('Copy response','Copiar resposta'),listen:listenLabel(aloud.reading(m.id),tr),
          translate:translateLabel(translations.state(m.id),tr),raw:tr('Raw Response','Resposta bruta'),original:tr('Show original','Mostrar original'),transformed:tr('Show transformed','Mostrar transformado'),edit:t.edit,fork:t.fork,rollback:t.undo,
          hide:m.hidden?tr('Show to the AI','Mostrar para a IA'):tr('Hide from the AI','Esconder da IA'),remove:tr('Delete message','Apagar mensagem')}}
        actions={{
          ...(m.role==='assistant'?{
            copy:()=>{void navigator.clipboard.writeText(m.text).then(()=>setMessage(tr('Copied','Copiado'))).catch(reportMessageAction)},
            raw:(returnTo:HTMLButtonElement|null)=>{messageReturn.current=returnTo;setRaw(m.text);setDialog('raw')}
          }:{}),
          ...(remote?{translate:{state:translations.state(m.id),run:()=>translations.toggle(m.id),
            disabled:translations.state(m.id)==='idle'&&(!canTranslate||translations.busy)}}:{}),
          listen:{reading:aloud.reading(m.id),run:()=>aloud.toggle(m.id,translated??translatableParts(m.text,m.omp),translated?translatedTo:undefined)},
          edit:()=>{setEdit({target:m.id,text:m.text});setDialog('edit')},
          fork:()=>{void messageOperations.current.action('fork',m.id)},
          hide:{hidden:!!m.hidden,run:()=>{void messageOperations.current.action(m.hidden?'unhide':'hide',m.id)}},
          remove:()=>messageOperations.current.removeMessage(m.id,m===tail,!!m.summarized),
          ...(look.toggle?{original:{shown:look.original,run:look.toggle}}:{}),
          ...(m!==tail?{rollback:()=>{void messageOperations.current.action('rollback',m.id)}}:{})
        }} disabled={generationLocked} rawDisabled={locked} reason={messageActionReason}
        expanded={messageMenu===m.id} toggle={open=>setMessageMenu(open?m.id:undefined)}/>
      {m.hidden&&<div className="hiddenNote"><span>{tr('Hidden from the AI','Escondida da IA')}{m.summarized&&' · '+tr('a memory summary still tells what it says','um resumo da memória ainda conta o que ela diz')}</span>
        <button type="button" className="outline" disabled={generationLocked} onClick={()=>void messageOperations.current.action('unhide',m.id)}>{tr('Show to the AI','Mostrar para a IA')}</button></div>}
      {m.id===continuing&&run&&continuedOmp?<div className="continuation" aria-label={tr('Streaming continuation','Continuação em andamento')}>
        <OmpResponse text={continuedOmp.text} contract={continuedOmp.contract} projection={continuedOmp.parsed} streaming prefs={prefs} t={tr}/></div>:
        m.omp?present(m,view.history.length-i-1,<OmpResponse text={m.text} contract={m.omp} prefs={prefs} t={tr} translation={translated}/>,
          place&&look.text!==undefined?{...look,text:place(look.text)}:look,!!translated):
        translated?display(m.id,<NarrativeText text={translated.join('\n\n')}/>,
          (fallback,text)=>text===undefined?fallback:project(m,view.history.length-i-1,fallback,text),place):
        display(m.id,<NarrativeText text={m.text} append={m.id===continuing&&run&&continued?
          <span className="continuation writing" aria-label={tr('Streaming continuation','Continuação em andamento')}>{continued}</span>:null}/>,
          (fallback,text)=>project(m,view.history.length-i-1,fallback,text))}
      <TranslationNote translations={translations} message={m.id} t={tr}/>
      {aloud.error(m.id)&&<p className="translationNote" role="alert">{aloud.error(m.id)}</p>}
      {m.repair&&<div className="alternatives"><small>{m.repair.automatic?tr('Tracker formatting repaired automatically','Formatação dos rastreadores reparada automaticamente'):
        tr('Tracker formatting repaired locally','Formatação dos rastreadores reparada no dispositivo')}</small>
        <button disabled={locked} onClick={()=>{setRaw(m.repair!.originalText);setDialog('raw')}}>{tr('View original response','Ver resposta original')}</button></div>}
      {m===tail && m.role==='assistant' && <div className="alternatives replyActions">
        {choices.length>0&&<div className="pager">
          <button aria-label={t.prev} disabled={generationLocked||index<=0} onClick={()=>void messageOperations.current.action('select',choices[index-1]!)}><Icon name="left"/></button>
          <span>{index+1} / {choices.length}</span>
          <button aria-label={t.next} disabled={generationLocked||index===choices.length-1} onClick={()=>void messageOperations.current.action('select',choices[index+1]!)}><Icon name="right"/></button>
        </div>}
        <button title={messageActionReason??regenerateDenied??tr('Create and select another response immediately. Keeps the previous swipe.','Cria e seleciona outra resposta. Preserva a resposta anterior.')} disabled={generationLocked||!canRegenerate} onClick={()=>void messageOperations.current.send('regenerate')}><Icon name="refresh"/><span className="actionLabel">{tr('Regenerate','Regenerar')}</span></button>
        <button title={messageActionReason??regenerateDenied??tr('Regenerate with a request','Regenerar com um pedido')} aria-label={tr('Regenerate with a request','Regenerar com um pedido')} aria-haspopup="dialog"
          disabled={generationLocked||!canRegenerate} onClick={()=>setDialog('guide')}><Icon name="chat"/><span className="actionLabel">{tr('With a request','Com um pedido')}</span></button>
        <button title={messageActionReason??alternativeDenied??tr('In live mode, review the proposal before selecting it.','No modo ao vivo, revise a proposta antes de selecioná-la.')} disabled={generationLocked||!canAlternate} onClick={()=>void messageOperations.current.send('alternative')}><Icon name="swap"/><span className="actionLabel">{t.alt}</span></button>
        <button title={messageActionReason??continueDenied??continuationStatus} disabled={generationLocked||!canContinue||continuationBlocked}
          aria-describedby={continuationStatus?'omp-continue-note':undefined} onClick={()=>void messageOperations.current.send('continue')}><Icon name="arrow"/><span className="actionLabel">{t.more}</span></button>
        {view.repairNexus==='continuity-wrappers'&&<button disabled={generationLocked}
          title={tr('Separate the existing Continuity records into valid wrappers. Keeps the original swipe and uses no inference.','Separa os registros de Continuidade existentes em blocos válidos. Preserva a versão anterior e não usa inferência.')}
          onClick={()=>void messageOperations.current.action('repair-nexus',m.id)}>{tr('Repair Nexus','Reparar Nexus')}</button>}
        {view.repairNexus==='missing-nexus'&&<button disabled={generationLocked||!canContinue}
          title={messageActionReason??continueDenied??tr('Request only the missing trackers. Uses one generation and keeps the original reply.','Solicita apenas os rastreadores ausentes. Usa uma geração e preserva a resposta anterior.')}
          onClick={()=>void messageOperations.current.send('continue','',undefined,undefined,undefined,true)}>{tr('Complete Trackers','Completar rastreadores')}</button>}
      </div>}
      {/* A complete reply or a greeting is the normal case: its note only describes the disabled button, off the screen. */}
      {m===tail&&continuationStatus&&<p className="ompContinueNote" id="omp-continue-note"
        hidden={!!nothingCut||view.ompContinue==='structurally-complete'&&!view.repairCategory}>{view.repairCategory?
        tr('Complete Trackers requests only the missing category.','Completar rastreadores solicita apenas a categoria ausente.'):continuationStatus}</p>}
      </div></article>})
  },[translations,aloud,translatedTo,canTranslate,remote,display,displayRow,project,present,view,route,tail,t,tr,messageMenu,generationLocked,locked,messageActionReason,continuing,run,continuedOmp,continued,firstRow,lastRow,prefs,language,index,
    canRegenerate,canAlternate,canContinue,regenerateDenied,alternativeDenied,continueDenied,continuationStatus,nothingCut,continuationBlocked,reportMessageAction])
  function branchName(item:Pick<ChatItem,'branch'|'session'|'branchName'>){
    return item.branch===item.session?undefined:({Branch:t.branch,Recovery:t.recovery,Edit:t.edited} as Record<string,string>)[item.branchName]??item.branchName
  }
  const automaticMemory=useAutomaticMemory({branch:view?.guard.branch,session:view?.session?.id,configuration:view?.session?.configuration.id,t:tr,
    version:[view?.guard.epoch,view?.session?.configuration.id,catalog.selected,profile?.supported.includes('reasoning_effort')&&profile.reasoning_effort,!!run].join(),
    acknowledge:(branch,receipt)=>acceptConfiguration(branch,receipt.configuration,current=>current),reload:refresh})
  if(blocked)return <main className="blocked"><Brand/><h1>Obsidian Tavern</h1><p>{t.blocked}</p></main>
  if(!started)return <main className="blocked" aria-busy="true"><Brand/>Obsidian Tavern</main>
  const messages=view?.history??[]
  const persona=view?.persona
  const userName=persona?.name??t.me
  const userAvatar=persona?.avatar?<img className="avatarImage" src={assetUrl(persona.avatar)} alt=""/>:(persona?[...persona.name][0]:persona===null?'•':'R')
  const budgetUse=budgetSummary?budgetSummary.input.toLocaleString(language)+' / '+budgetSummary.contextLimit.toLocaleString(language):''
  const budgetLabel=budgetSummary?tr('Context estimate','Estimativa de contexto')+' · '+budgetUse+' · '+
    budgetSummary.output.toLocaleString(language)+' '+tr('output reserved','reservados para saída'):''
  const draftLabel=persona?tr('Draft as ','Rascunho como ')+persona.name:persona===null?tr('Draft a message','Rascunhar mensagem'):t.draft
  const personaLabel=tr('Your persona','Sua persona')+': '+(persona?personaTitle(persona):tr('No persona','Sem persona'))
  const personaBlocked=archived||generationLocked||viewStatus!=='ready'||!!review||!!view?.candidate
  const character=view?.character
  const managedOpening=view?.session?.configuration.opening!=='original'&&!!view?.session
  const speaker=character?.name??unnamed
  const greeting=managedOpening?view?.session?.openingText:character?.firstMessage??t.greet
  const openingSpeaker=view?.session?.openingSpeaker
  const portrait=character?.avatar?<img className="avatarImage" src={assetUrl(character.avatar)} alt=""/>:<Icon name="anchor"/>
  const voice=round?.voice
  const showIntro=!messages.length&&!pending&&!preview
  const detailsTitle=route==='engine'?tr('Preset details','Detalhes do preset'):tr('Session details','Detalhes da sessão')
  const focusLabel=prefs.focus?tr('Exit focus mode','Sair do modo foco'):tr('Focus mode','Modo foco')
  const drawerOpen=menu||detailsDrawer
  const navigationControls=prefs.focus?null:mode==='tavern'?
    <button type="button" className="icon navToggle" aria-label={t.open} title={t.chats} aria-expanded={menu} aria-controls="workspace-navigation"
      onClick={e=>{drawerTrigger.current=e.currentTarget;setDetailsDrawer(false);setMenu(v=>!v)}}><Icon name="menu"/></button>:
    <>
      <button type="button" className="mobile icon navToggle" aria-label={t.open} aria-expanded={menu} aria-controls="workspace-navigation"
        onClick={e=>{drawerTrigger.current=e.currentTarget;setDetailsDrawer(false);setMenu(true)}}><Icon name="menu"/></button>
      <button type="button" className="desktop icon" aria-label={prefs.leftOpen?tr('Collapse navigation','Recolher navegação'):tr('Expand navigation','Expandir navegação')}
        title={tr('Toggle navigation','Alternar navegação')} aria-controls="workspace-navigation" aria-expanded={prefs.leftOpen}
        onClick={()=>update('leftOpen',!prefs.leftOpen)}><Icon name="menu"/></button>
    </>
  const viewControls=<div className="workspaceControls">
    <ShellSwitch mode={mode} onTavern={()=>navigate('chat')} onStudio={()=>navigate(lastStudioRoute)}
      t={tr} generating={!!run} disabled={reviewing}/>
    <button type="button" className="icon focusToggle" aria-label={focusLabel} title={focusLabel} aria-pressed={prefs.focus} onClick={()=>{
      update('focus',!prefs.focus);setDetailsDrawer(false);setMenu(false)
    }}><Icon name="focus"/></button>
    {!prefs.focus&&(mode==='tavern'?
      <button type="button" className="icon detailsToggle" aria-label={detailsTitle} title={detailsTitle} aria-expanded={detailsDrawer}
        aria-controls="workspace-details" onClick={e=>{drawerTrigger.current=e.currentTarget;setMenu(false);setDetailsDrawer(v=>!v)}}><Icon name="details"/></button>:
      <>
        <button type="button" className="desktop icon" aria-label={route==='engine'?(prefs.rightOpen?tr('Hide engine details','Ocultar detalhes do motor'):tr('Show engine details','Mostrar detalhes do motor')):
            prefs.rightOpen?tr('Hide session details','Ocultar detalhes da sessão'):tr('Show session details','Mostrar detalhes da sessão')}
          title={detailsTitle} aria-expanded={prefs.rightOpen} aria-controls="workspace-details" onClick={()=>update('rightOpen',!prefs.rightOpen)}><Icon name="details"/></button>
        <button type="button" className="mobile icon detailsToggle" aria-label={detailsTitle} aria-expanded={detailsDrawer} aria-controls="workspace-details"
          onClick={e=>{drawerTrigger.current=e.currentTarget;setMenu(false);setDetailsDrawer(true)}}><Icon name="details"/></button>
      </>)}
  </div>
  const backToChat=()=>{navigate('chat');void refreshAccess().catch(report)}
  function openCampaign(id?:string){
    if(navigate('chronicles'))setCampaignId(id)
  }
  async function resumeSession(id:string,branch:string){
    try{
      const result=await api<{branch:string}>('sessions/resume',{id,branch})
      if(navigate('chat'))await change(result.branch)
    }catch(error){report(error)}
  }
  const preferred=catalog.profiles.find(p=>p.id===view?.session?.provider)
  function clearSelectionContext(){
    connectionRevision.current++
    inspectedDraft.current=undefined
    setAccess(null);setAccessReason('not-enabled')
    setReviewProfile(undefined);setConnectionError('')
    setInspection(undefined);setInitialAttempt(undefined);setLastPlan(false);setInspectorProblem('');setBudgetSummary(null)
    setQuick(false);setQuickData(undefined)
  }
  async function reconcileConnection(){
    const data=await api<Catalog>('connections')
    applyCatalog(data)
    await refreshAccess(true)
    return data
  }
  async function retryConnectionStatus(){
    const previous=sync.current
    if(previous==='ready'||previous==='selecting')return
    setSync('selecting')
    try{
      const data=await reconcileConnection()
      setSync('ready')
      setPickerError('')
      if(parameterSave.current)finishParameterSave(parameterSave.current,data)
    }catch{setSync(previous)}
  }
  async function selectConnection(nextId:string,fromPicker=false){
    if(profileSwitchBlocked||sync.current!=='ready'||controller.current)return false
    if(nextId===selectedProfile.current){
      if(fromPicker)setDialog(null)
      return true
    }
    setSync('selecting')
    setPickerError('')
    accessRead.current++
    clearSelectionContext()
    let outcome:Exclude<ConnectionSync,'ready'|'selecting'>='unverified'
    let refusal:string|undefined,chosen:SavedConnection|undefined
    try{
      try{
        const data=await api<Catalog>('connections/select',nextId)
        chosen=data.profiles.find(item=>item.id===nextId)
        applyCatalog(data)
        outcome='committed'
      }catch(error){
        if(error instanceof RequestError&&['invalid-profile','invalid-request','unauthorized','forbidden'].includes(error.message)){
          outcome='rejected'
          refusal=error.message
        }
      }
      if(outcome==='committed')await refreshAccess(true)
      else await reconcileConnection()
      setSync('ready')
      if(outcome==='rejected'){
        setPickerError(refusal==='invalid-profile'
          ?tr('That saved profile is no longer available. Refresh or check Settings.','Esse perfil salvo não está mais disponível. Atualize ou confira as Configurações.')
          :tr('The local server refused the selection. Showing the saved profile.','O servidor local recusou a seleção. O perfil salvo está exibido.'))
        return false
      }
      if(outcome==='unverified'){
        setPickerError(selectedProfile.current===nextId
          ?tr('The saved selection was verified after the response was lost.','A seleção salva foi verificada após a perda da resposta.')
          :tr('The requested selection could not be confirmed. Showing the saved selection.','Não foi possível confirmar a seleção solicitada. A seleção salva está exibida.'))
        return selectedProfile.current===nextId
      }
      // A connection that lists its models stays open, so one of them can be chosen right away.
      if(fromPicker&&!canList(chosen))setDialog(null)
      return true
    }catch{
      setSync(outcome)
      return false
    }
  }
  function matchesParameterBase(data:Catalog,base:SavedConnection){
    const saved=data.profiles.find(item=>item.id===data.selected)
    return !!saved&&saved.id===base.id&&saved.credentialRef===base.credentialRef&&saved.provisioned===base.provisioned&&
      sameConnectionSettings(connectionSettings(saved),connectionSettings(base))
  }
  function finishParameterSave(transaction:ParameterSave,data:Catalog){
    parameterSave.current=null
    const saved=data.profiles.find(item=>item.id===data.selected)
    const matching=!!saved&&saved.id===transaction.base.id&&sameConnectionSettings(connectionSettings(saved),transaction.settings)
    if(matching&&(transaction.outcome==='committed'||transaction.outcome==='unverified')){
      if(transaction.from==='limit'){
        setMessage(tight?tr('Limit raised. Send your message again.','Limite aumentado. Envie a mensagem de novo.'):tr('Limit raised.','Limite aumentado.'))
        return
      }
      if(transaction.from==='reasoning'||transaction.from==='memory'){
        setMessage(tr('Low reasoning is on for this connection.','Pouco raciocínio ligado nesta conexão.')+' '+(transaction.from==='memory'?
          tr('Tavern tries the summary again after the next reply.','O Tavern tenta o resumo de novo depois da próxima resposta.'):
          tr('Ask for the reply again.','Peça a resposta de novo.')))
        return
      }
      if(transaction.from==='picker'){
        setMessage(tr('Model changed to ','Modelo trocado para ')+transaction.settings.model)
        if(dialog==='picker')close()
        return
      }
      setMessage(transaction.outcome==='committed'?
        tr('Generation parameters saved. Reconnect or review again before generating.','Parâmetros de geração salvos. Reconecte ou revise novamente antes de gerar.'):
        tr('Saved parameters verified after the response was lost. Reconnect or review again before generating.',
          'Parâmetros salvos verificados após a perda da resposta. Reconecte ou revise novamente antes de gerar.'))
      if(dialog==='generation')close()
      return
    }
    const stale=!matchesParameterBase(data,transaction.base)
    if(transaction.from==='limit'){
      setPickerError(tr('The limit was not changed. Try again.','O limite não foi alterado. Tente de novo.'))
      return
    }
    if(transaction.from==='reasoning'||transaction.from==='memory'){
      setPickerError(tr('The connection was not changed. Try again.','A conexão não foi alterada. Tente de novo.'))
      return
    }
    if(transaction.from==='picker'){
      setPickerError(stale||transaction.outcome==='stale'?
        tr('The saved connection changed. Choose the model again.','A conexão salva mudou. Escolha o modelo de novo.'):
        tr('The model was not changed. Try again.','O modelo não foi trocado. Tente de novo.'))
      return
    }
    const text=stale||transaction.outcome==='stale'?
      tr('The saved connection changed. Reopen Generation parameters to edit the current values.',
        'A conexão salva mudou. Reabra Parâmetros de geração para editar os valores atuais.'):
      transaction.outcome==='rejected'?tr('The local server refused the save. Your draft is still here.',
        'O servidor local recusou a gravação. Seu rascunho continua aqui.'):
      transaction.outcome==='preflight'?tr('The saved profile is verified. You can try saving again.',
        'O perfil salvo foi verificado. Você pode tentar salvar novamente.'):
      tr('The requested changes could not be confirmed. Review the saved values and try again if needed.',
        'Não foi possível confirmar as alterações solicitadas. Confira os valores salvos e tente novamente, se necessário.')
    if(dialog==='generation')setParameterEdit(before=>before&&{...before,stale,notice:{text,kind:transaction.outcome==='preflight'&&!stale?'status':'error'}})
    else setMessage(text)
  }
  async function applyParameters(settings:Connection){
    const base=parameterEdit?.base
    if(!base||parameterEdit.stale||dialog!=='generation'||route!=='chat')return
    await saveProfile('generation',base,settings)
  }
  /** Changes the model of the connection in use, from the chat. The rest of the connection stays as it is. */
  async function changeModel(model:string){
    if(!profile||dialog!=='picker')return
    if(model===profile.model){close();return}
    // A model profile describes one model, so it does not follow the connection to another.
    const {modelProfile:_previous,...settings}=connectionSettings(profile)
    await saveProfile('picker',profile,{...settings,model})
  }
  async function raiseLimit(contextLimit:number){
    if(!profile)return
    await saveProfile('limit',profile,{...connectionSettings(profile),contextLimit})
  }
  const lessReasoning=withLowReasoning(profile)
  const lowerReasoning=(from:'reasoning'|'memory')=>profile&&lessReasoning?()=>void saveProfile(from,profile,lessReasoning):undefined
  async function saveProfile(from:ParameterSave['from'],base:SavedConnection,settings:Connection){
    if(profileSwitchBlocked||sync.current!=='ready'||controller.current||selectedProfile.current!==base.id||settings.id!==base.id||
      sameConnectionSettings(connectionSettings(base),settings))return
    const transaction:ParameterSave={from,base,settings,outcome:'preflight'}
    parameterSave.current=transaction
    setPickerError('')
    if(from==='generation')setParameterEdit({base})
    setSync('selecting')
    accessRead.current++
    clearSelectionContext()
    try{
      const current=await api<Catalog>('connections')
      applyCatalog(current)
      if(!matchesParameterBase(current,base)){
        transaction.outcome='stale'
        await refreshAccess(true)
        setSync('ready')
        finishParameterSave(transaction,current)
        return
      }
      transaction.outcome='unverified'
      try{
        applyCatalog(await saveConnectionSettings(settings))
        transaction.outcome='committed'
      }catch(error){
        if(error instanceof RequestError&&['invalid-profile','invalid-request','destination','unauthorized','forbidden','delete-credential-first'].includes(error.message))
          transaction.outcome='rejected'
      }
      const verified=await reconcileConnection()
      setSync('ready')
      finishParameterSave(transaction,verified)
    }catch{
      const outcome=transaction.outcome
      setSync(outcome==='committed'||outcome==='rejected'?outcome:'unverified')
    }
  }
  const refreshConnectionControl=<button type="button" className="outline" disabled={selectingProfile}
    onClick={()=>void retryConnectionStatus()}>{tr('Refresh connection status','Atualizar estado da conexão')}</button>
  const selectionNotice=syncProblem||pickerError
  const connectionNotice=selectionNotice&&<div className="notice">
    <p role="alert">{selectionNotice}</p>
    {syncProblem?refreshConnectionControl:<button type="button" className="outline" onClick={()=>setPickerError('')}>{t.close}</button>}
  </div>
  async function saveRoleplayDefault(branch:string|null){
    try{
      await api('roleplay/default',branch===null?{clear:true}:branch)
      setRoleplayDefault(await api<typeof roleplayDefault>('roleplay/default'))
      setMessage(tr('New-chat default updated','Padrão de novas conversas atualizado'))
    }catch(error){report(error)}
  }
  function setPresetGate(value:typeof presetWork){
    presetWorkNow.current=value
    setPresetWork(value)
  }
  function beginPresetWork(recover?:true){
    if(dialog!=='presets'&&!presetPanel||route!=='chat'||locked||review||controller.current||sync.current!=='ready'||
      presetWorkNow.current!==(recover?'unverified':'idle'))return false
    setPresetGate('writing')
    return true
  }
  function acceptConfigurationView(next:View){
    if(!view||view.guard.branch!==next.guard.branch||view.session?.id!==next.session?.id)return
    if(view.session?.configuration.id!==next.session?.configuration.id){
      freshPresetBranches.current.add(next.guard.branch)
      connectionRevision.current++
      inspectedDraft.current=undefined
      setInspection(undefined);setInitialAttempt(undefined);setLastPlan(false);setInspectorProblem('')
      setQuick(false);setQuickData(undefined);setBudgetSummary(null)
      setFailed(undefined);setCompletedAttempt(undefined)
    }
    refreshSequence.current++
    setViewStatus('ready')
    setView(next)
  }
  function acceptNote(branch:string,{configuration,note}:AuthorNoteReceipt){
    acceptConfiguration(branch,configuration,({authorNote:_note,...current})=>note?{...current,authorNote:note}:current)
  }
  function acceptMemory(branch:string,receipt:ManualMemoryReceipt){
    acceptConfiguration(branch,receipt.configuration,current=>({...current,manualMemory:receipt.memory}))
  }
  function acceptConfiguration(branch:string,configuration:ManualMemoryReceipt['configuration'],change:(view:View)=>View){
    inspectedDraft.current=undefined
    setInspection(undefined);setLastPlan(false);setQuick(false);setQuickData(undefined)
    setView(current=>current?.guard.branch===branch&&current.session&&
      current.session.configuration.number<=configuration.number?{...change(current),
        session:{...current.session,configuration}}:current)
  }
  function closePresets(){
    if(presetWorkNow.current==='writing'||!canLeaveLibrary())return
    presetsDirty.current=false
    close()
  }
  function openPresets(){
    connectionRevision.current++
    setDialog('presets')
  }
  /** The switches of the preset: beside the chat, or over it on a narrow screen. */
  function togglePresetPanel(){
    if(presetPanel){closePresetPanel();return}
    // The last press of the panel just closed is still being saved.
    if(presetWorkNow.current==='writing')return
    connectionRevision.current++
    setMenu(false);setDetailsDrawer(false)
    setPresetPanel(matchMedia('(max-width: 900px)').matches?'sheet':'side')
  }
  function closePresetPanel(){
    setPresetPanel(undefined)
    requestAnimationFrame(()=>presetsTrigger.current?.focus({preventScroll:true}))
  }
  function openParameters(){
    connectionRevision.current++
    setParameterEdit({base:profile});setDialog('generation')
  }
  const searchTitle=tr('Search library','Buscar na biblioteca')
  const searchBlocked=profileSwitchBlocked||connectionSync!=='ready'||viewStatus==='loading'||!!view?.candidate
  function showSearch(trigger:HTMLButtonElement){
    if(searchBlocked||dialog)return
    searchTrigger.current=trigger
    setDialog('search')
  }
  function dismissSearch(){
    if(resumingSearch.current)return
    setDialog(null)
    requestAnimationFrame(()=>searchTrigger.current?.focus({preventScroll:true}))
  }
  async function chooseSearch(target:SearchDestination){
    if(searchBlocked||presetWorkNow.current!=='idle'||sync.current!=='ready'||controller.current||resumingSearch.current)return
    if(!canLeaveLibrary()||!canLeaveMemory())return
    if(route==='settings'&&!window.confirm(tr('Leave settings? Unsaved edits will be lost.',
      'Sair das configurações? Alterações não salvas serão perdidas.')))return
    if(target.route==='chat'){
      const switching=target.branch!==view?.guard.branch
      resumingSearch.current=true
      try{
        const result=await api<{branch:string}>('sessions/resume',{id:target.session,branch:target.branch})
        jumpTo.current=target.message
        if(result.branch!==target.branch||!await refresh(result.branch))throw Error('stale')
        if(switching)clearChat()
      }catch(error){
        jumpTo.current=undefined
        throw error
      }finally{resumingSearch.current=false}
    }
    if(!navigate(target.route,true))return
    if(target.route==='chronicles')setCampaignId(target.campaign)
    setSearchTarget(target)
    setDestinationKey(previous=>previous+1)
    setDialog(null)
    if(target.route==='chat'&&target.message!==undefined)return
    requestAnimationFrame(()=>{
      const heading=document.querySelector<HTMLElement>('.workspaceCenter main>header h1')
      heading?.setAttribute('tabindex','-1')
      heading?.focus({preventScroll:true})
    })
  }
  function openNew(){setDialog('new')}
  function closeRename(){close();if(mapReturn){setMapReturn(false);setDialog('map')}}
  const colors=applied(prefs)
  const presetBeside=presetPanel==='side'&&route==='chat'&&!!view?.session
  return <div className="shell" style={paletteStyle(colors)} data-toned={!classicSurfaces(colors)} data-mode={mode} data-menu={menu} data-details={detailsDrawer}
    data-focus={prefs.focus} data-left={prefs.leftOpen} data-right={prefs.rightOpen&&!presetBeside} data-preset={presetBeside}
    data-left-width={prefs.left} data-right-width={prefs.right} data-narrative={prefs.narrative}
    data-font={prefs.narrativeFont} data-font-size={prefs.narrativeSize} data-line-height={prefs.narrativeSpacing}
    data-messages={prefs.messageStyle} data-avatars={prefs.showAvatars} data-covers={prefs.showCampaignCovers}>
    {drawerOpen&&<button aria-hidden="true" tabIndex={-1} className="scrim" onClick={closeDrawer}/>}
    <aside id="workspace-navigation" className={'workspaceNav'+(menu?' open':'')} aria-label={t.chats} inert={detailsDrawer}>
      <div className="brand"><Brand/><span>Obsidian Tavern</span>
        <button ref={navClose} type="button" className={(mode==='tavern'?'drawerClose ':'mobile ')+'icon'} aria-label={t.close} onClick={closeDrawer}><Icon name="close"/></button>
      </div>
      {mode==='studio'&&<button className="libraryTrigger" disabled={searchBlocked} aria-label={searchTitle} title={searchTitle}
        aria-haspopup="dialog" onClick={event=>showSearch(event.currentTarget)}><Icon name="search"/><span>{searchTitle}</span></button>}
      <PrimaryRoutes advanced={advanced} route={route} choose={next=>{if(next==='chronicles')openCampaign();else navigate(next)}} t={tr} locked={reviewing}/>
      <div className="chronicleNav">
      <button disabled={locked} className="new" onClick={()=>{if(navigate('chat'))openNew()}}><Icon name="plus"/>{t.newChat}</button>
      <div className="eyebrow">{t.chats}</div>
      <ChatList chats={chats} current={current} branchName={branchName} t={tr} language={language} disabled={locked}
        blocked={locked||viewStatus==='loading'||presetWork!=='idle'||memorySaving} open={item=>{if(navigate('chat'))void change(item.branch)}}
        pin={item=>void labelChat(item,{pinned:!item.pinned})} rename={item=>{setRenaming(item);setDialog('rename')}}
        again={item=>void startAgain(item.session)} remove={item=>void deleteChat(item)}/>
      <div className="sidebarFoot"><button className="connectionsButton" disabled={reviewing} onClick={()=>{setMenu(false);showConnections()}}><Icon name="globe"/>{connectionTitle}</button>{route!=='settings'&&<label><Icon name="globe"/>{t.language}
        <select value={language} aria-label={t.language} onChange={e=>setLanguage(e.target.value)}>
          <option value="en">English</option><option value="pt-BR">Português (BR)</option>
        </select></label>}<div className="local"><i/>{remote?tr('Local server','Servidor local'):t.local}</div></div>
      </div>
      <PanelResize side="left" value={prefs.left} onChange={value=>update('left',value)} label={tr('Resize navigation','Redimensionar navegação')} controls="workspace-navigation"/>
    </aside>
    <div className="workspaceCenter" inert={drawerOpen} aria-hidden={drawerOpen||undefined}>
    {route==='settings'?<Suspense fallback={<p role="status">{tr('Loading Settings…','Carregando configurações…')}</p>}><Connections access={live} setAccess={(value,reason='revoked')=>{
        accessRead.current++
        setAccess(value);setAccessReason(before=>value?null:before==='restricted'?before:reason);setConnectionError('')
        // A saved profile or key change gets a new standing access version on the server; read it instead of showing a stale disconnect.
        if(!value&&(reason==='profile-changed'||reason==='credential-changed'))void refreshAccess().catch(report)
      }} initial={catalog} language={language}
      onChange={data=>{accessRead.current++;applyCatalog(data);setReviewProfile(undefined);setConnectionError('')}} back={backToChat}
      selectionBusy={connectionSync!=='ready'} selectConnection={selectConnection} selectionNotice={connectionNotice} section={settingsSection} chatTokens={budgetSummary?.input}
      setSection={value=>{fromSettingsList.current=!!value;setSettingsSection(value)}}
      startProvider={startProvider} onStarted={()=>setStartProvider(undefined)} advanced={advanced}
      supervised={supervised} setSupervised={next=>setReviewProfile(next?profile?.id:undefined)} restricted={accessReason==='restricted'}
      connectionReason={inactiveReason} connectionError={connectionError} exposedReasoning={exposedReasoning}
      setExposedReasoning={value=>update('exposedReasoning',value)}
      toolbar={<>{navigationControls}{viewControls}</>}
      modelSettings={apply=><Suspense fallback={<p>{tr('Loading model profiles…','Carregando perfis de modelo…')}</p>}>
        <ModelProfiles t={tr} view={view} catalog={catalog} applyCatalog={apply} changed={()=>{
          accessRead.current++
          clearSelectionContext()
          if(view)void refresh(view.guard.branch).catch(report)
        }}/></Suspense>}
      personalSettings={<WorkspaceSettings section={settingsSection??'connections'} commit={commit} status={workspaceStatus} dirtyChanged={dirtyChanged} prefs={prefs} update={update} reset={reset} t={tr} language={language} setLanguage={setLanguage}/>}/></Suspense>:
    route==='engine'?<Suspense fallback={<p role="status">{tr('Loading preset editor…','Carregando editor de presets…')}</p>}>
      <EngineWorkspace key={destinationKey} initialEditor={searchTarget?.route==='engine'?searchTarget.editor:undefined} t={tr} initialPreset={studioPreset} toolbar={<>{navigationControls}{viewControls}</>}
        canLeave={canLeaveLibrary} dirtyChanged={dirtyChanged} contextChanged={setEngineContext}/></Suspense>:
    route==='lorebooks'?<Suspense fallback={<p role="status">{tr('Loading lorebooks…','Carregando estúdio de livros de mundo…')}</p>}>
      <LorebookStudio t={tr} toolbar={<>{navigationControls}{viewControls}</>} canLeave={canLeaveLibrary} dirtyChanged={dirtyChanged}
        sessionSaved={async id=>{
          if(!view||id&&view.session?.id!==id)return
          const updated=await refresh(view.guard.branch)
          if(updated)acceptConfigurationView(updated)
        }}/></Suspense>:
    route==='personas'?<PersonaWorkspace key={destinationKey} initial={searchTarget?.route==='personas'?searchTarget.editor:undefined} t={tr} language={language} toolbar={<>{navigationControls}{viewControls}</>}
      canLeave={canLeaveLibrary} dirtyChanged={dirtyChanged}/>:
    route==='characters'?<CharacterLibrary key={destinationKey} startMigration={startMigration} onMigrationStarted={()=>setStartMigration(false)} initial={searchTarget?.route==='characters'?searchTarget.editor:undefined} t={tr} language={language} toolbar={<>{navigationControls}{viewControls}</>}
      canLeave={canLeaveLibrary} dirtyChanged={dirtyChanged} connection={remote?profile?.name:undefined} onConnect={()=>showConnections()} onPlay={async branch=>{
        if(navigate('chat'))await change(branch)
      }}/>:route==='home'||route==='chronicles'?<ChronicleWorkspace
      key={route+destinationKey} home={route==='home'} toolbar={<>{navigationControls}{viewControls}</>} t={tr} language={language} catalog={catalog}
      campaignId={route==='home'?undefined:campaignId} setCampaign={openCampaign} onResume={(id,branch)=>void resumeSession(id,branch)}
      current={current?{title:current.title,messages:messages.length}:undefined} onQuickResume={backToChat}
      onQuickNew={openNew} onDeleted={chatDeleted} onBackup={()=>showSettings('backup')} dirtyChanged={dirtyChanged} canLeave={canLeaveLibrary}/>:
    !view?<EmptyChat t={tr} toolbar={navigationControls} controls={viewControls} connected={!unconnected} busy={preparing||locked}
      message={message&&<div role="status" className="notice">{labels[message]??message}<button aria-label={t.discard} onClick={()=>setMessage('')}><Icon name="close"/></button></div>}
      onCharacter={openNew} onExample={()=>void openExample()} onConnect={connectAI}/>:
    <main className="workspace">
      <ChatBackdrop image={imageBehind(prefs,view.background)} veil={prefs.backdrop?.veil}/>
      <header className="tavernHeader">{navigationControls}
        <div className="chatHeading"><h1 className="truncate">{current?.title}</h1>
          {current&&<button type="button" className="chatRename" disabled={locked} aria-label={tr('Rename chat','Renomear conversa')} title={tr('Rename chat','Renomear conversa')}
            onClick={()=>{setRenaming(chats.find(item=>item.branch===current.session)??current);setDialog('rename')}}/>}</div>
        <span className="count">{messages.length} {messages.length===1?t.one:t.many}</span>
        {advanced&&<button type="button" className="outline promptBtn" disabled={locked||connectionSync!=='ready'||presetWork!=='idle'} aria-label={t.inspect} onClick={()=>void inspect()}><Icon name="prompt"/>{t.prompt}</button>}
        {viewControls}
      </header>
      {!prefs.focus&&<nav className="tavernToolStrip" aria-label={t.tavernTools}>
        {!unconnected&&<button type="button" className="modePill" data-connected={!!live&&!connectionError} disabled={reviewing||selectingProfile}
          title={profile&&profile.name+' · '+profile.model} onClick={showConnections}><i/><span className="truncate">{connectionLabel}</span></button>}
        <button ref={pickerTrigger} type="button" className="toolButton quickProfileTrigger"
          disabled={profileSwitchBlocked} aria-haspopup="dialog" aria-expanded={dialog==='picker'}
          aria-label={t.quickPicker+': '+(profile?profile.name:offlineName)+(profile?' · '+(profile.model||tr('No model ID','Sem ID do modelo')):'')}
          title={(profile?profile.name:offlineName)+(profile?' · '+(profile.model||tr('No model ID','Sem ID do modelo')):'')}
          onClick={()=>{setPickerError('');setDialog('picker')}}>
          <Icon name="globe"/>
          <span className="quickProfileName truncate">{profile?profile.name:offlineName}</span>
          {profile&&<span className="quickProfileModel truncate">{profile.model||tr('No model ID','Sem ID do modelo')}</span>}
        </button>
        <button type="button" className="toolButton" disabled={searchBlocked} aria-haspopup="dialog"
          aria-label={searchTitle} title={searchTitle} onClick={event=>showSearch(event.currentTarget)}>
          <Icon name="search"/><span>{tr('Search','Buscar')}</span>
        </button>
        {advanced&&<><button type="button" ref={parametersTrigger} className="toolButton quickGenerationTrigger"
          disabled={profileSwitchBlocked||connectionSync!=='ready'} aria-haspopup="dialog" aria-expanded={dialog==='generation'}
          aria-label={generationTitle} title={generationTitle} onClick={openParameters}><Icon name="sliders"/><span>{generationTitle}</span></button></>}
        {view.session&&<button type="button" ref={presetsTrigger} className="toolButton quickPresetsTrigger"
          disabled={connectionSync!=='ready'||!!review} aria-expanded={!!presetPanel}
          aria-label={tr('Preset of this chat','Preset desta conversa')} title={tr('Preset of this chat','Preset desta conversa')}
          onClick={togglePresetPanel}><Icon name="layers"/><span>{tr('Preset','Preset')}</span></button>}
        <button type="button" className="toolButton" disabled={reviewing} onClick={e=>{drawerTrigger.current=e.currentTarget;setDetailsDrawer(false);setMenu(true)}}>
          <Icon name="chat"/><span>{t.chats}</span>
        </button>
        <button type="button" className="toolButton toolNewChat" disabled={locked} onClick={()=>openNew()}>
          <Icon name="plus"/><span>{t.newChat}</span>
        </button>
        <button type="button" className="toolButton" disabled={reviewing} onClick={e=>{drawerTrigger.current=e.currentTarget;setMenu(false);setDetailsDrawer(true)}}>
          <Icon name="details"/><span>{tr('Details','Detalhes')}</span>
        </button>
        <span className="toolDivider" aria-hidden="true"/>
        <button type="button" className="toolButton" disabled={reviewing} onClick={()=>openCampaign()}>
          <Icon name="book"/><span>{tr('Campaigns','Campanhas')}</span>
        </button>
        <button type="button" className="toolButton" disabled={reviewing} onClick={()=>navigate('characters')}>
          <Icon name="people"/><span>{tr('Characters','Personagens')}</span>
        </button>
        <button type="button" className="toolButton" disabled={reviewing} onClick={()=>navigate('personas')}>
          <Icon name="persona"/><span>{tr('Personas','Personas')}</span>
        </button>
        <button type="button" className="toolButton" disabled={reviewing} aria-label={tr('Preset editor','Editor de presets')} onClick={()=>navigate('engine')}>
          <Icon name="spark"/><span>{t.engineShort}</span>
        </button>
        <button type="button" className="toolButton" disabled={reviewing} onClick={()=>navigate('settings')}>
          <Icon name="gear"/><span>{tr('Settings','Configurações')}</span>
        </button>
      </nav>}
      <div className="feed" data-panels={active} ref={feed} onScroll={e=>scrolled(e.currentTarget)}>
        <div className="inner">
          {firstRow>0?<div className="chatEdge"><button type="button" className="outline" onClick={()=>showMore('older')}>
            {tr('Show older messages','Mostrar mensagens anteriores')} · {firstRow.toLocaleString(language)}</button></div>:<>
          <section className={'scene'+(showIntro?'':' compact')+(character?.cover?' covered':'')}>
            {character?.cover&&<img className="sceneCover" src={assetUrl(character.cover)} alt=""/>}
            <div>{!character&&!managedOpening&&<div className="eyebrow">{t.scene}</div>}
            <h2>{!view.group&&cardOf()?<button type="button" className="sceneName" title={tr('See card','Ver ficha')} onClick={()=>{setSheet(cardOf());setDialog('character')}}>{character?.name}</button>:view.group?view.group.members.map(member=>member.name).join(', '):managedOpening?(character?.name??(view.session&&campaignTitle(view.session.campaign,view.session.campaignTitle,tr))??t.title):character?.name??t.title}</h2>{showIntro&&!character&&!managedOpening&&<p>{t.intro}</p>}</div></section>
          {view.openingIssue&&<p role="status">{tr('The projected opening exceeds 32,000 UTF-16 units. Its original text was kept.',
            'A abertura projetada ultrapassa 32.000 unidades UTF-16. O texto original foi preservado.')}</p>}
          {greeting&&!view.openingIssue&&<article className="row" data-message="opening">{face('',openingSpeaker?.avatar?<img className="avatarImage" src={assetUrl(openingSpeaker.avatar)} alt=""/>:view.group&&openingSpeaker?[...openingSpeaker.name][0]:managedOpening?<Icon name="anchor"/>:portrait,cardOf(openingSpeaker?.name))}<div>
            <div className="messageHeader"><h3>{openingSpeaker?.name??speaker} <small>{managedOpening?tr('Opening greeting','Saudação de abertura'):character?tr('Revision','Revisão')+' '+character.revision:t.role}</small></h3>
              {greeting!==t.greet&&<div className="tools"><ListenButton reading={aloud.reading('opening')} label={listenLabel(aloud.reading('opening'),tr)}
                run={()=>{const translated=translations.texts(null);aloud.toggle('opening',translated??[greeting],translated?translatedTo:undefined)}}/>
              {remote&&<TranslateButton state={translations.state(null)} run={()=>translations.toggle(null)}
                disabled={translations.state(null)==='idle'&&(!canTranslate||translations.busy)} label={translateLabel(translations.state(null),tr)}/>}</div>}</div>
            {aloud.error('opening')&&<p className="translationNote" role="alert">{aloud.error('opening')}</p>}
            <NarrativeText text={translations.texts(null)?.join('\n\n')??greeting}/><TranslationNote translations={translations} message={null} t={tr}/>
            {showIntro&&!character&&!managedOpening&&<div className="suggest"><button disabled={generationLocked} onClick={()=>remote||unconnected?setText(t.lantern):void send('normal',t.lantern)}>{t.ask}<Icon name="arrow"/></button>
              <button disabled={generationLocked} onClick={()=>remote||unconnected?setText(t.step):void send('normal',t.step)}>{t.board}<Icon name="arrow"/></button></div>}
          </div></article>}</>}
          {historyRows}
          {lastRow<count?<div className="chatEdge">
            <button type="button" className="outline" onClick={()=>showMore('newer')}>{tr('Show newer messages','Mostrar mensagens mais novas')} · {(count-lastRow).toLocaleString(language)}</button></div>:<>
          {view.candidate&&!run&&<section className="candidate">
            <div className="eyebrow">{view.candidate.partial?tr('Partial response','Resposta parcial'):tr('Proposed response','Resposta proposta')}{view.candidate.speaker&&' · '+view.candidate.speaker}</div>
            {view.candidate.omp?<OmpResponse text={view.candidate.text} contract={view.candidate.omp} prefs={prefs} t={tr}/>:
              <NarrativeText text={view.candidate.text}/>}
            <div className="alternatives"><button className="primary" disabled={generationLocked} onClick={()=>void decide('accept')}>{tr('Accept response','Aceitar resposta')}</button>
              <button className="outline" onClick={()=>{setRaw(view.candidate!.text);setDialog('raw')}}>{tr('Raw Response','Resposta bruta')}</button>
              {view.candidate.partial&&<button className="outline" disabled={generationLocked||!live||!allowed('resume')||view.candidate.profile!==live.profileId}
                onClick={()=>void send('continue','',undefined,view.candidate!.attempt)}>{tr('Resume partial','Retomar parcial')}</button>}
              <button disabled={generationLocked} onClick={()=>void decide('discard')}>{tr('Discard response','Descartar resposta')}</button></div>
          </section>}
          {pending&&<article className="row"><span className="avatar user">{userAvatar}</span><div><h3>{userName}</h3><NarrativeText text={pending}/></div></article>}
          {exposed&&<details className="exposed"><summary>{tr('Provider-exposed reasoning · temporary','Raciocínio fornecido · temporário')}</summary><p>{exposed}</p></details>}
          {!!run&&!drafting&&!continuing&&<article className="row" aria-busy="true"><span className="avatar">{voice?voice.avatar?<img className="avatarImage" src={assetUrl(voice.avatar)} alt=""/>:[...voice.name][0]:view.group?'…':portrait}</span><div><h3>{voice?.name??(view.group?'…':speaker)}</h3>
            {ompPreview?.text?<OmpResponse text={ompPreview.text} contract={ompPreview.contract} projection={ompPreview.parsed} streaming prefs={prefs} t={tr}/>:
              <NarrativeText text={(voice?withoutName(preview,voice.name):preview)||(remote?labels[phase]:undefined)||t.working} streaming className="writing"/>}</div></article>}</>}
          {/* In view all the time: the ends of the drawn part move on before the reader gets to them. */}
          {lastRow<count&&<button type="button" className="outline toLatest" onClick={()=>showMore('latest')}>{tr('Go to the latest message','Ir para a última mensagem')}</button>}
        </div>
      </div>
      <footer className="inner">
        <div className="quickInspectorBar">
        {controls}
        {advanced&&<button className="outline budgetSummary" type="button" aria-expanded={quick} aria-controls="quick-inspector"
          title={budgetSummary?budgetLabel:undefined} aria-label={budgetSummary?tr('Quick Inspector','Inspetor rápido')+' · '+budgetLabel:undefined}
          onClick={()=>void toggleQuick()}>{budgetSummary?<><Icon name="layers"/>{budgetUse}</>:tr('Quick Inspector','Inspetor rápido')}</button>}
        </div>
        {advanced&&quick&&<section id="quick-inspector" className="quickInspector" aria-label={tr('Quick Inspector','Inspetor rápido')}>
          {quickData?<><p><strong>{quickData.status==='blocked'?tr('Compilation blocked','Compilação bloqueada'):
            quickData.last?tr('Last request · retained evidence','Última solicitação · evidência retida'):
            tr('Next prompt preview','Prévia do próximo prompt')}</strong></p>
            <p>{tr('Estimated input','Entrada estimada')} {quickData.budget.input.toLocaleString(language)} / {quickData.budget.contextLimit.toLocaleString(language)}
              {' · '}{tr('Output','Saída')} {quickData.budget.output.toLocaleString(language)} · {tr('Margin','Margem')} {quickData.budget.margin}</p>
            <p>{tr('Messages','Mensagens')} {quickData.messages} · {tr('Diagnostics','Diagnósticos')} {quickData.diagnostics}
              {quickData.reasoning?' · '+tr('Reasoning reserve','Reserva de raciocínio')+' '+quickData.reasoning:''}</p></>:
            <p role="status">{tr('Reading local artifact…','Lendo artefato local…')}</p>}
          <button className="outline" type="button" disabled={locked} onClick={()=>void inspect()}>
            {tr('Open Prompt Inspector Pro','Abrir Prompt Inspector Pro')}</button>
          {completedAttempt&&!run&&<button className="outline" type="button" onClick={()=>void inspectAttempt(completedAttempt)}>
            {tr('Inspect last attempt','Inspecionar última tentativa')}</button>}
        </section>}
        {profile&&run&&<div className="liveBar">
          <div><strong>{profile.name}</strong><span>{profile.model}</span></div>
          <span role="status"><i/> {labels[phase]} · {seconds}s</span>
        </div>}
        {profile&&!run&&hasRestrictions&&live&&<details className="accessDetails" open={prefs.accessExpanded} onToggle={event=>update('accessExpanded',event.currentTarget.open)}>
          <summary>{tr('Connection limits','Limites da conexão')}</summary>
          <section className="accessSummary" aria-label={tr('Live authorization status','Status da autorização ao vivo')}>
            <span>{[
              live.remaining===null?'':live.remaining+' '+tr('requests left','solicitações restantes'),
              live.available===null?'':live.available+' '+tr('estimated tokens left','tokens estimados restantes'),
              live.expires===null?'':tr('Expires','Expira')+' '+new Date(live.expires).toLocaleString(language)
            ].filter(Boolean).join(' · ')}</span>
            <span>{tr('Authorized','Autorizado')} · {live.operations.map(op=>operationNames[op]).join(', ')}</span>
            {insufficientAllowance?<span>{denied('normal')}</span>:live.operations.length<6&&<span>{tr('Unavailable operations','Operações indisponíveis')} · {(Object.keys(operationNames) as Access['operations']).filter(op=>!allowed(op)).map(op=>operationNames[op]).join(', ')}</span>}
        </section></details>}
        {tight&&!run&&tight.branch===view.guard.branch&&tight.profile===profile?.id&&(!profile||tight.limit===profile.contextLimit||tight.code!=='context-overflow'||!tight.larger)&&
          <div role="alert" className="notice spaceNotice"><div>
            <strong>{tr('Your message was not sent: the story does not fit','Sua mensagem não foi enviada: a história não coube')}</strong>
            <p>{tight.code==='context-overflow'?
              tr('The instructions, the characters and the latest messages need ','As instruções, os personagens e as últimas mensagens precisam de ')+tight.prompt.toLocaleString(language)+
              tr(' tokens, plus ',' tokens, mais ')+tight.reply.toLocaleString(language)+tr(' for the reply. This connection allows ',' para a resposta. Esta conexão permite ')+tight.limit.toLocaleString(language)+'.':
              labels[tight.code]}</p>
            {tight.larger&&<p>{tr('Most current models take more. If yours does not, the provider refuses the message. Longer prompts can cost more.',
              'A maioria dos modelos atuais aceita mais. Se o seu não aceitar, o provedor recusa a mensagem. Prompts maiores podem custar mais.')}</p>}
            <div className="libraryActions">
              {tight.larger&&<button type="button" className="primary" disabled={profileSwitchBlocked} onClick={()=>void raiseLimit(tight.larger!)}>
                {tr('Raise the limit to ','Aumentar o limite para ')+tight.larger.toLocaleString(language)}</button>}
              {advanced&&inspection&&<button type="button" className="outline" disabled={locked} onClick={()=>setDialog('prompt')}>{tr('See details','Ver detalhes')}</button>}
            </div></div>
            <button type="button" aria-label={t.discard} onClick={()=>setTight(undefined)}><Icon name="close"/></button></div>}
        {message==='reasoning-only'&&<div role="alert" className="notice spaceNotice"><div><strong>{labels[message]}</strong>
          <ThinkingAdvice t={tr} lower={lowerReasoning('reasoning')} disabled={profileSwitchBlocked||!!run}/></div>
          <button type="button" aria-label={t.discard} onClick={()=>{setMessage('');setFailed(undefined)}}><Icon name="close"/></button></div>}
        {message&&message!=='reasoning-only'&&<div role="status" className="notice">{labels[message]??message}<button aria-label={t.discard}
          onClick={()=>{setMessage('');setFailed(undefined)}}><Icon name="close"/></button></div>}
        {failed&&!run&&<details className="providerFailure" open={!!failed.transport.responseLimit}>
          <summary>{tr('Provider error details','Detalhes do erro do provedor')}</summary>
          <AttemptDetails transport={failed.transport} t={tr}/>
          <div className="libraryActions">
            <button type="button" className="outline" onClick={()=>void inspectFailure()}>{tr('Inspect failed attempt','Inspecionar tentativa com falha')}</button>
            <button type="button" className="outline" onClick={()=>void inspectFailure(true)}>{tr('Copy Diagnostic','Copiar diagnóstico')}</button>
          </div>
        </details>}
        {!run&&view.retryTurn&&!silent&&<button className="outline" type="button" disabled={generationLocked||!!text.trim()||
          view.presetStatus?.available===false||sendBlocked}
          onClick={()=>void send('normal','',undefined,undefined,view.retryTurn)}>
          {tr('Get the reply to the last message','Pedir a resposta da última mensagem')}</button>}
        {view.presetStatus?.available===false&&<p role="alert" className="notice">{tr('The pinned preset is unavailable. Select a valid session preset before generating.','O preset fixado está indisponível. Selecione um preset válido para a sessão antes de gerar.')}</p>}
        {archived&&<p className="notice">{tr('Archived campaign · Conversation is read-only.','Campanha arquivada · Conversa somente para leitura.')}</p>}
        {dialog!=='picker'&&dialog!=='generation'&&connectionNotice}
        {presetWork==='unverified'&&dialog!=='presets'&&<div className="notice">
          <p role="alert">{tr('Verify the session preset binding before generating.','Verifique o vínculo do preset da sessão antes de gerar.')}</p>
          <button type="button" className="outline" onClick={openPresets}>{tr('Verify preset binding','Verificar vínculo do preset')}</button>
        </div>}
        {!archived&&!run&&<MemoryNotice memory={automaticMemory} t={tr} blocked={generationLocked||profileSwitchBlocked||viewStatus!=='ready'||!!review} lower={lowerReasoning('memory')}/>}
        {!archived&&!run&&!tight&&<TightNotice memory={automaticMemory} t={tr} language={language} limit={profile?.contextLimit} raise={limit=>void raiseLimit(limit)} disabled={profileSwitchBlocked}/>}
        {missingModel&&<p className="notice">{tr('Save a model ID in API Connections to use this profile.','Salve um ID de modelo em Conexões de API para usar este perfil.')}</p>}
        {profile&&!missingModel&&!live&&!supervised&&<p className="notice">{inactiveReason}</p>}
        {unconnected&&!archived&&message!=='example'&&<div className="notice connectNotice"><span>{tr('No AI connected. Connect one to get replies.','Nenhuma IA conectada. Conecte uma para receber respostas.')}</span>
          <button ref={connectButton} type="button" className="primary" onClick={connectAI}>{tr('Connect an AI','Conectar uma IA')}</button></div>}
        {view.group&&<GroupBar group={view.group} round={run?round?.next??[]:undefined} t={tr}
          talk={talk?.left} typed={!!text} most={remote?live?live.remaining??Infinity:0:Infinity}
          onTalk={replies=>void send('normal','',undefined,undefined,undefined,undefined,{speaker:view.group!.talker!,alone:true,talk:replies-1})}
          blocked={generationLocked||!!chain||!!review||!!view.candidate||missingModel||view.presetStatus?.available===false||
            sendBlocked}
          onContinue={()=>void send('normal','',undefined,undefined,undefined,undefined,{speaker:view.group!.waiting[0]!})}
          onAsk={speaker=>void send('normal','',undefined,undefined,undefined,undefined,{speaker,alone:true})}/>}
        {prefs.writingBar!==false&&!archived&&<WritingBar input={input} composing={composing} replies={prefs.quickReplies??[]} disabled={generationLocked} t={tr}
          change={setText} send={body=>void send('normal',body)} edit={()=>setDialog('quickReplies')}
          project={value=>projectNames(value,{user:persona?.name??'User',char:character?.name??''})??value}/>}
        <div className="composer" data-filled={text?true:undefined}>
          <textarea ref={input} aria-label={t.input} aria-describedby="composer-shortcuts" dir="auto" placeholder={t.input}
            rows={1} maxLength={8000} spellCheck={false} disabled={generationLocked&&!talk} value={text} onChange={e=>{
              // An input event can precede the scroll event in the same frame.
              if(feed.current)rememberChatScroll(feed.current)
              setText(e.target.value)
            }}
            onCompositionStart={()=>composition(true)} onCompositionEnd={()=>composition(false)}
            onBlur={()=>composition(false)} onKeyDown={e=>{
              // The keyboard of a phone has no Shift+Enter, so its Enter adds a line and the button sends.
              if(e.key==='Enter'&&!e.shiftKey&&!composing.current&&!e.nativeEvent.isComposing&&(e.ctrlKey||e.metaKey||!matchMedia('(pointer: coarse)').matches)){e.preventDefault();void send()}
            }}/>
          <div className="composerRow">
            {view.session&&<button type="button" className="personaButton" disabled={personaBlocked} title={personaLabel} aria-label={personaLabel} aria-haspopup="dialog"
              onClick={()=>setDialog('persona')}><PersonaFace persona={persona}/></button>}
            <button title={denied('impersonate')??draftLabel} disabled={generationLocked||!allowed('impersonate')||!!text} className="draft" onClick={()=>void send('impersonate')}><Icon name="spark"/><span className="actionLabel">{draftLabel}</span></button>
            <WritingControl key={JSON.stringify([view.guard.branch,view.guard.epoch,view.guard.head,view.session?.id,configuration])}
              text={text} input={input} composing={composing} t={tr} catalog={catalog}
              savedDictionary={prefs.writingDictionary} saveDictionary={saveDictionary}
              context={view.session?{guard:view.guard,session:view.session.id,configuration:view.session.configuration.id}:undefined}
              disabled={ime||generationLocked||!!review||!!view.candidate||viewStatus!=='ready'||!!dialog||selectingProfile}
              change={value=>{if(feed.current)rememberChatScroll(feed.current);setText(value)}}/>
            {run?<button className="primary stop" onClick={()=>{
              const current=controller.current
              stopRound.current=true
              void api('cancel',{attempt:run}).catch(()=>current?.abort())
            }}><Icon name="stop"/><span className="actionLabel">{t.stop}</span></button>:
              <button className="primary" disabled={generationLocked||!text.trim()||!silent&&(missingModel||view.presetStatus?.available===false||
                sendBlocked&&!unconnected)} onClick={()=>void send()}>{!silent&&!live&&supervised?tr('Review prompt','Revisar prompt'):<span className="actionLabel">{t.send}</span>}<Icon name="send"/></button>}
          </div>
        </div>
        <div className="hint"><span><i/>{profile?profile.name+' · '+profile.model:offlineName}</span><span id="composer-shortcuts">{matchMedia('(pointer: coarse)').matches?tr('Enter for a new line · the arrow sends','Enter para nova linha · a seta envia'):!live&&supervised?tr('Enter to review · Shift + Enter for a new line','Enter para revisar · Shift + Enter para nova linha'):t.hint}</span></div>
      </footer>
    </main>}
    </div>
    <aside id="workspace-details" className={'workspaceDetails'+(detailsDrawer?' open':'')} aria-label={detailsTitle} inert={menu}>
      <PanelResize side="right" value={prefs.right} onChange={value=>update('right',value)} label={tr('Resize session details','Redimensionar detalhes da sessão')} controls="workspace-details"/>
      <div className="detailHeading"><Icon name="details"/><h2>{detailsTitle}</h2>
        <button ref={detailsClose} type="button" className={(mode==='tavern'?'drawerClose ':'mobile ')+'icon'} aria-label={route==='engine'?tr('Close engine details','Fechar detalhes do motor'):tr('Close session details','Fechar detalhes da sessão')} onClick={closeDrawer}><Icon name="close"/></button>
      </div>
      {route==='chat'&&settings}
      {route==='chat'&&granted}
      {route==='engine'&&<EngineDetails context={engineContext} tr={tr}/>}
      {view&&<>
      {route==='chat'&&view.session&&detailsDrawer&&
        <GroupPanel key={'group-'+view.session.id} session={view.session.id} configuration={view.session.configuration.id}
          group={view.group} alone={view.session.configuration.characterRevision&&character?
            {revision:view.session.configuration.characterRevision,name:character.name,avatar:character.avatar}:undefined}
          t={tr} blocked={archived||generationLocked||viewStatus!=='ready'||!!review||!!view.candidate} saving={markMemorySaving}
          reload={()=>{inspectedDraft.current=undefined;setInspection(undefined);setLastPlan(false);setQuick(false);return refresh(view.guard.branch)}}/>}
      {route==='chat'&&view.session&&detailsDrawer&&
        <LorebookChoicePanel key={'lore-'+view.session.id} kind="session" id={view.session.id} revision={view.session.configuration.id} always={advanced} t={tr}
          blocked={archived||generationLocked||viewStatus!=='ready'||!!review||!!view.candidate} saving={markMemorySaving} open={()=>navigate('lorebooks')}
          reload={()=>{inspectedDraft.current=undefined;setInspection(undefined);setLastPlan(false);setQuick(false);return refresh(view.guard.branch)}}/>}
      {route==='chat'&&view.session&&(detailsDrawer||noteDirty.current||memorySaving)&&
        <Suspense fallback={null}><AuthorNotePanel key={view.session.id} session={view.session.id} configuration={view.session.configuration.id}
          note={view.authorNote} t={tr} advanced={advanced} hidden={!detailsDrawer}
          blocked={archived||generationLocked||viewStatus!=='ready'||!!review||!!view.candidate} dirty={markNoteDirty} saving={markMemorySaving}
          acknowledge={receipt=>acceptNote(view.guard.branch,receipt)} reload={()=>refresh(view.guard.branch)}/></Suspense>}
      {route==='chat'&&view.session&&detailsDrawer&&<MemoryPanel key={'memory-'+view.guard.branch} memory={automaticMemory} branch={view.guard.branch} advanced={advanced} t={tr} openMessage={showMessage}
        blocked={archived||generationLocked||viewStatus!=='ready'||!!review}/>}
      {route==='chat'&&view.session&&detailsDrawer&&<StoryStatePanel key={'state-'+view.guard.branch} session={view.session.id} branch={view.guard.branch}
        version={view.guard.head+':'+view.guard.epoch} openMessage={showMessage}
        configuration={view.session.configuration.id} enabled={view.worldState===true} t={tr} blocked={archived||generationLocked||viewStatus!=='ready'||!!review||!!view.candidate}
        acknowledge={({configuration,enabled})=>acceptConfiguration(view.guard.branch,configuration,({worldState:_state,...current})=>enabled?{...current,worldState:true}:current)}
        reload={()=>refresh(view.guard.branch)}/>}
      {route==='chat'&&view.session&&(detailsDrawer||memoryDirty.current||memorySaving)&&
        <Suspense fallback={null}><ManualMemory key={view.guard.branch} view={{...view,session:view.session}}
          branch={current&&(branchName(current)||t.main)||view.guard.branch} t={tr} hidden={!detailsDrawer}
          blocked={generationLocked||viewStatus!=='ready'||!!review||!!view.candidate} dirty={markMemoryDirty} saving={markMemorySaving}
          acknowledge={receipt=>acceptMemory(view.guard.branch,receipt)} reload={()=>refresh(view.guard.branch)}/></Suspense>}
      {route==='chat'&&detailsDrawer&&(viewStatus==='ready'?
        <Suspense fallback={<p role="status">{tr('Loading scene...','Carregando cena...')}</p>}>
          <SceneDashboard key={view.guard.branch} view={view} prefs={prefs} t={tr} busy={!!run}
            branch={current&&(branchName(current)||t.main)||view.guard.branch}/>
        </Suspense>:
        <p role="status">{viewStatus==='loading'?tr('Loading scene...','Carregando cena...'):
          tr('Scene unavailable. Reopen the conversation.','Cena indisponível. Reabra a conversa.')}</p>)}
      {route!=='engine'&&<SessionDetails tr={tr} view={view} chronicle={current?.title} branch={current?(branchName(current)||t.main):undefined}
          messageCount={messages.length} choices={choices} index={index} generationLabel={profile?connectionLabel:offlineName}
          archived={archived} locked={locked} useForNewChats={()=>void saveRoleplayDefault(view.guard.branch)}
          changePreset={route==='chat'&&view.session?()=>{setDetailsDrawer(false);if(!presetPanel)togglePresetPanel()}:undefined}
          defaultName={roleplayDefault?.name} clearDefault={()=>void saveRoleplayDefault(null)}
          preferred={preferred} selectedProfile={catalog.selected} preferredBlocked={profileSwitchBlocked||connectionSync!=='ready'}
          usePreferred={id=>void selectConnection(id)} profile={profile}
          changePersona={route==='chat'&&view.session?{blocked:personaBlocked,open:()=>setDialog('persona')}:undefined}
          changeScenario={route==='chat'&&view.session&&(character||view.group)?{blocked:personaBlocked,open:()=>setDialog('scenario')}:undefined}
          changeLook={route==='chat'?()=>setDialog('look'):undefined}
          openMap={route==='chat'&&view.session?()=>setDialog('map'):undefined}
          newChat={route==='chat'&&view.session&&current?.again?()=>void startAgain(view.session!.id):undefined}
          restore={route==='chat'&&!archived?()=>void action('restore',view.guard.head):undefined} restoreBlocked={generationLocked||!!view.candidate}
          openCharacter={route==='chat'&&!view.group&&cardOf()?()=>{setSheet(cardOf());setDialog('character')}:undefined}/>}
      {route==='chat'&&<ChatExport key={view.guard.branch} t={tr} branch={view.guard.branch} title={current?.title??''} empty={!messages.length&&!view.character}/>}
      </>}
    </aside>
    {prefs.welcome==='pending'&&!globalThis.tavernStart&&<Welcome t={tr} language={language} setLanguage={setLanguage}
      skip={()=>update('welcome','done')}
      choose={path=>{update('welcome','done');if(path==='import'){setStartMigration(true);navigate('characters')}
        else if(path==='backup'){showSettings('backup')}else void openExample()}}
      connect={provider=>{update('welcome','done');setStartProvider(provider);showConnections()}}/>}
    {connecting&&<Welcome t={tr} language={language} setLanguage={setLanguage} providersOnly skip={()=>setConnecting(false)} choose={()=>setConnecting(false)}
      connect={provider=>{setConnecting(false);setStartProvider(provider);showConnections()}}/>}
    {dialog==='search'&&<Suspense fallback={<p role="status">{tr('Loading search…','Carregando busca…')}</p>}>
      <LibrarySearch t={tr} language={language} branch={view?.guard.branch??'none'} session={view?.session?.id} close={dismissSearch} choose={chooseSearch}/>
    </Suspense>}
    {dialog==='new'&&<NewChat t={tr} language={language} preset={roleplayDefault?.name} close={close}
      library={()=>{close();navigate('characters')}} start={async branch=>{
        close()
        if(navigate('chat'))await change(branch)
        requestAnimationFrame(()=>input.current?.focus())
      }}/>}
    {dialog==='map'&&route==='chat'&&view?.session&&<StoryMap branch={view.guard.branch} title={current?.title??''} t={tr} language={language} blocked={locked||viewStatus==='loading'||presetWork!=='idle'||memorySaving}
      close={close} name={path=>branchName({branch:path.branch,session:view.session!.id,branchName:path.name})??t.main} open={(branch,message)=>void openPath(branch,message)}
      rename={branch=>{const item=chats.find(item=>item.branch===branch);if(item){setRenaming(item);setMapReturn(true);setDialog('rename')}}}/>}
    {dialog==='rename'&&renaming&&<RenameChat item={renaming} branch={branchName(renaming)} t={tr} close={closeRename}
      save={async title=>{await labelChat(renaming,{title});closeRename()}}/>}
    {dialog==='guide'&&route==='chat'&&view&&tail?.role==='assistant'&&<GuideReply initial={asked.current?.turn===guideTurn?asked.current.text:''} t={tr} close={close} run={guidance=>{
      asked.current={turn:guideTurn,text:guidance}
      close()
      void send('regenerate','',undefined,undefined,undefined,undefined,undefined,guidance)
    }}/>}
    {dialog==='quickReplies'&&<QuickReplies replies={prefs.quickReplies??[]} t={tr} close={close} save={replies=>{update('quickReplies',replies);close()}}/>}
    {dialog==='persona'&&route==='chat'&&view?.session&&<PersonaPicker character={view.group?undefined:character} session={view.session.id} configuration={view.session.configuration.id} current={view.persona}
      t={tr} language={language} blocked={personaBlocked&&!memorySaving} saving={markMemorySaving} close={close} manage={()=>{close();navigate('personas')}}
      reload={()=>{inspectedDraft.current=undefined;setInspection(undefined);setLastPlan(false);setQuick(false);return refresh(view.guard.branch)}}/>}
    {dialog==='character'&&sheet&&route==='chat'&&view?.session&&<CharacterSheet character={sheet} scenario={view.scenario} changeScenario={()=>setDialog('scenario')} user={userName} session={view.session.id}
      configuration={view.session.configuration.id} members={view.group?.members??[{revision:sheet.revision}]} t={tr} blocked={personaBlocked&&!memorySaving}
      saving={markMemorySaving} close={close} edit={editor=>{close();if(navigate('characters'))setSearchTarget({route:'characters',editor})}}
      reload={()=>{inspectedDraft.current=undefined;setInspection(undefined);setLastPlan(false);setQuick(false);return refresh(view.guard.branch)}}/>}
    {dialog==='scenario'&&route==='chat'&&view?.session&&<ChatScenario character={view.group?undefined:cardOf()} scenario={view.scenario} session={view.session.id}
      configuration={view.session.configuration.id} t={tr} blocked={personaBlocked&&!memorySaving} saving={markMemorySaving} close={close}
      reload={()=>{inspectedDraft.current=undefined;setInspection(undefined);setLastPlan(false);setQuick(false);return refresh(view.guard.branch)}}/>}
    {dialog==='look'&&route==='chat'&&view&&<ChatLookDialog prefs={prefs} update={update} t={tr} close={close}
      {...(view.session?{chat:{background:view.background,blocked:locked,save:async background=>{
        await api('chats/label',{branch:view.guard.branch,background})
        await refresh(view.guard.branch)
      }}}:{})}/>}
    {dialog==='edit'&&<Modal title={t.edit} close={close}><TextArea t={tr} autoFocus label={t.edit} value={edit.text} maxLength={messageTextLimit} onChange={e=>setEdit({...edit,text:e.target.value})}/>
      {edit.target===tail?.id?<div className="end"><button onClick={close}>{t.cancel}</button>
        <button className={canResend?undefined:'primary'} disabled={!edit.text.trim()||generationLocked} onClick={()=>void action('edit',edit.target,edit.text)}>{t.save}</button>
        {canResend&&<button className="primary" disabled={!edit.text.trim()||generationLocked} onClick={()=>void action('edit',edit.target,edit.text,true)}>
          {tr('Save and send','Salvar e enviar')}</button>}</div>:<>
        <p className="editNote">{tr('Saving changes only this message. To go on from here another way, use a new branch.',
          'Salvar muda só esta mensagem. Para seguir daqui de outro jeito, use uma ramificação nova.')}
          {editing?.summarized&&' '+tr('The memory already tells this part as it was. If the change matters, correct it in the memory too.',
            'A memória já conta esta parte como era. Se a mudança for importante, corrija também na memória.')}</p>
        {editing?.edited&&edit.text!==editing.edited.original&&<button type="button" className="outline" onClick={()=>setEdit({...edit,text:editing.edited!.original})}>
          <Icon name="undo"/>{tr('Back to the original text','Voltar ao texto original')}</button>}
        <div className="end"><button onClick={close}>{t.cancel}</button>
          <button disabled={!edit.text.trim()||generationLocked} onClick={()=>void action('edit',edit.target,edit.text,canResend)}>
            {canResend?tr('Send in a new branch','Enviar em ramificação nova'):tr('Save in a new branch','Salvar em ramificação nova')}</button>
          <button className="primary" disabled={!edit.text.trim()||generationLocked} onClick={()=>void action('correct',edit.target,edit.text)}>{t.save}</button></div></>}
    </Modal>}
    {dialog==='raw'&&<Modal title={tr('Raw Response','Resposta bruta')} close={close}>
      <pre className="rawReply" dir="auto">{raw}</pre>
      <button className="outline" type="button" onClick={close}>{t.close}</button>
    </Modal>}
    {dialog==='prompt'&&inspection&&view&&<Modal title={t.inspect} close={close} workspace>
      <Suspense fallback={<p role="status">{tr('Loading Prompt Inspector…','Carregando o inspetor de prompt…')}</p>}>
        <InspectorPro contextExposure={prefs.contextExposure===true} worldShadow={prefs.worldShadow===true} memoryCatalog={prefs.memoryCatalog===true} memoryShadow={prefs.memoryShadow===true} inspection={inspection} review={review} view={view} text={text} t={tr} last={lastPlan}
          close={close} compile={mode=>void inspectOperation(mode)} activate={mode=>void inspectOperation(mode,true)}
          authorize={()=>{if(review)void send('normal',reviewTurn.current?'':text,review,undefined,undefined,undefined,reviewTurn.current)}} busy={reviewing} locked={locked} problem={inspectorProblem} initialAttempt={initialAttempt}/>
      </Suspense>
    </Modal>}
    {presetPanel&&route==='chat'&&view?.session&&<Suspense fallback={null}>
      <ChatPreset key={presetPanel+view.session.id} view={view} t={tr} sheet={presetPanel==='sheet'} advanced={advanced}
        blocked={locked||!!review||!!view.candidate||connectionSync!=='ready'||presetWork==='unverified'||viewStatus!=='ready'}
        begin={beginPresetWork} end={unverified=>setPresetGate(unverified?'unverified':'idle')} acceptView={acceptConfigurationView}
        isDefault={binding=>!!roleplayDefault&&sameBinding(roleplayDefault.binding,binding)}
        useForNewChats={()=>void saveRoleplayDefault(view.guard.branch)} parameters={openParameters}
        more={()=>{setPresetPanel(undefined);openPresets()}}
        studio={selection=>{if(navigate('engine')){setPresetPanel(undefined);setStudioPreset(selection)}}} close={closePresetPanel}/>
    </Suspense>}
    {dialog==='presets'&&route==='chat'&&view&&<Modal title={tr('Quick presets and modules','Presets e módulos rápidos')}
      busy={presetWork==='writing'} close={closePresets} className="quickPresetsDialog">
      <Suspense fallback={<p role="status">{tr('Loading presets…','Carregando presets…')}</p>}>
        <QuickPresets view={view} t={tr} busy={presetWork==='writing'} unverified={presetWork==='unverified'}
          close={closePresets} dirtyChanged={presetDirtyChanged} begin={beginPresetWork} end={unverified=>setPresetGate(unverified?'unverified':'idle')}
          acceptView={acceptConfigurationView} studio={selection=>{if(navigate('engine'))setStudioPreset(selection)}}
          inspect={()=>{
            if(canLeaveLibrary()){presetsDirty.current=false;close();void inspect(true)}
          }}/>
      </Suspense>
    </Modal>}
    {dialog==='generation'&&route==='chat'&&view&&<Modal title={generationTitle} busy={selectingProfile} close={close}>
      <Suspense fallback={<p role="status">{tr('Loading parameters…','Carregando parâmetros…')}</p>}>
      <QuickGeneration base={parameterEdit?.base} view={view} t={tr} busy={selectingProfile}
        locked={connectionSync!=='ready'||!!parameterEdit?.stale}
        notice={syncProblem?{text:syncProblem,kind:'error'}:parameterEdit?.notice}
        refresh={syncProblem?refreshConnectionControl:undefined} close={close} manage={section=>{
          showSettings(section)
        }} save={settings=>{void applyParameters(settings)}}/>
      </Suspense>
    </Modal>}
    {dialog==='picker'&&<Modal title={t.quickPicker} busy={selectingProfile} close={close}>
      <QuickConnectionPicker
        catalog={catalog}
        connectionLabel={connectionLabel}
        connectionNote={connectionSync!=='ready'?'':unconnected?tr('Connect an AI to get replies.','Conecte uma IA para receber respostas.'):!remote?t.offline:connectionError?connectionError:live?'':inactiveReason}
        connected={!!live&&!connectionError}
        selecting={selectingProfile}
        error={selectionNotice}
        refresh={syncProblem?refreshConnectionControl:undefined}
        verified={connectionSync==='ready'}
        selectionKnown={connectionSync!=='unverified'}
        t={tr}
        demoLabel={offlineName}
        chatTokens={budgetSummary?.input}
        boundModel={!!view?.model?.profile}
        onSelect={id=>{void selectConnection(id,true)}}
        onModel={model=>{void changeModel(model)}}
        onManage={()=>{setDialog(null);setPickerError('');showConnections()}}
        onClose={close}
      />
    </Modal>}
  </div>
}
createRoot(document.getElementById('root')!).render(<><App/><StorageNotice/></>)
