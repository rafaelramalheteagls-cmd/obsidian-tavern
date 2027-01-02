import {defaultLoreSettings,ensure,loreBudget,loreInputLimit,missingNexusPlan,parseOmp,withoutTrackers,loreFilter,loreFilterField,type LoreIdentity,type AuthorNote,type CharacterRevision,type LorebookPin,type LorebookState,type LoreSettings,type Mode,type Repository,type Revision,type RuntimeLore,
  type SessionConfiguration,type State,type TokenEstimator} from '@tavern/core'
import {loreSearchLineLimit,planLore,verifiedOmpLoreSearchLimit,type LoreEffect,type LoreScanLine,type LoreTrigger,type SourceName} from '@tavern/lore-engine'
import {historicalOmp,ompSource} from './omp-history.ts'

// Follow an edit back to the generated revision whose accepted attempt holds the lore provenance.
function generated(state:State,row:Revision){
  let source=row
  // A message corrected in place has the id of the one it corrects, so ids alone would look like a circle.
  const seen=new Set<Revision>()
  while((source.kind==='edit'||source.kind==='repair-nexus')&&source.derived){
    ensure(!seen.has(source),'stale')
    seen.add(source)
    const parent=state.revisions[source.derived]
    ensure(parent&&parent.story===row.story&&parent!==source,'stale')
    source=parent
  }
  return source
}

/** Entries each accepted generation on this path actually placed, for sticky and cooldown. */
export function loreEffects(state:State,history:readonly Revision[]):LoreEffect[]{
  const effects:LoreEffect[]=[]
  for(let at=history.length-1;at>=0&&effects.length<1024;at--){
    const row=history[at]!
    if(row.role!=='assistant')continue
    let source=generated(state,row)
    // Continue extends the same selected answer and preserves its original
    // activation. Regenerate and Swipe select independent alternatives.
    const seen=new Set<string>()
    while(effects.length<1024&&!seen.has(source.id)){
      seen.add(source.id)
      const attempt=state.attempts[source.attempt??'']
      if(attempt?.status!=='accepted')break
      const decisions=attempt.lorePlan?.runtime.decisions
      if(decisions)effects.push({at,...(attempt.mode==='continue'?{observedAt:at+1}:{}),entries:decisions.filter(item=>item.final==='included')
        .map(item=>({entry:item.entry,sticky:item.match==='sticky'}))})
      if(attempt.mode!=='continue'||!attempt.target)break
      const target=state.revisions[attempt.target]
      if(!target||target.story!==row.story||target.slot!==row.slot||target.parent!==row.parent)break
      source=generated(state,target)
    }
  }
  return effects.reverse()
}

// Accepted generations already cap visible text at 32,000 UTF-16 units.
const ompLoreProcessingLimit=32_000
const scanLines=128
const parserLimits=new Set(['input-limit','record-limit','nesting-limit','field-limit'])
type LoreSources={loreHistoryOmitted?:true;loreHistoryProcessingLimited?:true;loreHistorySearchLimited?:true;loreInput?:{
  consent:string;pins:LorebookPin[];ancestry:LoreScanLine[];books:LorebookState;effects:LoreEffect[];
  position:number;seed:string;settings?:LoreSettings;identity?:LoreIdentity;note:Pick<AuthorNote,'depth'|'role'>|null
}}
/** Names of the active character, its tags and the active persona. Read only when a pinned entry has a filter. */
export function loreIdentity(repo:Partial<Pick<Repository,'readLibrary'|'readPersonas'>>,config:Pick<SessionConfiguration,'characterRevision'|'persona'>,
  books:LorebookState,pins:readonly LorebookPin[]):{identity?:LoreIdentity}{
  const filtered=pins.some(pin=>{
    const revision=books.lorebookRevisions[pin.revision]
    if(!revision)return false
    const {bag,name}=loreFilterField(revision.dialect)
    return revision.entries.some(({value})=>loreFilter((value[bag] as Record<string,unknown>|undefined)?.[name])?.length)
  })
  if(!filtered)return {}
  const identity={character:[] as string[],tag:[] as string[],persona:[] as string[]}
  const library=config.characterRevision?repo.readLibrary?.():undefined
  const card=library?.characterRevisions[config.characterRevision!],character=card&&library!.characters[card.character]
  // The chat keeps the revision it started with. A character renamed since then answers to both names.
  if(card)identity.character.push(card.fields.name)
  if(character){
    identity.character.push(library!.characterRevisions[character.revision]?.fields.name??'')
    identity.tag.push(...character.tags)
  }
  const personas=config.persona?repo.readPersonas?.():undefined
  const used=personas?.personaRevisions[config.persona!.revision]
  if(used)for(const revision of Object.values(personas!.personaRevisions)){
    if(revision.persona!==used.persona)continue
    if(revision.imported)identity.persona.push(revision.imported.key)
    if(revision===used||revision.id===personas!.personas[used.persona]?.revision)identity.persona.push(revision.fields.name)
  }
  return {identity}
}
/** Where author's-note entries go. As in SillyTavern, a chat without a note uses the default place and a note that is off leaves them out. */
const notePlace=(note:AuthorNote|undefined)=>!note?{depth:4,role:'system' as const}:note.enabled?{depth:note.depth,role:note.role}:null

/**
 * The story of a reply whose trackers cannot be verified. Other blocks of a preset, such as letters, are left out too, as in a verified reply.
 * Null when some of their markup is left, as where a block ends is then unknown.
 */
export function storyLine(text:string){
  if(!/<\/?obs_/i.test(text))return text
  const story=withoutTrackers(text).replace(/<(obs_[a-z0-9_]+)>[\s\S]*?<\/\1>/gi,'\n').trim()
  return /<\/?obs_/i.test(story)?null:story
}

export function loreSources(repo:Repository,state:State,config:SessionConfiguration|undefined,story:string,
  history:(Revision&{omitted?:true})[],excluded=false):LoreSources{
  if(!config?.loreConsent||excluded)return {}
  const pins=config.lorebooks
  ensure(config.session===story&&pins?.length&&repo.readLorebooks,'invalid-lorebook-binding')
  // Every supported rule reads the last 0..128 messages, independently of placement.
  let omittedOmp=false,processingLimited=false,searchLimited=false
  const ancestry=history.filter(row=>!row.omitted).slice(-scanLines).map((row):LoreScanLine=>{
    ensure(row.story===story&&(row.role==='assistant'||row.role==='user'),'stale')
    if(row.attempt)ensure(state.attempts[row.attempt]?.status==='accepted','stale')
    // Plain replies can run to 32,000 characters, past the per-line search bound. Like long OMP prose, such a
    // line keeps its slot (scan depth and timed effects stay on the canonical path) but is not searched,
    // instead of failing the whole turn.
    const plain=(text:string)=>{if(text.length>loreSearchLineLimit){searchLimited=true;return null}return text}
    if(row.role==='user')return plain(row.text)
    const source=generated(state,row)
    const attempt=ompSource(state,source)
    const contract=historicalOmp(attempt,attempt?.compilation?.policy==='preset-3.4'?repo.readPresets?.():undefined)
    if(!contract){
      // An imported reply, or one written without the preset of its trackers: only its story is searched.
      const story=storyLine(row.text)
      if(story===null){omittedOmp=true;return null}
      return plain(story)
    }
    ensure(attempt?.status==='accepted','stale')
    // Do not feed any part of an ambiguous accepted OMP reply to lore. Keep
    // its slot, so scan depth and timed effects remain on the canonical path.
    // Continuation safety is still enforced by the prompt compiler.
    if(row.text.length>ompLoreProcessingLimit){processingLimited=true;return null}
    const parsed=parseOmp(row.text,contract)
    if(parsed.diagnostics.some(issue=>parserLimits.has(issue.code))){processingLimited=true;return null}
    if(parsed.structure!=='valid'&&!(parsed.structure==='incomplete'&&missingNexusPlan(row.text,contract))){
      omittedOmp=true
      return null
    }
    const prose=parsed.elements.flatMap(part=>part.kind==='prose'?[row.text.slice(part.span.start,part.span.end)]:[]).join('\n')
    // Keep a whole verified projection or omit it. Cutting/concatenating windows
    // would change anchors, whole-word matches and the meaning of empty regexes.
    if(prose.length>verifiedOmpLoreSearchLimit){searchLimited=true;return null}
    if(row.text.length>loreSearchLineLimit||prose.length>loreSearchLineLimit){
      // The OMP grammar only recognizes standalone tag lines. Do not admit
      // inline OMP-like markup into the newly opened search path.
      if(/<\/?obs_/i.test(prose)){omittedOmp=true;return null}
      return prose.trim()?{verifiedOmpProse:prose}:null
    }
    return prose
  })
  const books=repo.readLorebooks()
  return {...(omittedOmp?{loreHistoryOmitted:true as const}:{}),...(processingLimited?{loreHistoryProcessingLimited:true as const}:{}),
    ...(searchLimited?{loreHistorySearchLimited:true as const}:{}),loreInput:{consent:config.loreConsent,pins,ancestry,books,...loreIdentity(repo,config,books,pins),note:notePlace(config.authorNote),
    effects:loreEffects(state,history),position:history.length,seed:story+'/'+(history.at(-1)?.id??'root'),
    ...(config.loreSettings?{settings:config.loreSettings}:{})}}
}

const triggers:Record<Mode,LoreTrigger>={normal:'normal',continue:'continue',regenerate:'regenerate',alternative:'swipe',impersonate:'impersonate'}
type Persona={revision:{fields:{description:string}}}|null|undefined
export function loreHistoryDiagnostics(context:LoreSources,historyLimited=false){
  return [
    ...(context.loreHistoryOmitted?[{code:'lore-history-omp-skipped',severity:'limited' as const}]:[]),
    ...(context.loreHistoryProcessingLimited?[{code:'lore-history-omp-processing-limit',severity:'limited' as const}]:[]),
    ...(context.loreHistorySearchLimited||historyLimited?[{code:'lore-history-omp-search-limit',severity:'limited' as const}]:[])
  ]
}
export type RuntimeContext=ReturnType<typeof loreSources> & {mode?:Mode;character?:CharacterRevision|undefined;persona?:Persona}

// Model-visible card and persona text that entries may opt in to scanning, as the reference does.
export function scanSources(context:Pick<RuntimeContext,'character'|'persona'>):Partial<Record<SourceName,string>>{
  const fields=context.character?.fields
  const depthPrompt=fields?.extensions?.depth_prompt
  const prompt=depthPrompt&&typeof depthPrompt==='object'&&!Array.isArray(depthPrompt)&&typeof depthPrompt.prompt==='string'?depthPrompt.prompt:''
  const sources:Partial<Record<SourceName,string>>={
    matchPersonaDescription:context.persona?.revision.fields.description??'',
    matchCharacterDescription:fields?.description??'',matchCharacterPersonality:fields?.personality??'',
    matchCharacterDepthPrompt:prompt,matchScenario:fields?.scenario??'',matchCreatorNotes:fields?.creatorNotes??''}
  return Object.fromEntries(Object.entries(sources).filter(([,text])=>text&&text.length<=65536))
}

export function selectionSettings(settings:LoreSettings|undefined){
  return {...(settings?.recursion.enabled?{recursion:settings.recursion}:{}),...(settings?.scanDepth!=null?{scanDepth:settings.scanDepth}:{})}
}

/** Entries placed at the start or end of the author's note. */
const beside=({position}:{position:string})=>position==='authors-note-start'||position==='authors-note-end'

/**
 * The chat as lore reads it, with the greeting as its first message, as in SillyTavern. The greeting is not in the history, so places and
 * timed effects move by one. One too long to search, or with trackers, keeps its place and is not searched.
 */
export function withGreeting<T extends {readonly ancestry:readonly LoreScanLine[];readonly effects:readonly LoreEffect[];readonly position:number}>(scan:T,greeting:string|null|undefined){
  if(!greeting?.trim())return {...scan,searched:false}
  const line=greeting.length>loreSearchLineLimit||/<\/?obs_/i.test(greeting)?null:greeting,first=scan.ancestry.length<scanLines
  return {...scan,ancestry:first?[line,...scan.ancestry]:scan.ancestry,position:scan.position+1,searched:first&&line!==null,
    effects:scan.effects.map(effect=>({...effect,at:effect.at+1,...(effect.observedAt===undefined?{}:{observedAt:effect.observedAt+1})}))}
}

/** `available` is the prompt input left after output and margin; the lore budget never exceeds it. */
export function runtimePlan(context:RuntimeContext,counter:TokenEstimator,available:number,greeting?:string|null){
  const input=context.loreInput
  if(!input)return
  const {consent,pins,books,seed,settings,identity,note}=input
  const {ancestry,effects,position,searched}=withGreeting(input,greeting)
  const ceiling=loreInputLimit(available)
  const selection={pins,budget:loreBudget(settings,ceiling),ceiling,...selectionSettings(settings)}
  const scan={ancestry,effects,position,seed,trigger:triggers[context.mode??'normal'],sources:scanSources(context),...(identity?{identity}:{})}
  let plan:ReturnType<typeof planLore>,historyLimited=false
  try{plan=planLore(books,selection,scan,counter)}
  catch(error){
    if(!(error instanceof Error)||error.message!=='lore-plan-limit'||!searched&&!ancestry.some(line=>line!==null&&typeof line!=='string'))throw error
    // Keep the existing aggregate and regex/work budgets. Retry at most once
    // without the greeting and the newly admitted projections; never remove their logical slots.
    const conservative=ancestry.map((line,index)=>typeof line==='string'&&!(searched&&index===0)?line:null)
    plan=planLore(books,selection,{...scan,ancestry:conservative},counter)
    historyLimited=true
  }
  // The reference inserts higher orders closer to the chat: ascending order, later admissions first on ties.
  const blocks=plan.blocks.map((block,index)=>({...block,id:'lore/runtime/'+index,
    placement:beside(block.placement)&&note?{...block.placement,...note}:block.placement}))
  const emitted=blocks.map((block,index)=>({block,index})).filter(({block})=>!beside(block.placement)||note).sort((a,b)=>a.block.order-b.block.order||b.index-a.index).map(item=>item.block)
  const placed=new Map(blocks.map(block=>[block.entry,block]))
  function finish(trace:{id:string;position:number|null;reason:string}[],blocked:boolean):{runtimeLore:RuntimeLore}{
    const rows=new Map(trace.map(row=>[row.id,row]))
    const decisions=plan.trace.map(({book,revision,entry,reason,cost,placement:proposed,order,unsupported,evidence,match})=>{
      const placement=placed.get(entry)?.placement??proposed
      const row=reason==='included'?rows.get(placed.get(entry)!.id):undefined
      const position=blocked?null:row?.position??null
      const final=reason!=='included'?reason==='unsupported'&&unsupported==='placement'?'placement-excluded':reason:
        !row?'placement-excluded':row.reason==='budget'?'shared-budget':blocked?'blocked':'included'
      return {book,revision,entry,reason,cost,placement,order,position,final,
        match:match??(evidence.constant?'constant':evidence.primaryMatched?'keyword':'none'),unsupported}
    })
    return {runtimeLore:{consent,pins,budget:plan.budget,used:plan.used,inputLimit:ceiling,settings:settings??defaultLoreSettings,decisions}}
  }
  return {blocks:emitted,finish,historyLimited}
}
