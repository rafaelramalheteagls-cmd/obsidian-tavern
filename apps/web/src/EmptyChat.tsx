import type {ReactNode} from 'react'
import {Icon} from './icons.tsx'
import type {Translator} from './workspace.tsx'

/** The chat page while there is no chat, on a new install or after the last one is deleted. */
export function EmptyChat({t,toolbar,controls,message,connected,busy,onCharacter,onExample,onConnect}:{
  t:Translator;toolbar:ReactNode;controls:ReactNode;message:ReactNode;connected:boolean;busy:boolean
  onCharacter:()=>void;onExample:()=>void;onConnect:()=>void
}){
  return <main className="workspace">
    <header className="tavernHeader">{toolbar}<h1 className="truncate">{t('Chats','Conversas')}</h1>{controls}</header>
    <div className="feed"><div className="inner emptyChat">
      {message}
      <Icon name="chat"/>
      <h2>{t('No chats yet','Nenhuma conversa ainda')}</h2>
      <p>{t('Choose a character to start a story, or open the example to see how versions and branches work.',
        'Escolha um personagem para começar uma história, ou abra o exemplo para ver como funcionam as versões e as ramificações.')}</p>
      <div className="libraryActions">
        <button type="button" className="primary" disabled={busy} onClick={onCharacter}>{t('Choose a character','Escolher um personagem')}</button>
        <button type="button" className="outline" disabled={busy} onClick={onExample}>{t('See the example','Ver o exemplo')}</button>
        {!connected&&<button type="button" className="outline" disabled={busy} onClick={onConnect}>{t('Connect an AI','Conectar uma IA')}</button>}
      </div>
    </div></div>
  </main>
}
