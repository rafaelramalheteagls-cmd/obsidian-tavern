import {useCallback,useEffect,useMemo,useRef,useState} from 'react'
import type {WorkspacePreferences} from '@tavern/contracts'
import {phoneApp} from './platform.ts'
import {languageOf,spokenLanguages,spokenText,type SpokenLanguage} from './spoken-text.ts'
import type {PreferenceUpdate,Translator} from './workspace.tsx'

export type Voice={id:string;name:string;language:string}
type Reading={texts:string[];voice:string;rate:number}
type Outcome='done'|'failed'
/** The voices of the device. Every one works on the device: a voice that sends the text away is never offered. */
type Speaker={voices:()=>Promise<Voice[]>;speak:(reading:Reading,ended:(outcome:Outcome)=>void)=>void;stop:()=>void}

let current:SpeechSynthesisUtterance[]=[]
const computer:Speaker={
  async voices(){
    const synth=globalThis.speechSynthesis
    if(!synth)return []
    // The list comes a moment after the page asks for it for the first time.
    if(!synth.getVoices().length)await new Promise<void>(ready=>{
      const done=()=>{clearTimeout(late);synth.removeEventListener('voiceschanged',done);ready()}
      const late=setTimeout(done,1500)
      synth.addEventListener('voiceschanged',done)
    })
    return synth.getVoices().filter(voice=>voice.localService).map(voice=>({id:voice.voiceURI,language:voice.lang,
      name:voice.name.replace(/^Microsoft /,'').replace(/ - .*$/,'')}))
  },
  speak({texts,voice,rate},ended){
    const synth=globalThis.speechSynthesis,chosen=synth.getVoices().find(item=>item.localService&&item.voiceURI===voice)
    synth.cancel()
    if(!chosen){ended('failed');return}
    const mine=current=texts.map(text=>Object.assign(new SpeechSynthesisUtterance(text),{voice:chosen,lang:chosen.lang,rate}))
    const settle=(outcome:Outcome)=>{if(current===mine){current=[];ended(outcome)}}
    for(const item of mine)item.onerror=()=>{if(current===mine){settle('failed');synth.cancel()}}
    mine.at(-1)!.onend=()=>settle('done')
    for(const item of mine)synth.speak(item)
  },
  stop(){current=[];globalThis.speechSynthesis?.cancel()}
}
const speaker=()=>globalThis.tavernVoice??computer

export function pickVoice(voices:readonly Voice[],language:SpokenLanguage,chosen:string|undefined){
  const tag=(voice:Voice)=>voice.language.replace('_','-').toLowerCase()
  const fit=voices.filter(voice=>tag(voice).split('-')[0]===language)
  return fit.find(voice=>voice.id===chosen)??fit.find(voice=>tag(voice)===(language==='pt'?'pt-br':'en-us'))??fit[0]
}
const noVoice=(language:SpokenLanguage,t:Translator)=>{
  const name=language==='pt'?t('Portuguese','português'):t('English','inglês')
  return phoneApp()?t('This phone has no voice in '+name+' that works on the device. Add one in the Android text-to-speech settings.',
    'Este celular não tem uma voz em '+name+' que funcione no aparelho. Adicione uma nas configurações de conversão de texto em voz do Android.'):
    t('This computer has no voice in '+name+'. Add one in the Windows speech settings.','Este computador não tem uma voz em '+name+'. Adicione uma nas configurações de fala do Windows.')
}
const failure=(t:Translator)=>t('The voice stopped working. Try again.','A voz parou de funcionar. Tente de novo.')

export type ReadAloud={reading:(message:string)=>boolean;error:(message:string)=>string|undefined
  toggle:(message:string,parts:readonly string[],language?:SpokenLanguage)=>void}
/** Reads one message at a time. Another message, another chat or leaving the chat stops it. */
export function useReadAloud(branch:string|undefined,open:boolean,settings:WorkspacePreferences['speech'],fallback:SpokenLanguage,t:Translator):ReadAloud{
  const [active,setActive]=useState<string>()
  const [problem,setProblem]=useState<{message:string;text:string}>()
  const turn=useRef(0)
  const stop=useCallback(()=>{turn.current++;speaker().stop();setActive(undefined)},[])
  useEffect(()=>{
    setProblem(undefined)
    if(!open)return
    window.addEventListener('pagehide',stop)
    return()=>{window.removeEventListener('pagehide',stop);stop()}
  },[branch,open,stop])
  const toggle=useCallback((message:string,parts:readonly string[],language?:SpokenLanguage)=>{
    stop();setProblem(undefined)
    if(active===message)return
    const mine=turn.current,fail=(text:string)=>{if(turn.current===mine){setActive(undefined);setProblem({message,text})}}
    const texts=spokenText(parts)
    if(!texts.length){fail(t('There is no story text to read here.','Não há texto da história para ler aqui.'));return}
    setActive(message)
    const spoken=language??languageOf(texts.join(' '),fallback)
    void speaker().voices().then(voices=>{
      if(turn.current!==mine)return
      const voice=pickVoice(voices,spoken,settings?.voices?.[spoken])
      if(!voice){fail(noVoice(spoken,t));return}
      speaker().speak({texts,voice:voice.id,rate:settings?.rate??1},outcome=>{
        if(turn.current!==mine)return
        if(outcome==='failed')fail(failure(t));else setActive(undefined)
      })
    }).catch(()=>fail(failure(t)))
  },[active,settings,fallback,stop,t])
  return useMemo(()=>({reading:message=>active===message,toggle,error:message=>problem?.message===message?problem.text:undefined}),[active,problem,toggle])
}
export const listenLabel=(reading:boolean,t:Translator)=>reading?t('Stop reading','Parar de ler'):t('Listen','Ouvir')

const rates=[.75,1,1.25,1.5,2]
/** The voice of each language and the speed, in Settings. */
export function VoiceSettings({settings,update,shown,t}:{settings:WorkspacePreferences['speech'];update:PreferenceUpdate;shown:boolean;t:Translator}){
  const [voices,setVoices]=useState<Voice[]>()
  const [problem,setProblem]=useState('')
  useEffect(()=>{
    if(!shown)return
    let alive=true
    void speaker().voices().then(list=>{if(alive)setVoices(list)},()=>{if(alive)setVoices([])})
    return()=>{alive=false;speaker().stop()}
  },[shown])
  const save=(change:NonNullable<WorkspacePreferences['speech']>)=>update('speech',{...settings,...change})
  const names={pt:t('Portuguese voice','Voz em português'),en:t('English voice','Voz em inglês')}
  return <>
    <h3>{t('Listen to messages','Ouvir as mensagens')}</h3>
    <p>{t('The Listen button of a message reads its story with a voice of this device. Nothing is sent to the internet or to the AI.',
      'O botão Ouvir de uma mensagem lê a história com uma voz deste aparelho. Nada é enviado para a internet nem para a IA.')}</p>
    {spokenLanguages.map(language=>{
      const own=voices?.filter(voice=>voice.language.toLowerCase().startsWith(language))??[],chosen=settings?.voices?.[language]
      return <div className="voiceChoice" key={language}>
        <label>{names[language]}<select aria-label={names[language]} disabled={!own.length} value={own.some(voice=>voice.id===chosen)?chosen:''}
          onChange={event=>{
            const {[language]:_old,...others}=settings?.voices??{}
            save({voices:{...others,...(event.target.value?{[language]:event.target.value}:{})}})
          }}>
          <option value="">{own.length?t('Automatic','Automática'):voices?t('None on this device','Nenhuma neste aparelho'):t('Loading…','Carregando…')}</option>
          {own.map((voice,index)=><option key={voice.id} value={voice.id}>{(phoneApp()?t('Voice ','Voz ')+(index+1):voice.name)+' · '+voice.language.replace('_','-')}</option>)}
        </select></label>
        <button type="button" className="outline" disabled={!own.length} aria-label={t('Try it: ','Testar: ')+names[language]} onClick={()=>{
          const voice=pickVoice(own,language,chosen)
          setProblem('')
          if(voice)speaker().speak({texts:[language==='pt'?'A lanterna azul marca a travessia. "Você demorou", ela diz, e sorri.':'The blue lantern marks the crossing. "You are late," she says, and smiles.'],voice:voice.id,rate:settings?.rate??1},
            outcome=>setProblem(outcome==='failed'?failure(t):''))
        }}>{t('Try it','Testar')}</button>
      </div>
    })}
    <label>{t('Reading speed','Velocidade da leitura')}<select aria-label={t('Reading speed','Velocidade da leitura')} value={settings?.rate??1} onChange={event=>save({rate:Number(event.target.value)})}>
      {rates.map(rate=><option key={rate} value={rate}>{rate.toLocaleString(t('en','pt-BR'))}×{rate===1?' · '+t('Normal','Normal'):''}</option>)}</select></label>
    {problem&&<p role="alert">{problem}</p>}
  </>
}
