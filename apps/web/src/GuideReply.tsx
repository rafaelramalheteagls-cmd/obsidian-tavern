import {TextArea} from './TextArea.tsx'
import {useState} from 'react'
import {guidanceLimit} from '@tavern/contracts'
import {Modal} from './Modal.tsx'
import type {Translator} from './workspace.tsx'

/** Asks for another version of the last reply, with a request that is for that version only. */
export function GuideReply({initial,t,close,run}:{initial:string;t:Translator;close:()=>void;run:(guidance:string)=>void}){
  const [text,setText]=useState(initial)
  const ideas=[t('Shorter.','Mais curta.'),t('Longer, with more detail.','Mais longa, com mais detalhes.'),t('Do not speak or act for me.','Não fale nem aja por mim.'),
    t('More dialogue.','Mais diálogo.'),t('Take the scene another way.','Leve a cena para outro rumo.')]
  return <Modal title={t('What should change?','O que deve mudar?')} close={close} className="newChat guideReply">
    <p>{t('The AI writes the last reply again with your request. It is only for this version, and the one you have stays.',
      'A IA escreve a última resposta de novo seguindo seu pedido. Ele vale só para esta versão, e a resposta atual continua guardada.')}</p>
    <form onSubmit={event=>{event.preventDefault();if(text.trim())run(text.trim())}}>
      <TextArea t={t} autoFocus rows={3} className="guideText" maxLength={guidanceLimit} dir="auto" label={t('Your request','Seu pedido')} value={text} onChange={event=>setText(event.target.value)}/>
      <div className="guideIdeas" role="group" aria-label={t('Ideas','Ideias')}>{ideas.map(idea=><button key={idea} type="button" disabled={text.includes(idea)||text.length+idea.length+1>guidanceLimit}
        onClick={()=>setText(value=>(value.trim()?value.trimEnd()+' ':'')+idea)}>{idea}</button>)}</div>
      <div className="end"><button type="button" onClick={close}>{t('Cancel','Cancelar')}</button>
        <button className="primary" disabled={!text.trim()}>{t('Regenerate','Regenerar')}</button></div>
    </form>
  </Modal>
}
