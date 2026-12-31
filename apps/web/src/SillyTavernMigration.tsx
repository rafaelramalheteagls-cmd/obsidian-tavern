import {useState} from 'react'
import {classifySillyTavernPath,groupLimit,sillyTavernGroup,sillyTavernGroupCast,sillyTavernGroupChat,type SillyTavernGroup,sillyTavernChatSpeaker,sillyTavernGlobalRules,type SillyTavernPresetReceipt,type CardImportPreview,type SillyTavernChatReceipt} from '@tavern/contracts'
import {api,previewCardFile,RequestError} from './api.ts'
import {cardFieldProblem} from './CardTransferPanel.tsx'
import {Icon} from './icons.tsx'
import {offNotes} from './presetImport.ts'
import type {Translator} from './workspace.tsx'
import {characterLinks,groupLink,groupLinks,importPersona,personaError,PersonaLinks,profileSettings,readPersonas} from './PersonaImport.tsx'
import './st-migration.css'

type Kind='persona'|'character'|'world'|'preset'|'chat'|'group'
type Found={entries?:Awaited<ReturnType<typeof readPersonas>>;images?:Map<string,File>;rules?:unknown[];file:File;path:string;kind:Kind;name:string;character?:string;group?:SillyTavernGroup}
type Outcome={path:string;name:string;status:'imported'|'skipped'|'failed';detail:string;unlinked?:boolean;warn?:boolean}
type Filter='all'|'failed'|'unlinked'
const fileLimits={persona:16*1024*1024,character:32*1024*1024,world:1024*1024,preset:1024*1024,chat:16*1024*1024,group:16*1024*1024}
const order:Kind[]=['character','world','persona','preset','chat','group']
const normalize=(name:string)=>name.normalize('NFKC').trim().toLocaleLowerCase()

async function digest(text:string){
  const bytes=new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(text)))
  return [...bytes].slice(0,20).map(byte=>byte.toString(16).padStart(2,'0')).join('')
}
const relative=(file:File)=>(file as File&{webkitRelativePath?:string}).webkitRelativePath||file.name
const label=(item:Found)=>item.kind==='chat'||item.kind==='group'?(item.character+' · '+item.name):item.name

/** Batch migration from a SillyTavern data folder, built on the reviewed card, lorebook and chat imports. */
export function SillyTavernMigration({t,known,onBack,onDone}:{
  t:Translator;known:readonly {name:string;revision:string}[];onBack:()=>void;onDone:()=>Promise<void>
}){
  const [found,setFound]=useState<Found[]>([])
  const [folder,setFolder]=useState('')
  const [include,setInclude]=useState<Record<Kind,boolean>>({persona:true,character:true,world:true,preset:true,chat:true,group:true})
  const [busy,setBusy]=useState(false)
  const [progress,setProgress]=useState(0)
  const [total,setTotal]=useState(0)
  const [outcomes,setOutcomes]=useState<Outcome[]>([])
  const [filter,setFilter]=useState<Filter>('all')
  const reasons:Record<string,string>={
    'file-too-large':t('File is larger than the import limit.','O arquivo é maior que o limite de importação.'),
    'chat-jsonl':t('Not a valid SillyTavern chat file.','Não é um arquivo de chat válido do SillyTavern.'),
    'chat-shape':t('Unrecognized chat format.','Formato de chat não reconhecido.'),
    'chat-size':t('The chat has too many messages.','O chat tem mensagens demais.'),
    'chat-file-size':t('The chat file is empty or too large.','O arquivo de chat está vazio ou é grande demais.'),
    'card-json':t('Not a valid character card.','Não é um cartão de personagem válido.'),
    'card-png':t('This PNG has no character card inside.','Este PNG não tem um cartão de personagem dentro.'),
    'world-info-shape':t('Unrecognized lorebook format.','Formato de lorebook não reconhecido.'),
    'lorebook-file-size':t('The lorebook file is too large.','O arquivo de lorebook é grande demais.'),
    'preset-source-shape':t('Not a SillyTavern chat preset.','Não é um preset de chat do SillyTavern.'),
    'invalid-request':t('The file could not be read.','Não foi possível ler o arquivo.'),
  }
  const reason=(code:string)=>reasons[code]??t('Import failed','Falha na importação')+' ('+code+')'
  async function pick(list:FileList|null){
    setBusy(true)
    const files=Array.from(list??[])
    const roots=new Set<string>()
    for(const file of files){
      const path=relative(file),match=/^(.*\/)(?:User Avatars|chats|groups|group chats|characters|worlds|OpenAI Settings)\//.exec(path)
      if(match)roots.add(match[1]!)
    }
    const images=new Map(files.filter(file=>relative(file).includes('/User Avatars/')).map(file=>[relative(file),file]))
    setOutcomes([]);setProgress(0);setFilter('all')
    const items:Found[]=[]
    // Global regex rules live in the profile settings and go into every preset of that profile.
    const globals=new Map<string,unknown[]>()
    const groups:{root:string;group:SillyTavernGroup;file:File;path:string}[]=[],groupChats:Found[]=[]
    let root=''
    for(const file of files){
      const path=relative(file),kind=classifySillyTavernPath(path)
      root||=path.split('/')[0]??''
      if(kind.kind==='ignored'&&profileSettings(path,roots)){
        if(file.size<=fileLimits.persona)try{globals.set(path.slice(0,-file.name.length),sillyTavernGlobalRules(await file.text()))}
        catch{/* Reported below as invalid settings. */}
        try{
          const entries=await readPersonas(file,true)
          if(entries.length)items.push({file,path,kind:'persona',name:file.name,entries,images})
        }catch{items.push({file,path,kind:'persona',name:file.name})}
      }
      if(kind.kind==='ignored')continue
      if(kind.kind==='group'){
        const group=file.size<=fileLimits.group?sillyTavernGroup(await file.text()):undefined
        if(group)groups.push({root:path.slice(0,path.lastIndexOf('/groups/')+1),group,file,path})
        else items.push({file,path,kind:'group',character:t('Group','Grupo'),name:kind.name})
        continue
      }
      if(kind.kind==='groupChat'){groupChats.push({file,path,kind:'group',character:t('Group','Grupo'),name:kind.name});continue}
      items.push({file,path,kind:kind.kind,name:kind.name,...(kind.kind==='chat'?{character:kind.character}:{})})
    }
    for(const item of groupChats){
      const profile=item.path.slice(0,item.path.lastIndexOf('/group chats/')+1)
      const group=groups.find(({root,group})=>root===profile&&group.chats.includes(item.name))?.group
      items.push(group?{...item,group,character:group.name||t('Group','Grupo')}:item)
    }
    // A group without a chat has nothing to bring, but it is listed, so that nobody looks for it in vain.
    for(const {group,file,path} of groups)if(!items.some(item=>item.group===group))
      items.push({file,path,kind:'group',group,character:group.name||t('Group','Grupo'),name:t('no chats','sem conversas')})
    for(const item of items)if(item.kind==='preset')item.rules=globals.get(item.path.slice(0,item.path.lastIndexOf('/OpenAI Settings/')+1))??[]
    setFolder(root);setFound(items);setBusy(false)
  }
  const count=(kind:Kind)=>found.filter(item=>item.kind===kind).length
  const selected=found.filter(item=>include[item.kind])
  async function run(){
    if(busy||!selected.length)return
    setBusy(true);setOutcomes([]);setProgress(0);setTotal(selected.length);setFilter('all')
    const log:Outcome[]=[]
    const profiles=new Map<string,PersonaLinks>()
    const cards=new Map<string,string|null>()
    function rememberCard(item:Found,id:string){
      const path=item.path.replace(/\.json$/i,'.png')
      cards.set(path,cards.has(path)&&cards.get(path)!==id?null:id)
    }
    // Chats link to cards imported now, or else to library characters with the same name.
    const profileCharacters=new Map<string,string>()
    const characters=new Map(known.map(item=>[normalize(item.name),item.revision]))
    // Card files are certain. A name counts only if one card has it.
    const files=new Map<string,string>(),named=new Map<string,string|null>()
    const nameCard=(key:string,revision:string)=>named.set(key,named.has(key)&&named.get(key)!==revision?null:revision)
    for(const item of known)nameCard(normalize(item.name),item.revision)
    function remember(item:Found,name:string,revision:string){
      const root=item.path.slice(0,item.path.lastIndexOf('/characters/')+1)
      for(const alias of [item.name,name])profileCharacters.set(root+normalize(alias),revision)
      files.set(root+normalize(item.name),revision)
      nameCard(root+normalize(name),revision)
    }
    const record=(item:Found,status:Outcome['status'],detail:string,unlinked=false,warn=unlinked)=>{
      log.push({path:item.path,name:label(item),status,detail,...(unlinked?{unlinked}:{}),...(warn?{warn}:{})});setOutcomes([...log])
    }
    /** What changed on the way in, for the chat of a character or of a group. */
    const chatNotes=(result:SillyTavernChatReceipt,links:string[])=>[
      ...(links.includes('missing-lock')?[t('Chat persona lock unavailable','Trava de persona indisponível')]:[]),
      ...(links.includes('ambiguous')?[t('Multiple persona links. Using local defaults','Várias personas vinculadas. Usando padrões locais')]:[]),
      ...(links.includes('unavailable')?[t('Persona unavailable. Using local defaults','Persona indisponível. Usando padrões locais')]:[]),
      ...(result.warnings.includes('persona-kept')?[t('Existing persona choice kept','Escolha de persona existente mantida')]:[]),
      ...(result.alternatives?[result.alternatives+' '+t('alternatives','alternativas')]:[]),
      ...(result.warnings.includes('long-messages-truncated')?[t('very long messages shortened to 32,000 characters','mensagens muito longas cortadas em 32 mil caracteres')]:[]),
      ...(result.warnings.includes('long-alternatives-dropped')?[t('swipes over 32,000 characters left out','swipes com mais de 32 mil caracteres deixados de fora')]:[]),
      ...(result.warnings.includes('author-note-adjusted')?[t('author’s note placed near the last messages, in every reply','nota do autor colocada perto das últimas mensagens, em toda resposta')]:[]),
      ...(result.warnings.includes('scenario-shortened')?[t('scenario of the chat shortened to 16,000 characters','cenário da conversa cortado em 16 mil caracteres')]:[])]
    const finish=(item:Found,result:SillyTavernChatReceipt,parts:string[],warn:boolean)=>
      record(item,result.repeated&&!result.relinked?'skipped':'imported',
        (result.repeated?(result.relinked?t('Links updated','Vínculos atualizados'):t('Already imported','Já importado'))+' · ':'')+parts.join(' · '),
        !result.linked,!result.linked||warn||result.warnings.some(code=>code==='persona-kept'||code==='author-note-adjusted'||code==='scenario-shortened'||code.startsWith('long-')))
    const ordered=[...selected].sort((a,b)=>order.indexOf(a.kind)-order.indexOf(b.kind))
    for(const [index,item] of ordered.entries()){
      try{
        if(item.file.size>fileLimits[item.kind]){
          const mb=(bytes:number)=>(bytes/1024/1024).toFixed(bytes<10*1024*1024?1:0)+' MB'
          record(item,'failed',t('File is ','O arquivo tem ')+mb(item.file.size)+t('; the limit is ','; o limite é ')+mb(fileLimits[item.kind])+'.')
          setProgress(index+1);continue
        }
        if(item.kind==='persona'){
          if(!item.entries){
            setProgress(index+1)
            record(item,'failed',t('Invalid persona settings','Configurações de personas inválidas'))
            continue
          }
          const root=item.path.slice(0,-item.file.name.length)
          const links=new PersonaLinks()
          profiles.set(root,links)
          const details:string[]=[]
          let failed=false,added=false,warn=false
          for(const entry of item.entries){
            try{
              const image=item.images?.get(root+'User Avatars/'+entry.key)
              const result=await importPersona(entry,image,t,id=>cards.get(root+'characters/'+id)??undefined)
              links.add(entry,result.revision,[...result.characters,...groupLinks(entry.descriptor)])
              details.push(result.detail)
              added||=!result.repeated||result.warnings.includes('avatar-added')
              warn||=result.warn
            }catch(error){
              failed=true
              links.add(entry,null,[...characterLinks(entry.descriptor),...groupLinks(entry.descriptor)])
              details.push(entry.key+' · '+personaError(error,t))
            }
          }
          record(item,failed?'failed':added?'imported':'skipped',details.join(' | '),false,warn)
        }else if(item.kind==='character'){
          const preview:CardImportPreview=await previewCardFile(item.file)
          const same=preview.duplicates.find(match=>match.match==='same-file')
          if(same){
            void api('cards/cancel',{ticket:preview.ticket}).catch(()=>{})
            if(!same.archived)rememberCard(item,same.id)
            remember(item,preview.name,same.revision)
            record(item,'skipped',t('Already in the library','Já está na biblioteca'))
          }else{
            const result=await api<{id:string;revisionId:string;name:string}>('cards/import/confirm',
              {ticket:preview.ticket,mode:'new',...(preview.lorebook?{lorebook:true}:{})})
            rememberCard(item,result.id)
            remember(item,result.name,result.revisionId)
            record(item,'imported',t('Character added','Personagem adicionado')+(preview.lorebook?' · '+t('embedded lorebook linked','lorebook incorporado vinculado'):''))
          }
        }else if(item.kind==='world'){
          const preview=await api<{ticket:string;name:string;count:number;targetCandidates:unknown[];existing?:string}>('lorebooks/import',
            {dialect:'sillytavern-1.19.1',text:await item.file.text(),name:item.name.slice(0,120)})
          // Only identical content counts as already imported; a different book with the same name is kept as its own book.
          if(preview.existing){
            record(item,'skipped',t('Already in the library','Já está na biblioteca'))
          }else{
            await api('lorebooks/confirm',{ticket:preview.ticket,accept:true})
            record(item,'imported',preview.count+' '+t('entries','entradas')+(preview.targetCandidates.length?' · '+t('kept separate from a lorebook with the same name','mantido separado de um lorebook com o mesmo nome'):''))
          }
        }else if(item.kind==='preset'){
          const result=await api<SillyTavernPresetReceipt>('engine/import/sillytavern',
            {name:item.name.trim().slice(0,120),text:await item.file.text(),rules:item.rules??[]})
          const notes=offNotes(result.off,t)
          record(item,result.repeated?'skipped':'imported',[...(result.repeated?[t('Already in the library','Já está na biblioteca')]:[
            result.modules+' '+t('prompts','prompts'),...(result.rules?[result.rules+' '+t('regex rules','regras de regex')]:[]),
            ...(result.sameName?[t('kept separate from a preset with the same name','mantido separado de um preset com o mesmo nome')]:[]),
            ...(result.filtered?[t('private data removed','dados privados removidos')]:[]),...notes])].join(' · '),false,
            !result.repeated&&(!!notes.length||result.filtered))
        }else if(item.kind==='group'&&/\.json$/i.test(item.path)){
          if(item.group)record(item,'skipped',t('The group has no chat: start one here with these characters','O grupo não tem conversa: inicie uma aqui com esses personagens'))
          else record(item,'failed',t('Not a valid SillyTavern group.','Não é um grupo válido do SillyTavern.'))
        }else if(item.kind==='group'){
          const {group}=item,text=sillyTavernGroupChat(await item.file.text(),group?.metadata[item.name])
          const root=item.path.slice(0,item.path.lastIndexOf('/group chats/')+1),cast=sillyTavernGroupCast(text)
          const find=(file:string|null,name:string)=>{
            const stem=normalize((file??'').replace(/\.[^.]+$/,'')),byName=normalize(name||stem)
            const card=file&&files.get(root+stem)
            // The cards of this folder are here and this file is not: another card with its name would be a guess.
            if(card||file&&[...files.keys()].some(key=>key.startsWith(root)))return card||undefined
            return byName?named.has(root+byName)?named.get(root+byName):named.get(byName):undefined
          }
          const nameOf=(file:string)=>cast.find(row=>row.file===file)?.name??''
          const said=cast.map(row=>({...row,revision:find(row.file,row.name)}))
          // A chat whose group is gone has the ones who spoke in it.
          const members=(group?group.members:cast.flatMap(row=>row.file??[])).map(file=>({file,revision:find(file,nameOf(file)),muted:!!group?.disabled.includes(file)}))
          const present=members.flatMap(({revision,muted})=>revision?[{revision,...(muted?{muted:true as const}:{})}]:[])
          const party=present.filter(member=>!member.muted).slice(0,groupLimit)
          const taking=new Set([...party,...present.filter(member=>member.muted).slice(0,groupLimit-party.length)])
          const missing=[...new Set([...members.filter(member=>!member.revision).map(member=>nameOf(member.file)||member.file.replace(/\.[^.]+$/,'')),
            ...said.filter(row=>!row.revision).map(row=>row.name)])].filter(Boolean)
          const {warnings,...selection}=(profiles.get(root)??new PersonaLinks()).resolve(text,'',groupLink(group?.id??''))
          const result=await api<SillyTavernChatReceipt>('sessions/import/sillytavern',{
            key:'st-'+await digest(item.path+'\n'+text),title:label(item).slice(0,120),text,characterRevision:null,...selection,
            group:{order:group?.order??'natural',members:present.filter(member=>taking.has(member)),
              cast:said.flatMap(({file,name,revision})=>revision?[{file,name,revision}]:[])}
          })
          const people=new Set([...taking].map(member=>member.revision)).size
          const parts=[result.turns+' '+t('messages','mensagens'),...(people?[people+' '+(people===1?t('character','personagem'):t('characters','personagens'))]:[]),...chatNotes(result,warnings)]
          if(!group)parts.push(t('its group no longer exists','o grupo dela não existe mais'))
          if(missing.length)parts.push(t('not in the library, names kept in the messages: ','fora da biblioteca, nomes mantidos nas mensagens: ')+missing.slice(0,8).join(', ')+(missing.length>8?'…':''))
          if(present.length>taking.size)parts.push(t('only 16 characters fit in a group','só cabem 16 personagens em um grupo'))
          finish(item,result,parts,!!warnings.length||missing.length>0||present.length>taking.size)
        }else{
          const text=await item.file.text()
          const root=item.path.slice(0,item.path.lastIndexOf('/chats/')+1)
          const name=normalize(item.character??'')
          const byFolder=files.get(root+name)??profileCharacters.get(root+name)??characters.get(name)
          // SillyTavern suffixes a chat folder with a number when card files collide ("Name1").
          // Only then fall back to the speaker name in the messages, and only if it is that base name.
          const speaker=byFolder?'':normalize(sillyTavernChatSpeaker(text)??'')
          const suffixed=!!speaker&&name.length>speaker.length&&name.startsWith(speaker)&&/^\d+$/.test(name.slice(speaker.length))
          const bySpeaker=suffixed?profileCharacters.get(root+speaker)??characters.get(speaker):undefined
          const characterRevision=byFolder??bySpeaker??null
          const {warnings,...selection}=(profiles.get(root)??new PersonaLinks()).resolve(text,item.character??'')
          const result=await api<SillyTavernChatReceipt>('sessions/import/sillytavern',{
            key:'st-'+await digest(item.path+'\n'+text),title:label(item).slice(0,120),text,characterRevision,...selection
          })
          const parts=[result.turns+' '+t('messages','mensagens'),...chatNotes(result,warnings)]
          if(!result.linked)parts.push(t('no linked character','sem personagem vinculado'))
          else if(bySpeaker)parts.push(t('linked by the character name in its messages','vinculado pelo nome do personagem nas mensagens'))
          finish(item,result,parts,!!warnings.length)
        }
      }catch(error){
        const code=error instanceof Error?error.message:'invalid-request'
        // A chat with only a header or empty messages has nothing to bring over: that is not a failure.
        if(code==='chat-empty')record(item,'skipped',t('Empty chat: nothing to import','Chat vazio: nada para importar'))
        else record(item,'failed',error instanceof RequestError&&error.field?cardFieldProblem(error.field,t):reason(code))
      }
      setProgress(index+1)
    }
    setBusy(false)
    if(log.some(item=>item.status==='failed'))setFilter('failed')
    await onDone().catch(()=>{})
  }
  const imported=outcomes.filter(item=>item.status==='imported').length
  const skipped=outcomes.filter(item=>item.status==='skipped').length
  const failed=outcomes.filter(item=>item.status==='failed').length
  const unlinked=outcomes.filter(item=>item.unlinked).length
  const visible=outcomes.filter(item=>filter==='all'||(filter==='failed'?item.status==='failed':item.unlinked))
  const kinds:Record<Kind,{title:string;hint:string}>={
    persona:{title:t('Personas','Personas'),hint:t('From settings.json and User Avatars. Fills an empty default.','De settings.json e User Avatars. Define o padrão se estiver vazio.')},
    character:{title:t('Characters','Personagens'),hint:t('Cards from characters/. Identical cards are reused.','Cartões de characters/. Cartões idênticos são reaproveitados.')},
    world:{title:t('Lorebooks','Lorebooks'),hint:t('World info from worlds/. Imported inactive.','World info de worlds/. Entram inativos.')},
    preset:{title:t('Presets','Presets'),hint:t('Chat presets with their regex rules, plus your global rules. Choose one in a chat under Presets (Advanced mode).',
      'Presets de chat com suas regras de regex, mais as suas regras globais. Escolha um na conversa em Presets (modo Avançado).')},
    group:{title:t('Groups','Grupos'),hint:t('Group chats from groups/ and group chats/, with who said each message.','Conversas de groups/ e group chats/, com quem disse cada mensagem.')},
    chat:{title:t('Chats','Chats'),hint:t('Chats from chats/, linked to characters with the same name.','Chats de chats/, vinculados a personagens com o mesmo nome.')},
  }
  return <section className="panel stMigration" aria-label={t('Import from SillyTavern','Importar do SillyTavern')}>
    <header className="characterHeading">
      <div><h2>{t('Import from SillyTavern','Importar do SillyTavern')}</h2>
        <p>{t('Bring personas, characters, lorebooks, presets, regex rules, chats and groups from your SillyTavern data. Nothing in SillyTavern is changed, and running it again does not duplicate anything.',
          'Traga personas, personagens, lorebooks, presets, regras de regex, chats e grupos dos seus dados do SillyTavern. Nada no SillyTavern é alterado, e importar de novo não duplica nada.')}</p></div>
      <div className="libraryActions"><button className="outline" disabled={busy} onClick={onBack}>{t('Back','Voltar')}</button></div>
    </header>
    <label className="stPick" aria-disabled={busy}>
      <span className="stPickIcon" aria-hidden="true"><Icon name="folder"/></span>
      <span>
        <strong>{folder?t('Folder','Pasta')+': '+folder:t('Choose your SillyTavern data folder','Escolha a pasta de dados do SillyTavern')}</strong>
        <small>{folder?found.length+' '+t('files recognized','arquivos reconhecidos'):'SillyTavern\\data\\default-user'}</small>
      </span>
      <span className="outline">{folder?t('Change','Trocar'):t('Choose folder','Escolher pasta')}</span>
      <input type="file" multiple disabled={busy} {...{webkitdirectory:'',directory:''}} onChange={event=>pick(event.target.files)}/>
    </label>
    {folder&&!found.length&&<p className="stEmpty">{t('No personas, characters, lorebooks, presets or chats were found. Choose the "default-user" folder inside SillyTavern\'s "data" folder.',
      'Nenhuma persona, personagem, lorebook, preset ou chat encontrado. Escolha a pasta "default-user" dentro da pasta "data" do SillyTavern.')}</p>}
    {found.length>0&&<>
      <fieldset className="stKinds" disabled={busy}>
        <legend>{t('What to import','O que importar')}</legend>
        {order.filter(kind=>!['persona','preset','group'].includes(kind)||count(kind)>0).map(kind=><label key={kind} className="stKind">
          <input type="checkbox" checked={include[kind]&&count(kind)>0} disabled={!count(kind)}
            onChange={event=>setInclude({...include,[kind]:event.target.checked})}/>
          <b>{count(kind)}</b><span>{kinds[kind].title}</span><small>{kinds[kind].hint}</small>
        </label>)}
      </fieldset>
      <div className="stActions">
        <p>{busy?t('Keep this page open until the import finishes.','Mantenha esta página aberta até a importação terminar.'):
          t('Characters are imported first so chats can link to them.','Personagens entram primeiro para os chats poderem se vincular a eles.')}</p>
        <button className="primary" disabled={busy||!selected.length} onClick={()=>void run()}>
          {busy?t('Importing…','Importando…'):t('Import','Importar')+' '+selected.length+' '+t('files','arquivos')}</button>
      </div>
    </>}
    {(busy||outcomes.length>0)&&<div className="stProgress">
      <progress max={total||1} value={progress} aria-label={t('Import progress','Progresso da importação')}/>
      <div className="stStats" role="status">
        <span className="stStat">{progress}/{total}</span>
        <span className="stStat" data-tone="ok">✓ {imported} {t('imported','importados')}</span>
        {skipped>0&&<span className="stStat" data-tone="skip">– {skipped} {t('already present','já existentes')}</span>}
        {unlinked>0&&<span className="stStat" data-tone="warn">{unlinked} {t('without character','sem personagem')}</span>}
        {failed>0&&<span className="stStat" data-tone="fail">✗ {failed} {t('failed','com falha')}</span>}
      </div>
      {(failed>0||unlinked>0)&&<div className="stFilters" role="group" aria-label={t('Show','Mostrar')}>
        <button aria-pressed={filter==='all'} onClick={()=>setFilter('all')}>{t('All','Todos')}</button>
        {failed>0&&<button aria-pressed={filter==='failed'} onClick={()=>setFilter('failed')}>{t('Failed','Com falha')} ({failed})</button>}
        {unlinked>0&&<button aria-pressed={filter==='unlinked'} onClick={()=>setFilter('unlinked')}>{t('Without character','Sem personagem')} ({unlinked})</button>}
      </div>}
      {filter==='unlinked'&&<p>{t('These chats have no character with the same name in the library. Import the matching card, then import the folder again to link them.',
        'Estes chats não têm personagem com o mesmo nome na biblioteca. Importe o cartão correspondente e importe a pasta de novo para vinculá-los.')}</p>}
      <ul className="stLog">{visible.map(item=><li key={item.path} data-status={item.status}>
        <span className="mark" aria-hidden="true">{{imported:'✓',skipped:'–',failed:'✗'}[item.status]}</span>
        <span className="name" title={item.path}>{item.name}</span>
        <span className={'detail'+(item.warn&&item.status!=='failed'?' warnText':'')}>{item.detail}</span>
      </li>)}</ul>
    </div>}
  </section>
}
