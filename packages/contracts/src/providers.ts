import type {ModelOffer} from '@tavern/core/models'
import type {Connection} from './index.ts'

export type {ModelOffer}

/** Wire protocol Tavern speaks to the endpoint. A profile without one uses OpenAI-compatible Chat Completions. */
export type ProviderProtocol=NonNullable<Connection['protocol']>
/** A provider's own API: available ones are offered as a protocol choice; planned ones are only described. */
export type NativeProtocol={api:'anthropic-messages'|'gemini-generate-content';status:'available'}
export type ProviderGroup='cloud'|'local'|'custom'

export type ProviderPreset={
  id:string
  name:string
  group:ProviderGroup
  /** Default protocol for a new profile. */
  protocol:ProviderProtocol
  /** Protocols the owner may choose between, when there is more than one. */
  protocols?:readonly ProviderProtocol[]
  /** Default endpoint. Empty for a custom endpoint. Always editable. */
  base:string
  /** Endpoints for protocols whose API lives elsewhere than the default base. */
  bases?:Partial<Record<ProviderProtocol,string>>
  auth:Connection['auth']
  /** Illustrative model ID for the placeholder; never saved automatically. */
  example:string
  /**
   * Models to suggest after the list loads, best first: free or low-cost choices that suit roleplay. Only one
   * the provider actually lists is offered, and only as a button the owner presses; nothing is saved for them.
   */
  suggested?:readonly string[]
  native?:NativeProtocol
  /** Short localized hint shown under the provider picker. */
  note?:{en:string;pt:string}
}


/** Defaults only populate the form. Saved profiles keep their own base URL, authentication and model. */
export const providerPresets:readonly ProviderPreset[]=[
  {id:'openai',name:'OpenAI',group:'cloud',protocol:'openai-compatible',base:'https://api.openai.com/v1',auth:'required',example:'gpt-4.1-mini',suggested:['gpt-4.1-mini','gpt-4o-mini']},
  {id:'openrouter',name:'OpenRouter',group:'cloud',protocol:'openai-compatible',base:'https://openrouter.ai/api/v1',auth:'required',
    example:'anthropic/claude-sonnet-4.5',suggested:['openrouter/free','deepseek/deepseek-chat-v3-0324:free','deepseek/deepseek-chat']},
  {id:'deepseek',name:'DeepSeek',group:'cloud',protocol:'openai-compatible',base:'https://api.deepseek.com/v1',auth:'required',example:'deepseek-chat',suggested:['deepseek-chat']},
  {id:'mistral',name:'Mistral',group:'cloud',protocol:'openai-compatible',base:'https://api.mistral.ai/v1',auth:'required',example:'mistral-large-latest',suggested:['mistral-small-latest','mistral-large-latest']},
  {id:'groq',name:'Groq',group:'cloud',protocol:'openai-compatible',base:'https://api.groq.com/openai/v1',auth:'required',
    example:'llama-3.3-70b-versatile',suggested:['llama-3.3-70b-versatile']},
  {id:'nvidia',name:'NVIDIA NIM',group:'cloud',protocol:'openai-compatible',base:'https://integrate.api.nvidia.com/v1',auth:'required',
    example:'meta/llama-3.3-70b-instruct',suggested:['deepseek-ai/deepseek-v3.1','meta/llama-3.3-70b-instruct']},
  {id:'anthropic',name:'Anthropic',group:'cloud',protocol:'anthropic-messages',protocols:['anthropic-messages','openai-compatible'],
    base:'https://api.anthropic.com/v1',auth:'required',example:'claude-sonnet-4-5',suggested:['claude-sonnet-4-5','claude-haiku-4-5'],native:{api:'anthropic-messages',status:'available'}},
  {id:'gemini',name:'Google Gemini',group:'cloud',protocol:'gemini-generate-content',protocols:['gemini-generate-content','openai-compatible'],
    base:'https://generativelanguage.googleapis.com/v1beta',bases:{'openai-compatible':'https://generativelanguage.googleapis.com/v1beta/openai'},
    auth:'required',example:'gemini-3.6-flash',suggested:['gemini-3.6-flash','gemini-2.5-flash'],native:{api:'gemini-generate-content',status:'available'}},
  {id:'koboldcpp',name:'KoboldCpp',group:'local',protocol:'openai-compatible',base:'http://127.0.0.1:5001/v1',auth:'keyless',example:'koboldcpp'},
  {id:'ollama',name:'Ollama',group:'local',protocol:'openai-compatible',base:'http://127.0.0.1:11434/v1',auth:'keyless',example:'llama3.2'},
  {id:'lmstudio',name:'LM Studio',group:'local',protocol:'openai-compatible',base:'http://127.0.0.1:1234/v1',auth:'keyless',example:'local-model'},
  {id:'llamacpp',name:'llama.cpp server',group:'local',protocol:'openai-compatible',base:'http://127.0.0.1:8080/v1',auth:'keyless',example:'local-model'},
  {id:'custom',name:'Custom endpoint',group:'custom',protocol:'openai-compatible',base:'',auth:'required',example:'model-id'},
]

/** The default endpoint of a preset for one protocol. */
export const presetBase=(preset:ProviderPreset,protocol:ProviderProtocol)=>preset.bases?.[protocol]??preset.base

/**
 * The model to offer after discovery: the first suggestion the provider lists (also as `models/<id>` for Gemini),
 * or the only model a backend serves (common for local servers). Undefined when nothing fits.
 */
export function suggestModel(preset:ProviderPreset,listed:readonly string[]):string|undefined{
  const names=new Set(listed)
  for(const id of preset.suggested??[])for(const name of [id,'models/'+id])if(names.has(name))return name
  return listed.length===1?listed[0]:undefined
}

export const modelOrders=['provider','name','price'] as const
export type ModelOrder=typeof modelOrders[number]
export const isPriced=(offer:ModelOffer)=>offer.input!==undefined&&offer.output!==undefined
export const isFree=(offer:ModelOffer)=>offer.input===0&&offer.output===0
/**
 * Orders a model list. By price, free models come first, then the lowest input price (the whole chat is sent on
 * every message, so input is most of the cost), then the lowest output price; models without a price go last.
 */
export function sortModels(offers:readonly ModelOffer[],order:ModelOrder):ModelOffer[]{
  if(order==='provider')return [...offers]
  const byName=(a:ModelOffer,b:ModelOffer)=>a.id.localeCompare(b.id,'en')
  if(order==='name')return [...offers].sort(byName)
  return [...offers].sort((a,b)=>Number(isPriced(b))-Number(isPriced(a))||Number(isFree(b))-Number(isFree(a))||
    (a.input??0)-(b.input??0)||(a.output??0)-(b.output??0)||byName(a,b))
}

const byId=new Map(providerPresets.map(preset=>[preset.id,preset]))
export function providerPreset(id:string):ProviderPreset{return byId.get(id)??byId.get('custom')!}

const loopbackHosts=new Set(['127.0.0.1','localhost','[::1]'])
/** Infer the preset from a saved base URL, so existing profiles need no new field. Unknown URLs are custom. */
export function detectProvider(base:string):ProviderPreset{
  const trimmed=base.trim().replace(/\/+$/,'')
  if(!trimmed)return providerPreset('custom')
  const exact=providerPresets.find(preset=>preset.base&&(preset.base===trimmed||Object.values(preset.bases??{}).includes(trimmed)))
  if(exact)return exact
  let url:URL
  try{url=new URL(trimmed)}catch{return providerPreset('custom')}
  // Local backends are matched by port, whichever loopback spelling the owner used.
  if(url.protocol==='http:'&&loopbackHosts.has(url.hostname)){
    const local=providerPresets.find(preset=>preset.group==='local'&&new URL(preset.base).port===url.port)
    return local??providerPreset('custom')
  }
  return providerPresets.find(preset=>preset.group==='cloud'&&new URL(preset.base).host===url.host)??providerPreset('custom')
}
