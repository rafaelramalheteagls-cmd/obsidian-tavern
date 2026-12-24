import {isFree,isPriced,modelOrders,type ModelOffer,type ModelOrder,type Review} from '@tavern/contracts'
import {api} from './api.ts'
import type {SavedConnection} from './connection-settings.ts'

const orderKey='modelOrder'
export const savedOrder=():ModelOrder=>modelOrders.find(item=>item===localStorage.getItem(orderKey))??'provider'
export const keepOrder=(order:ModelOrder)=>localStorage.setItem(orderKey,order)

/** The price of a model: "free", or US$ per million tokens for input and output. Empty when the provider lists none. */
export function priceOf(offer:ModelOffer,t:(en:string,pt:string)=>string){
  if(!isPriced(offer))return ''
  if(isFree(offer))return t('free','grátis')
  const money=(value:number)=>'$'+(value===0?'0':value<.01?String(value):value.toFixed(2))
  return money(offer.input!)+' / '+money(offer.output!)
}

/** What a chat sends and gets back per reply, when its own size is not known. */
export const usualChat={input:16000,output:1000}
/** Roughly what 100 replies cost in US$ for a chat that sends `input` tokens each time. Undefined without a price. */
export const hundredReplies=(offer:ModelOffer,input:number)=>isPriced(offer)?
  (offer.input!*input+offer.output!*usualChat.output)*100/1e6:undefined
export function costLabel(offer:ModelOffer,input:number,t:(en:string,pt:string)=>string){
  const cost=hundredReplies(offer,input)
  if(cost===undefined)return ''
  if(cost===0)return t('free','grátis')
  if(cost<.01)return t('under US$ 0.01','menos de US$ 0,01')
  return '≈ US$ '+cost.toLocaleString(t('en-US','pt-BR'),{minimumFractionDigits:2,maximumFractionDigits:2})
}

/** Asks the provider of a saved connection which models it serves. It writes nothing and generates nothing. */
export async function fetchOffers(id:string){
  const {key,revision}=await api<Pick<Review,'key'|'revision'>>('live/models/review',id)
  return api<ModelOffer[]>('live/models/confirm',{key,revision})
}

/** The owner allowed listing, and the key it needs is saved. */
export const canList=(profile:SavedConnection|undefined)=>!!profile?.discovery&&(profile.auth!=='required'||profile.provisioned)

// Lists stay for as long as the page is open, so choosing again does not ask the provider again.
const lists=new Map<string,Promise<ModelOffer[]>>()
export const listKey=(profile:SavedConnection)=>JSON.stringify([profile.id,profile.base,profile.protocol,profile.credentialRef,profile.provisioned])
export const listed=(profile:SavedConnection)=>lists.has(listKey(profile))
export function offersOf(profile:SavedConnection,again=false){
  const key=listKey(profile),known=again?undefined:lists.get(key)
  if(known)return known
  const list=fetchOffers(profile.id)
  lists.set(key,list)
  list.catch(()=>{if(lists.get(key)===list)lists.delete(key)})
  return list
}
