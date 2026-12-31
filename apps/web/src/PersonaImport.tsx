import {useState} from 'react'
import {personaDescriptionLimit,personaFields,sillyTavernPersonaImport,type PersonaImportReceipt} from '@tavern/contracts'
import {api,uploadCharacterAsset} from './api.ts'
import type {Translator} from './workspace.tsx'

function object(value:unknown):value is Record<string,unknown>{
  return !!value&&typeof value==='object'&&!Array.isArray(value)
}
type Entry={key:string;name:unknown;descriptor:unknown;defaultPersona:boolean}
export function profileSettings(path:string,roots:Set<string>){
  const parts=path.split('/')
  if(parts.at(-1)!=='settings.json'||parts.some(p=>p.startsWith('.')||['backups','extensions','third-party','node_modules'].includes(p)))return false
  return parts.length===2||parts.at(-3)==='data'||roots.has(path.slice(0,-'settings.json'.length))
}

export function personaError(error:unknown,t:Translator){
  if(error instanceof Error&&error.message==='persona-limits')
    return t('Name exceeds 100 characters. Nothing was truncated.','Nome acima de 100 caracteres. Nenhum texto foi cortado.')
  if(error instanceof Error&&error.message==='persona-description-limit')
    return t('Description exceeds 32,768 characters. Nothing was truncated.',
      'Descrição acima de 32.768 caracteres. Nenhum texto foi cortado.')
  return t('Invalid persona or import failed','Persona inválida ou falha na importação')
}

export async function readPersonas(file:File,settingsOnly=false):Promise<Entry[]>{
  if(file.size>16*1024*1024)throw Error('file-too-large')
  const json:unknown=JSON.parse(await file.text())
  if(settingsOnly&&!object(json))return []
  if(!object(json))throw Error('persona-format')
  // Never forward the settings file or unrelated power_user preferences.
  const source=settingsOnly||'power_user' in json?json.power_user:json
  if(settingsOnly&&(!object(source)||!('personas' in source)))return []
  if(!object(source)||!object(source.personas))throw Error('persona-format')
  const descriptions=source.persona_descriptions??{}
  if(!object(descriptions)||Object.keys(source.personas).length>1000)throw Error('persona-format')
  return Object.entries(source.personas).map(([key,name])=>({
    key,name,descriptor:Object.hasOwn(descriptions,key)?descriptions[key]:{},defaultPersona:source.default_persona===key
  }))
}

export function characterLinks(descriptor:unknown){
  const links=object(descriptor)?descriptor.connections:null
  return Array.isArray(links)?links.flatMap(link=>
    object(link)&&link.type==='character'&&typeof link.id==='string'?[link.id]:[]):[]
}

/** Links to groups, apart from the ones to card files. */
export const groupLink=(id:string)=>'group/'+id
export function groupLinks(descriptor:unknown){
  const links=object(descriptor)?descriptor.connections:null
  return Array.isArray(links)?links.flatMap(link=>
    object(link)&&link.type==='group'&&(typeof link.id==='string'||typeof link.id==='number')?[groupLink(String(link.id))]:[]):[]
}

export async function importPersona(entry:Entry,image:File|undefined,t:Translator,cardId?:(avatar:string)=>string|undefined){
  const {key,name,descriptor,defaultPersona}=entry
  if(!object(descriptor))throw Error('persona-format')
  if(typeof name==='string'&&name.length>100)throw Error('persona-limits')
  if(typeof descriptor.description==='string'&&descriptor.description.length>personaDescriptionLimit)throw Error('persona-description-limit')
  const request=sillyTavernPersonaImport.parse({key,name,descriptor:JSON.stringify(descriptor),defaultPersona,avatar:null})
  personaFields.parse({name,description:descriptor.description??'',avatar:null,appearance:'',background:'',personality:'',privateNotes:''})
  const notes:string[]=[]
  const characters=characterLinks(descriptor)
  const links=descriptor.connections??[]
  if(cardId)for(const id of characters){
    const match=cardId(id)
    if(match)request.characters.push(match)
    else notes.push(t('No matching card','Sem cartão correspondente')+' · '+id)
  }
  if(image&&image.size<=32*1024*1024){
    try{request.avatar=(await uploadCharacterAsset(image)).id}catch{/* Keep the text even if the image is invalid. */}
  }
  if(!request.avatar)notes.push(image?t('Avatar upload failed','Falha ao enviar o avatar'):t('Avatar missing','Avatar ausente'))
  const result=await api<PersonaImportReceipt>('personas/import/sillytavern',request)
  const labels:Record<string,string>={
    position:t('Unsupported placement, using prompt','Posição incompatível, usando o prompt'),
    metadata:t('Extra fields stored only','Campos extras apenas armazenados'),
    lorebook:t('Lorebook reference stored only','Referência ao lorebook apenas armazenada'),
    filtered:t('Sensitive or executable fields omitted','Campos sensíveis ou executáveis omitidos'),
    archived:t('Still archived','Continua arquivada'),
    'avatar-added':t('Missing avatar added','Avatar ausente adicionado'),
    'avatar-kept':t('Avatar conflict. Local choice kept','Conflito de avatar. Escolha local mantida'),
    'legacy-duplicates':t('Existing duplicates. Review before archiving','Duplicatas existentes. Revise antes de arquivar'),
    'missing-character':t('Character unavailable. Reimport with the card','Personagem indisponível. Reimporte com o cartão'),
    'default-kept':t('Local default kept','Padrão local mantido')
  }
  if(result.collision)notes.push(t('Conflict saved separately','Conflito salvo separadamente'))
  for(const warning of result.warnings)notes.push(labels[warning]??warning)
  if(!Array.isArray(links)||characters.length!==links.length)notes.push(t('Unsupported links stored only','Vínculos incompatíveis apenas armazenados'))
  const status=result.warnings.includes('avatar-added')?t('Updated','Atualizada'):result.repeated?t('Already imported','Já importada'):t('Imported','Importada')
  return {...result,characters,detail:[name,status,...notes].join(' · '),warn:!!notes.length}
}

// Avatar IDs are scoped to one SillyTavern user directory. Never guess between multiple connections.
export class PersonaLinks{
  private avatars=new Map<string,string|null>()
  private characters=new Map<string,string|null|{ambiguous:true}>()
  private fallback:string|null|undefined
  add(entry:Entry,revision:string|null,characters:string[]){
    this.avatars.set(entry.key,revision)
    if(entry.defaultPersona)this.fallback=revision
    for(const id of new Set(characters))this.characters.set(id,this.characters.has(id)?{ambiguous:true}:revision)
  }
  /** `link`: what personas are linked to, the card file of the character unless it is a group. */
  resolve(text:string,character:string,link=character+'.png'){
    const first=text.trimStart().split('\n',1)[0]!
    const warnings:string[]=[]
    let header
    try{header=JSON.parse(first)}catch{return {warnings}}
    const lock=header?.mes===undefined?header?.chat_metadata?.persona:undefined
    if(lock){
      const revision=this.avatars.get(lock)
      if(revision)return {personaRevision:revision,warnings}
      warnings.push('missing-lock')
    }
    const connected=this.characters.get(link)
    if(connected&&typeof connected==='object')return {warnings:[...warnings,'ambiguous']}
    if(connected===null)return {warnings:[...warnings,'unavailable']}
    const revision=connected??this.fallback
    if(revision===null)warnings.push('unavailable')
    // Omission delegates to the server. Null is reserved for an explicit opt-out.
    return revision?{personaRevision:revision,warnings}:{warnings}
  }
}

export function PersonaImport({t,refresh}:{t:Translator;refresh:()=>Promise<void>}){
  const [entries,setEntries]=useState<Entry[]>([])
  const [index,setIndex]=useState(0)
  const [images,setImages]=useState<File[]>([])
  const [avatar,setAvatar]=useState<File>()
  const [busy,setBusy]=useState(false)
  const [message,setMessage]=useState('')
  const selected=entries[index]
  const invalid=t('Invalid or oversized persona data.','Dados de persona inválidos ou grandes demais.')
  async function pick(files:File[]){
    setBusy(true);setEntries([]);setAvatar(undefined);setMessage('');setIndex(0)
    try{
      const sources=files.filter(file=>/\.(json|txt)$/i.test(file.name))
      if(sources.length!==1)throw Error()
      const source=sources[0]!
      let list:Entry[]
      if(/\.txt$/i.test(source.name)){
        if(source.size>personaDescriptionLimit*3+3)throw Error('persona-description-limit')
        const description=new TextDecoder('utf-8',{fatal:true}).decode(await source.arrayBuffer())
        if(description.length>personaDescriptionLimit)throw Error('persona-description-limit')
        if(!description.trim())throw Error('persona-format')
        const name=source.name.slice(0,-4)
        list=[{key:source.name,name,descriptor:{description},defaultPersona:false}]
      }else list=await readPersonas(source)
      if(!list.length)throw Error()
      setEntries(list);setImages(files.filter(file=>file!==source))
    }catch(error){setMessage(error instanceof Error&&error.message==='persona-description-limit'?personaError(error,t):invalid)}
    finally{setBusy(false)}
  }
  async function run(entry:Entry){
    setBusy(true)
    try{
      const image=avatar??images.find(file=>file.name===entry.key)
      const result=await importPersona(entry,image,t)
      setMessage(result.detail+(result.characters.length?t(' · Character links retained for folder migration',' · Vínculos com personagens preservados para migração da pasta'):''))
      await refresh()
    }catch(error){setMessage(personaError(error,t))}
    finally{setBusy(false)}
  }
  return <details className="panel personaImport">
    <summary>{t('Import a SillyTavern persona','Importar uma persona do SillyTavern')}</summary>
    <p>{t('Select a UTF-8 TXT description, persona backup or settings.json together with matching images from User Avatars. The source default is used only if no local default exists.',
      'Selecione uma descrição TXT em UTF-8, um backup de personas ou settings.json junto com as imagens correspondentes de User Avatars. O padrão da origem só será usado se não houver padrão local.')}</p>
    <label className="editorField">{t('Backup and avatars','Backup e avatares')}
      <input type="file" multiple accept=".json,.txt,text/plain,image/png,image/jpeg,image/webp" disabled={busy}
        onChange={event=>void pick(Array.from(event.target.files??[]))}/></label>
    {selected&&<>
      <label className="editorField">{t('Persona to import','Persona para importar')}
        <select value={index} disabled={busy} onChange={e=>{setIndex(Number(e.target.value));setAvatar(undefined);setMessage('')}}>
          {entries.map((item,i)=><option key={item.key} value={i}>{typeof item.name==='string'?item.name:'?'} · {item.key}</option>)}
        </select></label>
      {!images.some(file=>file.name===selected.key)&&<label className="editorField" key={selected.key}>
        {t('Optional avatar','Avatar opcional')} · {selected.key}
        <input type="file" accept="image/png,image/jpeg,image/webp" disabled={busy}
          onChange={event=>setAvatar(event.target.files?.[0])}/>
      </label>}
      <button className="primary" disabled={busy} onClick={()=>void run(selected)}>{t('Import persona','Importar persona')}</button>
    </>}
    {message&&<p role="status">{message}</p>}
  </details>
}
