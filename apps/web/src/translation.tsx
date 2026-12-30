import {useCallback,useEffect,useMemo,useRef,useState} from 'react'
import type {MessageTranslation} from '@tavern/contracts'
import {api} from './api.ts'
import type {Translator} from './workspace.tsx'

/** A message changes under the same id only by a correction, which has its own version, so a translation is good until the app closes. The chat itself never holds one. */
const saved=new Map<string,string[]>()
const opening='opening'

export type TranslateState='idle'|'working'|'shown'
export type MessageTranslations={
  language:string;state:(message:string|null)=>TranslateState;texts:(message:string|null)=>string[]|undefined;error:(message:string|null)=>string|undefined
  toggle:(message:string|null)=>void;busy:boolean
}

/** Translations of the open chat into `language`. `opened` changes with the text of the opening message. */
export function useMessageTranslations(branch:string|undefined,language:string,opened:string|undefined,history:readonly {id:string;edited?:{version:string}}[]|undefined,t:Translator):MessageTranslations{
  const [shown,setShown]=useState<ReadonlySet<string>>(new Set())
  const [working,setWorking]=useState<string>()
  const [problem,setProblem]=useState<{message:string;text:string}>()
  const request=useRef<AbortController>(undefined)
  const corrections=useMemo(()=>new Map(history?.flatMap(({id,edited})=>edited?[[id,edited.version]]:[])),[history])
  const keyOf=useCallback((message:string)=>JSON.stringify([language,message===opening?[branch,opened]:corrections.get(message)??message]),[language,branch,opened,corrections])
  useEffect(()=>{
    setShown(new Set());setProblem(undefined)
    return()=>{request.current?.abort();request.current=undefined;setWorking(undefined)}
  },[branch,language])
  const toggle=useCallback((target:string|null)=>{
    const message=target??opening,key=keyOf(message)
    const show=(on:boolean)=>setShown(current=>{
      const next=new Set(current)
      if(on)next.add(message);else next.delete(message)
      return next
    })
    setProblem(undefined)
    if(request.current){
      if(working===message){request.current.abort();request.current=undefined;setWorking(undefined)}
      return
    }
    if(shown.has(message)&&saved.has(key)){show(false);return}
    if(saved.has(key)){show(true);return}
    if(!branch)return
    const controller=request.current=new AbortController()
    setWorking(message)
    void api<MessageTranslation>('sessions/translate',{branch,message:target,language},controller.signal).then(({texts})=>{
      saved.set(key,texts)
      if(!controller.signal.aborted)show(true)
    },(error:unknown)=>{
      if(controller.signal.aborted)return
      const code=error instanceof Error?error.message:''
      setProblem({message,text:
        code==='session-busy'?t('Wait for the current request to finish, then try again.','Espere o pedido atual terminar e tente de novo.'):
        code==='interrupted'?t('The translation was stopped. Try again.','A tradução foi interrompida. Tente de novo.'):
        code==='context-overflow'?t('This message is too long for the connected AI to translate.','Esta mensagem é longa demais para a IA conectada traduzir.'):
        code==='no-prose'?t('There is no story text to translate here.','Não há texto da história para traduzir aqui.'):
        ['authorization-required','model-required','credential-unavailable','budget-exhausted','operation-not-authorized'].includes(code)?
          t('Connect an AI and check its request limits first.','Primeiro conecte uma IA e confira os limites de pedidos.'):
        ['rate-limit','quota'].includes(code)?t('The AI service has reached a limit. Try again later.','O serviço de IA atingiu um limite. Tente mais tarde.'):
        code==='unusable-translation'?t('The AI did not return a usable translation. Try again.','A IA não devolveu uma tradução utilizável. Tente de novo.'):
        t('The message could not be translated. Try again.','Não foi possível traduzir a mensagem. Tente de novo.')})
    }).finally(()=>{
      if(request.current!==controller)return
      request.current=undefined;setWorking(undefined)
    })
  },[branch,language,keyOf,shown,working,t])
  return useMemo(()=>{
    const texts=(target:string|null)=>{
      const message=target??opening
      return shown.has(message)?saved.get(keyOf(message)):undefined
    }
    return {language,texts,toggle,busy:working!==undefined,
      state:target=>working===(target??opening)?'working':texts(target)?'shown':'idle',
      error:target=>problem?.message===(target??opening)?problem.text:undefined}
  },[language,shown,working,problem,keyOf,toggle])
}

export const translateLabel=(state:TranslateState,t:Translator)=>
  state==='working'?t('Stop translating','Parar tradução'):state==='shown'?t('Hide translation','Ocultar tradução'):t('Translate','Traduzir')

/** What is going on with a translation, under its message. */
export function TranslationNote({translations,message,t}:{translations:MessageTranslations;message:string|null;t:Translator}){
  const state=translations.state(message),error=translations.error(message)
  return <>
    <small className="translationNote" role="status">{state==='working'?t('Translating…','Traduzindo…'):
      state==='shown'?translations.language==='pt-BR'?
        t('Translated into Portuguese by AI. The AI still reads the original.','Traduzido para o português por IA. A IA continua lendo o original.'):
        t('Translated into English by AI. The AI still reads the original.','Traduzido para o inglês por IA. A IA continua lendo o original.'):''}</small>
    {error&&<p className="translationNote" role="alert">{error}</p>}
  </>
}
