import {TextArea} from './TextArea.tsx'
import {useEffect,useRef,useState} from 'react'
import type {CharacterDraft} from '@tavern/contracts'
import {api} from './api.ts'
import type {Translator} from './workspace.tsx'

const draftError=(error:unknown,t:Translator)=>({
  'authorization-required':t('The AI connection is off or not ready. Check API Connections.','A conexão com a IA está desligada ou incompleta. Confira as Conexões de API.'),
  'budget-exhausted':t('The access limit you set for this connection was reached.','O limite de acesso definido para esta conexão foi atingido.'),
  'operation-not-authorized':t('The access you set for this connection does not allow this.','O acesso definido para esta conexão não permite isto.'),
  'credential-unavailable':t('This connection needs an API key.','Esta conexão precisa de uma chave de API.'),
  'model-required':t('Choose a model for this connection first.','Escolha antes um modelo para esta conexão.'),
  'context-overflow':t('The connection\'s token limits are too small for this. Raise them or shorten the description.','Os limites de tokens da conexão são pequenos demais. Aumente-os ou encurte a descrição.'),
  'session-busy':t('Another reply is being written. Wait for it to finish.','Outra resposta está sendo escrita. Aguarde terminar.'),
  'reasoning-only':t('The model spent the whole response limit thinking. In API Connections, lower the Reasoning effort or raise the Response limit, or choose another model.','O modelo gastou todo o limite de resposta pensando. Nas Conexões de API, diminua o Esforço de raciocínio ou aumente o Limite da resposta, ou escolha outro modelo.'),
  'unusable-draft':t('The reply was not a usable character. Try again or choose another model.','A resposta não formou um personagem utilizável. Tente de novo ou escolha outro modelo.'),
  empty:t('The model sent an empty reply. Try again.','O modelo enviou uma resposta vazia. Tente de novo.'),
  timeout:t('The provider took too long to answer.','O provedor demorou demais para responder.'),
  'rate-limit':t('The provider limited the request. Wait a little and try again.','O provedor limitou a solicitação. Aguarde um pouco e tente de novo.'),
  quota:t('The provider reports no quota or credit left.','O provedor informou que não há cota ou crédito.'),
  permission:t('The provider refused the key or the model.','O provedor recusou a chave ou o modelo.')
}[error instanceof Error?error.message:'']??t('The character could not be written. Check the connection and try again.','Não foi possível escrever o personagem. Confira a conexão e tente de novo.'))

/** Sends a short idea to the selected connection and hands back an unsaved draft for review. */
export function DescribeCharacter({t,language,connection,onConnect,idea,setIdea,onDraft}:{
  t:Translator;language:string;connection?:string|undefined;onConnect:()=>void
  idea:string;setIdea:(value:string)=>void;onDraft:(draft:CharacterDraft)=>void
}){
  const [error,setError]=useState('')
  const [writing,setWriting]=useState(false)
  const running=useRef<AbortController>(undefined)
  // Leaving the panel cancels the request, so a late draft never replaces other work.
  useEffect(()=>()=>running.current?.abort(),[])
  async function write(){
    if(running.current)return
    const controller=running.current=new AbortController()
    setWriting(true);setError('')
    try{
      const draft=await api<CharacterDraft>('characters/draft',{description:idea,language:language==='pt-BR'?'pt-BR':'en'},controller.signal)
      if(!controller.signal.aborted)onDraft(draft)
    }catch(e){if(!controller.signal.aborted)setError(draftError(e,t))}
    finally{running.current=undefined;setWriting(false)}
  }
  return <section id="describe-character" className="starterCharacters" aria-labelledby="describe-character-title">
    <h3 id="describe-character-title">{t('Create from a description','Criar a partir de uma descrição')}</h3>
    {connection?<form className="describeCharacter" onSubmit={event=>{event.preventDefault();void write()}}>
      <label className="editorField"><span>{t('Who is this character?','Quem é este personagem?')}</span>
        <TextArea t={t} label={t('Who is this character?','Quem é este personagem?')} autoFocus value={idea} maxLength={4000} disabled={writing} onChange={event=>setIdea(event.target.value)}
          placeholder={t('A retired lighthouse keeper who talks to the sea, grumpy but kind…','Uma faroleira aposentada que conversa com o mar, rabugenta mas gentil…')}/></label>
      <p>{t('Sends one request to','Envia uma solicitação para')} {connection}. {t('You review the result before anything is saved.','Você revisa o resultado antes de salvar.')}</p>
      <div className="libraryActions">
        <button className="primary" disabled={writing||!idea.trim()}>{writing?t('Writing…','Escrevendo…'):t('Write character','Escrever personagem')}</button>
        {writing&&<button className="outline" type="button" onClick={()=>running.current?.abort()}>{t('Cancel','Cancelar')}</button>}
      </div>
      {writing&&<p role="status">{t('The AI is writing the character. This can take a minute.','A IA está escrevendo o personagem. Pode levar um minuto.')}</p>}
    </form>:<>
      <p>{t('This needs a connected AI.','Isto precisa de uma IA conectada.')}</p>
      <button className="primary" onClick={onConnect}>{t('Connect an AI','Conectar uma IA')}</button>
    </>}
    {error&&<p className="notice" role="alert">{error}</p>}
  </section>
}
