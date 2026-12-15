import {useLayoutEffect,useRef,useState} from 'react'
import {localWriting} from './writing-adapter.ts'
import {correct,keyOf,validWord,wordLimit,type Check,type Locale,type Result} from './spelling.ts'
import type {WritingContext} from './WritingControl.tsx'
import {GrammarPanel} from './GrammarPanel.tsx'
import './writing.css'

// Explicit exceptions only. No browser storage, implicit learning or history.
const protectedWords:Record<Locale,string[]>={'en-US':[],'en-GB':[],'pt-BR':[]}
let selected:Locale|undefined
type Review={input:Check;result:Result}
type Props=WritingContext & {current:()=>boolean;text:string;t:(en:string,pt:string)=>string;apply:(text:string,grammar?:boolean)=>void}
type Decision={value:string;state:'pending'|'accepted'|'rejected'|'ignored'}

export default function WritingAssistant({text,t,apply,catalog,context,current}:Props){
  const [ai,setAi]=useState(false)
  const [locale,setLocale]=useState<Locale>(selected??(document.documentElement.lang==='pt-BR'?'pt-BR':'en-US'))
  const [word,setWord]=useState('')
  const [busy,setBusy]=useState(false)
  const [error,setError]=useState('')
  const [review,setReview]=useState<Review>()
  const [choices,setChoices]=useState<Record<number,Decision>>({})
  const active=useRef<AbortController|null>(null)
  const dictionary=protectedWords[locale]
  const issues=review?.result.issues??[]
  const remaining=issues.filter(i=>choices[i.start]?.state!=='ignored')
  const accepted=new Map<number,string>()
  for(const {start} of remaining){
    const item=choices[start]
    if(item?.state==='accepted')accepted.set(start,item.value)
  }
  let preview:string|undefined
  if(review){
    try{preview=correct(review.input,review.result,accepted)}catch{/* fail closed */}
  }
  const invalid=!!review&&preview===undefined
  const addable=(value:string)=>validWord(value)&&dictionary.length<wordLimit&&
    !dictionary.some(w=>keyOf(w)===keyOf(value))

  function stop(){
    active.current?.abort()
    active.current=null
  }
  useLayoutEffect(()=>stop,[])
  function reset(){
    stop()
    setBusy(false)
    setError('')
    setReview(undefined)
    setChoices({})
  }
  function update(words:string[]){
    protectedWords[locale]=words
    reset()
    setWord('')
    setError(t('Word list changed. Check again to refresh suggestions.','Lista alterada. Verifique novamente para atualizar as sugestões.'))
  }
  async function check(){
    reset()
    const request=new AbortController()
    active.current=request
    setBusy(true)
    const input={text,locale,dictionary:[...dictionary]}
    try{
      const result=await localWriting.check(input,request.signal)
      if(active.current===request)setReview({input,result})
    }catch(reason){
      if(active.current!==request)return
      const code=reason instanceof Error?reason.message:''
      setError(code==='timeout'?t('Check timed out after 10 seconds. Try a shorter draft.','O prazo de 10 segundos se esgotou. Tente um rascunho menor.'):
        code==='capacity'?t('Too many word forms. Try a shorter draft.','Há muitas formas de palavras. Tente um rascunho menor.'):
        t('Local check failed. Your draft is unchanged.','Falha na verificação local. Seu rascunho foi preservado.'))
    }finally{
      if(active.current===request){active.current=null;setBusy(false)}
    }
  }
  function all(){
    const next={...choices}
    for(const {start,alternatives} of remaining){
      const value=choices[start]?.value??alternatives[0]
      if(value&&(!choices[start]||choices[start]?.state==='pending'))next[start]={value,state:'accepted'}
    }
    setChoices(next)
  }
  const pending=remaining.some(({start,alternatives})=>alternatives.length&&(!choices[start]||choices[start]?.state==='pending'))
  return <div className="writingBody">
    <div className="writingLine" role="group" aria-label={t('Writing mode','Modo de escrita')}>
      <button aria-pressed={!ai} onClick={()=>{if(ai){reset();setAi(false)}}}>{t('Local spelling','Ortografia local')}</button>
      <button aria-pressed={ai} onClick={()=>{if(!ai){reset();setAi(true)}}}>{t('AI grammar','Gramática com IA')}</button>
    </div>
    {!ai&&<p>{t('Local spelling only. Names may be flagged. Grammar is not checked.','Apenas ortografia local. Nomes podem ser sinalizados. A gramática não é verificada.')}</p>}
    <div className="writingLine">
      <select aria-label={t('Spelling language','Idioma da verificação')} value={locale} onChange={e=>{
        reset();setWord('');selected=e.target.value as Locale;setLocale(selected)
      }}>
        <option value="pt-BR">Português (Brasil)</option>
        <option value="en-US">English (US)</option>
        <option value="en-GB">English (UK)</option>
      </select>
      {!ai&&<button className="primary" disabled={busy} onClick={()=>void check()}>{t('Check spelling','Verificar ortografia')}</button>}
      {busy&&<button onClick={reset}>{t('Stop check','Parar verificação')}</button>}
    </div>
    <details className="writingWords">
      <summary>{t('Protected words','Palavras protegidas')} · {locale} · {dictionary.length}/{wordLimit}</summary>
      <p>{t('Only in this tab until reload. Changing the list clears this review.','Só nesta aba até recarregar. Alterar a lista limpa esta revisão.')}</p>
      <div className="writingLine">
        <input value={word} maxLength={48} spellCheck={false} autoComplete="off" aria-label={t('Protect a word','Proteger palavra')}
          placeholder={t('One name or word','Um nome ou palavra')} onChange={e=>setWord(e.target.value)}/>
        <button className="outline" disabled={!addable(word)} onClick={()=>update([...dictionary,word])}>{t('Add','Adicionar')}</button>
      </div>
      {word&&!addable(word)&&<p>{t('Use one new Latin word, up to 48 characters, with space in the list.','Use uma palavra nova em alfabeto latino de até 48 caracteres, com espaço na lista.')}</p>}
      <div className="writingLine">{dictionary.map(name=><button key={name} className="outline"
        onClick={()=>update(dictionary.filter(w=>w!==name))}>{t('Remove','Remover')} {name}</button>)}</div>
    </details>
    {ai?<GrammarPanel key={JSON.stringify([locale,dictionary,catalog])} {...{text,t,locale,dictionary,context,catalog,current}} apply={next=>apply(next,true)}/>:<>
    <div className="writingPreviews">
      <div><strong>{t('Original','Original')}</strong><pre dir="auto" tabIndex={0}>{text}</pre></div>
      {review&&<div><strong>{t('Corrected preview','Prévia corrigida')}</strong><pre dir="auto" tabIndex={0}>{preview??'—'}</pre></div>}
    </div>
    <div role="status">
      {busy&&t('Checking locally…','Verificando localmente…')}
      {review&&(issues.length?t('Flagged words','Palavras sinalizadas')+' · '+issues.length+' · '+t('Accepted','Aceitas')+' '+accepted.size:
        t('No spelling issues detected in checked words.','Nenhum problema ortográfico detectado nas palavras verificadas.'))}
      {review?.result.skipped&&<p>{t('Some text was skipped to protect syntax, compounds or unsupported characters.','Parte do texto foi ignorada para preservar a sintaxe, palavras compostas ou caracteres não suportados.')}</p>}
      {review?.result.limited&&<p>{t('Partial check. The word or suggestion limit was reached.','Verificação parcial. Limite de palavras ou sugestões atingido.')}</p>}
    </div>
    {error&&<p role="alert">{error}</p>}
    {!!issues.length&&<div className="writingLine">
      <button className="outline" disabled={!pending} onClick={all}>{t('Accept all pending','Aceitar todas as pendentes')}</button>
      <button disabled={!Object.keys(choices).length} onClick={()=>setChoices({})}>{t('Reset choices','Redefinir escolhas')}</button>
    </div>}
    {remaining.map(({original,start,alternatives})=>{
      const {value,state}=choices[start]??{value:alternatives[0]??'',state:'pending'}
      const choose=(state:Decision['state'],replacement=value)=>setChoices({...choices,[start]:{state,value:replacement}})
      return <div className="writingIssue" role="group" aria-label={original+' · '+(start+1)} key={start}>
        <div className="writingLine">
          <strong>{original}</strong>
          {value?<select aria-label={t('Suggestion for ','Sugestão para ')+original} value={value}
            onChange={e=>choose('pending',e.target.value)}>
            {alternatives.map((option,index)=><option key={index}>{option}</option>)}
          </select>:<span>{t('No suggestion','Sem sugestão')}</span>}
          <small>{t('Position','Posição')} {start+1}</small>
        </div>
        <div className="writingLine">
          {value&&<button aria-pressed={state==='accepted'} onClick={()=>choose('accepted')}>{t('Accept','Aceitar')}</button>}
          <button aria-pressed={state==='rejected'} onClick={()=>choose('rejected')}>{t('Reject','Rejeitar')}</button>
          <button onClick={()=>choose('ignored')}>{t('Ignore once','Ignorar uma vez')}</button>
          <button disabled={!addable(original)} onClick={()=>update([...dictionary,original])}>{t('Protect word','Proteger palavra')}</button>
        </div>
      </div>
    })}
    <small>{t('Tavern checks in this tab. Device keyboards may process input separately.','O Tavern verifica nesta aba. O teclado do dispositivo pode processar o texto separadamente.')}<br/>
      <a href="/spelling/NOTICES.txt" target="_blank" rel="noreferrer">nspell · SCOWL · VERO (MPL 2.0) · {t('Licenses and source','Licenças e fonte')}</a><br/>
      UKACD · Copyright (c) J Ross Beresford 1993-1999. All Rights Reserved.</small>
    {review&&<div className="writingApply">
      {invalid?<span role="alert">{t('Cannot apply. Check selections and the 8,000 character limit.','Não é possível aplicar. Verifique as escolhas e o limite de 8.000 caracteres.')}</span>:
        <span>{preview?.length} / 8000</span>}
      <button className="primary" disabled={invalid||!accepted.size||preview===text}
        onClick={()=>{if(preview!==undefined&&review.input.text===text)apply(preview)}}>{t('Apply to draft','Aplicar ao rascunho')}</button>
    </div>}
    </>}
  </div>
}
