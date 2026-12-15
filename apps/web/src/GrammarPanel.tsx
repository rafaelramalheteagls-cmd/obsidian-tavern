import {useLayoutEffect,useRef,useState} from 'react'
import {grammarEdits,type GrammarInput,type GrammarReview,type GrammarOutcome} from '@tavern/contracts/writing'
import type {WritingContext} from './WritingControl.tsx'
import {api} from './api.ts'

type Props=WritingContext & Pick<GrammarInput,'text'|'locale'|'dictionary'> & {
  t:(en:string,pt:string)=>string;current:()=>boolean;apply:(next:string)=>void
}
const path='writing/grammar/'
const operation='writing-grammar'
type Ticket={input:GrammarInput;review:GrammarReview}

export function GrammarPanel({text,t,locale,dictionary,context,catalog,current,apply}:Props){
  const [profileId,profile]=useState('')
  const [billing,bill]=useState<''|'free'|'paid'>('')
  const [ticket,stage]=useState<Ticket>()
  const [result,finish]=useState<GrammarOutcome>()
  const [decisions,decide]=useState<Record<number,boolean>>({})
  const [busy,work]=useState<''|'review'|'confirm'>('')
  const [error,warn]=useState('')
  const request=useRef<AbortController|null>(null)
  const pending=useRef<string|null>(null)
  const selected=catalog.profiles.find(p=>p.id===profileId)
  const review=ticket?.review
  function stop(){
    const key=pending.current
    pending.current=null
    request.current?.abort()
    request.current=null
    if(key)void api(path+'cancel',{operation,key}).catch(()=>{})
  }
  useLayoutEffect(()=>stop,[])
  useLayoutEffect(()=>{
    if(!review||busy)return
    const timer=setTimeout(()=>{
      stop();stage(undefined)
      warn(t('Review expired. Review again before sending.','Revisão expirada. Revise novamente antes de enviar.'))
    },Math.max(0,review.expires-Date.now()))
    return ()=>clearTimeout(timer)
  },[review,busy])
  function reset(){
    stop();stage(undefined);finish(undefined);decide({});warn('');work('')
  }
  function problem(code:string){
    switch(code){
      case 'session-busy':return t('Finish the active request or review first.','Conclua a solicitação ou revisão ativa primeiro.')
      case 'credential-unavailable':return t('Set the key in API Connections first.','Configure a chave em Conexões de API primeiro.')
      case 'context-overflow':return t('Over budget. Shorten the draft.','Limite excedido. Encurte o rascunho.')
      case 'no-prose':return t('No eligible words in this draft.','Não há palavras elegíveis neste rascunho.')
      case 'stale':case 'authorization-required':return t('Review expired or context changed.','A revisão expirou ou o contexto mudou.')
      case 'forbidden':case 'unsupported':case 'destination':return t('Grammar unavailable with this configuration.','Gramática indisponível nesta configuração.')
      case 'timeout':return t('Request timed out. Usage may have been charged.','Tempo esgotado. Pode ter ocorrido cobrança.')
      case 'invalid-response':case 'reasoning-only':case 'empty':case 'incomplete':
        return t('Invalid or incomplete corrections. Draft unchanged.','Correções inválidas ou incompletas. Rascunho preservado.')
      default:return t('Request failed. Usage unknown. Draft unchanged.','Falha na solicitação. Uso desconhecido. Rascunho preservado.')
    }
  }
  async function run(approval?:Ticket){
    if(request.current||!context||!billing||!selected||!current())return
    const input:GrammarInput={operation,...context,text,locale,dictionary,profileId,billing}
    if(approval&&(approval.review.key!==pending.current||approval.review.expires<=Date.now()||
      JSON.stringify(approval.input)!==JSON.stringify(input)))return
    const control=new AbortController()
    request.current=control
    work(approval?'confirm':'review')
    warn('');finish(undefined);decide({})
    try{
      if(!approval){
        const review=await api<GrammarReview>(path+'review',input,control.signal)
        if(control.signal.aborted||!current())return
        pending.current=review.key
        stage({input,review})
      }else{
        const consent=billing==='free'?'confirmed-free':'approve-charges'
        const response=await api<GrammarOutcome>(path+'confirm',{input,key:approval.review.key,consent},control.signal)
        if(control.signal.aborted||!current())return
        if('error' in response)warn(problem(response.error))
        else response.edits=grammarEdits(input,response.edits)
        finish(response)
      }
    }catch(e){
      if(!control.signal.aborted)warn(problem(e instanceof Error?e.message:''))
    }finally{
      if(request.current===control){
        request.current=null
        if(approval){pending.current=null;stage(undefined);bill('')}
        work('')
      }
    }
  }
  const edits=result&&'edits' in result?result.edits:[]
  let preview=text
  for(const edit of [...edits].reverse()){
    if(decisions[edit.start])preview=preview.slice(0,edit.start)+edit.replacement+preview.slice(edit.end)
  }
  const unavailable=!context||!catalog.profiles.length
  return <>
    {!result&&<p>{t('AI can be wrong. Review sends nothing to the provider. Approval sends only the listed excerpts, language and fixed grammar instructions.',
      'A IA pode errar. A revisão não envia nada ao provedor. A autorização envia apenas os trechos listados, o idioma e as instruções fixas de gramática.')}</p>}
    {unavailable?<p role="status">{t('Open a session and save a connection to use AI grammar. Local spelling remains available.',
      'Abra uma sessão e salve uma conexão para usar a IA. A ortografia local continua disponível.')}</p>:
      !ticket&&!result&&<div className="writingLine">
        <select value={profileId} disabled={!!busy} aria-label={t('Grammar connection','Conexão de gramática')}
          onChange={e=>{reset();profile(e.target.value);bill('')}}>
          <option value="">{t('Choose saved connection','Escolher conexão salva')}</option>
          {catalog.profiles.map(p=><option key={p.id} value={p.id} disabled={!p.model}>
            {p.name} · {p.model||'—'} · {p.id.slice(0,8)}{p.id===catalog.selected?' · RP':''}
          </option>)}
        </select>
        <select aria-label={t('Billing','Cobrança')} disabled={!profileId||!!busy} value={billing}
          onChange={e=>{reset();bill(e.target.value as typeof billing)}}>
          <option value="">{t('Choose billing','Escolher cobrança')}</option>
          <option value="free">{t('Verified free','Gratuito verificado')}</option>
          <option value="paid">{t('Paid usage','Uso pago')}</option>
        </select>
        <button className="primary" disabled={!billing||!!busy} onClick={()=>void run()}>{t('Review request','Revisar solicitação')}</button>
      </div>}
    {review&&ticket&&<div className="grammarReview">
      <strong>{review.name} · {review.model} · {locale}</strong>
      <div>{review.destination}</div>
      <p>{t('One request · Estimated tokens','Uma solicitação · Tokens estimados')} {review.reserved}
        {' · '}{t('input','entrada')} {review.input} · {t('output cap','limite de saída')} {review.output}
        {' · '}{t('extra reasoning reserve','reserva extra de raciocínio')} {review.reasoning}</p>
      <p>{t('Reasoning may use tokens. Provider quotas may be shared. Price unknown.',
        'O raciocínio pode consumir tokens. Cotas podem ser compartilhadas. Preço desconhecido.')}</p>
      <p>{t('Expires','Expira')} {new Date(review.expires).toLocaleTimeString()} · {review.timeoutMs/1000} s</p>
      <strong>{t('Excerpts for the provider','Trechos para o provedor')}</strong>
      <pre dir="auto" tabIndex={0}>{review.fragments.join('\n')}</pre>
      {!busy&&<button className="primary" onClick={()=>void run(ticket)}>{billing==='free'?
        t('I confirm free use · Send once','Confirmo uso gratuito · Enviar uma vez'):
        t('Approve charges · Send once','Aceitar cobranças · Enviar uma vez')}</button>}
    </div>}
    {busy&&<p role="status">{busy==='review'?t('Preparing review…','Preparando revisão…'):t('Checking grammar…','Verificando gramática…')}</p>}
    {(busy||ticket||result)&&<div className="writingLine"><button className="outline" onClick={()=>{
      reset();bill('')
      if(busy==='confirm')warn(t('Stopped locally. The provider may still charge.','Interrompido localmente. O provedor ainda pode cobrar.'))
    }}>{busy||ticket?t('Cancel request','Cancelar solicitação'):t('New review','Nova revisão')}</button></div>}
    {error&&<p role="alert">{error}</p>}
    {result&&<p role="status"><strong>{selected?.name} · {selected?.model} · {locale}</strong><br/>{t('Reserved for one request','Reserva para uma solicitação')} · {result.reserved}
      {' · '}{result.usage?t('Reported tokens','Tokens informados')+' '+result.usage.total:
        t('Usage unknown','Uso desconhecido')}</p>}
    {result&&'edits' in result&&!edits.length&&<p>{t('No corrections suggested.','Nenhuma correção sugerida.')}</p>}
    <div className="writingPreviews">
      <div><strong>Original</strong><pre dir="auto" tabIndex={0}>{text}</pre></div>
      {!!edits.length&&<div><strong>{t('Corrected preview','Prévia corrigida')}</strong><pre dir="auto" tabIndex={0}>{preview}</pre></div>}
    </div>
    {edits.map(({original,replacement,start})=><div key={start} className="writingIssue" role="group" aria-label={original}>
      <div>{original} → <strong>{replacement}</strong></div>
      <div className="writingLine">{[true,false].map(accept=><button key={String(accept)}
        aria-pressed={decisions[start]===accept} onClick={()=>decide({...decisions,[start]:accept})}>
        {accept?t('Accept','Aceitar'):t('Reject','Rejeitar')}</button>)}</div>
    </div>)}
    {!!edits.length&&<div className="writingApply"><span>{preview.length} / 8000</span>
      <button className="primary" disabled={preview===text} onClick={()=>apply(preview)}>{t('Apply to draft','Aplicar ao rascunho')}</button>
    </div>}
  </>
}
