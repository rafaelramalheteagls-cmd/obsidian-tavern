import {useState} from 'react'
import {classifySillyTavernPath,type CardImportPreview,type SillyTavernChatReceipt} from '@tavern/contracts'
import {api,previewCardFile} from './api.ts'
import type {Translator} from './workspace.tsx'

type Found={file:File;path:string;kind:'character'|'world'|'chat';name:string;character?:string}
type Outcome={path:string;status:'imported'|'skipped'|'failed';detail:string}
const fileLimits={character:20*1024*1024,world:3*1024*1024,chat:16*1024*1024}

async function digest(text:string){
  const bytes=new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(text)))
  return [...bytes].slice(0,20).map(byte=>byte.toString(16).padStart(2,'0')).join('')
}
const relative=(file:File)=>(file as File&{webkitRelativePath?:string}).webkitRelativePath||file.name

/** Batch migration from a SillyTavern data folder, built on the reviewed card, lorebook and chat imports. */
export function SillyTavernMigration({t,onBack,onDone}:{t:Translator;onBack:()=>void;onDone:()=>Promise<void>}){
  const [found,setFound]=useState<Found[]>([])
  const [include,setInclude]=useState({character:true,world:true,chat:true})
  const [busy,setBusy]=useState(false)
  const [progress,setProgress]=useState(0)
  const [outcomes,setOutcomes]=useState<Outcome[]>([])
  function pick(list:FileList|null){
    setOutcomes([]);setProgress(0)
    const items:Found[]=[]
    for(const file of list??[]){
      const path=relative(file),kind=classifySillyTavernPath(path)
      if(kind.kind==='ignored')continue
      items.push({file,path,kind:kind.kind,name:kind.name,...(kind.kind==='chat'?{character:kind.character}:{})})
    }
    setFound(items)
  }
  const count=(kind:Found['kind'])=>found.filter(item=>item.kind===kind).length
  const selected=found.filter(item=>include[item.kind])
  async function run(){
    if(busy||!selected.length)return
    setBusy(true);setOutcomes([]);setProgress(0)
    const log:Outcome[]=[],characters=new Map<string,string>()
    const record=(item:Found,status:Outcome['status'],detail:string)=>{log.push({path:item.path,status,detail});setOutcomes([...log])}
    // Characters first, so chats can bind to their imported revision.
    const ordered=[...selected].sort((a,b)=>['character','world','chat'].indexOf(a.kind)-['character','world','chat'].indexOf(b.kind))
    for(const [index,item] of ordered.entries()){
      try{
        if(item.file.size>fileLimits[item.kind])throw Error('file-too-large')
        if(item.kind==='character'){
          const preview:CardImportPreview=await previewCardFile(item.file)
          const same=preview.duplicates.find(match=>match.match==='same-file')
          if(same){
            void api('cards/cancel',{ticket:preview.ticket}).catch(()=>{})
            characters.set(item.name,same.revision);characters.set(preview.name,same.revision)
            record(item,'skipped',t('Already in the library','Já está na biblioteca'))
          }else{
            const result=await api<{revisionId:string;name:string}>('cards/import/confirm',{ticket:preview.ticket,mode:'new'})
            characters.set(item.name,result.revisionId);characters.set(result.name,result.revisionId)
            record(item,'imported',result.name)
          }
        }else if(item.kind==='world'){
          const preview=await api<{ticket:string;name:string;count:number;targetCandidates:unknown[]}>('lorebooks/import',
            {dialect:'sillytavern-1.19.1',text:await item.file.text(),name:item.name.slice(0,120)})
          if(preview.targetCandidates.length){
            record(item,'skipped',t('A lorebook with this name or file already exists','Já existe um lorebook com este nome ou arquivo'))
          }else{
            await api('lorebooks/confirm',{ticket:preview.ticket,accept:true})
            record(item,'imported',(preview.name||item.name)+' · '+preview.count+' '+t('entries','entradas'))
          }
        }else{
          const text=await item.file.text()
          const result=await api<SillyTavernChatReceipt>('sessions/import/sillytavern',{
            key:'st-'+await digest(item.path+'\n'+text),
            title:(item.character+' · '+item.name).slice(0,120),
            text,characterRevision:characters.get(item.character??'')??null
          })
          record(item,'imported',result.turns+' '+t('messages','mensagens')+
            (result.alternatives?' · '+result.alternatives+' '+t('alternatives','alternativas'):'')+
            (characters.has(item.character??'')?'':' · '+t('no linked character','sem personagem vinculado')))
        }
      }catch(error){
        record(item,'failed',error instanceof Error?error.message:'invalid-request')
      }
      setProgress(index+1)
    }
    setBusy(false)
    await onDone().catch(()=>{})
  }
  const done=outcomes.filter(item=>item.status==='imported').length
  const failed=outcomes.filter(item=>item.status==='failed').length
  return <section className="panel stMigration" aria-label={t('Import from SillyTavern','Importar do SillyTavern')}>
    <header className="characterHeading">
      <div><h2>{t('Import from SillyTavern','Importar do SillyTavern')}</h2>
        <p>{t('Choose your SillyTavern "data/default-user" folder. Characters, lorebooks and chats are imported; imported behavior stays inactive until you enable it.',
          'Escolha a pasta "data/default-user" do SillyTavern. Personagens, lorebooks e chats são importados; comportamentos importados ficam inativos até você ativá-los.')}</p></div>
      <div className="libraryActions"><button className="outline" disabled={busy} onClick={onBack}>{t('Back','Voltar')}</button></div>
    </header>
    <label className="outline">{t('Choose folder','Escolher pasta')}
      <input type="file" multiple disabled={busy} {...{webkitdirectory:'',directory:''}}
        onChange={event=>pick(event.target.files)}/></label>
    {found.length>0&&<fieldset disabled={busy}>
      <legend>{t('Found','Encontrado')}</legend>
      {(['character','world','chat'] as const).map(kind=><label key={kind}>
        <input type="checkbox" checked={include[kind]} onChange={event=>setInclude({...include,[kind]:event.target.checked})}/>
        {{character:t('Characters','Personagens'),world:t('Lorebooks','Lorebooks'),chat:t('Chats','Chats')}[kind]} ({count(kind)})
      </label>)}
      <button className="primary" disabled={!selected.length} onClick={()=>void run()}>
        {t('Import','Importar')} {selected.length} {t('files','arquivos')}</button>
    </fieldset>}
    {found.length===0&&<p>{t('No SillyTavern files selected yet.','Nenhum arquivo do SillyTavern selecionado ainda.')}</p>}
    {(busy||outcomes.length>0)&&<>
      <progress max={selected.length} value={progress} aria-label={t('Import progress','Progresso da importação')}/>
      <p role="status">{progress}/{selected.length} · {done} {t('imported','importados')} · {failed} {t('failed','com falha')}</p>
      <ul className="stMigrationLog">{outcomes.map(item=><li key={item.path} data-status={item.status}>
        <strong>{{imported:'✓',skipped:'–',failed:'✗'}[item.status]}</strong> {item.path.split('/').slice(-2).join('/')} — {item.detail}
      </li>)}</ul>
    </>}
  </section>
}
