import {useCallback,useLayoutEffect,useRef,useState,type ReactNode,type RefObject} from 'react'
import type {View} from '@tavern/contracts'
import {api,RequestError} from './api.ts'
import {displayWindow,endpoint,type Authority,type Results} from './display-window.ts'
import {NarrativeText} from './NarrativeText.tsx'

type Panel={decision?:Authority;failed?:boolean;busy?:boolean}
/** What the rules made of one message. The footer switches between it and the original. */
export type DisplayRow={text:string|undefined;original:boolean;footer:ReactNode;toggle?:()=>void}
export const channel='local-regex-display'
export const displayTab=crypto.randomUUID()

export const lastingScope=(t:(en:string,pt:string)=>string)=>
  t('Always allowing covers regex, HTML and CSS in every chat with this preset, even after you edit it or restart. Scripts and external files stay blocked. Styles can hide text: check with Show original.',
    'Permitir sempre vale para regex, HTML e CSS em todas as conversas com este preset, mesmo depois de editá-lo ou reabrir o aplicativo. Scripts e arquivos externos continuam bloqueados. Estilos podem ocultar texto: confira em Mostrar original.')

export function useLocalDisplay(view:View|undefined,enabled:boolean,feed:RefObject<HTMLDivElement|null>,
  t:(en:string,pt:string)=>string,drawn:string){
  const [panel,set]=useState<Panel>({})
  const [rows,publish]=useState<Results>(new Map())
  const [expanded,expand]=useState(false)
  const scheduler=useRef<ReturnType<typeof displayWindow>|undefined>(undefined)
  const refresh=useRef<()=>void>(()=>{})
  const config=view?.session?.configuration
  const guard=view?.guard
  const session=view?.session
  const rules=view?.presetStatus?.hasDisplayRules
  // A preset without rules can still ask for HTML, which the same permission covers.
  const markup=!rules&&!!view?.presetStatus?.available&&view.history.some(m=>m.panelEligible&&!m.omp&&m.text.includes('<'))
  const available=enabled&&(rules||markup)?config?.preset:undefined
  const decision=panel.decision
  const lastView=useRef(view)
  useLayoutEffect(()=>{
    const previous=lastView.current
    lastView.current=view
    if(!guard||previous?.guard.branch!==guard.branch)return
    if(previous.guard.head===guard.head&&previous.guard.epoch===guard.epoch&&
      previous.session?.configuration.id===config?.id)return
    const bus=new BroadcastChannel(channel)
    bus.postMessage({branch:guard.branch,tab:displayTab})
    bus.close()
  },[view,guard,config])

  useLayoutEffect(()=>{
    set({})
    expand(false)
    if(!available||!session||!guard||!feed.current)return
    const root=feed.current
    const branch=guard.branch
    const expected={session:session.id,campaign:session.campaign,configuration:config!.id,
      preset:available.preset,revision:available.revision}
    const bus=new BroadcastChannel(channel)
    let controller:AbortController|undefined
    let timer:number|undefined
    function clear(){
      controller?.abort()
      clearTimeout(timer)
      scheduler.current?.close()
      scheduler.current=undefined
      publish(new Map())
    }
    function fail(){
      clear()
      set(previous=>({...(previous.decision?{decision:previous.decision}:{}),failed:true}))
    }
    async function inspect(signal:AbortSignal,guarded=true){
      const d=await api<Authority>(endpoint,{action:'inspect',branch,...(guarded?{guard}:{})},signal)
      const scope=d.scope
      if(!scope||!d.version||!(d.expires>Date.now())||scope.profile!=='regex-display-auto-v3'||
        scope.branch!==branch||scope.configuration!==expected.configuration||scope.revision!==expected.revision||
        scope.campaign!==expected.campaign||scope.preset!==expected.preset||scope.session!==expected.session)
        throw Error('stale')
      return d
    }
    let revoking=false
    async function check(){
      if(revoking)return
      clear()
      set({})
      if(document.hidden)return
      controller=new AbortController()
      const signal=controller.signal
      try{
        const d=await inspect(signal)
        if(signal.aborted||document.hidden)return
        set({decision:d})
        timer=window.setTimeout(fail,Math.max(0,d.expires-Date.now()))
        if(d.granted)scheduler.current=displayWindow(root,guard!,d,inspect,publish,fail)
      }catch(error){
        // Another tab may have appended. Keep revocation accessible without
        // ever scheduling from an unguarded inspection.
        if(!signal.aborted&&error instanceof RequestError&&error.message==='stale'){
          const current=await inspect(signal,false).catch(()=>undefined)
          if(!signal.aborted&&current?.granted)set({decision:current,failed:true})
        }
        if(!signal.aborted)fail()
      }
    }
    refresh.current=check
    bus.onmessage=e=>{
      if(e.data?.branch&&e.data.branch!==branch)return
      if(e.data==='revoking'){
        revoking=true
        clear()
        set({busy:true})
        timer=window.setTimeout(()=>{revoking=false;fail()},10000)
      }else{
        if(e.data==='changed')revoking=false
        void check()
      }
    }
    document.addEventListener('visibilitychange',check)
    void check()
    return ()=>{
      refresh.current=()=>{}
      clear()
      bus.close()
      document.removeEventListener('visibilitychange',check)
    }
  },[available,guard?.branch,guard?.head,guard?.epoch,session?.id,session?.campaign,config?.id,feed])

  // Messages drawn later, as the reader goes through a long chat, are new to the scheduler.
  useLayoutEffect(()=>scheduler.current?.watch(),[drawn])

  async function change(action:'grant'|'revoke',allow:{lasting?:true;card?:true}={}){
    if(!decision||document.hidden)return
    const bus=new BroadcastChannel(channel)
    // Mutations may outlive the selected conversation. Never install their
    // replies. Every open tab reads its own current guard and pairing again.
    if(action==='revoke'){
      scheduler.current?.close()
      publish(new Map())
      bus.postMessage('revoking')
    }
    expand(false)
    set({busy:true})
    try{
      await api(endpoint,{action,scope:decision.scope,expected:decision.version,...(action==='grant'?{guard,...allow}:{})},AbortSignal.timeout(10000))
    }catch{/* Resolve ambiguous completion by reading back the decision. */}
    finally{bus.postMessage('changed');bus.close()}
  }

  // The usual look needs no line of its own: the message menu switches it off. The way back stays in sight.
  const footer=useCallback((id:string,original=false)=>original&&<div className="alternatives localRegex">
    <span>{t('Original','Original')}</span>
    <button onClick={()=>scheduler.current?.toggle(id)}>{t('Show transformed','Mostrar transformado')}</button>
  </div>,[t])
  const display=useCallback((id:string,original:ReactNode,project:(fallback:ReactNode,text?:string)=>ReactNode,
    translate?:(text:string)=>string|undefined)=>{
    const entry=rows.get(id)
    if(!available||!rules)return project(original)
    if(!decision||panel.failed||decision.expires<=Date.now())return original
    if(!decision.granted)return project(original)
    if(entry?.text===undefined)return original
    // Without a sure place for the translation, it shows without the look.
    const text=translate?translate(entry.text):entry.text
    if(text===undefined)return original
    return <>
      {entry.original?original:project(<NarrativeText className="regexResult" text={text}/>,text)}
      {footer(id,entry.original)}
    </>
  },[rows,available,rules,decision,panel.failed,footer])
  const row=useCallback((id:string):DisplayRow=>{
    const entry=available&&rules&&decision?.granted&&!panel.failed?rows.get(id):undefined
    return {text:entry?.text,original:!!entry?.original,footer:footer(id,entry?.original),
      ...(entry?.text===undefined?{}:{toggle:()=>scheduler.current?.toggle(id)})}
  },[rows,available,rules,decision,panel.failed,footer])
  const card=decision?.sources?.includes('card'),others=decision?.sources?.some(source=>!decision.allowed?.includes(source))
  const always=()=>void change('grant',{lasting:true,...(card?{card}:{})}),revoke=()=>void change('revoke')
  const controls=available&&rules&&<div className="localRegex">
    {panel.failed&&<button type="button" onClick={()=>refresh.current()}>{t('Regex unavailable · Check again','Regex indisponível · Verificar novamente')}</button>}
    {panel.busy?<span role="status">{t('Updating Regex…','Atualizando Regex…')}</span>:
      !panel.failed&&decision&&!decision.granted&&<button type="button" aria-expanded={expanded} onClick={()=>expand(!expanded)}>{t('Automatic Regex · Off','Regex automática · Desativada')}</button>}
    {!panel.busy&&!panel.failed&&decision&&<>
        {decision.granted&&others&&card&&<button type="button" aria-expanded={expanded} onClick={()=>expand(!expanded)}>
          {decision.allowed?.includes('card')?t('The preset has rules too','O preset também tem regras'):t('This character has rules too','Este personagem também tem regras')}</button>}
        {expanded&&<div className="regexWarning">
          <p>{card?t('This character’s card has its own regex rules. They can change how messages look and what the model reads, and never change saved messages. There is no hard memory limit, so a badly written rule can slow the device down.',
            'O cartão deste personagem tem regras de regex próprias. Elas podem mudar a aparência das mensagens e o que o modelo lê, e nunca alteram as mensagens salvas. Não há limite rígido de memória, então uma regra mal escrita pode deixar o aparelho lento.'):
            t('This preset has regex rules that change how messages look. They run on this device and never change saved messages. There is no hard memory limit, so a badly written rule can slow the device down.',
            'Este preset tem regras de regex que mudam a aparência das mensagens. Elas rodam neste aparelho e nunca alteram as mensagens salvas. Não há limite rígido de memória, então uma regra mal escrita pode deixar o aparelho lento.')}</p>
          <p>{lastingScope(t)}</p>
          <div className="alternatives">
            <button type="button" onClick={always}>{card?t('Always allow for this preset and character','Permitir sempre para este preset e personagem'):
              t('Always allow for this preset','Permitir sempre para este preset')}</button>
            {!decision.granted&&decision.sources?.includes('preset')&&<button type="button" onClick={()=>void change('grant')}>{t('Only regex, in this chat','Só a regex, nesta conversa')}</button>}
          </div>
        </div>}
      </>}
  </div>
  const granted=available&&rules&&!panel.failed&&!panel.busy&&decision?.granted&&<section className="localRegex">
    <h3>{t('Message display','Visual das mensagens')}</h3>
    <button type="button" onClick={revoke}>{decision.lasting?t('Display always allowed · Revoke','Visual sempre permitido · Revogar'):
      t('Automatic Regex · Revoke consent','Regex automática · Revogar consentimento')}</button>
  </section>
  return {display,row,controls,granted,decision:panel.failed?undefined:decision,always,revoke}
}
