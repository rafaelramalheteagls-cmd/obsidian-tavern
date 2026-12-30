import {TextArea} from './TextArea.tsx'
import {useEffect,useState} from 'react'
import {chatScenarioLimit,type CharacterEditor} from '@tavern/contracts'
import {api} from './api.ts'
import {Modal} from './Modal.tsx'
import type {Translator} from './workspace.tsx'

/** Where the story takes place in this chat, in place of the scenario of the card. The card stays as it is. */
export function ChatScenario({character,scenario,session,configuration,t,blocked,saving,reload,close}:{
  /** Whose card has the usual scenario; none in a group, where the text is for everyone. */
  character:{id:string;revision:string}|undefined;scenario:string|undefined;session:string;configuration:string;t:Translator;blocked:boolean
  saving:(value:boolean)=>void;reload:()=>Promise<unknown>;close:()=>void
}){
  const [card,setCard]=useState<string|undefined>(character?undefined:'')
  const [draft,setDraft]=useState<string>()
  const [busy,setBusy]=useState(false)
  const [error,setError]=useState('')
  useEffect(()=>{
    if(!character)return
    let alive=true
    void api<CharacterEditor>('characters/'+encodeURIComponent(character.id)+'?revision='+encodeURIComponent(character.revision))
      .then(value=>{if(alive)setCard(value.revision.fields.scenario)},()=>{if(alive)setCard('')})
    return()=>{alive=false}
  },[])
  const start=scenario??card??'',text=draft??start,changed=text.trim()!==start.trim()
  async function save(value:string|null){
    if(busy||blocked)return
    setBusy(true);saving(true);setError('')
    try{
      await api('sessions/scenario',{session,expectedConfiguration:configuration,scenario:value})
      await reload()
      close()
    }catch(failure){
      const code=failure instanceof Error?failure.message:''
      setError(code==='stale'?t('The chat changed meanwhile. Your text is still here; save it again.','A conversa mudou nesse meio tempo. Seu texto continua aqui; salve de novo.'):
        code==='session-busy'?t('Wait for the reply before saving.','Aguarde a resposta antes de salvar.'):
        t('The scenario could not be saved. Your text is still here.','Não foi possível salvar o cenário. Seu texto foi mantido.'))
      if(code==='stale')await reload().catch(()=>undefined)
      setBusy(false)
    }finally{saving(false)}
  }
  const leave=()=>{if(!changed||window.confirm(t('Discard the changes to the scenario?','Descartar as mudanças no cenário?')))close()}
  return <Modal title={t('Scenario of this chat','Cenário desta conversa')} close={leave} busy={busy} className="newChat guideReply">
    <p>{character?t('Where and why the story happens, only in this chat. The card of the character does not change.','Onde e por que a história acontece, só nesta conversa. A ficha do personagem não muda.'):
      t('Where and why the story happens, only in this chat. It takes the place of the scenario of every character.','Onde e por que a história acontece, só nesta conversa. Ele fica no lugar do cenário de todos os personagens.')}
      {' '}{t('It is for the next replies; the messages there are stay as they are.','Vale para as próximas respostas; as mensagens que já existem ficam como estão.')}</p>
    {error&&<p role="alert" className="notice">{error}</p>}
    <TextArea t={t} className="guideText scenarioText" rows={6} dir="auto" maxLength={chatScenarioLimit} readOnly={busy||card===undefined} label={t('Scenario','Cenário')} value={text}
      placeholder={t('Example: a mountain village cut off by snow, a hundred years later.','Exemplo: uma vila na montanha isolada pela neve, cem anos depois.')} onChange={event=>setDraft(event.target.value)}/>
    {scenario!==undefined&&<button type="button" className="outline scenarioBack" disabled={busy||blocked} onClick={()=>void save(null)}>
      {character?t('Use the scenario of the card again','Voltar ao cenário da ficha'):t('Use the scenarios of the cards again','Voltar aos cenários das fichas')}</button>}
    <div className="end"><button type="button" disabled={busy} onClick={leave}>{t('Cancel','Cancelar')}</button>
      <button type="button" className="primary" disabled={busy||blocked||!changed||!text.trim()} onClick={()=>void save(text.trim())}>{t('Save','Salvar')}</button></div>
  </Modal>
}
