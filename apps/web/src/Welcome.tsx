import {useState,useEffect,useRef} from 'react'
import {providerPresets} from '@tavern/contracts'
import {Modal} from './Modal.tsx'
import {phoneApp} from './platform.ts'
import type {Translator} from './workspace.tsx'
import './welcome.css'

type Path='example'|'connect'|'import'|'backup'

/** First-run guide: pick a language, then one way in. Every choice can be changed later in Settings. */
export function Welcome({t,language,setLanguage,choose,connect,skip,providersOnly=false}:{
  t:Translator;language:string;setLanguage:(value:string)=>void
  choose:(path:Exclude<Path,'connect'>)=>void;connect:(provider:string)=>void;skip:()=>void
  /** Shows only the list of AI services, for connecting one later. */
  providersOnly?:boolean
}){
  const [step,setStep]=useState<'start'|'providers'>(providersOnly?'providers':'start')
  const title=step==='start'?t('Welcome to Obsidian Tavern','Boas-vindas ao Obsidian Tavern'):t('Choose your AI','Escolha sua IA')
  const paths:{id:Path;title:string;text:string;icon:string}[]=[
    {id:'example',icon:'✦',title:t('See an example','Ver um exemplo'),
      text:t('A short story, already written, with versions to compare. No account or key needed.','Uma história curta, já escrita, com versões para comparar. Sem conta e sem chave.')},
    {id:'connect',icon:'⚡',title:t('Connect an AI','Conectar uma IA'),
      text:phoneApp()?t('Use an online service with an API key.','Use um serviço online com chave de API.'):
        t('Use an online service with an API key, or a model running on this device.','Use um serviço online com chave de API, ou um modelo rodando neste aparelho.')},
    phoneApp()?{id:'import',icon:'⇪',title:t('Bring a character','Trazer um personagem'),
      text:t('Import a card file in PNG or JSON, as SillyTavern saves them.','Importe um arquivo de ficha em PNG ou JSON, como o SillyTavern salva.')}:
    {id:'import',icon:'⇪',title:t('Bring my SillyTavern data','Trazer meus dados do SillyTavern'),
      text:t('Import characters, lorebooks, personas and chats. SillyTavern is not changed.','Importe personagens, lorebooks, personas e chats. O SillyTavern não é alterado.')},
  ]
  const cloud=providerPresets.filter(item=>item.group==='cloud')
  const local=phoneApp()?[]:providerPresets.filter(item=>item.group==='local')
  const provider=(item:typeof providerPresets[number])=>
    <button key={item.id} type="button" className="welcomeProvider" onClick={()=>connect(item.id)}>
      <strong>{item.name}</strong>
      {item.id==='openrouter'&&<em>{t('Good first choice','Boa primeira escolha')}</em>}
      <small>{item.group==='local'?t('Free. Start it on this device first.','Grátis. Abra o programa neste aparelho antes.'):
        item.id==='openrouter'?t('Many models with one API key.','Muitos modelos com uma só chave de API.'):t('Needs an API key.','Precisa de uma chave de API.')}</small>
    </button>
  const intro=useRef<HTMLParagraphElement>(null)
  // Opens on the greeting, not with the first choice already highlighted.
  useEffect(()=>{intro.current?.focus()},[])
  return <Modal title={title} close={skip} className="welcomeDialog">
    {step==='start'?<>
      <p ref={intro} tabIndex={-1} className="welcomeIntro">{t('Write stories with AI characters, keep every version of the story and see exactly what the model was told.',
        'Escreva histórias com personagens de IA, guarde todas as versões da história e veja exatamente o que o modelo recebeu.')}</p>
      <div className="welcomeLanguage" role="group" aria-label={t('Language','Idioma')}>
        <button type="button" aria-pressed={language==='en'} onClick={()=>setLanguage('en')}>English</button>
        <button type="button" aria-pressed={language==='pt-BR'} onClick={()=>setLanguage('pt-BR')}>Português (BR)</button>
      </div>
      <div className="welcomePaths">
        {paths.map(path=><button key={path.id} type="button" className="welcomePath"
          onClick={()=>path.id==='connect'?setStep('providers'):choose(path.id)}>
          <span aria-hidden="true">{path.icon}</span><strong>{path.title}</strong><small>{path.text}</small>
        </button>)}
      </div>
      <div className="end"><button type="button" className="outline" onClick={()=>choose('backup')}>{t('Restore a backup','Restaurar um backup')}</button>
        <button type="button" className="outline" onClick={skip}>{t("I'll explore on my own",'Vou explorar sozinho')}</button></div>
    </>:<>
      <p>{t('Pick where the AI runs. You can add more connections later in Settings.',
        'Escolha onde a IA vai rodar. Você pode adicionar outras conexões depois, em Configurações.')}</p>
      <h3>{t('Online services','Serviços online')}</h3>
      <div className="welcomeProviders">{cloud.map(provider)}</div>
      {local.length>0&&<><h3>{t('On this device','Neste aparelho')}</h3>
      <div className="welcomeProviders">{local.map(provider)}</div></>}
      <div className="end">
        {providersOnly?<button type="button" className="outline" onClick={skip}>{t('Close','Fechar')}</button>:
          <button type="button" className="outline" onClick={()=>setStep('start')}>{t('Back','Voltar')}</button>}
        <button type="button" className="outline" onClick={()=>connect('custom')}>{t('Other address','Outro endereço')}</button>
      </div>
    </>}
  </Modal>
}
