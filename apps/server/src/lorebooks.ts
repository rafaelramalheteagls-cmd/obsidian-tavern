import {randomUUID} from './web.ts'
import {entryStatus,loreSearchLineLimit,planLore,simulateLore,type LorePlan} from '@tavern/lore-engine'
import {loreEffects,loreIdentity,scanSources,selectionSettings,storyLine,withGreeting} from './runtime-lore.ts'
import {castOf,identityNames,projectOpening} from './character-identity.ts'
import {cardInChat} from './author-note.ts'
import {sha256Hex,guardOf,matches,branchPath} from '@tavern/core'
import {loreSimulation,studioRuleNames,studioRules,type SimulationResult,type StudioRules} from '@tavern/contracts'
import {decodeWorldInfo,projectWorldInfo,type WorldInfoBook,type WorldInfoEntry} from '@tavern/compatibility'
import {lorebookArchive,lorebookBind,lorebookConfirm,lorebookExport,lorebookExtract,lorebookImport,lorebookRead,lorebookRevert,lorebookSave,lorebookTarget,lorebookUse,
  type LorebookChoices,type StudioBinding,type StudioCatalog,type StudioEditor,type StudioEntry,type StudioExport,type StudioHead,type StudioReview,type StudioSummary} from '@tavern/contracts'
import {defaultLoreSettings,emptyLorebooks,ensure,loreFilter,loreFilterField,lorebookBindingLimit,lorebookFileLimit,nextConfiguration,personaLabel,type Json,type LibraryState,type Lorebook,
  type LorebookDiagnostic,type LorebookPin,type LorebookRepository,type LorebookRevision,type LorebookState,type Repository,type State} from '@tavern/core'

const standalone='sillytavern-1.19.1'
const lifetime=5*60*1000
const encoder=new TextEncoder()
const loss=(item:LorebookDiagnostic)=>item.reason==='private-data-removed'||item.reason==='scripts-removed'
const digest=(bytes:Uint8Array)=>sha256Hex(bytes)
const normalizeName=(name:string)=>name.normalize('NFKC').trim().toLowerCase().replace(/\s+/g,' ')
const head=(book:Lorebook,revision:LorebookRevision):StudioSummary=>({...book,number:revision.number,
  name:revision.details.name??'',description:(revision.details.description??'').slice(0,360),count:revision.entries.length,dialect:revision.dialect})

function current(state:LorebookState,book:string){
  const item=state.lorebooks[book]
  ensure(item&&!item.deleted,'unknown-lorebook')
  return item
}
function selected(state:LorebookState,book:Lorebook,revision=book.revision){
  const item=state.lorebookRevisions[revision]
  ensure(item?.book===book.id,'unknown-lorebook-revision')
  return item
}
const pending=(state:State,session:string)=>Object.values(state.attempts).some(attempt=>state.branches[attempt.branch]?.story===session&&
  (attempt.status==='running'||attempt.status==='ready'||attempt.status==='partial'))
/** The settings of a chat, while no reply depends on them. */
function openSession(state:State,id:string,expected:string){
  const session=state.sessions[id]
  ensure(session&&!state.campaigns[session.campaign]?.archived,'invalid-session')
  ensure(session.configuration===expected,'stale')
  ensure(!pending(state,id),'session-busy')
  return {session,current:state.sessionConfigurations[session.configuration]!}
}
function guard(state:LorebookState,target:StudioHead){
  const book=current(state,target.book)
  ensure(book.revision===target.expectedRevision&&book.epoch===target.epoch,'stale')
  return book
}

function document(revision:LorebookRevision):WorldInfoBook{
  return {bookId:revision.book,dialect:revision.dialect,executionAllowed:false,details:revision.details,
    card:revision.card,unmapped:revision.unmapped,diagnostics:[],entries:revision.entries.map(entry=>{
      const value=entry.value as Omit<WorldInfoEntry,'identity'>
      return {...value,identity:{bookId:revision.book,entry:{kind:'uid',value:entry.id}}}
    })}
}

const ruleKeys=new Set<string>(studioRuleNames)
// Rules the editor can round-trip unchanged. Values outside the editable range stay as preserved metadata.
function exposed(settings:Record<string,unknown>){
  return Object.entries(settings).filter(([key,value])=>ruleKeys.has(key)&&
    studioRules.shape[key as keyof StudioRules].safeParse(value).success)
}

function savedFilter(entry:WorldInfoEntry,dialect:WorldInfoBook['dialect']){
  const {bag,name}=loreFilterField(dialect)
  return loreFilter(entry[bag][name])
}

function editable(entry:WorldInfoEntry,id:string,dialect:WorldInfoBook['dialect']):StudioEditor['entries'][number]{
  const {settings:{depth,...settings},shared:{comment,constant,selective},keys,secondaryKeys,content,enabled,order,position,role,
    uid,cardPosition,useRegex,card,unmapped,unmappedExtensions}=entry
  const filter=savedFilter(entry,dialect)
  const placement=position??(cardPosition==='before_char'?'before-character':cardPosition==='after_char'?'after-character':undefined)
  const rules=Object.fromEntries(exposed(settings)) as StudioRules
  const inert=Object.fromEntries(Object.entries(settings).filter(([key])=>!Object.hasOwn(rules,key)))
  return {id,keys,secondaryKeys,content,enabled,order,position:placement,role,comment,constant,selective,depth,rules,...(filter?{filter}:{}),
    ...(useRegex===undefined?{}:{useRegex}),advanced:{uid,cardPosition,card,settings:inert,unmapped,unmappedExtensions}}
}

function nextUid(used:Set<string>){
  let value=0
  while(used.has(String(value)))value++
  used.add(String(value))
  return value
}

function editEntry(entry:StudioEntry,previous:WorldInfoEntry|undefined,dialect:WorldInfoBook['dialect'],used:Set<string>,index:number):WorldInfoEntry{
  const {comment,constant,selective,depth,keys,secondaryKeys,content,order,enabled,position,role,rules,filter,useRegex}=entry
  ensure(useRegex===undefined||dialect==='card-v3','lorebook-edit-metadata')
  const base=previous??{identity:{bookId:'studio',entry:{kind:'index',value:index}},keys:[],content:'',
    shared:{},settings:{},card:{},unmapped:{},unmappedExtensions:{},
    ...(dialect===standalone?{uid:nextUid(used)}:{}),...(dialect==='card-v3'?{useRegex:false}:{})}
  const {depth:_depth,...prior}=base.settings
  // A rules object is the complete editable set: exposed rules it omits are cleared, preserved metadata stays in place.
  let settings:Record<string,unknown>=prior
  if(rules){
    const editableNow=new Set(exposed(prior).map(([key])=>key))
    settings={}
    for(const [key,value] of Object.entries(prior)){
      if(Object.hasOwn(rules,key))settings[key]=rules[key as keyof StudioRules]
      else if(!editableNow.has(key))settings[key]=value
    }
    for(const [key,value] of Object.entries(rules))if(!Object.hasOwn(settings,key))settings[key]=value
  }
  const shared={...(comment===undefined?{}:{comment}),...(constant===undefined?{}:{constant}),...(selective===undefined?{}:{selective})}
  const {position:oldPosition,cardPosition:oldCardPosition,role:_role,order:_order,enabled:_enabled,secondaryKeys:_secondaryKeys,...retained}=base
  const preferCard=dialect!==standalone&&oldPosition===undefined&&
    (position==='before-character'||position==='after-character')
  const unmappedRules=dialect===standalone?base.unmapped:base.unmappedExtensions
  ensure((position===undefined||!Object.hasOwn(preferCard?base.unmapped:unmappedRules,'position'))&&
    (role===undefined||!Object.hasOwn(unmappedRules,'role')),'lorebook-edit-metadata')
  const cardPosition=preferCard?(position==='before-character'?'before_char':'after_char'):oldPosition===undefined?undefined:oldCardPosition
  const required=dialect!==standalone
  // An unchanged filter keeps the form it was imported in.
  const field=loreFilterField(dialect),bag=base[field.bag]
  if(filter&&JSON.stringify(filter)!==JSON.stringify(savedFilter(base,dialect)))
    retained[field.bag]={...bag,[field.name]:filter}
  return {...retained,keys,content,...(secondaryKeys===undefined?{}:{secondaryKeys}),...(position===undefined||preferCard?{}:{position}),
    ...(cardPosition===undefined?{}:{cardPosition}),
    ...(role===undefined?{}:{role}),...(useRegex===undefined?{}:{useRegex}),...(required?{order:order??0,enabled:enabled??false}:{
      ...(order===undefined?{}:{order}),...(enabled===undefined?{}:{enabled})}),
    settings:{...settings,...(depth===undefined?{}:{depth})} as WorldInfoEntry['settings'],shared}
}

type Staged={book:WorldInfoBook;source:LorebookRevision['source']}
type Stage=Staged & {preview:StudioReview;expires:number;character?:{id:string;revision:string}}
export type EmbeddedLore=Staged & {dialect:'card-v2'|'card-v3'}

function decodeStaged(bytes:Uint8Array,dialect:WorldInfoBook['dialect'],kind:'json'|'character'):Staged{
  ensure(bytes.byteLength<=lorebookFileLimit,'lorebook-file-size')
  const book=decodeWorldInfo(bytes,dialect,randomUUID())
  const projection=projectWorldInfo(book,dialect)
  ensure(projection.ok,'invalid-lorebook')
  const diagnostics=[...new Map([...book.diagnostics,...projection.diagnostics]
    .map(item=>[item.reason+item.path,item])).values()]
  return {book,source:{kind,digest:digest(bytes),diagnostics}}
}
// Same bytes and digest as Studio extraction, so either path recognizes the other's book.
export function embeddedLore(lorebook:Json|null|undefined,dialect:'card-v2'|'card-v3'|null):EmbeddedLore|undefined{
  if(!lorebook||!dialect)return
  return {...decodeStaged(encoder.encode(JSON.stringify(lorebook)),dialect,'character'),dialect}
}

export class LorebookStudio {
  private imports=new Map<string,Stage>()
  static open(repo:Repository){
    if(repo.readLorebooks&&repo.writeLorebooks)return new LorebookStudio(repo as Repository & LorebookRepository)
  }
  constructor(private repo:Repository & LorebookRepository,private now=Date.now){}
  catalog():StudioCatalog{
    const state=this.repo.readLorebooks(),library=this.repo.readLibrary?.(),story=this.repo.read()
    return {filters:this.filters(library),books:Object.values(state.lorebooks).filter(book=>!book.deleted).map(book=>head(book,selected(state,book))),
      revisionBooks:Object.fromEntries(Object.values(state.lorebookRevisions).map(item=>[item.id,item.book])),
      branches:Object.values(story.branches).flatMap(branch=>{
        const session=story.sessions[branch.story]
        if(!session||story.campaigns[session.campaign]?.archived!==false)return []
        return [{session:session.id,name:branch.name,guard:guardOf(branch)}]
      }),
      revisions:Object.fromEntries(Object.values(state.lorebookRevisions).map(item=>[item.id,item.number])),
      characters:Object.values(library?.characters??{}).filter(card=>!card.archived).map(card=>{
        const revision=library!.characterRevisions[card.revision]!
        const origin=revision.source?.origin,format=revision.source?.format
        return {id:card.id,name:revision.fields.name,revision:revision.id,embedded:revision.fields.lorebook!==null,
          dialect:format==='v2'||origin==='v2'?'card-v2':format==='v3'||origin==='v3'?'card-v3':null}
      }),
      sessions:Object.values(story.sessions).filter(session=>!story.campaigns[session.campaign]?.archived)
        .map(session=>({id:session.id,name:session.title,revision:session.configuration,
          pins:story.sessionConfigurations[session.configuration]!.lorebooks??[]}))}
  }
  private filters(library:LibraryState|undefined):StudioCatalog['filters']{
    const options=(rows:[string,string][])=>[...new Map(rows.filter(([value])=>value.trim()).map(([value,label])=>[value,{value,label}])).values()]
      .sort((a,b)=>a.label.localeCompare(b.label))
    const cards=Object.values(library?.characters??{}).filter(card=>!card.archived),personas=this.repo.readPersonas?.()
    const avatars=new Map(Object.values(personas?.personaRevisions??{}).flatMap(item=>item.imported?[[item.persona,item.imported.key] as const]:[]))
    const names=cards.map(card=>library!.characterRevisions[card.revision]!.fields.name)
    return {character:options(names.map(name=>[name,name])),tag:options(cards.flatMap(card=>card.tags.map(tag=>[tag,tag] as [string,string]))),
      persona:options(Object.values(personas?.personas??{}).filter(item=>!item.archived).map(item=>{
        const name=personas!.personaRevisions[item.revision]!.fields.name
        const avatar=avatars.get(item.id),label=personaLabel(personas!,item)
        // By name the entry fits every persona with it, so a second name would promise too much.
        return [avatar??name,avatar&&label?name+' · '+label:name]
      }))}
  }
  simulate(input:unknown):SimulationResult{
    const request=loreSimulation.parse(input),{budget}=request
    const books=this.repo.readLorebooks()
    let plan:LorePlan
    if(request.mode==='synthetic'){
      plan=simulateLore(books,{budget,pins:request.pins,
        ...(request.recursion?{recursion:{enabled:true,maxSteps:defaultLoreSettings.recursion.maxSteps}}:{})},[],request.text)
    }else{
      // Same paired workspace as /chats. Only committed revisions on this path are shared.
      const state=this.repo.read(),branch=state.branches[request.guard.branch],session=state.sessions[request.session]
      ensure(branch&&matches(branch,request.guard)&&session&&session.id===request.session&&branch.story===session.id&&
        state.campaigns[session.campaign]?.archived===false&&session.configuration===request.expectedConfiguration,'stale')
      const configuration=state.sessionConfigurations[session.configuration]
      ensure(configuration?.session===session.id&&configuration.id===session.configuration,'stale')
      const path=branchPath(state,branch)
      ensure(path[0]?.id===state.stories[session.id]?.root&&path.every(item=>item.story===session.id),'stale')
      ensure(path.length<=129,'lore-plan-limit')
      const rows=path.slice(1)
      const ancestry=rows.filter(item=>!branch.omitted?.[item.id]).map(item=>{
        ensure(item.role==='user'||item.role==='assistant','stale')
        if(item.attempt)ensure(state.attempts[item.attempt]?.status==='accepted','stale')
        // As in generation: trackers are not searched, and an over-long reply keeps its slot but is not searched.
        const text=item.role==='user'?item.text:storyLine(item.text)
        return text===null||text.length>loreSearchLineLimit?null:text
      })
      const character=cardInChat(configuration.characterRevision?this.repo.readLibrary?.().characterRevisions[configuration.characterRevision]:undefined,configuration)
      const binding=configuration.persona,personaRevision=binding?this.repo.readPersonas?.().personaRevisions[binding.revision]:undefined
      const persona=personaRevision?{revision:personaRevision}:binding===null?null:undefined,cast={configuration,character,persona} as Parameters<typeof projectOpening>[0]
      const {searched:_,...read}=withGreeting({ancestry,effects:loreEffects(state,rows),position:rows.length},projectOpening(cast,identityNames(cast,castOf(cast))))
      // Session settings decide recursion and scan depth; the requested budget replaces only the budget.
      plan=planLore(books,{budget,pins:configuration.lorebooks??[],...selectionSettings(configuration.loreSettings)},
        {...read,...loreIdentity(this.repo,configuration,books,configuration.lorebooks??[]),seed:session.id+'/'+(rows.at(-1)?.id??'root'),
          sources:scanSources({character,persona})})
    }
    const included=plan.blocks.length
    const numbers=new Map<string,number>()
    for(const revision of new Set(plan.trace.map(item=>item.revision))){
      books.lorebookRevisions[revision]!.entries.forEach(({id},index)=>numbers.set(id,index+1))
    }
    return {budget,used:plan.used,included,excluded:plan.trace.length-included,
      trace:plan.trace.map(({pinIndex,...decision})=>({...decision,number:numbers.get(decision.entry)!}))}
  }
  read(input:unknown):StudioEditor{
    const {book:id,revision:key}=lorebookRead.parse(input)
    const state=this.repo.readLorebooks(),book=current(state,id),revision=selected(state,book,key)
    const normalized=document(revision)
    let status:StudioEditor['runtime']={}
    try{
      status=Object.fromEntries(entryStatus(state,{book:book.id,revision:revision.id}).map(({entry,...item})=>[entry,item]))
    }catch{/* Status is advisory; activation reports the same failure for a pinned revision. */}
    return {summary:head(book,selected(state,book)),revision:revision.id,...revision.details,dialect:revision.dialect,
      entries:normalized.entries.map((entry,index)=>editable(entry,revision.entries[index]!.id,revision.dialect)),runtime:status,
      advanced:{card:revision.card,unmapped:revision.unmapped,source:revision.source.kind},
      diagnostics:revision.source.diagnostics,
      history:Object.values(state.lorebookRevisions).filter(item=>item.book===book.id).sort((a,b)=>b.number-a.number)
        .map(({id,number})=>({id,number}))}
  }
  private revise(state:LorebookState,book:Lorebook,normalized:WorldInfoBook,ids:string[],source:LorebookRevision['source']){
    const prior=state.lorebookRevisions[book.revision]
    const id=randomUUID()
    state.lorebookRevisions[id]={id,book:book.id,prior:prior?.id??null,number:(prior?.number??0)+1,created:this.now(),
      dialect:normalized.dialect,details:normalized.details,card:normalized.card,unmapped:normalized.unmapped,source,
      entries:normalized.entries.map(({identity:_,...value},index)=>({id:ids[index]!,value:value as Record<string,Json>}))}
    book.revision=id
    if(prior)book.epoch++
    return book.id
  }
  private newBook(state:LorebookState){
    const book:Lorebook={id:randomUUID(),revision:'',epoch:0,archived:false}
    state.lorebooks[book.id]=book
    return book
  }
  save(input:unknown){
    const request=lorebookSave.parse(input)
    const prior=request.target?.expectedRevision,id=this.repo.writeLorebooks(state=>{
      const book=request.target?guard(state,request.target):this.newBook(state)
      ensure(!book.archived,'archived-lorebook')
      const prior=state.lorebookRevisions[book.revision]
      const base=prior?document(prior):decodeWorldInfo(encoder.encode('{"entries":{}}'),standalone,book.id)
      const previous=new Map(prior?.entries.map((item,index)=>[item.id,base.entries[index]!]))
      const usedUids=new Set(base.entries.filter(item=>item.uid!==undefined).map(item=>String(item.uid)))
      const seen=new Set<string>(),ids:string[]=[]
      const entries=request.entries.map((entry,index)=>{
        const key=entry.id??randomUUID()
        ensure(!seen.has(key)&&(!entry.id||previous.has(key)),'invalid-lorebook-entry')
        seen.add(key)
        ids.push(key)
        return editEntry(entry,previous.get(key),base.dialect,usedUids,index)
      })
      const details={...(request.name===undefined?{}:{name:request.name}),...(request.description===undefined?{}:{description:request.description})}
      const projection=projectWorldInfo({...base,details,entries},base.dialect)
      ensure(projection.ok,'invalid-lorebook')
      ensure(!projection.diagnostics.some(loss),'lorebook-edit-redacted')
      const canonical=decodeWorldInfo(projection.bytes,base.dialect,book.id)
      const diagnostics=[...new Map([...(prior?.source.diagnostics.filter(loss)??[]),...canonical.diagnostics]
        .map(item=>[item.reason+item.path,item])).values()]
      return this.revise(state,book,canonical,ids,{...(prior?.source??{kind:'native'}),diagnostics})
    })
    return this.followed(id,prior)
  }
  revert(input:unknown){
    const request=lorebookRevert.parse(input)
    const id=this.repo.writeLorebooks(state=>{
      const book=guard(state,request)
      ensure(!book.archived,'archived-lorebook')
      const revision=selected(state,book,request.revision)
      if(revision.id===book.revision)return book.id
      return this.revise(state,book,document(revision),revision.entries.map(item=>item.id),revision.source)
    })
    return this.followed(id,request.expectedRevision)
  }
  archive(input:unknown){
    const request=lorebookArchive.parse(input)
    this.repo.writeLorebooks(state=>{
      const book=guard(state,request)
      if(book.archived!==request.archived){
        book.archived=request.archived
        book.epoch++
      }
    })
    return this.read({book:request.book})
  }
  stage(owner:string,input:unknown){
    const {dialect,text,name}=lorebookImport.parse(input)
    return this.review(owner,encoder.encode(text),dialect,'json',{fallback:name})
  }
  extract(owner:string,input:unknown){
    const {character,revision,dialect}=lorebookExtract.parse(input)
    const state=this.repo.readLibrary?.(),card=state?.characterRevisions[revision]
    ensure(state?.characters[character]?.revision===revision,'stale')
    ensure(card?.character===character&&card.fields.lorebook,'no-embedded-lorebook')
    const format=card.source?.format,origin=card.source?.origin
    const sourceDialect=format==='v2'||format==='v3'?format:origin
    ensure(!sourceDialect||dialect==='card-'+sourceDialect,'invalid-lorebook-dialect')
    return this.review(owner,encoder.encode(JSON.stringify(card.fields.lorebook)),dialect,'character',{character:{id:character,revision}})
  }
  private review(owner:string,bytes:Uint8Array,dialect:WorldInfoBook['dialect'],kind:'json'|'character',
    {fallback,character}:{fallback?:string|undefined,character?:Stage['character']}={}){
    this.imports.delete(owner)
    const {book,source}=decodeStaged(bytes,dialect,kind),ticket=book.bookId,{diagnostics}=source
    if(fallback&&!book.details.name?.trim())book.details={...book.details,name:fallback}
    const state=this.repo.readLorebooks(),related=new Set(Object.values(state.lorebookRevisions)
      .filter(revision=>revision.source.digest===source.digest).map(revision=>revision.book))
    const name=book.details.name??'',normalized=normalizeName(name)
    const targetCandidates=Object.values(state.lorebooks).filter(item=>!item.deleted).flatMap(item=>{
      const summary=head(item,selected(state,item))
      return related.has(item.id)||normalized&&normalizeName(summary.name)===normalized?[summary]:[]
    })
    for(const [key,value] of this.imports)if(value.expires<=this.now())this.imports.delete(key)
    ensure(this.imports.size<8,'lorebook-stage-full')
    const preview:StudioReview={ticket,name,description:(book.details.description??'').slice(0,360),count:book.entries.length,dialect,
      diagnostics,targetCandidates,...(character?{attachable:true}:{})}
    const existing=this.reusable(state,{book,source})?.book
    if(existing)preview.existing=existing
    this.imports.set(owner,{preview,source,book,expires:this.now()+lifetime,...(character?{character}:{})})
    return preview
  }
  // Edits carry the import digest forward, so the digest only narrows candidates; the stored payload must match exactly.
  private reusable(state:LorebookState,staged:Staged){
    const {dialect,details,card,unmapped,entries}=staged.book
    const want=JSON.stringify([dialect,details,card,unmapped,entries.map(({identity:_,...value})=>value)])
    return Object.values(state.lorebookRevisions).filter(revision=>revision.source.digest===staged.source.digest&&
      state.lorebooks[revision.book]?.archived===false&&JSON.stringify([revision.dialect,revision.details,revision.card,
        revision.unmapped,revision.entries.map(item=>item.value)])===want)
      .sort((x,y)=>Number(state.lorebooks[y.book]!.revision===y.id)-Number(state.lorebooks[x.book]!.revision===x.id)||y.number-x.number)[0]
  }
  existing(staged:Staged){
    return this.reusable(this.repo.readLorebooks(),staged)?.book??null
  }
  // Pin the revision holding this exact payload (creating a book if none does); an existing pin to that book is kept as is.
  associationStatus(staged:EmbeddedLore){
    const state=emptyLorebooks(),book=this.newBook(state)
    this.revise(state,book,staged.book,staged.book.entries.map(()=>randomUUID()),staged.source)
    try{
      const rows=entryStatus(state,{book:book.id,revision:book.revision})
      const result={eligible:0,disabled:0,blocked:0}
      rows.forEach((row,index)=>{
        const status=staged.book.entries[index]?.enabled===false?'disabled':row.unsupported?'blocked':'eligible'
        result[status]++
      })
      return result
    }catch{return null}
  }
  attach(state:LorebookState,staged:Staged,pins:readonly LorebookPin[]):{book:string;pins:LorebookPin[]}{
    const match=this.reusable(state,staged)
    if(match&&pins.some(pin=>pin.book===match.book))return {book:match.book,pins:[...pins]}
    let pin:LorebookPin
    if(match)pin={book:match.book,revision:match.id}
    else{
      const book=this.newBook(state)
      this.revise(state,book,staged.book,staged.book.entries.map(()=>randomUUID()),staged.source)
      pin={book:book.id,revision:book.revision}
    }
    ensure(pins.length<lorebookBindingLimit,'invalid-lorebook-binding')
    return {book:pin.book,pins:[...pins,pin]}
  }
  private attachCharacter(stage:Stage){
    const character=stage.character
    ensure(character&&this.repo.writeLibraryLorebooks,'invalid-lorebook-binding')
    return this.repo.writeLibraryLorebooks((library:LibraryState,state:LorebookState)=>{
      const card=library.characters[character.id]
      ensure(card&&!card.archived,'unknown-character')
      ensure(card.revision===character.revision,'stale')
      const current=library.characterRevisions[card.revision]!
      const {book,pins}=this.attach(state,stage,current.lorebooks??[])
      if(JSON.stringify(pins)!==JSON.stringify(current.lorebooks??[])){
        const id=randomUUID()
        library.characterRevisions[id]={...current,id,prior:current.id,number:current.number+1,created:this.now(),lorebooks:pins}
        card.revision=id
      }
      return book
    })
  }
  confirm(owner:string,input:unknown){
    const {ticket,target,attach}=lorebookConfirm.parse(input),stage=this.imports.get(owner)
    ensure(stage?.preview.ticket===ticket&&stage.expires>this.now(),'lorebook-stage-expired')
    if(attach){
      ensure(!target,'invalid-lorebook-target')
      const id=this.attachCharacter(stage)
      this.imports.delete(owner)
      return this.read({book:id})
    }
    if(target)ensure(stage.preview.targetCandidates.some(item=>item.id===target.book&&item.revision===target.expectedRevision&&
      item.epoch===target.epoch),'invalid-lorebook-target')
    const id=this.repo.writeLorebooks(state=>{
      const book=target?guard(state,target):this.newBook(state)
      ensure(!book.archived,'archived-lorebook')
      const prior=state.lorebookRevisions[book.revision],matched=new Map<string,string>()
      if(prior?.dialect===stage.book.dialect)for(const entry of prior.entries)
        if(entry.value.uid!==undefined)matched.set(String(entry.value.uid),entry.id)
      const ids=stage.book.entries.map(entry=>entry.uid===undefined?randomUUID():matched.get(String(entry.uid))??randomUUID())
      return this.revise(state,book,stage.book,ids,stage.source)
    })
    this.imports.delete(owner)
    return this.followed(id,target?.expectedRevision)
  }
  export(input:unknown):StudioExport{
    const {book:id,revision:key,dialect,accept}=lorebookExport.parse(input)
    const state=this.repo.readLorebooks(),revision=selected(state,current(state,id),key)
    const book=document(revision),diagnostics:LorebookDiagnostic[]=revision.source.diagnostics.filter(loss)
    const used=new Set(book.entries.filter(item=>item.uid!==undefined).map(item=>String(item.uid)))
    function supply<T>(value:T|undefined,create:()=>T,index:number,field:string){
      if(value!==undefined)return value
      diagnostics.push({path:'/entries/'+index+'/'+field,reason:'target-default'})
      return create()
    }
    if(book.dialect!==dialect)book.entries=book.entries.map((entry,index)=>dialect===standalone?
      {...entry,uid:supply(entry.uid,()=>nextUid(used),index,'uid')}:
      {...entry,enabled:supply(entry.enabled,()=>false,index,'enabled'),order:supply(entry.order,()=>0,index,'insertion_order'),
        ...(dialect==='card-v3'?{useRegex:supply(entry.useRegex,()=>false,index,'use_regex')}:{})})
    const projection=projectWorldInfo(book,dialect,true)
    diagnostics.push(...projection.diagnostics)
    ensure(projection.ok,'invalid-lorebook')
    return {diagnostics,...(diagnostics.length&&!accept?{}:{text:new TextDecoder().decode(projection.bytes)})}
  }
  binding(input:unknown):StudioBinding{
    const {kind,id}=lorebookTarget.parse(input)
    if(kind==='character'){
      const state=this.repo.readLibrary?.(),card=state?.characters[id]
      ensure(card&&!card.archived,'unknown-character')
      return {revision:card.revision,pins:state!.characterRevisions[card.revision]!.lorebooks??[]}
    }
    const state=this.repo.read(),session=state.sessions[id]
    ensure(session&&!state.campaigns[session.campaign]?.archived,'invalid-session')
    const config=state.sessionConfigurations[session.configuration]!
    return {revision:session.configuration,pins:config.lorebooks??[],settings:config.loreSettings??defaultLoreSettings,
      ...(config.loreConsent?{runtime:true}:{})}
  }
  /**
   * What the owner can turn on in a chat, or for the new chats of a character. In a chat a book is on only when its text
   * may reach the AI: pinned and allowed.
   */
  choices(input:unknown):LorebookChoices{
    const target=lorebookTarget.parse(input),{revision,pins,runtime}=this.binding(target),library=this.repo.readLorebooks(),chat=target.kind==='session'
    const used=new Map((!chat||runtime?pins:[]).map(item=>[item.book,item.revision]))
    return {revision,books:Object.values(library.lorebooks).filter(book=>!book.deleted&&(!book.archived||used.has(book.id))).map(book=>{
      const {id,name,count}=head(book,selected(library,book)),pinned=used.get(id)
      return {id,name,count,on:pinned!==undefined,...(chat&&pinned!==undefined&&pinned!==book.revision?{older:true as const}:{}),
        ...(book.archived?{archived:true as const}:{})}
    })}
  }
  /** Turns one book on or off: the owner's press both chooses the latest revision and, in a chat, allows it. */
  use(input:unknown):LorebookChoices{
    const {book,on,expectedRevision,...target}=lorebookUse.parse(input),{kind,id}=target,{pins,runtime,revision}=this.binding(target)
    ensure(revision===expectedRevision,'stale')
    // Books that were pinned in a chat but never allowed show as off, so this press does not turn them on.
    const active=kind==='character'||runtime?pins:[],others=active.filter(item=>item.book!==book)
    if((others.length<active.length)!==on){
      const next=on?[...others,this.latest(book)]:others
      ensure(next.length<=lorebookBindingLimit,'too-many-lorebooks')
      if(kind==='character')this.bind({kind,id,expectedRevision,pins:next})
      else this.pinAndAllow(id,expectedRevision,next)
    }
    return this.choices(target)
  }
  /** A new chat starts with the lorebooks of its characters, in their latest revisions. A chat that already has settings of its own stays as it is. */
  begin(session:string,characterRevisions:readonly string[]){
    const story=this.repo.read(),config=story.sessionConfigurations[story.sessions[session]?.configuration??''],library=this.repo.readLorebooks()
    const books=new Set(characterRevisions.flatMap(id=>this.repo.readLibrary?.().characterRevisions[id]?.lorebooks??[]).map(item=>item.book)
      .filter(id=>library.lorebooks[id]&&!library.lorebooks[id].deleted&&!library.lorebooks[id].archived))
    if(books.size&&config&&config.prior===null)this.pinAndAllow(session,config.id,[...books].slice(0,lorebookBindingLimit).map(id=>this.latest(id)))
  }
  /** Starts a chat with the books another one uses. */
  carry(session:string,pins:LorebookPin[]){
    const story=this.repo.read()
    this.pinAndAllow(session,story.sessions[session]!.configuration,pins)
  }
  private latest(id:string):LorebookPin{
    const library=this.repo.readLorebooks(),book=current(library,id)
    ensure(!book.archived,'archived-lorebook')
    return {book:id,revision:selected(library,book).id}
  }
  private pinAndAllow(id:string,expected:string,pins:LorebookPin[]){this.changePins([{id,expected,pins}])}
  /** One write pins the books of all these chats and the next allows them: the records only accept permission for books pinned before it. Without the second one the books are off. */
  private changePins(changes:readonly {id:string;expected:string;pins:LorebookPin[]}[]){
    const pinned=this.repo.write(state=>changes.map(({id,expected,pins})=>{
      const {session,current:config}=openSession(state,id,expected)
      const revision=randomUUID(),{loreConsent:_previous,...next}=nextConfiguration(config,revision,this.now())
      state.sessionConfigurations[revision]={...next,lorebooks:pins}
      session.configuration=revision
      return {id,expected:revision,allow:pins.length>0}
    })).filter(item=>item.allow)
    if(pinned.length)this.repo.write(state=>{
      for(const {id,expected} of pinned){
        const {session,current:config}=openSession(state,id,expected),revision=randomUUID()
        state.sessionConfigurations[revision]={...nextConfiguration(config,revision,this.now()),loreConsent:revision}
        session.configuration=revision
      }
    })
  }
  /**
   * After an edit, the chats that used the latest revision go on with the new one. A chat on an older revision keeps it,
   * because the owner chose that, and so does one with a reply that is not finished.
   */
  private followed(id:string,prior:string|undefined):StudioEditor{
    const editor=this.read({book:id}),state=this.repo.read()
    if(!prior||prior===editor.revision)return editor
    const using=Object.values(state.sessions).flatMap(session=>{
      const config=state.sessionConfigurations[session.configuration]
      return config?.loreConsent&&!state.campaigns[session.campaign]?.archived&&config.lorebooks?.some(pin=>pin.book===id&&pin.revision===prior)?
        [{id:session.id,expected:config.id,pins:config.lorebooks.map(pin=>pin.book===id?{book:id,revision:editor.revision}:pin)}]:[]
    })
    const free=using.filter(item=>!pending(state,item.id))
    if(free.length)this.changePins(free)
    return using.length?{...editor,chats:{updated:free.length,waiting:using.length-free.length}}:editor
  }
  bind(input:unknown):StudioBinding{
    const {kind,id,expectedRevision,pins,runtime,settings}=lorebookBind.parse(input)
    ensure(runtime===undefined&&settings===undefined||kind==='session','invalid-lorebook-binding')
    if(kind==='character'){
      ensure(this.repo.writeLibrary,'unknown-character')
      return this.repo.writeLibrary(state=>{
        const card=state.characters[id]
        ensure(card&&!card.archived,'unknown-character')
        ensure(card.revision===expectedRevision,'stale')
        const current=state.characterRevisions[card.revision]!
        if(JSON.stringify(current.lorebooks??[])===JSON.stringify(pins))return {revision:current.id,pins}
        const revision=randomUUID()
        state.characterRevisions[revision]={...current,id:revision,prior:current.id,number:current.number+1,created:this.now(),lorebooks:pins}
        card.revision=revision
        return {revision,pins}
      })
    }
    return this.repo.write(state=>{
      const {session,current}=openSession(state,id,expectedRevision)
      const same=JSON.stringify(current.lorebooks??[])===JSON.stringify(pins)
      const tuned=settings??current.loreSettings??defaultLoreSettings
      const sameSettings=JSON.stringify(current.loreSettings??defaultLoreSettings)===JSON.stringify(tuned)
      ensure(runtime===undefined||same&&pins.length>0,'invalid-lorebook-binding')
      if(same&&sameSettings&&(runtime===undefined||runtime===!!current.loreConsent))
        return {revision:current.id,pins,settings:tuned,...(current.loreConsent?{runtime:true}:{})}
      const revision=randomUUID()
      const {loreConsent:previous,loreSettings:_settings,...config}=nextConfiguration(current,revision,this.now())
      // Tuning the budget or scanning keeps consent; changing the pinned revisions always withdraws it.
      const consent=runtime?revision:runtime===undefined&&same?previous:undefined
      state.sessionConfigurations[revision]={...config,lorebooks:pins,...(sameSettings&&!current.loreSettings?{}:{loreSettings:tuned}),
        ...(consent?{loreConsent:consent}:{})}
      session.configuration=revision
      return {revision,pins,settings:tuned,...(consent?{runtime:true}:{})}
    })
  }
}
