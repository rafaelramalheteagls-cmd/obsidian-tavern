import {useEffect,useState} from 'react'
import {projectNames,type CharacterEditor} from '@tavern/contracts'
import {api} from './api.ts'
import {CharacterGallery} from './CharacterGallery.tsx'
import {Modal} from './Modal.tsx'
import type {Translator} from './workspace.tsx'

/** A character as one chat uses it: the revision it keeps, which can be older than the one in the library. */
export type ChatCharacter={id:string;revision:string;name:string}

/** What the card of a character says, read without leaving the chat. */
export function CharacterSheet({character,scenario,changeScenario,user,members,session,configuration,t,blocked,saving,reload,close,edit}:{
  character:ChatCharacter;scenario:string|undefined;changeScenario:()=>void;user:string;session:string;configuration:string
  /** Everyone in the chat, in order. */
  members:readonly {revision:string;muted?:true}[]
  t:Translator;blocked:boolean;saving:(value:boolean)=>void;reload:()=>Promise<unknown>;close:()=>void
  edit:(editor:CharacterEditor)=>void
}){
  const [data,setData]=useState<CharacterEditor>()
  const [busy,setBusy]=useState(false)
  const [error,setError]=useState('')
  const path='characters/'+encodeURIComponent(character.id)
  useEffect(()=>{
    let alive=true
    void api<CharacterEditor>(path+'?revision='+encodeURIComponent(character.revision)).then(value=>{if(alive)setData(value)},
      ()=>{if(alive)setError(t('The card could not be opened. The character may have been deleted from the library.',
        'Não foi possível abrir a ficha. O personagem pode ter sido excluído da biblioteca.'))})
    return()=>{alive=false}
  },[path,character.revision])
  const fields=data?.revision.fields,latest=data?.character.revision
  const outdated=!!data&&!data.character.archived&&latest!==character.revision
  async function editLatest(){
    setBusy(true);setError('')
    try{edit(await api<CharacterEditor>(path))}
    catch{setError(t('The editor could not be opened.','Não foi possível abrir o editor.'));setBusy(false)}
  }
  async function useLatest(latest=data?.character.revision){
    if(busy||blocked||!latest)return
    setBusy(true);saving(true);setError('')
    try{
      await api('sessions/group',{session,expectedConfiguration:configuration,members:members.map(({revision,muted})=>
        ({revision:revision===character.revision?latest:revision,...(muted?{muted}:{})}))})
      await reload()
      close()
    }catch(failure){
      const stale=failure instanceof Error&&failure.message==='stale'
      setError(stale?t('The chat changed meanwhile. Try again.','A conversa mudou nesse meio tempo. Tente novamente.'):
        t('The new version could not be used now.','Não foi possível usar a versão nova agora.'))
      if(stale)await reload().catch(()=>undefined)
      setBusy(false)
    }finally{saving(false)}
  }
  // Cards name the two sides with macros. The stored text stays as it is.
  const shown=(text:string)=>(projectNames(text,{char:fields?.name??character.name,user})??text).trim()
  const part=(title:string,text:string,open=true)=>text.trim()&&<details key={title} open={open}><summary>{title}</summary><p dir="auto">{shown(text)}</p></details>
  return <Modal title={fields?.name??character.name} close={close} busy={busy} className="newChat characterSheet">
    <div className="sheetScroll">
    {error&&<p role="alert" className="notice">{error}</p>}
    {!data&&!error&&<p role="status">{t('Loading the card…','Carregando a ficha…')}</p>}
    {data&&fields&&<>
      <CharacterGallery id={character.id} name={fields.name} photo={fields.avatar} images={data.character.gallery} large blocked={busy} t={t}
        changed={next=>setData(before=>before&&{...before,character:next.character})}
        choose={async image=>{
          const next=await api<CharacterEditor>('characters/gallery',{id:character.id,operation:'photo',image})
          setData(before=>before&&{...before,character:next.character})
          // A chat that was up to date shows the new photo at once. Another one keeps its version until asked.
          if(!outdated&&!data.character.archived)await useLatest(next.character.revision)
        }}/>
      {(!!fields.creator||!!data.character.tags.length)&&<p className="sheetMeta">
        {[fields.creator&&t('By ','Por ')+fields.creator,...data.character.tags].filter(Boolean).join(' · ')}</p>}
      {outdated&&<div className="sheetNewer"><p>{t('This card was edited after the chat began. The chat still uses the version below.',
        'Esta ficha foi editada depois que a conversa começou. A conversa ainda usa a versão abaixo.')}</p>
        <button type="button" className="primary" disabled={busy||blocked} onClick={()=>void useLatest()}>{t('Use the new version in this chat','Usar a versão nova nesta conversa')}</button></div>}
      <div className="sheetParts">
        {part(t('Description','Descrição'),fields.description)}
        {part(t('Personality','Personalidade'),fields.personality)}
        {scenario===undefined?part(t('Scenario','Cenário'),fields.scenario):part(t('Scenario of this chat','Cenário desta conversa'),scenario)}
        <button type="button" className="outline scenarioChange" disabled={busy||blocked} onClick={changeScenario}>{t('Change the scenario in this chat','Trocar o cenário nesta conversa')}</button>
        {part(t('First message','Primeira mensagem'),fields.firstMessage,false)}
        {fields.alternateGreetings.map((text,index)=>part(t('Other greeting','Outra saudação')+' '+(index+1),text,false))}
        {part(t('Example dialogue','Diálogo de exemplo'),fields.exampleDialogue,false)}
        {part(t('System prompt','Prompt de sistema'),fields.systemPrompt,false)}
        {part(t('Post-history instructions','Instruções após o histórico'),fields.postHistoryInstructions,false)}
        {part(t('Creator notes','Notas do criador'),fields.creatorNotes,false)}
        {part(t('Private notes','Notas privadas'),fields.privateNotes,false)}
      </div></>}
    </div>
    <div className="end">{data&&<button type="button" className="outline" disabled={busy} onClick={()=>void editLatest()}>{t('Edit character','Editar personagem')}</button>}
      <button type="button" className="outline" disabled={busy} onClick={close}>{t('Close','Fechar')}</button></div>
  </Modal>
}
