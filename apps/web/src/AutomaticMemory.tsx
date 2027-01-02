import {lazy,Suspense,useCallback,useEffect,useId,useState} from 'react'
import type {AutomaticMemoryReceipt,AutomaticMemoryStatus} from '@tavern/contracts'
import {api} from './api.ts'
import {Icon} from './icons.tsx'
import {ThinkingAdvice} from './ThinkingHint.tsx'
import type {Translator} from './workspace.tsx'
import './manual-memory.css'

const MemoryScreen=lazy(()=>import('./MemoryScreen.tsx'))

export type MemoryState={status:AutomaticMemoryStatus|undefined;pending:boolean;error:string
  set:(enabled:boolean)=>Promise<void>;retry:()=>Promise<void>}
const poll=2000

/** The state of automatic memory in the open chat. `version` changes when the story, the settings or a reply do. */
export function useAutomaticMemory({branch,session,configuration,version,t,acknowledge,reload}:{
  branch:string|undefined;session:string|undefined;configuration:string|undefined;version:string;t:Translator
  acknowledge:(branch:string,receipt:AutomaticMemoryReceipt)=>void;reload:(branch:string)=>Promise<unknown>
}):MemoryState{
  const [found,setFound]=useState<{branch:string;status:AutomaticMemoryStatus}>()
  const [pending,setPending]=useState(false)
  const [error,setError]=useState('')
  const status=found?.branch===branch?found?.status:undefined
  const load=useCallback(async(signal:{gone:boolean})=>{
    if(!branch||!session)return
    try{
      const status=await api<AutomaticMemoryStatus>('sessions/automatic-memory/'+encodeURIComponent(branch))
      if(!signal.gone)setFound({branch,status})
    }catch{if(!signal.gone)setFound(undefined)}
  },[branch,session])
  useEffect(()=>{
    const signal={gone:false}
    setError('')
    void load(signal)
    return()=>{signal.gone=true}
  },[load,version])
  useEffect(()=>{
    if(status?.state!=='writing')return
    const signal={gone:false},timer=setTimeout(()=>void load(signal),poll)
    return()=>{signal.gone=true;clearTimeout(timer)}
  },[found,load])
  async function set(enabled:boolean){
    if(!branch||!session||!configuration||pending)return
    setPending(true);setError('')
    try{
      acknowledge(branch,await api<AutomaticMemoryReceipt>('sessions/automatic-memory',{session,branch,expectedConfiguration:configuration,enabled}))
    }catch(error){
      const code=error instanceof Error?error.message:''
      setError(code==='session-busy'?t('Wait for the reply before changing memory.','Aguarde a resposta antes de mudar a memória.'):
        t('Memory could not be changed. Try again.','Não foi possível mudar a memória. Tente de novo.'))
      if(code==='stale')await reload(branch).catch(()=>undefined)
    }finally{setPending(false)}
  }
  async function retry(){
    if(!branch||pending)return
    setPending(true)
    try{setFound({branch,status:await api<AutomaticMemoryStatus>('sessions/automatic-memory/retry',{branch})})}
    catch{/* The failure stays on screen. */}finally{setPending(false)}
  }
  return {status,pending,error,set,retry}
}

const count=(value:number,one:string,many:string)=>value===1?one:many.replace('#',String(value))

/** Above the message box: the one-time offer, and what the memory is doing. */
export function MemoryNotice({memory:{status,pending,error,set,retry},t,blocked,lower}:{memory:MemoryState;t:Translator;blocked:boolean
  /** Asks the connection for less reasoning, where the app can. */
  lower:(()=>void)|undefined}){
  if(!status)return null
  if(status.offer){
    const {messages,requests}=status.offer
    return <section className="notice memoryOffer" aria-label={t('Automatic memory','Memória automática')}>
      <div><strong>{t('This story is outgrowing what the AI can read at once.','Esta história está ficando maior do que a IA consegue ler de uma vez.')}</strong>
        <p>{t('Tavern can summarize the oldest messages so that the AI remembers them. Your messages stay in the chat.',
          'O Tavern pode resumir as mensagens mais antigas para a IA se lembrar delas. Suas mensagens continuam na conversa.')}</p>
        <p>{t('Now: ','Agora: ')}{count(messages,t('1 message','1 mensagem'),t('# messages','# mensagens'))}{t(' in ',' em ')}
          {count(requests,t('1 extra request','1 pedido extra'),t('about # extra requests','cerca de # pedidos extras'))}
          {t(' to your AI, and more as the story grows. Your provider may charge for them.',' à sua IA, e outros conforme a história crescer. Seu provedor pode cobrar por eles.')}</p>
        {error&&<p role="alert">{error}</p>}</div>
      <div className="memoryActions">
        <button type="button" className="primary" disabled={blocked||pending} onClick={()=>void set(true)}>{t('Turn memory on','Ligar memória')}</button>
        <button type="button" className="outline" disabled={blocked||pending} onClick={()=>void set(false)}>{t('Not in this chat','Não nesta conversa')}</button>
      </div>
    </section>
  }
  if(status.state==='writing')return <p className="memoryWriting" role="status">{t('Summarizing older messages. You can keep writing.','Resumindo mensagens antigas. Você pode continuar escrevendo.')}</p>
  if(status.state==='failed'&&status.onlyReasoned)return <div className="notice spaceNotice" role="status"><div>
    <strong>{t('The older messages could not be summarized: the model only reasoned and wrote nothing','Não foi possível resumir as mensagens antigas: o modelo só raciocinou e não escreveu nada')}</strong>
    <p>{t('The chat still works.','A conversa continua funcionando.')}</p>
    <ThinkingAdvice t={t} lower={lower} disabled={blocked||pending}/>
    <div className="libraryActions"><button type="button" className="outline" disabled={pending} onClick={()=>void retry()}>{t('Try again','Tentar de novo')}</button></div>
  </div></div>
  if(status.state==='failed')return <div className="notice memoryFailed" role="status">
    <span>{t('The older messages could not be summarized. The chat still works, and Tavern tries again after the next reply.',
      'Não foi possível resumir as mensagens antigas. A conversa continua funcionando, e o Tavern tenta de novo depois da próxima resposta.')}</span>
    <button type="button" className="outline" disabled={pending} onClick={()=>void retry()}>{t('Try again','Tentar de novo')}</button></div>
  return null
}

/** The next usual context size above this one. */
export const largerContext=(limit:number,least=0)=>[64000,128000,200000,1000000].find(size=>size>limit&&size>=least)
const seenLimit='tightContextSeen'
const readSeen=()=>{try{return localStorage.getItem(seenLimit)}catch{return null}}
/** Above the message box: the AI reads almost none of the chat word for word, and a larger limit would change that. Closing it is for good at this limit. */
export function TightNotice({memory:{status},t,language,limit,raise,disabled}:{memory:MemoryState;t:Translator;language:string;limit:number|undefined
  raise:(limit:number)=>void;disabled:boolean}){
  const [seen,setSeen]=useState(readSeen)
  const tight=status?.tight,larger=tight&&largerContext(tight.contextLimit)
  if(!tight||!larger||tight.contextLimit!==limit||seen===String(limit)||status.offer||status.state==='failed')return null
  const number=(value:number)=>value.toLocaleString(language)
  function close(){
    try{localStorage.setItem(seenLimit,String(limit))}catch{/* It comes back next time. */}
    setSeen(String(limit))
  }
  return <div role="status" className="notice spaceNotice"><div>
    <strong>{t('The AI can read very little of this chat word for word','A IA consegue ler muito pouco desta conversa palavra por palavra')}</strong>
    <p>{t('This connection allows ','Esta conexão permite ')+number(tight.contextLimit)+t(' tokens. The instructions, the characters and the reply take about ',' tokens. As instruções, os personagens e a resposta ocupam cerca de ')+
      number(tight.contextLimit-tight.room)+t(', so there is hardly room for the last messages.',', então quase não sobra espaço para as últimas mensagens.')}</p>
    <p>{t('Most current models take more. If yours does not, the provider refuses the message. Longer prompts can cost more.',
      'A maioria dos modelos atuais aceita mais. Se o seu não aceitar, o provedor recusa a mensagem. Prompts maiores podem custar mais.')}</p>
    <div className="libraryActions"><button type="button" className="primary" disabled={disabled} onClick={()=>raise(larger)}>{t('Raise the limit to ','Aumentar o limite para ')+number(larger)}</button></div></div>
    <button type="button" aria-label={t('Dismiss','Dispensar')} onClick={close}><Icon name="close"/></button></div>
}

/** Session details: turns memory on or off for this chat and opens what it says. */
export function MemoryPanel({memory:{status,pending,error,set},branch,advanced,t,blocked,openMessage}:{
  memory:MemoryState;branch:string;advanced:boolean;t:Translator;blocked:boolean;openMessage:(id:string)=>void
}){
  const field=useId()
  const [open,setOpen]=useState(false)
  if(!status)return null
  return <section className="manualMemory automaticMemory" aria-labelledby={field}>
    <h3 id={field}>{t('Automatic memory','Memória automática')}</h3>
    <p>{t('When the story gets too long for the AI, Tavern summarizes the oldest messages in the background. It makes extra requests to your AI, which your provider may charge for.',
      'Quando a história fica longa demais para a IA, o Tavern resume as mensagens mais antigas em segundo plano. Isso faz pedidos extras à sua IA, que seu provedor pode cobrar.')}</p>
    <label className="memoryToggle"><input type="checkbox" checked={status.enabled===true} disabled={blocked||pending}
      onChange={event=>void set(event.target.checked)}/>{t('Summarize old messages','Resumir mensagens antigas')}</label>
    <p role="status">{error||(!status.enabled?'':
      status.state==='writing'?t('Summarizing…','Resumindo…'):
      !status.available?t('Waiting for a connected AI without a request limit.','Aguardando uma IA conectada e sem limite de pedidos.'):
      status.covered?count(status.covered,t('1 message summarized','1 mensagem resumida'),t('# messages summarized','# mensagens resumidas')):
      t('On. Nothing to summarize yet.','Ligada. Nada para resumir ainda.'))}</p>
    {status.enabled!==null&&<div className="memoryActions"><button type="button" className="outline" onClick={()=>setOpen(true)}>{t('See memory','Ver memória')}</button></div>}
    {open&&<Suspense fallback={null}><MemoryScreen branch={branch} enabled={status.enabled===true} covered={status.covered} writing={status.state==='writing'} advanced={advanced}
      blocked={blocked||pending} t={t} close={()=>setOpen(false)} openMessage={id=>{setOpen(false);openMessage(id)}}/></Suspense>}
  </section>
}
