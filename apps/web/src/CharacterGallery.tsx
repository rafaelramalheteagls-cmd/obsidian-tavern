import {useState} from 'react'
import {galleryLimit,type CharacterEditor} from '@tavern/contracts'
import {api,uploadCharacterAsset} from './api.ts'
import {assetUrl,characterError} from './CharacterEditor.tsx'
import {Icon} from './icons.tsx'
import {Modal} from './Modal.tsx'
import type {Translator} from './workspace.tsx'
import './character-gallery.css'

/** The pictures of a character: its photo first, then the others. */
export function CharacterGallery({id,name,photo,former,images=[],large=false,blocked,t,changed,choose}:{
  id:string;name:string;photo:string|null
  /** The saved photo, while the editor holds another one that is not saved yet. */
  former?:string|null;images?:string[]|undefined
  /** Shows the photo in a big size above the others. */
  large?:boolean
  blocked:boolean;t:Translator;changed:(editor:CharacterEditor)=>void;choose:(image:string)=>Promise<unknown>
}){
  const [open,setOpen]=useState<string>()
  const [busy,setBusy]=useState('')
  const [asking,setAsking]=useState(false)
  const [error,setError]=useState('')
  const pictures=[...new Set<string>([photo,former,...images].flatMap(image=>image?[image]:[]))],at=open?pictures.indexOf(open):-1
  const label=(image:string)=>image===photo?t('Picture of ','Foto de ')+name:t('Picture ','Imagem ')+(pictures.indexOf(image)+1)+t(' of ',' de ')+name
  const show=(image:string|undefined)=>{setAsking(false);setError('');setOpen(image)}
  const move=(step:number)=>show(pictures[(at+step+pictures.length)%pictures.length])
  async function add(files:File[]){
    setError('')
    let failure:unknown
    for(const [index,file] of files.entries()){
      setBusy(t('Adding ','Adicionando ')+(index+1)+t(' of ',' de ')+files.length+'…')
      try{
        if(file.size>32*1024*1024)throw Error('asset-size')
        const image=(await uploadCharacterAsset(file)).id
        try{changed(await api<CharacterEditor>('characters/gallery',{id,operation:'add',image}))}
        catch(error){await api('character-assets/remove',image).catch(()=>undefined);throw error}
      }catch(error){failure=error}
    }
    if(failure)setError(characterError(failure,t))
    setBusy('')
  }
  async function act(run:()=>Promise<unknown>){
    setBusy(t('Saving…','Salvando…'));setError('')
    try{await run();show(undefined)}
    catch(error){setError(characterError(error,t))}
    finally{setBusy('')}
  }
  const off=blocked||!!busy,others=pictures.length>(photo?1:0)
  return <div className="gallery">
    {large&&(photo?<button type="button" className="galleryPhoto" aria-label={t('See the picture larger','Ver a foto maior')} onClick={()=>show(photo)}>
      <img className="sheetPhoto" src={assetUrl(photo)} alt={label(photo)}/></button>:
      <span className="sheetPhoto sheetEmpty" aria-hidden="true"><Icon name="people"/></span>)}
    <div className="galleryRow">{others&&<ul className="galleryList" aria-label={t('Gallery','Galeria')}>
      {pictures.map(image=><li key={image}><button type="button" aria-label={label(image)} data-photo={image===photo||undefined} onClick={()=>show(image)}>
        <img src={assetUrl(image)} alt="" loading="lazy"/></button></li>)}
    </ul>}
    <label className="outline galleryAdd" data-tile={others||undefined} data-off={off||images.length>=galleryLimit||undefined}>
      {others?<Icon name="plus"/>:<span>{t('Add pictures','Adicionar imagens')}</span>}
      <input type="file" aria-label={t('Add pictures','Adicionar imagens')} multiple accept="image/png,image/jpeg,image/webp" disabled={off||images.length>=galleryLimit} onChange={event=>{
        const files=[...event.currentTarget.files??[]]
        event.currentTarget.value=''
        if(files.length)void add(files)
      }}/></label></div>
    {busy&&!open&&<p role="status">{busy}</p>}
    {error&&!open&&<p role="alert" className="notice">{error}</p>}
    {open&&at>=0&&<Modal title={label(open)} close={()=>show(undefined)} busy={!!busy} className="newChat galleryView">
      <div className="galleryStage" onKeyDown={event=>{
        if(pictures.length>1&&(event.key==='ArrowLeft'||event.key==='ArrowRight')){event.preventDefault();move(event.key==='ArrowLeft'?-1:1)}}}>
        <img key={open} src={assetUrl(open)} alt={label(open)}/>
        {pictures.length>1&&<div className="galleryMove">
          <button type="button" className="outline" aria-label={t('Previous picture','Imagem anterior')} disabled={!!busy} onClick={()=>move(-1)}><Icon name="left"/></button>
          <span aria-live="polite">{at+1} / {pictures.length}</span>
          <button type="button" className="outline" aria-label={t('Next picture','Próxima imagem')} disabled={!!busy} onClick={()=>move(1)}><Icon name="right"/></button>
        </div>}
      </div>
      {error&&<p role="alert" className="notice">{error}</p>}
      {asking&&<p className="galleryAsk">{t('Remove this picture from the gallery? It cannot be undone.','Remover esta imagem da galeria? Não dá para desfazer.')}</p>}
      <div className="end">
        {asking?<>
          <button type="button" className="outline" disabled={off} onClick={()=>setAsking(false)}>{t('Keep','Manter')}</button>
          <button type="button" className="outline danger" disabled={off} onClick={()=>void act(async()=>changed(await api<CharacterEditor>('characters/gallery',{id,operation:'remove',image:open})))}>{t('Remove','Remover')}</button></>:<>
          {open!==photo&&images.includes(open)&&<button type="button" className="outline" disabled={off} onClick={()=>setAsking(true)}>{t('Remove','Remover')}</button>}
          {open!==photo&&<button type="button" className="primary" disabled={off} onClick={()=>void act(()=>choose(open))}>{t('Use as photo','Usar como foto')}</button>}
          <button type="button" className="outline" disabled={!!busy} onClick={()=>show(undefined)}>{t('Close','Fechar')}</button></>}
      </div>
    </Modal>}
  </div>
}
