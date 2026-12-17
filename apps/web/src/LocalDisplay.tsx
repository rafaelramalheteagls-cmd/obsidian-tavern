import {useCallback,useLayoutEffect,useRef,useState,type ReactNode} from 'react'
import type {ExperimentalDecision,ExperimentalResult,View} from '@tavern/contracts'
import {api} from './api.ts'

type Panel={id:string;decision?:ExperimentalDecision;busy?:boolean;failed?:boolean;text?:string;show?:boolean}
const endpoint='engine/regex/display'

// One manually selected message, one transient result. No work on render or scroll.
export function useLocalDisplay(view:View|undefined,enabled:boolean,t:(en:string,pt:string)=>string){
  const [panel,set]=useState<Panel>()
  const active=useRef<AbortController|undefined>(undefined)
  const channel=useRef<BroadcastChannel|undefined>(undefined)
  const config=view?.session?.configuration
  const guard=view?.guard
  function clear(){
    active.current?.abort()
    set(undefined)
  }
  useLayoutEffect(()=>{
    clear()
    const bus=new BroadcastChannel('local-regex-display')
    channel.current=bus
    bus.onmessage=clear
    document.addEventListener('visibilitychange',clear)
    return ()=>{
      active.current?.abort()
      bus.close()
      document.removeEventListener('visibilitychange',clear)
    }
  },[enabled,guard?.branch,guard?.head,guard?.epoch,config?.id,view?.session?.campaign])

  async function act(id:string,action:'inspect'|'grant'|'revoke'|'display'|'show'){
    if(!guard||!config?.preset||document.hidden)return
    const previous=panel?.id===id?panel:undefined
    const decision=previous?.decision
    active.current?.abort()
    const controller=new AbortController()
    active.current=controller
    const signal=controller.signal
    const inspect={action:'inspect',branch:guard.branch,guard}
    const base={scope:decision?.scope,expected:decision?.version}
    set({id,busy:true,...(decision?{decision}:{})})
    try{
      if(action==='display'||action==='show'){
        const result=action==='show'?{status:'ok',text:previous?.text}:
          await api<ExperimentalResult>(endpoint,{...base,action,guard,message:id},signal)
        if(signal.aborted)return
        const fresh=await api<ExperimentalDecision>(endpoint,inspect,signal)
        if(signal.aborted)return
        if(!fresh.granted||fresh.version!==decision?.version||result.status!=='ok'||result.text===undefined)
          return set({id,failed:true,decision:fresh})
        set({id,decision:fresh,text:result.text,show:true})
      }else{
        const next=await api<ExperimentalDecision>(endpoint,action==='inspect'?inspect:{action,...base},signal)
        if(signal.aborted)return
        if(action!=='inspect')channel.current?.postMessage('changed')
        if(next.scope?.configuration!==config.id||next.scope.revision!==config.preset.revision||
          next.scope.campaign!==view?.session?.campaign||next.scope.preset!==config.preset.preset||next.scope.session!==view?.session?.id)
          return set({id,failed:true})
        set({id,decision:next})
      }
    }catch{if(!signal.aborted)set({id,failed:true})}
  }

  return useCallback((id:string,original:ReactNode)=>{
    if(!enabled||!config?.preset)return original
    const p=panel?.id===id?panel:undefined
    const on=p?.decision?.granted
    return <>
      {p?.show?<div className="regexLiteral" dir="auto">{p.text}</div>:original}
      <div className="alternatives localRegex">
        {!p?<button onClick={()=>void act(id,'inspect')}>{t('Regex display','Exibição Regex')}</button>:<>
          <span role="status">{p.failed?t('Unavailable · Original shown','Indisponível · Original exibido'):
            p.busy?t('Checking…','Verificando…'):on?(p.show?t('Regex on · Transformed','Regex ativa · Transformado'):
            t('Regex on · Original','Regex ativa · Original')):t('Experimental Regex · Off','Regex experimental · Desativada')}</span>
          {p.decision&&!on&&!p.busy&&<>
            <div>{t('Allow this pinned preset on this branch until revoked or the scope changes. Only selected messages run locally. No hard memory limit. Native allocations may strain your computer and child exit cannot guarantee cleanup of descendants.',
              'Permita este preset fixado neste ramo até revogar ou mudar o escopo. Só as mensagens selecionadas são processadas localmente. Não há limite rígido de memória. Alocações nativas podem sobrecarregar o computador e o encerramento do processo não garante o dos descendentes.')}</div>
            <button onClick={()=>void act(id,'grant')}>{t('Allow local display','Permitir exibição local')}</button>
          </>}
          {on&&<>
            {!p.busy&&(p.show?<button onClick={()=>set({...p,show:false})}>{t('Show original','Mostrar original')}</button>:
              <button onClick={()=>void act(id,p.text===undefined?'display':'show')}>{t('Show transformed','Mostrar transformado')}</button>)}
            <button onClick={()=>void act(id,'revoke')}>{t('Revoke consent','Revogar consentimento')}</button>
          </>}
          <button onClick={clear}>{t('Close display','Fechar exibição')}</button>
        </>}
      </div>
    </>
  },[panel,enabled,t,view])
}
