import type {Campaign,Session,SessionConfiguration} from './chronicles.ts'
export {sha256Hex} from './sha256.ts'
export {withHistoryTrim,adoptChronicle,ensureUnfiled,unfiledCampaign} from './chronicles.ts'
export {authorNoteDepthLimit,authorNoteLimit,validAuthorNote,chatScenarioLimit,validChatScenario,validGroup,validReplies,inheritManualMemory,manualMemoryAt,manualMemoryMetadata,resolveManualMemory,validManualMemoryText,manualMemoryLimit,nextConfiguration} from './chronicles.ts'
export type {AuthorNote,GroupMember,GroupReplies,ReplyOrder,Campaign,Session,SessionConfiguration,Opening} from './chronicles.ts'
import type {LorebookRepository} from './lorebooks.ts'
export * from './lorebooks.ts'
import type {RangeSummary} from './summaries.ts'
export {validSummary,summaryTextLimit,summarySourceLimit} from './summaries.ts'
export type {RangeSummary} from './summaries.ts'
import type {OwnerFact,RangeFacts} from './facts.ts'
import type {StoryChoice} from './story-choices.ts'
export * from './story-choices.ts'
export {factKinds,knowersStated,unstatedKnowers,factTextLimit,factTitleLimit,factChangeLimit,validFacts,validOwnerFact} from './facts.ts'
export type {FactChange,FactChoice,FactKind,OwnerFact,RangeFacts,StoryFact} from './facts.ts'
export {privateJsonKey,privateJsonText,redactPrivateFragments,scriptJsonKey} from './portable-json.ts'
import type {CharacterRepository,CharacterRevision} from './characters.ts'
import type {CompilationProvenance,PresetRepository} from './presets.ts'
export * from './presets.ts'
export * from './omp.ts'
import type {PersonaBinding,PersonaRepository} from './personas.ts'
import type {ModelOffer,ModelPlanProvenance,ProjectionPolicy} from './models.ts'
export * from './models.ts'
export {emptyPersonas,personaLabel,resolvePersona} from './personas.ts'
export type {Persona,PersonaFields,PersonaRevision,PersonaState,PersonaRepository,PersonaBinding,PersonaSelection} from './personas.ts'
export {characterKinds,characterTextFields,emptyLibrary} from './characters.ts'
export type {CardSource,Character,CharacterKind,CharacterFields,CharacterRevision,CharacterRepository,LibraryState,Json} from './characters.ts'

export type Guard = Readonly<{ branch: string; head: string; epoch: number }>
export type Mode = 'normal' | 'alternative' | 'regenerate' | 'continue' | 'impersonate'
export type ReasoningPolicy = 'disabled' | 'transient' | 'debug' | 'persisted' | 'provider-required'

export function ensure(condition: unknown, code: string): asserts condition {
  if (!condition) throw new Error(code)
}
export function matches(a: Guard, b: Guard) {
  return a.branch === b.branch && a.head === b.head && a.epoch === b.epoch
}

export type Story = { id: string; title: string; root: string; created: number; version: 1; characterRevision?: string; persona?: PersonaBinding|null }
/** `hidden`: still in the chat, but never sent to the AI. `removed`: not shown either. The message itself stays stored. */
export type Omission='hidden'|'removed'
export type Branch = Guard & { story: string; name: string; fork: string; source: string | null
  /** The owner's own name for a branch. */
  label?:string
  /** Messages of this branch that the AI does not get, by revision. */
  omitted?:Record<string,Omission>
  /** Messages corrected in place on this branch: the revision whose text stands in for each one. The message itself never changes. */
  edited?:Record<string,string> }
export type Revision = Readonly<{
  id: string; story: string; parent: string | null; derived: string | null; slot: string
  role: 'system' | 'user' | 'assistant'; actor: string; text: string
  kind: Mode | 'root' | 'edit' | 'send' | 'repair-nexus'; at: number; attempt: string | null
  automaticRepair?:true
  /** The character revision that says this, for a message of a group that no request wrote: a greeting, or an imported one. */
  speaker?:string
  /** The name of who says this, for an imported message of a character that is not in the library. */
  author?:string
}>
/** A message as requests see it: one the owner left out keeps its place, so that positions hold, without its text. */
export type Line=PathMessage&{omitted?:true}
/** A message as its branch tells it. `edited` names the revision that its text comes from, when it was corrected in place. */
export type PathMessage=Revision&{edited?:string}
export type Snapshot = Readonly<{ revision: string; coins: number; reducer: 1; digest: string }>
export type ManualMemoryPlan=Readonly<{digest:string;payload:string}>
export type Attempt = Guard & {
  id: string; owner: string; mode: Mode; base: string; target: string | null
  status: 'running' | 'ready' | 'partial' | 'draft' | 'cancelled' | 'accepted' | 'failed' | 'discarded' | 'stale' | 'interrupted'
  resumedFrom?: string; configuration?:string; compilation?:CompilationProvenance; modelPlan?:ModelPlanProvenance; prefix: string; reason: string; profile: string; created: number
  completeTrackers?:true; trackerRecoveryRaw?:string; trackerRecoveryRewrapped?:true
  lorePlan?:import('./lorebooks.ts').LoreProvenance
  manualMemoryPlan?:ManualMemoryPlan
  /** What this request was told of the world, and by which messages. Absent when nothing was. */
  worldPlan?:WorldPlan
  /** Group chats: the character revision that writes this reply. */
  speaker?:string
  /** What the owner asked of this version of the reply. */
  guidance?:string
}
/** `rules`: the version of the rules the world was read with. */
export type WorldPlan={digest:string;rules:number;lines:{text:string;sources:string[]}[]}
export const worldPlanLines=200
export const validWorldPlan=(plan:unknown):plan is WorldPlan=>{
  const {digest,rules,lines}=(plan??{}) as Partial<WorldPlan>
  return typeof digest==='string'&&/^[a-f0-9]{64}$/.test(digest)&&Number.isSafeInteger(rules)&&Array.isArray(lines)&&lines.length>0&&lines.length<=worldPlanLines&&
    lines.every(row=>row&&typeof row.text==='string'&&row.text.length<=1000&&Array.isArray(row.sources)&&row.sources.length>0&&row.sources.every(id=>typeof id==='string'))
}
export type Candidate = { attempt: string; text: string; revision: string | null }
export type Job = Guard & { id: string; source: string; status: 'pending' | 'published' | 'stale' }
/** One fact taken from a reply, for those who may know it. */
export type Evidence = { id: string; sources: string[]; audience: string; text: string; version: 1 }
export type Memory = Evidence | RangeSummary | RangeFacts | OwnerFact | StoryChoice
export type Receipt = { digest: string; result: string }
export type State = {
  stories: Record<string, Story>; branches: Record<string, Branch>
  revisions: Record<string, Revision>; snapshots: Record<string, Snapshot>
  attempts: Record<string, Attempt>; candidates: Record<string, Candidate>
  receipts: Record<string, Receipt>; jobs: Record<string, Job>; memories: Record<string, Memory>
  campaigns:Record<string,Campaign>;sessions:Record<string,Session>;sessionConfigurations:Record<string,SessionConfiguration>
}
export type MemoryWindow={state:State;path:Revision[];character?:CharacterRevision}
export type MemoryHead={guard:Guard;configuration:string;story:string}
export type MemoryReferences={head:MemoryHead;refs:{revision:string;source:string}[];visited:string[];next:string|null}
/** One stored row, with its JSON text. */
export type BackupRecord={table:string;id:string;data:string}
export interface BackupRepository {
  /** Database schema of the records. */
  readonly recordSchema:number
  /** Every row of every table, read in one transaction. */
  exportRecords():{schema:number;records:BackupRecord[]}
  /** Replaces every row in one transaction, converting records of an older `schema`. Invalid records leave the database untouched. */
  replaceRecords(records:readonly BackupRecord[],schema?:number):void
}
export type LibraryKind='characters'|'personas'|'presets'|'lorebooks'
/** `kept` counts the removed items whose revisions stay stored, hidden, because a chat uses them. */
export type RemovalResult={removed:number;kept:number}
export interface RemovalRepository {
  removeItems(kind:LibraryKind,ids:readonly string[],context:{now:number;nextId:()=>string}):RemovalResult
  /** Erases a chat with all its branches, and the hidden library items only it still used. */
  removeSession(session:string):void
}
export interface Repository extends Partial<BackupRepository>, Partial<RemovalRepository>, Partial<CharacterRepository>, Partial<PersonaRepository>, Partial<PresetRepository>, Partial<LorebookRepository> {
  read(): State
  /** The records of one branch's story and the campaigns. Receipts belong to no story: only those asked for are here. */
  readStory?(branch:string,receipts?:readonly string[]):State
  /** A write that sees the same records. Everything else in the library stays as it is. */
  writeStory?<T>(branch:string,change:(draft:State)=>T,receipts?:readonly string[]):T
  readAttemptBranch?(attempt:string):string|undefined
  /** Every record except messages and what belongs to them: of those, only the newest message of each branch. */
  readOverview?():State
  readMemoryWindow?(branch:string, limit:number):MemoryWindow
  readMemoryHead?(branch:string):MemoryHead|undefined
  readMemoryReferences?(branch:string,cursor:string,stop:string|null):MemoryReferences|undefined
  write<T>(change: (draft: State) => T): T
  close(): void
}
export const emptyState = (): State => ({
  stories: {}, branches: {}, revisions: {}, snapshots: {}, attempts: {}, candidates: {},
  receipts: {}, jobs: {}, memories: {}, campaigns:{},sessions:{},sessionConfigurations:{}
})
/** What a request about one chat needs. Read it once per request: a whole library can have tens of megabytes. */
export const storyState=(repo:Pick<Repository,'read'|'readStory'>,branch:string,receipts?:readonly string[])=>repo.readStory?.(branch,receipts)??repo.read()
/** Changes one chat. Whatever the change looks up must belong to its story, be a campaign or be one of `receipts`. */
export const writeStoryState=<T>(repo:Pick<Repository,'write'|'writeStory'>,branch:string,change:(draft:State)=>T,receipts?:readonly string[]):T=>
  repo.writeStory?repo.writeStory(branch,change,receipts):repo.write(change)
export const overviewState=(repo:Pick<Repository,'read'|'readOverview'>)=>repo.readOverview?.()??repo.read()
export function pathTo(state: State, tip: string) {
  const steps: Revision[] = []
  let id: string | null = tip
  const seen = new Set<string>()
  while (id !== null) {
    const item: Revision | undefined = state.revisions[id]
    ensure(item && !seen.has(id), 'invalid-lineage')
    seen.add(id)
    steps.push(item)
    id = item.parent
  }
  return steps.reverse()
}
const standIn=(edited:Branch['edited'],id:string)=>edited&&Object.hasOwn(edited,id)?edited[id]:undefined
/** A message with the correction of its branch. It keeps its id and its time, so that what refers to it still finds it. */
export function asEdited(state:Pick<State,'revisions'>,row:Revision,edited:Branch['edited']):PathMessage{
  const id=standIn(edited,row.id),version=id===undefined?undefined:state.revisions[id]
  return version?{...version,id:row.id,at:row.at,edited:version.id}:row
}
/** The messages of a branch, from the root, as the owner sees them. */
export const branchPath=(state:State,{head,edited}:Pick<Branch,'head'|'edited'>):PathMessage[]=>
  edited?pathTo(state,head).map(row=>asEdited(state,row,edited)):pathTo(state,head)
/** Where a branch may end when it goes back to this message: a corrected one ends it with its correction. */
export const tipOf=(edited:Branch['edited'],id:string)=>standIn(edited,id)??id
export const withoutOmitted=(history:readonly PathMessage[],omitted:Branch['omitted']):Line[]=>
  history.map(row=>omitted&&Object.hasOwn(omitted,row.id)?{...row,text:'',omitted:true}:row)
export const omittedIds=(history:readonly Pick<Line,'id'|'omitted'>[])=>history.flatMap(row=>row.omitted?[row.id]:[])
export function guardOf(b: Guard): Guard {
  return { branch: b.branch, head: b.head, epoch: b.epoch }
}
export function snapshot(revision: string, coins: number): Snapshot {
  ensure(Number.isSafeInteger(coins) && coins >= 0 && coins <= 1000000, 'invalid-balance')
  return { revision, coins, reducer: 1, digest: JSON.stringify([1, revision, coins]) }
}
export function move(s: State, expected: Guard, head: string) {
  const b = s.branches[expected.branch]
  ensure(b && matches(b, expected), 'stale')
  ensure(s.revisions[head]?.story === b.story, 'invalid-head')
  const next = { ...b, head, epoch: b.epoch + 1 }
  s.branches[b.branch] = next
  const id = b.branch + ':' + next.epoch
  s.jobs[id] = { id, ...guardOf(next), source: head, status: 'pending' }
  return next
}

export type Message = { role: 'system' | 'assistant' | 'user'; content: string }
export const messageCost = (m: Message) => 4 + Math.ceil(new TextEncoder().encode(m.content).length / 3)
export const inputCost = (messages: readonly Message[]) => 3 + messages.reduce((sum,m)=>sum+messageCost(m),0)

export interface TokenEstimator {
  readonly id:string
  readonly additive?:boolean
  message(m:Message):number
  input(messages:readonly Message[]):number
  output(text:string):number
}
export const fallback:TokenEstimator = {
  id:'utf8-estimate-v1',additive:true,message:messageCost,input:inputCost,
  output:text=>Math.ceil(new TextEncoder().encode(text).length/3)
}

export type Completion = {
  id:string; model:string; mode:Mode; messages:readonly Message[]; stream:boolean
  output:number; reasoning:ReasoningPolicy; choices?:number; temperature?:number; seed?:number
  normalization?:ProjectionPolicy['normalization']
}
export type Usage = {source:'provider'; input:number|null; output:number|null; reasoning:number|null; total:number|null
  /** Prompt-cache reads and writes, already included in input, when the provider reports them. */
  cacheRead?:number|null; cacheWrite?:number|null}
export type Finish = 'stop' | 'length' | 'filtered' | 'tool' | 'unknown'
export type Progress =
  | {type:'started'; estimate:number}
  | {type:'textDelta'; choice:number; text:string}
  | {type:'reasoningDelta'; choice:number; exposed?:string}
  | {type:'usage'; usage:Usage}
  | {type:'choiceEnd'; choice:number; reason:Finish}
  | {type:'completed'|'cancelled'}
  | {type:'failed'; code:string; retryAt:number|null}
export type ProviderEvent = Progress & { version:1; id:string; seq:number }
export type ProviderDelivery={
  returnedModel?:string
  retryAt?:number
  wireVisibleSha256?:string
  responseLimit?:'body-bytes'|'sse-frame'|'sse-events'|'content-length'
  streaming:boolean;attempts:number;httpStatus:number|null
  stage:'preflight'|'dns'|'connect'|'headers'|'body'
  termination:'json'|'done'|'eof'|null
}
export interface Gateway {
  readonly estimator?:TokenEstimator
  readonly responseTokens?:number
  readonly delivery?:Readonly<ProviderDelivery>|undefined
  discoverModels(signal:AbortSignal):Promise<string[]>
  /** The same list with the prices the provider publishes. */
  discoverOffers?(signal:AbortSignal):Promise<ModelOffer[]>
  capabilities:Readonly<{model:string; contextLimit:number; maxOutput:number; streaming:boolean; maxChoices:number}>
  generate(request:Completion, signal:AbortSignal):AsyncIterable<ProviderEvent>
}
