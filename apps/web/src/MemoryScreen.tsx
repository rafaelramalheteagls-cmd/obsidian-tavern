import {TextArea} from './TextArea.tsx'
import {useCallback,useEffect,useId,useRef,useState} from 'react'
import {memorySummaryLimit,type MemorySummaryView,type MemoryUse} from '@tavern/contracts'
import {api} from './api.ts'
import MemoryFacts from './MemoryFacts.tsx'
import {Modal} from './Modal.tsx'
import type {Translator} from './workspace.tsx'

/** `first` keeps the edit with its messages when the summary gets a new version. */
type Draft={first:string;text:string;proposed:boolean}

/** Everything the memory of this chat says. Simple mode reads it; Advanced mode also corrects it. */
export default function MemoryScreen({branch,enabled,covered,writing,advanced,blocked,t,close,openMessage}:{
  branch:string;enabled:boolean;covered:number;writing:boolean;advanced:boolean;blocked:boolean;t:Translator
  close:()=>void;openMessage:(id:string)=>void
}){
  const field=useId()
  const [view,setView]=useState<'summaries'|'facts'>('summaries')
  const [factChanged,setFactChanged]=useState(false)
  const [rows,setRows]=useState<MemorySummaryView[]>()
  const [draft,setDraft]=useState<Draft>()
  const [work,setWork]=useState<{first:string;kind:'saving'|'redoing'}>()
  const [note,setNote]=useState<{first?:string;text:string;failed:boolean}>()
  const redo=useRef<AbortController>(undefined)
  const route='sessions/automatic-memory/'+encodeURIComponent(branch)+'/summaries'
  const load=useCallback(async()=>{
    try{setRows(await api<MemorySummaryView[]>(route))}
    catch{setNote({text:t('The summaries could not be loaded.','Não foi possível carregar os resumos.'),failed:true})}
  },[route])
  // Summaries written in the background join the list.
  useEffect(()=>{void load()},[load,covered])
  useEffect(()=>()=>redo.current?.abort(),[])

  const original=rows?.find(row=>row.first===draft?.first)
  const changed=!!draft&&(draft.proposed||draft.text!==original?.text)
  const discard=()=>!changed&&!factChanged||window.confirm(t('Discard this edit?','Descartar esta edição?'))
  const leave=(next:()=>void)=>{if(work?.kind!=='saving'&&discard())next()}

  function explain(row:MemorySummaryView,error:unknown){
    const code=error instanceof Error?error.message:''
    setNote({first:row.first,failed:true,text:
      code==='stale'?t('The memory changed. Check the summary and try again.','A memória mudou. Confira o resumo e tente de novo.'):
      code==='session-busy'?t('Wait for the reply, then try again.','Aguarde a resposta e tente de novo.'):
      code==='context-overflow'?t('These messages do not fit in the connected AI.','Estas mensagens não cabem na IA conectada.'):
      ['authorization-required','model-required','credential-unavailable','budget-exhausted'].includes(code)?
        t('Connect an AI and check its request limits first.','Primeiro conecte uma IA e confira os limites de pedidos.'):
      code==='unusable-summary'?t('The AI did not return a usable summary. Try again or write it yourself.','A IA não devolveu um resumo utilizável. Tente de novo ou escreva você.'):
      t('That did not work. The saved summary is unchanged.','Não deu certo. O resumo salvo não mudou.')})
    if(code==='stale')void load()
  }
  async function save(row:MemorySummaryView,text:string,use:MemoryUse){
    if(work)return
    setWork({first:row.first,kind:'saving'});setNote(undefined)
    try{
      setRows(await api<MemorySummaryView[]>('sessions/automatic-memory/summary',{branch,summary:row.id,text,use}))
      if(draft?.first===row.first)setDraft(undefined)
      setNote({first:row.first,text:t('Saved','Salvo'),failed:false})
    }catch(error){explain(row,error)}finally{setWork(undefined)}
  }
  async function rewrite(row:MemorySummaryView){
    if(work||!discard())return
    const controller=redo.current=new AbortController()
    setDraft(undefined);setWork({first:row.first,kind:'redoing'});setNote(undefined)
    try{
      const {text}=await api<{text:string}>('sessions/automatic-memory/redo',{branch,summary:row.id},controller.signal)
      if(!controller.signal.aborted)setDraft({first:row.first,text,proposed:true})
    }catch(error){if(!controller.signal.aborted)explain(row,error)}finally{setWork(undefined)}
  }

  const locked=blocked||!enabled||!!work
  const uses:[MemoryUse,string][]=[['auto',t('While it fits','Enquanto couber')],['always',t('Always first (pinned)','Sempre primeiro (fixado)')],['never',t('Never (off)','Nunca (desligado)')]]
  return <Modal title={t('Memory of this chat','Memória desta conversa')} close={()=>leave(close)} busy={work?.kind==='saving'} className="memoryScreen">
    <button type="button" className="icon close" aria-label={t('Close','Fechar')} disabled={work?.kind==='saving'} onClick={()=>leave(close)}>×</button>
    <div className="memoryViews" role="group" aria-label={t('What to show','O que mostrar')}>
      {([['summaries',t('Summaries','Resumos')],['facts',t('Facts','Fatos')]] as const).map(([value,label])=>
        <button type="button" key={value} className="outline" aria-pressed={view===value} disabled={!!work} onClick={()=>{if(view!==value)leave(()=>{setDraft(undefined);setNote(undefined);setView(value)})}}>{label}</button>)}
    </div>
    {view==='facts'?<MemoryFacts branch={branch} enabled={enabled} blocked={blocked} version={covered+' '+writing} t={t} setChanged={setFactChanged}
      openMessage={id=>leave(()=>openMessage(id))}/>:<>
    <p>{enabled?t('The AI reads these summaries in place of the older messages.','A IA lê estes resumos no lugar das mensagens mais antigas.'):
      t('Memory is off, so none of this is sent. Turn it on to make changes.','A memória está desligada, então nada disto é enviado. Ligue para fazer mudanças.')}
      {enabled&&!!rows?.length&&' '+t('It also gets exact passages of those messages when they share words with yours.','Ela também recebe trechos exatos dessas mensagens quando têm palavras em comum com a sua.')}
      {!advanced&&!!rows?.length&&' '+t('To correct them, choose Advanced mode in Settings.','Para corrigi-los, escolha o modo Avançado nas Configurações.')}</p>
    {!rows&&!note&&<p role="status">{t('Loading…','Carregando…')}</p>}
    {rows&&!rows.length&&<p>{t('No summaries yet. They appear when the story gets long.','Ainda não há resumos. Eles aparecem quando a história fica longa.')}</p>}
    {note&&!note.first&&<p role="alert">{note.text}</p>}
    {rows?.map(row=>{
      const id=field+row.first,editing=draft?.first===row.first,text=editing?draft.text:row.text
      const invalid=!text.trim()||text.length>memorySummaryLimit||/\p{Surrogate}/u.test(text)
      const busy=work?.first===row.first?work.kind:undefined
      return <article key={row.first} className="memorySummary" data-use={row.use} aria-labelledby={id}>
        <h3 id={id}>{row.parts.length?t('Chapter · Messages','Capítulo · Mensagens'):t('Messages','Mensagens')} {row.from}–{row.to}</h3>
        <p className="memoryTags">{[row.reviewed&&t('Reviewed by you','Revisado por você'),row.use==='always'&&t('Pinned','Fixado'),row.use==='never'&&t('Off','Desligado')]
          .filter(Boolean).join(' · ')}</p>
        {editing?<>
          {draft.proposed&&<p>{t('New version from the AI. It replaces the summary only when you save it.','Nova versão da IA. Ela só substitui o resumo quando você salvar.')}</p>}
          {draft.proposed&&<details open><summary>{t('Saved summary','Resumo salvo')}</summary><p className="memoryText">{row.text}</p></details>}
          <TextArea t={t} label={t('Summary','Resumo')} aria-labelledby={id} aria-describedby={id+'-count'} aria-invalid={invalid||undefined} rows={9} autoFocus value={draft.text}
            readOnly={!!work} onChange={event=>setDraft({...draft,text:event.target.value})}/>
          <p id={id+'-count'}>{text.length} / {memorySummaryLimit} {t('characters','caracteres')}</p>
          <div className="memoryActions">
            <button type="button" className="primary" disabled={locked||invalid||!changed} onClick={()=>void save(row,text,row.use)}>{t('Save summary','Salvar resumo')}</button>
            <button type="button" className="outline" disabled={!!work} onClick={()=>leave(()=>setDraft(undefined))}>{t('Cancel','Cancelar')}</button>
          </div>
        </>:<p className="memoryText">{row.text}</p>}
        {!!row.parts.length&&<details><summary>{t('Joins # summaries','Reúne # resumos').replace('#',String(row.parts.length))}</summary>
          {row.parts.map(part=><div key={part.from}><h4>{t('Messages','Mensagens')} {part.from}–{part.to}</h4><p className="memoryText">{part.text}</p></div>)}</details>}
        {row.use==='never'&&<p>{t('The AI answers without this summary and without its messages.','A IA responde sem este resumo e sem as mensagens dele.')}</p>}
        <div className="memoryActions">
          {advanced&&!editing&&<>
            <button type="button" className="outline" disabled={locked||!!draft} onClick={()=>{setNote(undefined);setDraft({first:row.first,text:row.text,proposed:false})}}>{t('Edit','Editar')}</button>
            {busy==='redoing'?<button type="button" className="outline" onClick={()=>redo.current?.abort()}>{t('Stop','Parar')}</button>:
              <button type="button" className="outline" disabled={locked||!!draft} title={t('Makes one request to your AI','Faz um pedido à sua IA')}
                onClick={()=>void rewrite(row)}>{t('Redo with AI','Refazer com a IA')}</button>}
          </>}
          <button type="button" className="outline" disabled={work?.kind==='saving'} onClick={()=>leave(()=>openMessage(row.first))}>{t('Open messages','Abrir mensagens')}</button>
          {advanced&&!editing&&<label className="memoryUse">{t('Send to the AI','Enviar à IA')}
            <select value={row.use} disabled={locked} onChange={event=>void save(row,row.text,event.target.value as MemoryUse)}>
              {uses.map(([value,label])=><option key={value} value={value}>{label}</option>)}</select></label>}
        </div>
        <p role="status">{busy==='saving'?t('Saving…','Salvando…'):busy==='redoing'?t('Writing a new version…','Escrevendo uma nova versão…'):note?.first===row.first?note.text:''}</p>
      </article>
    })}</>}
  </Modal>
}
