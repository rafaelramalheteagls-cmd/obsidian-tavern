import {personaTitle,type Catalog,type View} from '@tavern/contracts'
import type {EngineContext} from './EngineWorkspace.tsx'
import type {Translator} from './workspace.tsx'
import {campaignTitle} from './campaign-title.ts'

export function EngineDetails({context,tr}:{context:EngineContext|undefined;tr:Translator}){
  return <dl>
    <div><dt>{tr('Section','Seção')}</dt><dd>{context?.view}</dd></div>
    {context?.preset&&<><div><dt>{tr('Preset','Preset')}</dt><dd>{context.preset}</dd></div>
      <div><dt>{tr('Revision','Revisão')}</dt><dd>{context.revision}{context.dirty?' · '+tr('Draft','Rascunho'):''}</dd></div>
      <div><dt>{tr('Order scope','Escopo da ordem')}</dt><dd>{context.scope}</dd></div>
      <div><dt>{tr('Enabled modules','Módulos ativados')}</dt><dd>{context.enabled}</dd></div></>}
    <div><dt>{tr('Prompt integration','Integração de prompt')}</dt><dd>{tr('Offline activation preview','Prévia de ativação offline')}</dd></div>
  </dl>
}

type Profile=Catalog['profiles'][number]

export function SessionDetails({tr,view,chronicle,branch,messageCount,choices,index,generationLabel,archived,locked,openMap,
  useForNewChats,changePreset,defaultName,clearDefault,preferred,selectedProfile,preferredBlocked,usePreferred,profile,changePersona,changeScenario,changeLook,openCharacter,newChat,restore,restoreBlocked}:{
  tr:Translator;view:View;chronicle:string|undefined;branch:string|undefined;messageCount:number;choices:readonly string[];index:number
  generationLabel:string;archived:boolean;locked:boolean;useForNewChats:()=>void;changePreset:(()=>void)|undefined;defaultName:string|undefined;clearDefault:()=>void
  preferred:Profile|undefined;selectedProfile:string;preferredBlocked:boolean;usePreferred:(id:string)=>void;profile:Profile|undefined
  changePersona:{blocked:boolean;open:()=>void}|undefined;changeScenario:{blocked:boolean;open:()=>void}|undefined;changeLook:(()=>void)|undefined;openCharacter:(()=>void)|undefined
  openMap:(()=>void)|undefined;newChat:(()=>void)|undefined;restore:(()=>void)|undefined;restoreBlocked:boolean
}){
  return <dl>
    <div><dt>{tr('Chat','Conversa')}</dt><dd>{chronicle}</dd></div>
    <div><dt>{tr('Branch','Ramificação')}</dt><dd>{branch}
      {openMap&&<button className="outline usePreferred" aria-haspopup="dialog" onClick={openMap}>{tr('Story map','Mapa da história')}</button>}</dd></div>
    <div><dt>{tr('Messages','Mensagens')}</dt><dd>{messageCount}
      {!!view.removed&&<><small>{view.removed===1?tr('1 deleted message','1 mensagem apagada'):view.removed+' '+tr('deleted messages','mensagens apagadas')}</small>
        {restore&&<button className="outline usePreferred" disabled={restoreBlocked} onClick={restore}>{tr('Bring back','Trazer de volta')}</button>}</>}</dd></div>
    {choices.length>0&&<div><dt>{tr('Selected reply','Resposta selecionada')}</dt><dd>{index+1} {tr('of','de')} {choices.length}</dd></div>}
    <div><dt>{tr('Generation mode','Modo de geração')}</dt>
      <dd>{generationLabel}</dd></div>
    {view.session&&<>
      <div><dt>{tr('Campaign','Campanha')}</dt><dd>{campaignTitle(view.session.campaign,view.session.campaignTitle,tr)}</dd></div>
      <div><dt>{tr('Session configuration','Configuração da sessão')}</dt><dd>{view.session.configuration.number}
        {view.session.generationConfiguration&&<small>{tr('Selected reply used configuration','Resposta selecionada usou a configuração')} {view.session.generationConfiguration.number}</small>}
      </dd></div>
      <div><dt>{tr('Active preset','Preset ativo')}</dt><dd><span>{view.presetStatus?
        view.presetStatus.name+' · '+(view.presetStatus.strategy==='native'?tr('Native','Nativa'):tr('Compatibility','Compatibilidade')):
        tr('Preset-free','Sem preset')}</span>
        {changePreset&&<button className="outline usePreferred" onClick={changePreset}>{tr('Turn modules on and off','Ligar e desligar módulos')}</button>}
        {view.presetStatus?.available&&!archived&&<button className="outline usePreferred" disabled={locked} onClick={useForNewChats}>
          {tr('Use for new chats','Usar em novas conversas')}</button>}</dd></div>
      {defaultName!==undefined&&<div><dt>{tr('Default for new chats','Padrão para novas conversas')}</dt><dd>{defaultName}
        <button className="outline usePreferred" disabled={locked} onClick={clearDefault}>{tr('Clear default','Limpar padrão')}</button></dd></div>}
      <div><dt>{tr('Preferred provider','Provedor preferido')}</dt><dd>{preferred?.name??(view.session.provider?tr('Unavailable','Indisponível'):tr('No preference','Sem preferência'))}
        {preferred&&preferred.id!==selectedProfile&&!archived&&<button className="outline usePreferred" disabled={preferredBlocked} onClick={()=>usePreferred(preferred.id)}>{tr('Use preferred profile','Usar perfil preferido')}</button>}</dd></div>
    </>}
    {view.character&&openCharacter&&<div><dt>{tr('Character','Personagem')}</dt><dd>{view.character.name}
      <button className="outline usePreferred" onClick={openCharacter}>{tr('See card','Ver ficha')}</button></dd></div>}
    {view.persona!==undefined&&<div><dt>{tr('Persona','Persona')}</dt><dd>{view.persona?personaTitle(view.persona):tr('No persona','Sem persona')}
      {view.persona&&<small>{tr('Pinned revision','Revisão fixada')} {view.persona.revision}</small>}
      {changePersona&&<button className="outline usePreferred" disabled={changePersona.blocked} onClick={changePersona.open}>{tr('Change persona','Trocar persona')}</button>}</dd></div>}
    {changeScenario&&<div><dt>{tr('Scenario','Cenário')}</dt><dd>{view.scenario===undefined?view.group?tr('From the cards','O das fichas'):tr('From the card','O da ficha'):tr('Only of this chat','Só desta conversa')}
      <button className="outline usePreferred" disabled={changeScenario.blocked} onClick={changeScenario.open}>{tr('Change scenario','Trocar cenário')}</button></dd></div>}
    {changeLook&&<div><dt>{tr('Look','Visual')}</dt><dd><button className="outline usePreferred" onClick={changeLook}>{tr('Message style and image','Estilo e imagem de fundo')}</button></dd></div>}
    {newChat&&<div><dt>{tr('Start over','Começar de novo')}</dt><dd><button className="outline usePreferred" disabled={locked} onClick={newChat}>{tr('New chat like this','Nova conversa igual')}</button></dd></div>}
    {profile&&<div><dt>{tr('Provider profile','Perfil do provedor')}</dt><dd>{profile.name}<small>{profile.model}</small></dd></div>}
  </dl>
}
