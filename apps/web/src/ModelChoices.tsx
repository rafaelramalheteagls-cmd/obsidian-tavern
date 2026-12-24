import {useEffect,useId,useMemo,useState} from 'react'
import {isPriced,keyShapedModelId,modelIdPattern,sortModels,type ModelOffer} from '@tavern/contracts'
import {Icon} from './icons.tsx'
import {canList,listed,listKey,offersOf,costLabel,savedOrder,usualChat} from './model-offers.ts'
import type {SavedConnection} from './connection-settings.ts'
import type {Translator} from './workspace.tsx'

type Found={key:string;offers:ModelOffer[]}|{key:string;problem:string}

/** The models of the connection in use. Choosing one saves it in that connection. */
export function ModelChoices({profile,query,connected,busy,disabled,chatTokens,t,onChoose}:{
  profile:SavedConnection;chatTokens:number|undefined;query:string;connected:boolean;busy:boolean;disabled:boolean;t:Translator;onChoose:(model:string)=>void
}){
  const title=useId()
  const [found,setFound]=useState<Found>()
  const [asked,ask]=useState(0)
  const [loading,setLoading]=useState(false)
  const key=listKey(profile),available=canList(profile)
  // Opening the picker asks a connection that is in use. A disconnected one is asked only by the button.
  const wanted=available&&!busy&&(connected||asked>0||listed(profile))
  useEffect(()=>{
    if(!wanted)return
    let current=true
    setLoading(true)
    offersOf(profile,asked>0).then(offers=>{if(current)setFound({key,offers})},
      error=>{if(current)setFound({key,problem:error instanceof Error?error.message:''})})
      .finally(()=>{if(current)setLoading(false)})
    return ()=>{current=false}
  },[key,wanted,asked])
  useEffect(()=>ask(0),[key])
  const own=found?.key===key?found:undefined
  const offers=own&&'offers' in own?own.offers:undefined
  const ordered=useMemo(()=>{
    if(!offers)return []
    const order=savedOrder()
    return sortModels(offers,order==='price'&&!offers.some(isPriced)?'provider':order)
  },[offers])
  const typed=query.trim(),words=typed.toLocaleLowerCase().split(/\s+/).filter(Boolean)
  const matches=ordered.filter(({id})=>words.every(word=>id.toLocaleLowerCase().includes(word)))
  // The model in use comes first, so the owner does not have to look for it in a long list.
  const shown=[...matches.filter(({id})=>id===profile.model),...matches.filter(({id})=>id!==profile.model)]
  const custom=typed&&modelIdPattern.test(typed)&&!keyShapedModelId(typed)&&typed!==profile.model&&!ordered.some(({id})=>id===typed)
  const problems:Record<string,string>={
    permission:t('The provider refused the key.','O provedor recusou a chave.'),
    timeout:t('The provider took too long to answer.','O provedor demorou demais para responder.'),
    'rate-limit':t('The provider limited the requests. Try again in a moment.','O provedor limitou os pedidos. Tente de novo daqui a pouco.'),
    network:t('The network connection failed.','A conexão de rede falhou.')
  }
  const wait=loading||busy
  return <section className="modelChoices" aria-labelledby={title}>
    <div className="modelChoicesHead">
      <h3 id={title}>{t('Models of ','Modelos de ')+profile.name}</h3>
      {available&&(offers||own)&&<button type="button" className="icon" disabled={wait} aria-label={t('Update the model list','Atualizar a lista de modelos')}
        title={t('Update the model list','Atualizar a lista de modelos')} onClick={()=>ask(n=>n+1)}><Icon name="refresh"/></button>}
    </div>
    <p role="status" className="modelChoicesStatus">{loading?t('Loading models…','Carregando modelos…'):
      own&&'problem' in own?(problems[own.problem]??t('The list could not be loaded.','Não foi possível carregar a lista.'))+' '+
        t('You can also type a model ID in the search box.','Você também pode digitar o ID de um modelo na busca.'):
      !available?t('This connection does not list its models. Type a model ID in the search box.','Esta conexão não lista os modelos. Digite o ID de um modelo na busca.'):
      offers?words.length?t(shown.length+' of '+offers.length+' models',shown.length+' de '+offers.length+' modelos'):
        t(offers.length+' models',offers.length+' modelos'):''}</p>
    {shown.some(isPriced)&&<p className="modelChoicesStatus">{chatTokens?
      t('Approximate cost of 100 replies in this chat.','Custo aproximado de 100 respostas nesta conversa.'):
      t('Approximate cost of 100 replies in a chat of average size.','Custo aproximado de 100 respostas em uma conversa de tamanho médio.')}</p>}
    {available&&!wanted&&!own&&!busy&&<button type="button" className="outline" onClick={()=>ask(n=>n+1)}>{t('Load models','Carregar modelos')}</button>}
    {(shown.length>0||custom)&&<ul>
      {shown.map(offer=>{
        const price=costLabel(offer,chatTokens||usualChat.input,t)
        return <li key={offer.id}><button type="button" aria-pressed={offer.id===profile.model} disabled={disabled} onClick={()=>onChoose(offer.id)}>
          <span>{offer.id}</span>{price&&<small>{price}</small>}</button></li>
      })}
      {custom&&<li><button type="button" disabled={disabled} onClick={()=>onChoose(typed)}><span>{t('Use “','Usar “')+typed+'”'}</span></button></li>}
    </ul>}
  </section>
}
