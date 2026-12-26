import {useId,useState} from 'react'
import {backdropVeil,messageStyles,type ChatBackground,type WorkspacePreferences} from '@tavern/contracts'
import {api,uploadCharacterAsset} from './api.ts'
import {assetUrl,characterError} from './CharacterEditor.tsx'
import {Modal} from './Modal.tsx'
import type {PreferenceUpdate,Translator} from './workspace.tsx'
import './chat-look.css'

type Look=Pick<WorkspacePreferences,'backdrop'|'messageStyle'>
/** The image a chat shows: its own, none, or the one for all chats. */
export const imageBehind=(prefs:Look,own?:ChatBackground)=>own==='none'?null:own??prefs.backdrop?.image??null

/** An image element, not a CSS background: inside the phone app only elements can load the owner's images. */
export function ChatBackdrop({image,veil=backdropVeil.usual}:{image:string|null;veil?:number|undefined}){
  return image&&<div className="chatBackdrop" aria-hidden="true"><img key={image} src={assetUrl(image)} alt=""/>
    <span style={{opacity:veil/100}}/></div>
}

/** How messages are drawn and the image behind them. With `chat`, the image can also be for that chat only. */
export function ChatLook({prefs,update,t,chat}:{prefs:Look;update:PreferenceUpdate;t:Translator
  chat?:{background:ChatBackground|undefined;blocked:boolean;save:(background:ChatBackground|null)=>Promise<void>}}){
  const field=useId()
  const [only,setOnly]=useState(!!chat?.background)
  const [busy,setBusy]=useState(false)
  const [error,setError]=useState('')
  const own=chat&&only?chat.background:undefined
  const veil=prefs.backdrop?.veil??backdropVeil.usual
  // The slider follows the finger; the choice is saved when it stops.
  const [sliding,setSliding]=useState<number>()
  const image=chat&&only?imageBehind(prefs,own):prefs.backdrop?.image??null
  const disabled=busy||!!chat?.blocked&&only
  async function set(value:ChatBackground|null){
    if(chat&&only)await chat.save(value)
    else update('backdrop',{image:value==='none'?null:value,veil})
  }
  async function run(work:()=>Promise<void>){
    setBusy(true);setError('')
    try{await work()}
    catch(failure){
      setError(failure instanceof Error&&failure.message==='session-busy'?t('Wait for the reply before changing the image.','Aguarde a resposta antes de trocar a imagem.'):characterError(failure,t))
    }finally{setBusy(false)}
  }
  const choose=(file:File)=>run(async()=>{
    if(file.size>32*1024*1024)throw Error('asset-size')
    const {id}=await uploadCharacterAsset(file)
    try{await set(id)}
    catch(failure){await api('character-assets/remove',id).catch(()=>undefined);throw failure}
  })
  const styles={lines:t('Lines','Linhas'),bubbles:t('Bubbles','Balões'),document:t('Document','Documento')}
  return <div className="chatLook">
    <fieldset className="lookStyles"><legend>{t('Message style','Estilo das mensagens')}</legend>
      {messageStyles.map(style=><label key={style} data-style={style}>
        <input type="radio" name={field+'-style'} checked={(prefs.messageStyle??'lines')===style} onChange={()=>update('messageStyle',style)}/>
        <span className="lookSample" aria-hidden="true"><i/><i/><i/></span>{styles[style]}</label>)}
    </fieldset>
    <fieldset><legend>{t('Background image','Imagem de fundo')}</legend>
      {chat&&<div className="lookScope">
        <label><input type="radio" name={field+'-scope'} checked={!only} disabled={busy} onChange={()=>{
          setOnly(false)
          if(chat.background)void run(async()=>{try{await chat.save(null)}catch(failure){setOnly(true);throw failure}})
        }}/>{t('The same in all chats','A mesma em todas as conversas')}</label>
        <label><input type="radio" name={field+'-scope'} checked={only} disabled={busy} onChange={()=>setOnly(true)}/>{t('Only in this chat','Só nesta conversa')}</label>
      </div>}
      <div className="lookPreview" data-empty={!image||undefined}><ChatBackdrop image={image} veil={sliding??veil}/>
        <p>{image?t('This is how the text looks over the image.','O texto fica assim sobre a imagem.'):t('No image','Sem imagem')}</p></div>
      {chat&&only&&!chat.background&&!!image&&<p>{t('This chat still shows the image of all chats. Choose another one or take it out here.','Esta conversa ainda mostra a imagem de todas. Escolha outra ou tire a imagem aqui.')}</p>}
      {error&&<p role="alert" className="notice">{error}</p>}
      <div className="lookActions">
        <label className="outline lookFile" aria-disabled={disabled||undefined}>{busy?t('Saving…','Salvando…'):image?t('Change image','Trocar imagem'):t('Choose image','Escolher imagem')}
          <input type="file" accept="image/png,image/jpeg,image/webp" disabled={disabled} onChange={event=>{
            const file=event.currentTarget.files?.[0]
            event.currentTarget.value=''
            if(file)void choose(file)
          }}/></label>
        {image&&<button type="button" className="outline" disabled={disabled} onClick={()=>void run(()=>set('none'))}>{t('Remove image','Remover imagem')}</button>}
      </div>
      {!!image&&<label className="lookVeil">{t('Soften the image','Suavizar a imagem')}
        <input type="range" min={backdropVeil.min} max={backdropVeil.max} step={backdropVeil.step} value={sliding??veil}
          onChange={event=>setSliding(event.target.valueAsNumber)}
          {...Object.fromEntries((['onPointerUp','onKeyUp','onBlur'] as const).map(name=>[name,()=>{
            if(sliding===undefined)return
            if(sliding!==veil)update('backdrop',{image:prefs.backdrop?.image??null,veil:sliding})
            setSliding(undefined)
          }]))}/></label>}
    </fieldset>
  </div>
}

export function ChatLookDialog({close,t,...look}:Parameters<typeof ChatLook>[0]&{close:()=>void}){
  return <Modal title={t('Look of the chat','Visual da conversa')} close={close} className="newChat">
    <ChatLook t={t} {...look}/>
    <div className="end"><button type="button" className="primary" onClick={close}>{t('Done','Pronto')}</button></div>
  </Modal>
}
