import {useEffect,useRef,useState,type FormEvent,type ReactNode} from 'react'
import {connection,type Connection,type Models,type View} from '@tavern/contracts'
import {api} from './api.ts'
import {connectionSettings,sameConnectionSettings,type SavedConnection} from './connection-settings.ts'
import type {Translator} from './workspace.tsx'

type Notice={text:string;kind:'error'|'status'}

export default function QuickGeneration({base,view,t,busy,locked,notice,refresh,close,manage,save}:{
  base:SavedConnection|undefined;view:View;t:Translator;busy:boolean;locked:boolean;notice:Notice|undefined;refresh:ReactNode
  close:()=>void;manage:(section:'generation'|'models')=>void;save:(settings:Connection)=>void
}){
  const settings=base&&connectionSettings(base)
  const numbers=['temperature','top_p','contextLimit','maxOutput'] as const
  const [draft,setDraft]=useState(()=>({
    temperature:String(base?.temperature??''),top_p:String(base?.top_p??''),
    contextLimit:String(base?.contextLimit??''),maxOutput:String(base?.maxOutput??''),streaming:base?.streaming??false
  }))
  const [submitted,setSubmitted]=useState(false)
  const [models,setModels]=useState<Models|null>()
  const closeButton=useRef<HTMLButtonElement>(null)
  const modelRef=view.model?.profile??base?.modelProfile
  const model=modelRef&&models?.revisions.find(item=>item.id===modelRef.id&&item.revision===modelRef.revision)
  const matching=model&&base&&model.fields.model===base.model&&[base.id,'compatible'].includes(model.fields.scope)?model:undefined
  useEffect(()=>{
    if(!modelRef)return
    let active=true
    void api<Models>('model-profiles').then(value=>{if(active)setModels(value)}).catch(()=>{if(active)setModels(null)})
    return ()=>{active=false}
  },[modelRef?.id,modelRef?.revision])
  useEffect(()=>{
    const id=requestAnimationFrame(()=>closeButton.current?.focus({preventScroll:true}))
    return ()=>cancelAnimationFrame(id)
  },[])

  const checkingModel=!!modelRef&&models===undefined
  const blocked=(field:'temperature'|'top_p')=>checkingModel||!base?.supported.includes(field)||!!matching&&!matching.fields.supported.includes(field)
  const numeric=(field:typeof numbers[number])=>draft[field].trim()===''?NaN:Number(draft[field])
  const candidate=settings&&connection.safeParse({...settings,
    temperature:blocked('temperature')?settings.temperature:numeric('temperature'),
    top_p:blocked('top_p')?settings.top_p:numeric('top_p'),
    contextLimit:numeric('contextLimit'),maxOutput:numeric('maxOutput'),streaming:draft.streaming})
  const changed=!!(settings&&candidate?.success&&!sameConnectionSettings(settings,candidate.data))
  const dirty=!!base&&(numbers.some(field=>draft[field]!==String(base[field]))||draft.streaming!==base.streaming)
  const roomValid=numeric('maxOutput')+128<numeric('contextLimit')
  const names={
    temperature:t('Temperature','Temperatura'),top_p:'Top P',contextLimit:t('Context limit','Limite de contexto'),
    maxOutput:t('Response limit','Limite da resposta')
  }
  const tokens=(field:typeof numbers[number])=>field==='contextLimit'||field==='maxOutput'
  function apply(event:FormEvent){
    event.preventDefault()
    setSubmitted(true)
    if(changed&&candidate?.success&&!locked&&!busy)save(candidate.data)
  }
  function restore(){
    if(!base)return
    setDraft({temperature:String(base.temperature),top_p:String(base.top_p),contextLimit:String(base.contextLimit),
      maxOutput:String(base.maxOutput),streaming:base.streaming})
    setSubmitted(false)
  }
  return <div className="quickGeneration">
    {!base?<p>{t('Offline demo uses scripted replies. Select a saved connection to edit provider generation parameters.',
      'A demonstração offline usa respostas pré-escritas. Selecione uma conexão salva para editar os parâmetros de geração do provedor.')}</p>:
    <>
      <div className="quickGenerationProfile"><strong>{base.name}</strong>
        <span>{base.model||t('No model ID saved','Nenhum ID de modelo salvo')}</span></div>
      <p>{t('Saved defaults for this connection. Changes apply wherever this connection is used.',
        'Padrões salvos desta conexão. As alterações valem onde esta conexão for usada.')}</p>
      <p>{t('Model limits, session settings and preset defaults can affect the compiled request. Check the Prompt Inspector for the actual request.',
        'Limites do modelo, configurações da sessão e padrões do preset podem afetar a solicitação compilada. Consulte a solicitação no Inspetor de prompt.')}</p>
      {(modelRef||view.model?.usePreset||view.model?.temperature!==undefined||view.model?.output!==undefined)&&
        <ul className="quickGenerationOverrides">
          {modelRef&&<li>{model?t('Model profile','Perfil de modelo')+' · '+model.fields.name+' · r'+model.number:
            t('A model revision is pinned. Open Model profiles for details.','Uma revisão de modelo está vinculada. Veja os detalhes em Perfis de modelo.')}</li>}
          {view.model?.temperature!==undefined&&<li>{t('Session temperature','Temperatura da sessão')} · {view.model.temperature}</li>}
          {view.model?.output!==undefined&&<li>{t('Session response limit before model caps','Limite da sessão antes dos limites do modelo')} · {view.model.output}</li>}
          {view.model?.usePreset&&<li>{t('Preset defaults enabled for missing values.','Padrões do preset habilitados para valores ausentes.')}</li>}
          {matching&&!matching.fields.streaming&&<li>{t('This model profile disallows streaming.','Este perfil de modelo não permite transmissão.')}</li>}
        </ul>}
      <form onSubmit={apply}>
        <fieldset disabled={busy||locked} className="quickGenerationFields" aria-busy={busy}>
          {numbers.map(field=>{
            const unavailable=!tokens(field)&&blocked(field as 'temperature'|'top_p')
            const hint=unavailable?(checkingModel?t('Checking model support…','Verificando suporte do modelo…'):
              base.supported.includes(field as 'temperature'|'top_p')?t('Unavailable for this model profile.','Indisponível para este perfil de modelo.'):
              t('Disabled in this connection.','Desabilitado nesta conexão.')):undefined
            return <div key={field}>
              <label htmlFor={'quick-'+field}>{names[field]}</label>
              <input id={'quick-'+field} type="number" inputMode={tokens(field)?'numeric':'decimal'}
                min={connection.shape[field].minValue??undefined} max={connection.shape[field].maxValue??undefined}
                step={tokens(field)?1:'any'} required={!unavailable} disabled={unavailable}
                aria-describedby={hint?'quick-'+field+'-hint':undefined}
                value={unavailable?'':draft[field]} onChange={event=>setDraft({...draft,[field]:event.target.value})}/>
              {hint&&<small id={'quick-'+field+'-hint'}>{hint}</small>}
            </div>
          })}
          <label className="quickGenerationStream"><input type="checkbox" checked={draft.streaming}
            onChange={event=>setDraft({...draft,streaming:event.target.checked})}/>{t('Streaming','Transmissão')}</label>
        </fieldset>
        {submitted&&!roomValid&&<p role="alert">{t('The context limit must exceed the response limit by more than 128 tokens.',
          'O limite de contexto deve exceder o limite da resposta em mais de 128 tokens.')}</p>}
        <p>{t('Saving changes clears the current authorization. Reconnect or review again before generating.',
          'Salvar as alterações encerra a autorização atual. Reconecte ou revise novamente antes de gerar.')}</p>
        {notice&&<p role={notice.kind==='error'?'alert':'status'} className="notice">{notice.text}</p>}
        {refresh&&<div className="quickGenerationRefresh">{refresh}</div>}
        {busy&&<p role="status">{t('Checking saved connection…','Verificando a conexão salva…')}</p>}
        <div className="quickGenerationActions">
          <button type="submit" className="primary" disabled={busy||locked||!dirty||!!candidate?.success&&!changed}>{t('Save parameters','Salvar parâmetros')}</button>
          <button type="button" className="outline" disabled={busy||locked||!dirty} onClick={restore}>{t('Restore saved values','Restaurar valores salvos')}</button>
        </div>
      </form>
    </>}
    <div className="quickGenerationActions quickGenerationNav">
      {base&&<><button type="button" className="outline" disabled={busy} onClick={()=>manage('generation')}>{t('Generation settings','Configurações de geração')}</button>
        <button type="button" className="outline" disabled={busy} onClick={()=>manage('models')}>{t('Model profiles','Perfis de modelo')}</button></>}
      <button ref={closeButton} type="button" className="outline" disabled={busy} onClick={close}>{t('Cancel','Cancelar')}</button>
    </div>
  </div>
}
