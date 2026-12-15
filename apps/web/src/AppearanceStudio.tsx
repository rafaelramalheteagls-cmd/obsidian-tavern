import {useLayoutEffect,useRef,useState} from 'react'
import {appearanceFile,profileLimit,type Palette,type WorkspacePreferences} from '@tavern/contracts'
import {applied,applyProfile,builtins,classic,colorKeys,contrast,exportAppearance,fileLimit,initialLibrary,
  paletteStyle,parseAppearance,reading,removeProfile,saveProfile,type AppearanceChange,type Profile} from './appearance.ts'
import type {Translator} from './workspace.tsx'
import {NarrativeText} from './NarrativeText.tsx'
import {Fields} from './OmpResponse.tsx'
import {Icon} from './icons.tsx'
import './appearance-studio.css'

function Sample({item,t}:{item:Profile;t:Translator}){
  const r=item.reading
  return <section className="inkSample" style={paletteStyle(item.palette)} aria-label={t('Profile preview','Prévia do perfil')}
    data-font={r.narrativeFont} data-font-size={r.narrativeSize} data-line-height={r.narrativeSpacing}
    data-avatars={r.showAvatars} data-narrative={r.narrative}>
    <div className="inkSampleHead"><Icon name="book"/>{t('Live preview','Prévia em tempo real')}</div>
    <div className="sampleScroll" tabIndex={0}>
      <div className="inkPage">
        {r.showCampaignCovers&&<div className="previewCover"/>}
        <article className="row"><span className="avatar"><Icon name="anchor"/></span><div>
          <h3>Mira</h3>
          <NarrativeText text={t('Rain taps the glass. “One last crossing,” Mira says, *lowering her voice*. “Look for the **blue lantern**.”',
            'A chuva bate no vidro. “Uma última travessia”, diz Mira, *baixando a voz*. “Procure a **lanterna azul**.”')}/>
          <NarrativeText text={t('A **brass key** bears the mark `"East"`.','Uma **chave de bronze** traz a marca `"Leste"`.')}/>
          <div className="ompResponse"><details open className="ompTracker ompWorld">
            <summary>{t('World State','Estado do mundo')}</summary>
            <div className="ompTrackerBody"><Fields t={t} fields={[
              {name:'Location',value:t('Ferry inn','Estalagem'),span:{start:0,end:1}},
              {name:'Weather',value:t('Rain','Chuva'),span:{start:1,end:2}}
            ]}/></div>
          </details></div>
        </div></article>
        <article className="row"><span className="avatar user">R</span><div><h3>Rowan</h3>
          <NarrativeText text={t('I lift the lantern.','Ergo a lanterna.')}/></div></article>
      </div>
    </div>
  </section>
}

export default function AppearanceStudio({prefs,t,close,commit,dirtyChanged}:{
  prefs:WorkspacePreferences;t:Translator;close:()=>void;commit:(change:AppearanceChange)=>Promise<boolean>;dirtyChanged:(dirty:boolean)=>void
}){
  const library=prefs.appearance??initialLibrary
  const all:Profile[]=[...builtins,...library.profiles]
  const [id,select]=useState(library.active)
  const selected=all.find(item=>item.id===id)!
  const [draft,setDraft]=useState<Profile>()
  const [importing,setImporting]=useState(false)
  const [busy,setBusy]=useState(false)
  const [notice,setNotice]=useState('')
  const [error,setError]=useState('')
  const dialog=useRef<HTMLDialogElement>(null)
  const file=useRef<HTMLInputElement>(null)
  const name=useRef<HTMLInputElement>(null)
  const picker=useRef<HTMLSelectElement>(null)
  const title=t('Appearance Studio','Estúdio de aparência')
  const full=library.profiles.length>=profileLimit
  const active=all.find(item=>item.id===library.active)!
  const custom=library.profiles.some(item=>item.id===id)
  const existing=draft&&library.profiles.some(item=>item.id===draft.id)
  const item=draft??selected
  const validName=appearanceFile.shape.name.safeParse(item.name).success
  const collision=all.some(p=>p.id!==item.id&&p.name.toLowerCase()===item.name.toLowerCase())
  const label:Record<keyof Palette,string>={
    narration:t('Narration','Narração'),dialogue:t('Dialogue','Diálogo'),italic:t('Italic','Itálico'),
    bold:t('Bold','Negrito'),player:t('Player text','Texto do jogador'),speaker:t('Speaker','Falante'),
    background:t('Background','Fundo'),panel:t('Panel','Painel'),accent:t('Accent','Destaque'),
    border:t('Border','Borda'),foreground:t('Interface text','Texto da interface'),muted:t('Secondary text','Texto secundário')
  }
  const valid=(value:string)=>/^#[0-9A-Fa-f]{6}$/.test(value)
  const invalid=colorKeys.some(key=>!valid(item.palette[key]))
  const safe={...item.palette}
  for(const key of colorKeys)if(!valid(safe[key]))safe[key]=selected.palette[key]
  const low=colorKeys.filter(key=>!['background','panel','border'].includes(key)&&
    Math.min(contrast(safe[key],safe.background),contrast(safe[key],safe.panel))<4.5)
  const unsafeUi=low.some(key=>['foreground','accent','muted'].includes(key))
  useLayoutEffect(()=>{
    const element=dialog.current!
    element.showModal()
    picker.current?.focus()
    return ()=>element.close()
  },[])
  useLayoutEffect(()=>{
    dirtyChanged(!!draft||busy)
    return ()=>dirtyChanged(false)
  },[!!draft,busy,dirtyChanged])
  useLayoutEffect(()=>{(draft?name:picker).current?.focus()},[draft?.id])
  function clear(){setError('');setNotice('')}
  function cancel(){clear();setDraft(undefined);setImporting(false)}
  function exit(){
    if(!busy&&(!draft||window.confirm(t('Discard this profile draft?','Descartar o rascunho deste perfil?'))))close()
  }
  function start(source:Profile,mode:'new'|'edit'|'copy'){
    clear()
    const value=mode==='new'?{...source,reading:reading(prefs),palette:applied(prefs)}:source
    setDraft(mode==='edit'?value:{...value,id:crypto.randomUUID(),name:mode==='new'?'':value.name.slice(0,32)+t(' copy',' cópia')})
  }
  async function read(input:File){
    clear()
    setBusy(true)
    try{
      if(input.size>fileLimit)throw Error('size')
      const value=parseAppearance(new Uint8Array(await input.arrayBuffer()))
      setDraft({...value,id:crypto.randomUUID()})
      setImporting(true)
    }catch{setError(t('Invalid appearance file. Choose a version 1 JSON file up to 4 KiB.',
      'Arquivo de aparência inválido. Escolha um JSON de versão 1 com até 4 KiB.'))}
    finally{setBusy(false)}
  }
  function download(){
    clear()
    const link=document.createElement('a')
    const url=URL.createObjectURL(new Blob([exportAppearance(selected)],{type:'application/json'}))
    link.download='tavern-appearance.json'
    link.href=url
    link.click()
    setTimeout(()=>URL.revokeObjectURL(url),1000)
    setNotice(t('Export requested · visual settings only.','Exportação solicitada · somente ajustes visuais.'))
  }
  async function persist(next:AppearanceChange,target:string,message:string){
    if(busy)return
    clear()
    setBusy(true)
    try{
      if(!await commit(next))throw Error('unconfirmed')
      select(target)
      cancel()
      setNotice(message)
    }catch{setError(t('Save unconfirmed. Your selection is intact. Retry or check for changes in another window.',
      'Não foi possível confirmar. Sua seleção foi mantida. Tente de novo ou confira alterações em outra janela.'))}
    finally{setBusy(false)}
  }
  function remove(){
    const warning=id===library.active?t('Delete the active profile and restore Classic?','Excluir o perfil ativo e restaurar Classic?'):
      t('Delete this profile?','Excluir este perfil?')
    if(window.confirm(warning)){
      const next=removeProfile(library,id)
      void persist(next,next.appearance.active,t('Profile deleted.','Perfil excluído.'))
    }
  }
  function color(key:keyof Palette){
    const value=item.palette[key]
    const change=(value:string)=>{clear();setDraft({...item,palette:{...item.palette,[key]:value}})}
    return <div key={key} className="inkColor"><label htmlFor={'hex-'+key}>{label[key]}</label>
      <div><input type="color" value={safe[key]} aria-label={t('Choose ','Escolher ')+label[key]}
        onChange={e=>change(e.target.value)}/>
        <input id={'hex-'+key} type="text" maxLength={7} value={value} spellCheck={false}
          aria-invalid={!valid(value)} onChange={e=>change(e.target.value)}/></div></div>
  }
  const r=item.reading
  const readingChoice=(key:'narrativeFont'|'narrativeSize'|'narrativeSpacing'|'narrative',text:string,values:string[],names:string[])=>
    <label>{text}<select value={r[key]} onChange={e=>setDraft({...item,reading:{...r,[key]:e.target.value}})}>
      {values.map((value,i)=><option key={value} value={value}>{names[i]}</option>)}</select></label>
  const action=t('Apply profile','Aplicar perfil')
  return <dialog className="inkStudio" ref={dialog} aria-label={title} onCancel={e=>{e.preventDefault();exit()}}>
    <div className="inkLayout">
      <div className="inkTitle"><div><h2>{title}</h2><small>{t('Active','Ativo')} · {active.name}</small></div>
        <button className="icon" disabled={busy} onClick={exit} aria-label={t('Close','Fechar')}><Icon name="close"/></button></div>
      <div className="inkContent">
        <div className="inkScroll">
          <fieldset disabled={busy}>
            {draft?<><h3>{importing?t('Import preview','Prévia da importação'):existing?t('Edit profile','Editar perfil'):t('New appearance profile','Novo perfil de aparência')}</h3>
              <label>{t('Profile name','Nome do perfil')}<input type="text" autoComplete="off" ref={name} maxLength={40}
                aria-invalid={!validName||collision} value={item.name} onChange={e=>{clear();setDraft({...item,name:e.target.value})}}/></label>
              {collision?<p role="alert">{t('Name in use. Choose another name.','Nome em uso. Escolha outro nome.')}</p>:
                !validName&&<p>{t('Use 1–40 letters, numbers, spaces, underscores or hyphens. Start with a letter or number.',
                  'Use de 1 a 40 letras, números, espaços, sublinhados ou hífens. Comece com letra ou número.')}</p>}
              <h3>{t('Text colors','Cores do texto')}</h3>
              <div className="inkGrid">{colorKeys.slice(0,6).map(color)}</div>
              <p>{t('Dialogue highlights matched quotes, including bold and italic text. It does not identify speakers.',
                'Diálogo destaca trechos entre aspas, inclusive em negrito e itálico. Não identifica quem fala.')}</p>
              <details><summary>{t('Advanced · Interface','Avançado · Interface')}</summary>
                <div className="inkGrid">{colorKeys.slice(6).map(color)}</div>
              </details>
              <details><summary>{t('Reading and images','Leitura e imagens')}</summary>
                <div className="inkGrid">
                  {readingChoice('narrativeFont',t('Font','Fonte'),['serif','sans','mono'],[t('Serif','Com serifa'),t('Sans serif','Sem serifa'),t('Monospace','Monoespaçada')])}
                  {readingChoice('narrativeSize',t('Size','Tamanho'),['small','default','large','extra-large'],['16','18 / 17','21','25'])}
                  {readingChoice('narrativeSpacing',t('Line height','Altura da linha'),['compact','default','relaxed'],['1.45','1.65','1.9'])}
                  {readingChoice('narrative',t('Width','Largura'),['narrow','standard','wide'],['640 px','840 px','1020 px'])}
                  <label><input type="checkbox" checked={r.showAvatars} onChange={e=>setDraft({...item,reading:{...r,showAvatars:e.target.checked}})}/> {t('Avatars','Avatares')}</label>
                  <label><input type="checkbox" checked={r.showCampaignCovers} onChange={e=>setDraft({...item,reading:{...r,showCampaignCovers:e.target.checked}})}/> {t('Covers','Capas')}</label>
                </div>
              </details>
              <button className="outline" onClick={()=>setDraft({...item,reading:classic.reading,palette:classic.palette})}>{t('Reset draft to Classic','Restaurar rascunho para Classic')}</button>
            </>:<>
              <h3>{t('Built-in themes','Temas integrados')}</h3>
              <div className="themeTiles">{builtins.map(p=><button key={p.id} aria-pressed={p.id===id} style={paletteStyle(p.palette)}
                onClick={()=>{clear();select(p.id)}}>
                <span aria-hidden="true"><i/><i/><i/></span>{p.name}</button>)}</div>
              <label>{t('Appearance profile','Perfil de aparência')}<select ref={picker} value={id} onChange={e=>{clear();select(e.target.value)}}>
                {all.map(p=><option key={p.id} value={p.id}>{p.name}</option>)}
              </select></label>
              <p>{custom?t('Saved profile. Apply to use this version.','Perfil salvo. Aplique para usar esta versão.'):
                t('Protected theme. Duplicate to customize.','Tema protegido. Duplique para personalizar.')}</p>
              <div className="inkActions">
                <button className="outline" disabled={full} onClick={()=>start(active,'new')}>{t('New profile','Novo perfil')}</button>
                <button className="outline" disabled={full} onClick={()=>start(selected,'copy')}>{t('Duplicate','Duplicar')}</button>
                {custom&&<><button className="outline" onClick={()=>start(selected,'edit')}>{t('Edit or rename','Editar ou renomear')}</button>
                  <button className="outline" onClick={remove}>{t('Delete profile','Excluir perfil')}</button></>}
              </div>
              <h3>{t('Profile files','Arquivos de perfil')} · {library.profiles.length}/{profileLimit}</h3>
              <input ref={file} hidden type="file" accept=".json,application/json" onChange={e=>{
                const input=e.target.files?.[0];e.target.value='';if(input)void read(input)
              }}/>
              <div className="inkActions">
                <button disabled={full} className="outline" onClick={()=>file.current?.click()}>{t('Import JSON','Importar JSON')}</button>
                <button className="outline" onClick={download}>{t('Export JSON','Exportar JSON')}</button>
              </div>
              <p>{full?t('Profile limit reached. Delete a custom profile to add another.','Limite atingido. Exclua um perfil para criar outro.'):
                t('Visual settings only. Imports always create a new profile.','Somente ajustes visuais. Importações sempre criam um novo perfil.')}</p>
            </>}
          </fieldset>
        </div>
        <Sample item={{...item,palette:safe}} t={t}/>
      </div>
      <div className="inkFooter">
        <div aria-live="polite">{busy?t('Working…','Aguarde…'):error?<span role="alert">{error}</span>:
          invalid?<span role="alert">{t('Use #RRGGBB.','Use #RRGGBB.')}</span>:
          low.length?<span role="alert">{notice} {t('Low contrast','Contraste baixo')} · {low.map(key=>label[key]).join(', ')}. {unsafeUi&&t('Adjust interface colors.','Ajuste as cores da interface.')}</span>:
          notice||(draft?t('Save first, then apply.','Salve e depois aplique.'):t('Preview only until applied.','Apenas prévia até aplicar.'))}</div>
        {draft?<><button className="outline" disabled={busy} onClick={cancel}>{t('Cancel','Cancelar')}</button>
          <button className="primary" disabled={busy||invalid||!validName||collision||unsafeUi} onClick={()=>
            void persist(saveProfile(library,draft),draft.id,t('Saved. Apply to use this version.','Salvo. Aplique para usar esta versão.'))}>
            {importing?t('Confirm import','Confirmar importação'):t('Save profile','Salvar perfil')}</button></>:
          <button className="primary" disabled={busy||unsafeUi} onClick={()=>void persist(applyProfile(library,id),id,
            t('Profile applied.','Perfil aplicado.'))}>{action}</button>}
      </div>
    </div>
  </dialog>
}
