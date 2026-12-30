import {lazy,Suspense,useId,useRef,useState} from 'react'
import type {WorldStateReceipt} from '@tavern/contracts'
import {api} from './api.ts'
import type {Translator} from './workspace.tsx'
import './manual-memory.css'

const StoryList=lazy(()=>import('./StoryList.tsx'))

/** Session details: lets the app remind the AI of how things stand in this chat. After that the player has nothing to do. */
export function StoryStatePanel({session,branch,configuration,enabled,version,t,blocked,acknowledge,reload,openMessage}:{
  session:string;branch:string;configuration:string;enabled:boolean;t:Translator;blocked:boolean
  acknowledge:(receipt:WorldStateReceipt)=>void;reload:()=>Promise<unknown>
  /** Changes when the chat does. */
  version:string;openMessage:(id:string)=>void
}){
  const field=useId()
  const [open,setOpen]=useState(false),opener=useRef<HTMLButtonElement>(null)
  const [pending,setPending]=useState(false),[error,setError]=useState('')
  async function set(next:boolean){
    if(pending)return
    setPending(true);setError('')
    try{acknowledge(await api<WorldStateReceipt>('sessions/world-state',{session,branch,expectedConfiguration:configuration,enabled:next}))}
    catch(error){
      const code=error instanceof Error?error.message:''
      setError(code==='session-busy'?t('Wait for the reply before changing this.','Aguarde a resposta antes de mudar isto.'):t('It could not be changed. Try again.','Não foi possível mudar. Tente de novo.'))
      if(code==='stale')await reload().catch(()=>undefined)
    }finally{setPending(false)}
  }
  return <section className="manualMemory storyState" aria-labelledby={field}>
    <h3 id={field}>{t('State of the story (experimental)','Estado da história (experimental)')}</h3>
    <p>{t('The app follows by itself what the trackers say, such as relationships, items and quests. When the messages that said it no longer fit, it reminds the AI in a few lines. What only a tracker says is marked as probable. The AI may still miss a correction, or take what is probable as certain. It makes no extra requests.',
      'O app acompanha sozinho o que os trackers dizem, como relacionamentos, itens e missões. Quando as mensagens que diziam isso não cabem mais, ele lembra a IA em poucas linhas. O que só um tracker diz vai marcado como provável. A IA ainda pode não seguir uma correção, ou tomar o provável como certo. Não faz pedidos extras.')}</p>
    <label className="memoryToggle"><input type="checkbox" checked={enabled} disabled={blocked||pending} onChange={event=>void set(event.target.checked)}/>
      {t('Remind the AI of the state of the story','Lembrar a IA do estado da história')}</label>
    {error&&<p role="alert">{error}</p>}
    <div className="memoryActions"><button ref={opener} type="button" className="outline" onClick={()=>setOpen(true)}>{t('See what the app remembers','Ver o que o app lembra')}</button></div>
    {open&&<Suspense fallback={null}><StoryList branch={branch} version={version} enabled={enabled} t={t} close={()=>{setOpen(false);requestAnimationFrame(()=>opener.current?.focus())}} openMessage={id=>{setOpen(false);openMessage(id)}}/></Suspense>}
  </section>
}
