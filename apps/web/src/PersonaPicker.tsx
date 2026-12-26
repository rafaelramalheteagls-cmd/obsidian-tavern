import {useEffect,useState} from 'react'
import {personaOf,personaTitle,type PersonaCard,type PersonaLibrary,type PersonaSpeaker} from '@tavern/contracts'
import {api} from './api.ts'
import {assetUrl} from './CharacterEditor.tsx'
import {Icon} from './icons.tsx'
import {Modal} from './Modal.tsx'
import type {Translator} from './workspace.tsx'

const problems=(code:string,t:Translator)=>
  code==='stale'?t('The settings changed meanwhile. Try again.','A configuração mudou nesse meio tempo. Tente novamente.'):
  code==='session-busy'?t('Wait for the reply before changing your persona.','Aguarde a resposta antes de mudar sua persona.'):
  code==='unknown-persona'||code==='archived-persona'?t('This persona is no longer available.','Esta persona não está mais disponível.'):
  t('Your persona could not be changed.','Não foi possível mudar sua persona.')
/** With more personas than this a search field helps. */
const many=8

export function PersonaFace({persona}:{persona:Pick<PersonaCard,'name'|'avatar'>|null|undefined}){
  return <span className="newChatFace" aria-hidden="true">{persona?.avatar?<img src={assetUrl(persona.avatar)} alt=""/>:
    persona?[...persona.name][0]?.toLocaleUpperCase():<Icon name="persona"/>}</span>
}

/** Who the owner plays in this chat. One press changes it from the next message on. */
export function PersonaPicker({character,session,configuration,current,t,language,blocked,saving,reload,close,manage}:{
  /** Whose new chats can start with a persona of their own; none in a group. */
  character:{id:string;name:string}|undefined;session:string;configuration:string;current:PersonaSpeaker|null|undefined;t:Translator;language:string;blocked:boolean
  saving:(value:boolean)=>void;reload:()=>Promise<unknown>;close:()=>void
  /** Opens the persona library. */
  manage:()=>void
}){
  const [library,setLibrary]=useState<PersonaLibrary>()
  const [search,setSearch]=useState('')
  const [pending,setPending]=useState<string|null>()
  const [error,setError]=useState('')
  useEffect(()=>{
    let alive=true
    void api<PersonaLibrary>('personas').then(value=>{if(alive)setLibrary(value)},
      ()=>{if(alive)setError(t('Your personas could not be loaded.','Não foi possível carregar suas personas.'))})
    return()=>{alive=false}
  },[])
  const busy=pending!==undefined
  const newer=(item:PersonaCard)=>item.id===current?.id&&item.number>current.revision
  async function choose(persona:string|null){
    if(busy||blocked)return
    setPending(persona);saving(true);setError('')
    try{
      await api('sessions/persona',{session,expectedConfiguration:configuration,persona})
      await reload()
      close()
    }catch(failure){
      const code=failure instanceof Error?failure.message:''
      setError(problems(code,t))
      if(code==='stale')await reload().catch(()=>undefined)
      setPending(undefined)
    }finally{saving(false)}
  }
  const fixed=character&&library&&personaOf(library.personas,character.id)
  /** The choice on its way to the app: a persona, null for none. */
  const [linking,setLinking]=useState<string|null>()
  async function link(persona:string|null){
    if(!character||linking!==undefined)return
    setLinking(persona);setError('')
    try{setLibrary(await api<PersonaLibrary>('personas/connect',{character:character.id,persona}))}
    catch(failure){setError(problems(failure instanceof Error?failure.message:'',t))}finally{setLinking(undefined)}
  }
  const plain=(text:string)=>text.normalize('NFD').replace(/\p{M}/gu,'').toLowerCase()
  const personas=library?.personas.filter(item=>!item.archived).sort((a,b)=>personaTitle(a).localeCompare(personaTitle(b),language))??[]
  const shown=personas.filter(item=>plain(personaTitle(item)).includes(plain(search.trim())))
  return <Modal title={t('Who are you in this chat?','Quem é você nesta conversa?')} close={close} busy={busy} className="newChat">
    <p>{library&&!personas.length?t('You have no personas yet. A persona is your name and a short description the AI reads.',
      'Você ainda não tem personas. Uma persona é o seu nome e uma descrição curta que a IA lê.'):
      t('The change is for your next messages. The ones you sent stay as they are.','A troca vale para suas próximas mensagens. As que você já enviou ficam como estão.')}</p>
    {personas.length>many&&<input type="search" className="personaSearch" aria-label={t('Search personas','Buscar personas')} placeholder={t('Search personas','Buscar personas')}
      value={search} onChange={event=>setSearch(event.target.value)}/>}
    {error&&<p role="alert" className="notice">{error}</p>}
    {!library&&!error&&<p role="status">{t('Loading personas…','Carregando personas…')}</p>}
    {!!personas.length&&<ul className="newChatList personaChoices" aria-label={t('Personas','Personas')}>
      {shown.map(item=>{const using=item.id===current?.id;return <li key={item.id}>
        <button type="button" aria-pressed={using} aria-label={personaTitle(item)} disabled={busy||blocked} onClick={()=>using&&!newer(item)?close():void choose(item.id)}>
          <PersonaFace persona={item}/><strong>{item.name}{item.label&&<span className="personaLabel">{item.label}</span>}</strong>
          <small>{pending===item.id?t('Changing…','Trocando…'):newer(item)?t('In use, but edited since. Press to use the new version.','Em uso, mas editada depois. Toque para usar a versão nova.'):
            using?t('In use','Em uso'):item.description}</small>
        </button></li>})}
      {!search.trim()&&<li><button type="button" aria-pressed={current===null} disabled={busy||blocked} onClick={()=>current===null?close():void choose(null)}>
        <PersonaFace persona={null}/><strong>{t('No persona','Sem persona')}</strong>
        <small>{current===null?t('In use','Em uso'):t('The AI gets no description of you.','A IA não recebe uma descrição sua.')}</small></button></li>}
    </ul>}
    {!!personas.length&&!shown.length&&<p>{t('No persona found.','Nenhuma persona encontrada.')}</p>}
    {character&&(current||fixed)&&<div className="personaLink">
      {current&&<label className="fieldToggle"><input type="checkbox" checked={(linking===undefined?fixed?.id:linking)===current.id} disabled={busy||!library} onChange={event=>void link(event.target.checked?current.id:null)}/>
        {t('Always start new chats with','Sempre começar conversas novas com')} {character.name} {t('as','como')} {personaTitle(current)}</label>}
      {fixed&&fixed.id!==current?.id&&<small>{t('Today they start as','Hoje elas começam como')} {personaTitle(fixed)}.</small>}</div>}
    <div className="end"><button type="button" className="outline" disabled={busy} onClick={manage}>{t('Create or edit personas','Criar ou editar personas')}</button>
      <button type="button" className="outline" disabled={busy} onClick={close}>{t('Close','Fechar')}</button></div>
  </Modal>
}
