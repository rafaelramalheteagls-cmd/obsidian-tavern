import {useCallback,useLayoutEffect,useMemo,useRef,useState,type ReactNode,type RefObject} from 'react'
import type {View} from '@tavern/contracts'
import type {Authority} from '../display-window.ts'
import {channel,displayTab,lastingScope,type DisplayRow} from '../LocalDisplay.tsx'
import {chatWindow} from './chat-window.ts'
import type {Snapshot,View as Projection} from './controller.ts'
import {Panels} from './Panels.tsx'

type Message=View['history'][number]
type Consent={scope:string;html:boolean;css:boolean;combined:string|undefined;expires:number;generation:number}
type Context={view:View;approval:Consent;locale:Snapshot['locale'];theme:string;preferences:string;decision:Authority|undefined}
type WindowHandle={context:Context;manager:ReturnType<typeof chatWindow>}

// What the preset's own rules made of a tracker reply. It stays in place while the chat scrolls, writes or
// checks its permission again, so the text under the reader does not move and open sections stay open.
type Look={key:string;scope:string;lasting:boolean;replies:Map<string,{text:string;projection:Projection|null}>}
const heldReplies=64

function snapshotOf(context:Context,message:Message,depth:number,text:string|undefined):Snapshot{
  const {view,approval,locale,theme,preferences,decision}=context
  const {branch,head,epoch}=view.guard
  const session=view.session!
  const eligible=message.panelEligible===true
  return {session:session.id,branch,head,epoch,path:head,audience:session.campaign,
    revision:message.id,alternative:message.id,presetRevision:session.configuration.preset?.revision??'',
    policy:session.configuration.id,consentGeneration:approval.generation,
    expires:Math.min(approval.expires,decision?.expires??Infinity),locale,theme,preferences,
    pipeline:'chat-shadow-v1',depth,accepted:eligible,validated:eligible,selected:eligible,visible:true,
    history:eligible,imported:!eligible,html:approval.html,omp:!!message.omp,source:message.text,
    display:text===undefined?{kind:'original'}:{kind:'regex',text,authorized:!!decision?.granted,
      decisionVersion:decision?.version??'',combined:!!approval.combined&&approval.combined===decision?.version}}
}

function PresetLook({look,handle,message,depth,row,translated,children}:{look:Look;handle:WindowHandle|undefined;message:Message;depth:number;row:DisplayRow;translated:boolean;children:ReactNode}){
  const ref=useRef<HTMLDivElement>(null)
  const [drawnAt,redraw]=useState<{bottom:number}>()
  // A translation has a look of its own. The one of the original stays in place until it is ready.
  const {text}=row,id=translated?message.id+'/translated':message.id
  const held=look.replies.get(id)??(translated&&text!==undefined?look.replies.get(message.id):undefined)
  const done=text===undefined||held?.text===text
  useLayoutEffect(()=>{
    if(!handle||done)return
    return handle.manager.watch(ref.current!,snapshotOf(handle.context,message,depth,text),projection=>{
      if(!projection)return
      const {result}=projection
      // All or nothing: a part that could not be drawn leaves the native panels in place.
      const whole=typeof result!=='string'&&result.some(p=>p.kind==='panel')&&!result.some(p=>p.kind==='literal')
      look.replies.delete(id)
      look.replies.set(id,{text,projection:whole?projection:null})
      if(look.replies.size>heldReplies)look.replies.delete(look.replies.keys().next().value!)
      const host=ref.current!
      const {top,bottom}=host.getBoundingClientRect()
      redraw({bottom:top<(host.closest('.feed')?.getBoundingClientRect().top??0)?bottom:NaN})
    })
  },[look,handle,message,id,depth,text,done])
  // Cards take less room than the panels they replace. What the reader sees below them must not move.
  useLayoutEffect(()=>{
    const feed=ref.current!.closest('.feed')
    if(!feed||!drawnAt||Number.isNaN(drawnAt.bottom))return
    feed.scrollTop+=ref.current!.getBoundingClientRect().bottom-drawnAt.bottom
    // The chat records its position from this event, and restores the recorded one as soon as the height changes.
    feed.dispatchEvent(new Event('scroll'))
  },[drawnAt])
  // Its height counts the margins inside, or the place kept above would be off by the last one.
  return <div ref={ref} className="replyLook">{held?.projection&&!row.original?<Panels view={held.projection} backend="shadow" externalOriginal/>:children}
    {held?.projection&&row.footer}</div>
}

function Projected({handle,message,depth,text,children}:{handle:WindowHandle;message:Message;depth:number;text:string|undefined;children:ReactNode}){
  const ref=useRef<HTMLDivElement>(null)
  const snapshot=useMemo(()=>snapshotOf(handle.context,message,depth,text),[handle,message,depth,text])
  const [shown,set]=useState<{snapshot:Snapshot;projection:Projection}|null>(null)
  useLayoutEffect(()=>{
    const host=ref.current!
    return handle.manager.watch(host,snapshot,projection=>{
      if(!projection&&host.contains(document.activeElement))
        host.closest('.messageBody')?.querySelector<HTMLElement>('.messageMore')?.focus({preventScroll:true})
      set(projection&&typeof projection.result!=='string'&&projection.result.some(p=>p.kind==='panel')?
        {snapshot,projection}:null)
    })
  },[handle,snapshot])
  return <div ref={ref}>{shown?.snapshot===snapshot?
    <Panels view={shown.projection} backend="shadow" externalOriginal={text!==undefined}/>:children}</div>
}

export function useChatPanels(view:View|undefined,enabled:boolean,feed:RefObject<HTMLDivElement|null>,
  locale:Snapshot['locale'],theme:string,preferences:string,{decision,always,revoke}:{decision:Authority|undefined;always:()=>void;revoke:()=>void},
  t:(en:string,pt:string)=>string){
  const session=view?.session
  const scope=session&&JSON.stringify([session.campaign,session.id,view.guard.branch,session.configuration.id,session.configuration.preset?.revision])
  const [saved,save]=useState<Consent>()
  const [handle,install]=useState<WindowHandle>()
  const [stale,markStale]=useState<View['guard']>()
  // Allowed for every chat with this preset: panels, styles and Regex output together.
  const lasting=useMemo<Consent|undefined>(()=>scope&&decision?.lasting&&decision.version?
    {scope,html:true,css:true,combined:decision.version,expires:decision.expires,generation:0}:undefined,[scope,decision])
  const approval=lasting?(stale===view?.guard?undefined:lasting):saved?.scope===scope?saved:undefined
  // Undefined while the permission is being read again, as after each reply. The last answer holds until then.
  const allowed=scope&&decision&&stale!==view.guard?decision.granted&&approval?.html&&approval.combined&&approval.combined===decision.version?
    JSON.stringify([scope,approval.css,approval.generation,locale]):'':undefined
  const [drawn,draw]=useState<Look>()
  const look=drawn&&drawn.scope===scope&&view?.presetStatus?.available!==false&&
    (allowed===undefined?drawn.lasting||!!approval?.combined:allowed===drawn.key)?drawn:undefined
  useLayoutEffect(()=>{
    if(allowed&&!look)draw({key:allowed,scope:scope!,lasting:!!lasting,replies:new Map()})
    else if(drawn&&!look)draw(undefined)
  },[allowed,look,drawn,scope,lasting])
  useLayoutEffect(()=>{
    if(approval!==saved)save(undefined)
    if(!view)return
    const bus=new BroadcastChannel(channel)
    bus.onmessage=({data})=>{
      if(data==='revoking')draw(undefined)
      if(data?.branch===view.guard.branch&&data.tab!==displayTab){
        markStale(view.guard)
        save(undefined)
      }
    }
    const timer=approval?setTimeout(()=>save(undefined),Math.max(0,approval.expires-Date.now())):undefined
    return ()=>{clearTimeout(timer);bus.close()}
  },[approval,saved,view])
  const context=useMemo(()=>enabled&&view&&approval?.html&&view.presetStatus?.available!==false?
    {view,approval,locale,theme,preferences,decision}:undefined,[enabled,view,approval,locale,theme,preferences,decision])
  useLayoutEffect(()=>{
    const root=feed.current
    if(!context||!root||typeof IntersectionObserver==='undefined'||!Element.prototype.attachShadow){
      install(undefined)
      return
    }
    const manager=chatWindow(root,context.approval.css)
    install({context,manager})
    return ()=>manager.close()
  },[context,feed])

  const project=useCallback((message:Message,depth:number,fallback:ReactNode,text?:string)=>{
    if(!handle||handle.context!==context||!message.panelEligible||message.omp||message.role!=='assistant'||
      !(text??message.text).includes('<')||text!==undefined&&(!approval?.combined||approval.combined!==decision?.version))return fallback
    return <Projected handle={handle} message={message} depth={depth} text={text}>{fallback}</Projected>
  },[handle,context,approval,decision])
  const present=useCallback((message:Message,depth:number,original:ReactNode,row:DisplayRow,translated=false)=>
    look&&message.panelEligible&&message.role==='assistant'?
      <PresetLook look={look} handle={handle?.context===context?handle:undefined} message={message} depth={depth} row={row} translated={translated}>{original}</PresetLook>:original,
  [look,handle,context])
  function change(patch:Partial<Consent>){
    if(!scope)return
    save({scope,html:false,css:false,combined:undefined,expires:Date.now()+1800000,...approval,...patch,
      generation:(approval?.generation??0)+1})
  }
  const settings=scope&&<details className="chatPanels">
    <summary>{t('Story panels · Experimental','Painéis da história · Experimental')}</summary>
    {stale===view.guard&&<p role="status">{t('Reopen this chat to load changes from another tab.','Reabra a conversa para carregar alterações de outra aba.')}</p>}
    {lasting?<>
      <p>{t('Always allowed.','Sempre permitido.')} {lastingScope(t)}</p>
      <button type="button" className="outline" onClick={revoke}>{t('Stop allowing','Deixar de permitir')}</button>
    </>:decision?.version&&<>
      <p>{lastingScope(t)}</p>
      <button type="button" className="outline" onClick={always}>{t('Always allow for this preset','Permitir sempre para este preset')}</button>
    </>}
    {!lasting&&<><label><input type="checkbox" disabled={stale===view.guard} checked={!!approval} onChange={e=>e.target.checked?change({}):save(undefined)}/>
      {t('Enable panels','Ativar painéis')}</label>
    {approval&&<>
      <p>{t('Applies to past and new completed replies in this branch and setup for 30 minutes or until you switch chats or reload. Styles can hide text. Use Show original to verify.',
        'Vale para respostas concluídas anteriores e novas neste ramo e configuração por 30 minutos ou até trocar de conversa ou recarregar. Estilos podem ocultar texto. Use Ver original para conferir.')}</p>
      <label><input type="checkbox" checked={approval.html} onChange={e=>change({html:e.target.checked,css:false,combined:undefined})}/>
        {t('Allow passive HTML','Permitir HTML passivo')}</label>
      <label><input type="checkbox" disabled={!approval.html} checked={approval.css} onChange={e=>change({css:e.target.checked})}/>
        {t('Allow filtered CSS','Permitir CSS filtrado')}</label>
      {decision?.granted&&<label><input type="checkbox" disabled={!approval.html} checked={!!approval.combined&&approval.combined===decision.version}
        onChange={e=>change({combined:e.target.checked?decision.version??undefined:undefined})}/>
        {t('Also render this Regex output','Renderizar também a saída desta Regex')}</label>}
    </>}</>}
  </details>
  return {settings,project,present,active:!!context}
}
