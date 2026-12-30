import {TextArea} from './TextArea.tsx'
import {useEffect,useId,useLayoutEffect,useState} from 'react'
import {authorNoteDepthLimit,authorNoteLimit,type AuthorNote,type AuthorNoteReceipt} from '@tavern/contracts'
import {api} from './api.ts'
import type {Translator} from './workspace.tsx'
import './manual-memory.css'

const blank:AuthorNote={text:'',depth:4,role:'system',enabled:true}

/** Session details: a short direction that goes with every reply of this chat. */
export default function AuthorNotePanel({session,configuration,note,t,advanced,hidden,blocked,dirty,saving,acknowledge,reload}:{
  session:string;configuration:string;note:AuthorNote|undefined;t:Translator;advanced:boolean;hidden:boolean;blocked:boolean
  dirty:(value:boolean)=>void;saving:(value:boolean)=>void
  acknowledge:(receipt:AuthorNoteReceipt)=>void;reload:()=>Promise<unknown>
}){
  const field=useId()
  const [draft,setDraft]=useState<AuthorNote>()
  const [pending,setPending]=useState(false)
  const [status,setStatus]=useState<'saved'|'removed'|'stale'|'busy'|'error'>()
  const saved=note??blank,value=draft??saved
  const removing=!!note&&!value.text.trim()
  const changed=!!draft&&(['text','depth','role','enabled'] as const).some(key=>value[key]!==saved[key])
  const validDepth=Number.isInteger(value.depth)&&value.depth>=0&&value.depth<=authorNoteDepthLimit
  const invalid=!removing&&(!value.text.trim()||!validDepth||value.text.length>authorNoteLimit||/\p{Surrogate}/u.test(value.text))
  const disabled=blocked||pending
  useLayoutEffect(()=>{dirty(changed);return()=>dirty(false)},[changed,dirty])
  const update=(values:Partial<AuthorNote>)=>{setStatus(undefined);setDraft({...value,...values})}

  async function save(){
    if(disabled||!changed||invalid)return
    setPending(true);saving(true);setStatus(undefined)
    try{
      acknowledge(await api<AuthorNoteReceipt>('sessions/author-note',{session,expectedConfiguration:configuration,note:removing?null:value}))
      setDraft(undefined);setStatus(removing?'removed':'saved')
    }catch(error){
      const code=error instanceof Error?error.message:''
      setStatus(code==='stale'?'stale':code==='session-busy'?'busy':'error')
      if(code==='stale')await reload().catch(()=>undefined)
    }finally{setPending(false);saving(false)}
  }
  // Closing the details saves the note: a written note that is not in use would go unnoticed. Emptying it still takes the button.
  useEffect(()=>{if(hidden&&!removing)void save()},[hidden])

  return <section className="manualMemory authorNote" aria-labelledby={field+'-title'} hidden={hidden}>
    <h3 id={field+'-title'}>{t('Author’s note','Nota do autor')}</h3>
    <p id={field+'-help'}>{t('A short direction the AI receives with every reply in this chat, such as tone, goal or a reminder.',
      'Uma orientação curta que a IA recebe em toda resposta desta conversa, como tom, objetivo ou um lembrete.')}</p>
    <TextArea t={t} label={t('Author’s note','Nota do autor')} rows={3} value={value.text} readOnly={disabled} maxLength={authorNoteLimit} aria-labelledby={field+'-title'}
      aria-describedby={field+'-help'} placeholder={t('Example: keep the scene tense and the replies short.','Exemplo: mantenha a cena tensa e as respostas curtas.')}
      onChange={event=>update({text:event.target.value})}/>
    <label className="memoryToggle"><input type="checkbox" checked={value.enabled} disabled={disabled}
      onChange={event=>update({enabled:event.target.checked})}/>{t('Use this note','Usar esta nota')}</label>
    <label className="noteField">{t('Messages after the note','Mensagens depois da nota')}
      <input type="number" inputMode="numeric" min={0} max={authorNoteDepthLimit} step={1} disabled={disabled} aria-invalid={!validDepth||undefined}
        value={Number.isNaN(value.depth)?'':value.depth} aria-describedby={field+'-depth'} onChange={event=>update({depth:event.target.valueAsNumber})}/></label>
    <p id={field+'-depth'}>{t('4 is the usual value. Closer to 0, the note weighs more.','4 é o valor comum. Quanto mais perto de 0, mais a nota pesa.')}</p>
    {(advanced||value.role!=='system')&&<label className="noteField">{t('Send as','Enviar como')}
      <select value={value.role} disabled={disabled} onChange={event=>update({role:event.target.value as AuthorNote['role']})}>
        <option value="system">{t('System','Sistema')}</option>
        <option value="user">{t('User','Usuário')}</option>
        <option value="assistant">{t('Assistant','Assistente')}</option>
      </select></label>}
    <div className="memoryActions">
      <button type="button" className="primary" disabled={disabled||!changed||invalid} onClick={()=>void save()}>
        {removing?t('Remove note','Remover nota'):t('Save note','Salvar nota')}</button>
      {changed&&<button type="button" className="outline" disabled={pending} onClick={()=>{setDraft(undefined);setStatus(undefined)}}>
        {t('Revert note','Reverter nota')}</button>}
    </div>
    <p role="status">{pending?t('Saving…','Salvando…'):
      status==='stale'?t('The chat settings changed. Check the note and save again.','A configuração da conversa mudou. Confira a nota e salve novamente.'):
      status==='busy'?t('Wait for the reply before saving.','Aguarde a resposta antes de salvar.'):
      status==='error'?t('The note could not be saved. Your text is still here.','Não foi possível salvar a nota. Seu texto foi mantido.'):
      changed?t('Unsaved edits','Edições não salvas'):
      status==='removed'?t('Note removed','Nota removida'):
      note?(note.enabled?t('Saved · In use','Salva · Em uso'):t('Saved · Off','Salva · Desligada')):''}</p>
  </section>
}
