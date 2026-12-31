import {engineDraft,type EngineBinding,type EngineBindings,type EngineDraft,type EngineEditor,type EngineLibraryItem,
  type EngineRevision,type View} from '@tavern/contracts'
import {api,RequestError} from './api.ts'

export const presetLibrary=()=>api<EngineLibraryItem[]>('engine')
export const presetEditor=(base:EngineRevision)=>api<EngineEditor>('engine/editor?'+new URLSearchParams(base))

export function sameBinding(a:EngineBinding|null|undefined,b:EngineBinding|null|undefined){
  return a?.preset===b?.preset&&a?.revision===b?.revision&&a?.order===b?.order&&a?.strategy===b?.strategy&&
    JSON.stringify(a?.changes)===JSON.stringify(b?.changes)
}
/** The preset as one chat uses it: the saved revision with the switches and texts changed in the chat. */
export function chatEditor(editor:EngineEditor,binding:EngineBinding):EngineEditor{
  const {switches={},texts={}}=binding.changes??{}
  const own=<T>(values:Record<string,T>,id:string)=>Object.hasOwn(values,id)?values[id]:undefined
  const {unsupported,...rest}=editor
  // What is known about the macros is about the saved text.
  const macros=Object.entries(unsupported??{}).filter(([id])=>own(texts,id)===undefined)
  return {...rest,...(macros.length?{unsupported:Object.fromEntries(macros)}:{}),draft:{...editor.draft,
    modules:editor.draft.modules.map(module=>{const template=own(texts,module.id);return template===undefined?module:{...module,template}}),
    orders:editor.draft.orders.map(scope=>scope.id!==binding.order?scope:{...scope,
      entries:scope.entries.map(row=>({...row,enabled:own(switches,row.module)??row.enabled}))})}}
}

export async function readSessionBinding(branch:string,session:string|undefined){
  const [view,bindings]=await Promise.all([api<View>('chats/'+branch),api<EngineBindings>('engine/bindings')])
  const target=bindings.sessions.find(item=>item.id===session)
  if(view.guard.branch!==branch||view.session?.id!==session||
    session&&(!target||target.expected!==view.session?.configuration.id||
      target.archived!==view.session.archived||!sameBinding(target.binding,view.session.configuration.preset)))throw Error('stale')
  return {view,target}
}

export function refusedPresetWrite(error:unknown){
  return error instanceof RequestError&&['stale','archived-preset','invalid-preset-binding','session-busy',
    'campaign-archived','unauthorized','forbidden','unknown-preset','scope-change','module-removal',
    'invalid-dependency','invalid-dependency-order','dependency-cycle','invalid-schema-reference'].includes(error.message)
}

export async function findSavedDraft(before:EngineEditor,draft:EngineDraft,items:EngineLibraryItem[]){
  const head=items.find(item=>item.id===before.base.preset)
  if(!head)return {state:'unknown'} as const
  if(head.revision===before.base.revision)return {state:'unchanged'} as const
  const latest=await presetEditor({preset:head.id,revision:head.revision})
  const successors=latest.history.filter(item=>item.number===before.number+1)
  if(!latest.history.some(item=>item.id===before.base.revision&&item.number===before.number)||successors.length!==1)
    return {state:'unknown'} as const
  const next=successors[0]!
  const candidate=latest.base.revision===next.id?latest:await presetEditor({preset:head.id,revision:next.id})
  return JSON.stringify(engineDraft.parse(candidate.draft))===JSON.stringify(engineDraft.parse(draft))
    ?{state:'matched',editor:candidate} as const:{state:'changed'} as const
}
