import {TextArea} from './TextArea.tsx'
import {useEffect,useId,useLayoutEffect,useState} from 'react'
import type {ManualMemoryReceipt,ManualMemorySave,View} from '@tavern/contracts'
import {api} from './api.ts'
import type {Translator} from './workspace.tsx'
import './manual-memory.css'

const limit=8000
type Draft=Pick<ManualMemorySave,'guard'|'expectedConfiguration'|'text'|'enabled'>&{reanchor?:true|undefined}

// Textareas normalize line breaks. Keep the bytes of unedited text when applying browser edits.
function editorText(text:string){return text.replace(/\r\n?/g,'\n')}
function offset(text:string,position:number){
  let index=0
  for(let visible=0;visible<position;visible++,index++){
    if(text[index]==='\r'&&text[index+1]==='\n')index++
  }
  return index
}
function applyEdit(previous:string,next:string){
  const normalized=editorText(previous)
  let start=0,end=0
  while(start<normalized.length&&start<next.length&&normalized[start]===next[start])start++
  while(end<normalized.length-start&&end<next.length-start&&normalized.at(-1-end)===next.at(-1-end))end++
  return previous.slice(0,offset(previous,start))+next.slice(start,next.length-end)+
    previous.slice(offset(previous,normalized.length-end))
}

export default function ManualMemory({view,branch,t,hidden,blocked,dirty,saving,acknowledge,reload}:{
  view:View&{session:NonNullable<View['session']>};branch:string;t:Translator;hidden:boolean;blocked:boolean
  dirty:(value:boolean)=>void;saving:(value:boolean)=>void
  acknowledge:(receipt:ManualMemoryReceipt)=>void;reload:()=>Promise<unknown>
}){
  const field=useId()
  const [draft,setDraft]=useState<Draft>()
  const [pending,setPending]=useState(false)
  const [status,setStatus]=useState<'saved'|'stale'|'busy'|'error'>()
  const [composing,setComposing]=useState(false)
  const [estimate,setEstimate]=useState<{text:string;configuration:string;tokens:number}>()
  const {manualMemory:memory,session,guard}=view
  const savedText=memory?.text??''
  const savedEnabled=memory?.enabled??false
  const text=draft?.text??savedText
  const enabled=draft?.enabled??savedEnabled
  const changed=!!draft&&(text!==savedText||enabled!==savedEnabled||!!draft.reanchor)
  const stale=!!draft&&(draft.expectedConfiguration!==session.configuration.id||
    draft.guard.head!==guard.head||draft.guard.epoch!==guard.epoch)
  const invalid=text.length>limit||/\p{Surrogate}/u.test(text)||(enabled&&!text.trim())
  const requiresAnchor=!!memory?.anchorExcluded&&!!text&&text!==savedText&&!draft?.reanchor
  const disabled=blocked||pending
  const configuration=session.configuration.id
  const anchorPosition=memory?view.history.findIndex(item=>item.id===memory.anchor)+1:0
  useLayoutEffect(()=>{dirty(changed);return()=>dirty(false)},[changed,dirty])
  useEffect(()=>{
    if(hidden||composing||!text||text.length>limit||/\p{Surrogate}/u.test(text))return
    const controller=new AbortController()
    const timer=setTimeout(()=>{
      void api<{tokens:number}>('sessions/manual-memory/estimate',{guard,expectedConfiguration:configuration,text},controller.signal)
        .then(({tokens})=>setEstimate({text,configuration,tokens})).catch(()=>undefined)
    },300)
    return()=>{clearTimeout(timer);controller.abort()}
  },[guard,configuration,text,composing,hidden])
  const tokens=estimate?.text===text&&estimate.configuration===configuration?estimate.tokens:
    Math.ceil(new TextEncoder().encode(text).length/3)

  function update(values:Partial<Draft>){
    setStatus(undefined)
    setDraft(current=>({...current??{guard,expectedConfiguration:session.configuration.id,text:savedText,enabled:savedEnabled},...values}))
  }
  async function save(clear=false){
    if(disabled||composing)return
    if(clear&&!window.confirm(t('Clear the saved memory for this branch?','Limpar a memória salva desta ramificação?')))return
    if(!clear&&(!draft||!changed||stale||invalid||requiresAnchor))return
    setPending(true);saving(true);setStatus(undefined)
    try{
      const receipt=await api<ManualMemoryReceipt>('sessions/manual-memory',{session:session.id,
        ...(clear?{guard,expectedConfiguration:session.configuration.id,text:'',enabled:false}:draft!)})
      acknowledge(receipt)
      setDraft(undefined);setStatus('saved')
    }catch(error){
      const code=error instanceof Error?error.message:''
      setStatus(code==='stale'?'stale':code==='session-busy'?'busy':'error')
      if(code==='stale')await reload().catch(()=>undefined)
    }finally{
      setPending(false);saving(false)
    }
  }

  const title=t('Manual memory','Memória manual')
  return <section className="manualMemory" aria-labelledby={field+'-title'} hidden={hidden}>
    <h3 id={field+'-title'}>{title}</h3>
    <p>{t('Branch','Ramificação')} · <bdi>{branch}</bdi></p>
    <p>{t('Enabled memory is sent to the provider in eligible roleplay requests.','A memória ativada é enviada ao provedor nas solicitações de interpretação elegíveis.')}</p>
    <label htmlFor={field}>{t('Story facts and previous events','Fatos da história e eventos anteriores')}</label>
    <TextArea t={t} label={title} id={field} rows={4} value={editorText(text)} readOnly={disabled} spellCheck={false}
      aria-describedby={field+'-count'} aria-invalid={invalid||undefined}
      onCompositionStart={()=>setComposing(true)} onCompositionEnd={()=>setComposing(false)}
      onChange={event=>update({text:applyEdit(text,event.target.value)})}
      onPaste={event=>{
        const pasted=event.clipboardData.getData('text/plain')
        if(disabled||!pasted.includes('\r'))return
        event.preventDefault()
        const node=event.currentTarget,start=node.selectionStart
        update({text:text.slice(0,offset(text,start))+pasted+text.slice(offset(text,node.selectionEnd))})
        requestAnimationFrame(()=>node.setSelectionRange(start+editorText(pasted).length,start+editorText(pasted).length))
      }}/>
    <p id={field+'-count'}>{text.length} / {limit} {t('characters','caracteres')}
      {' · '}{tokens} {t('estimated tokens','tokens estimados')}</p>
    <label className="memoryToggle"><input type="checkbox" checked={enabled} disabled={disabled}
      onChange={event=>update({enabled:event.target.checked})}/>{t('Include in roleplay requests','Incluir nas solicitações de interpretação')}</label>
    {memory?.text&&<p>{t('Saved anchor','Âncora salva')} · <bdi>{anchorPosition?
      t('Message','Mensagem')+' '+anchorPosition:memory.anchor==='r-'+session.id?
        t('Conversation start','Início da conversa'):memory.anchor}</bdi></p>}
    {memory?.anchorExcluded&&<p className="memoryNotice">{t('Excluded because the saved anchor is outside this history.',
      'Excluída porque a âncora salva está fora deste histórico.')}</p>}
    {memory?.enabled&&!memory.anchorExcluded&&memory.replacementExcluded&&<p className="memoryNotice">{t('Continue and Regenerate exclude this memory while they replace its anchor.',
      'Continuar e Regenerar excluem esta memória enquanto substituem a âncora.')}</p>}
    {memory?.anchorExcluded&&!!text&&<label className="memoryToggle"><input type="checkbox" checked={!!draft?.reanchor}
      disabled={disabled} onChange={event=>update({reanchor:event.target.checked?true:undefined})}/>
      {t('I reviewed this memory. Anchor it to the current history on save.','Revisei esta memória. Vincular ao histórico atual ao salvar.')}</label>}
    <div className="memoryActions">
      <button type="button" className="primary" disabled={disabled||!changed||invalid||stale||composing||requiresAnchor}
        onClick={()=>void save()}>{t('Save memory','Salvar memória')}</button>
      {draft&&<button type="button" className="outline" disabled={pending}
        onClick={()=>{setDraft(undefined);setStatus(undefined)}}>{t('Revert edits','Reverter edições')}</button>}
      {memory?.text&&<button type="button" className="outline" disabled={disabled||!!draft}
        onClick={()=>void save(true)}>{t('Clear memory','Limpar memória')}</button>}
    </div>
    <p role="status">{pending?t('Saving memory…','Salvando memória…'):
      stale||status==='stale'?t('The conversation or configuration changed. Revert the draft and review the latest memory before saving again.',
        'A conversa ou configuração mudou. Reverta o rascunho e revise a memória atual antes de salvar novamente.'):
      invalid?t('Use valid text within the limit. Enabled memory needs text.','Use texto válido dentro do limite. A memória ativada precisa de texto.'):
      status==='busy'?t('Resolve the pending reply before saving.','Resolva a resposta pendente antes de salvar.'):
      status==='error'?t('Memory could not be saved. Your edits are still here.','Não foi possível salvar a memória. Suas edições foram mantidas.'):
      changed?t('Unsaved edits','Edições não salvas'):
      status==='saved'?t('Memory saved','Memória salva'):
      memory?.text?(memory.enabled?t('Saved · Enabled','Salva · Ativada'):t('Saved · Disabled','Salva · Desativada')):
      t('No memory saved for this branch.','Nenhuma memória salva nesta ramificação.')}</p>
  </section>
}
