import {useId,useState} from 'react'
import {storyFields,storyNameLimit,storyTextLimit,type StoryAddition,type StoryListView} from '@tavern/contracts'
import type {Translator} from './workspace.tsx'

type Entry=StoryListView['entries'][number]
type Kind=Entry['kind']
const key=(name:string)=>name.normalize('NFC').toLowerCase().replace(/\s+/g,' ').trim()
/** The first ones are what a story asks for most. The rest is folded away. */
const shown=3

/** Adds what no reply said: to an entry of the list, or as a new one. */
export function StoryAdd({entry,entries,label,t,busy,save,close}:{entry?:Entry;entries:readonly Entry[];label:(attribute:string)=>string;t:Translator;busy:boolean
  save:(add:StoryAddition)=>void;close:()=>void}){
  const field=useId(),[own,setKind]=useState<Kind>('item'),kind=entry?.kind??own
  const [name,setName]=useState(''),[other,setOther]=useState(''),[values,setValues]=useState<Record<string,string>>({})
  const fields=storyFields[kind].filter(attribute=>!entry?.values.some(row=>row.attribute===attribute))
  const pair=kind==='pair',filled=fields.flatMap(attribute=>values[attribute]?.trim()?[{attribute,value:values[attribute].trim()}]:[])
  const called=pair?name.trim()+' → '+other.trim():name.trim(),known=!entry&&entries.some(row=>row.kind===kind&&key(row.name)===key(called))
  const ready=!busy&&!known&&filled.length>0&&(!!entry||!!name.trim()&&(!pair||!!other.trim()))
  const input=(attribute:string,first=false)=><label key={attribute}>{label(attribute)}<input dir="auto" autoFocus={first} value={values[attribute]??''} maxLength={storyTextLimit} readOnly={busy}
    onChange={event=>setValues({...values,[attribute]:event.target.value})}/></label>
  return <form className="storyFix storyAdd" aria-label={entry?t('Add to ','Acrescentar a ')+entry.name:t('Add to the story','Acrescentar à história')} aria-describedby={field+'-note'}
    onKeyDown={event=>{if(event.key==='Escape'&&!event.nativeEvent.isComposing){event.preventDefault();event.stopPropagation();close()}}}
    onSubmit={event=>{event.preventDefault();if(ready)save({add:entry?{entity:entry.id}:pair?{kind,from:name.trim(),to:other.trim()}:{kind,name:name.trim()} as StoryAddition['add'],values:filled})}}>
    {!entry&&<><label>{t('What it is about','Sobre o que é')}<select value={kind} disabled={busy} onChange={event=>{setKind(event.target.value as Kind);setValues({})}}>
      <option value="item">{t('A thing','Um item')}</option><option value="person">{t('A person','Uma pessoa')}</option><option value="quest">{t('A quest','Uma missão')}</option><option value="pair">{t('A relationship','Um relacionamento')}</option></select></label>
      <label>{pair?t('Who feels it','Quem sente'):t('Name','Nome')}<input autoFocus dir="auto" value={name} maxLength={storyNameLimit} readOnly={busy} aria-describedby={known?field+'-known':undefined} onChange={event=>setName(event.target.value)}/></label>
      {pair&&<label>{t('For whom','Por quem')}<input dir="auto" value={other} maxLength={storyNameLimit} readOnly={busy} onChange={event=>setOther(event.target.value)}/></label>}
      {known&&<p id={field+'-known'} role="status">{t('It is in the list already. Open it there to correct or add.','Isto já está na lista. Abra lá para corrigir ou acrescentar.')}</p>}</>}
    {fields.slice(0,shown).map((attribute,index)=>input(attribute,!!entry&&!index))}
    {fields.length>shown&&<details><summary>{t('More','Mais')}</summary>{fields.slice(shown).map(attribute=>input(attribute))}</details>}
    <small id={field+'-note'}>{t('Fill in what you want. The AI reads this, so do not write a secret of the story here.','Preencha o que quiser. A IA lê isto, então não escreva aqui um segredo da história.')}</small>
    <div className="storyActions"><button type="submit" className="primary" disabled={!ready}>{t('Save','Salvar')}</button><button type="button" className="outline" disabled={busy} onClick={close}>{t('Cancel','Cancelar')}</button></div>
  </form>
}
