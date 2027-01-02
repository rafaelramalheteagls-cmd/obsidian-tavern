import {modelContextLimit,modelIdPattern} from '@tavern/core/models'
export {keyShapedModelId,modelIdPattern} from '@tavern/core/models'
import { z } from 'zod'
import type {OmpContract,OmpContinuation} from './omp.ts'
import {modelReference,parameters} from './models.ts'
import type {BudgetLedger,EffectiveModel,ModelSession} from './models.ts'
import type {InspectorArtifact,InspectorProjection} from './inspector.ts'
import {keyOf,validWord,wordLimit} from './writing.ts'
export * from './models.ts'
export * from './identity.ts'
export * from './inspector.ts'
export * from './migration.ts'
export * from './backup.ts'
export * from './backup-file.ts'
export {ZipReader,ZipWriter,type FileSource} from './zip.ts'
export * from './chat-search.ts'
export * from './providers.ts'

export const id = z.string().regex(/^[a-zA-Z0-9-]{1,80}$/)
export const guard = z.strictObject({ branch: id, head: id, epoch: z.int().nonnegative() })
export const regexDisplayScope=z.strictObject({
  session:id,configuration:id,guard,preset:id,revision:id,profile:z.literal('regex-display-v1')
})
export const regexDisplayConsent=z.union([
  z.strictObject({action:z.literal('inspect'),branch:id}),
  z.strictObject({action:z.enum(['grant','revoke']),scope:regexDisplayScope,expected:z.uuid()})
])
export type RegexDisplayScope=z.infer<typeof regexDisplayScope>
export const experimentalScope=regexDisplayScope.omit({guard:true}).extend({
  branch:id,campaign:id,profile:z.literal('regex-display-auto-v3')
})
export const experimentalDisplay=z.union([
  z.strictObject({action:z.literal('inspect'),branch:id,guard:guard.optional()}),
  z.strictObject({action:z.literal('grant'),guard,scope:experimentalScope,expected:z.uuid(),
    /** Every chat that uses this preset, until revoked. Also covers its HTML and CSS. */
    lasting:z.literal(true).optional(),
    /** The regex rules inside the character's card, in every chat with a card that has the same rules. */
    card:z.literal(true).optional()}),
  z.strictObject({action:z.literal('revoke'),scope:experimentalScope,expected:z.uuid()}),
  z.strictObject({action:z.literal('display'),scope:experimentalScope,expected:z.uuid(),guard,message:id})
])
export type ExperimentalDecision={scope:z.infer<typeof experimentalScope>|null;version:string|null;granted:boolean;lasting?:true;
  /** Who brings rules to this chat, and which of them may run. */
  sources?:RegexSource[];allowed?:RegexSource[]}
export type RegexSource='preset'|'card'
export type ExperimentalResult={status:'original'}|{status:'ok';text:string}
export const policy = z.enum(['disabled', 'transient', 'debug', 'persisted', 'provider-required'])
export const locale = z.enum(['en', 'pt-BR'])

export const pair = z.strictObject({ code: z.string().length(48) })
export const createChat = z.strictObject({key:id,title:z.string().trim().min(1).max(120),sample:z.literal(true).optional(),presetFree:z.literal(true).optional()})
/** The longest saved message, and so the longest an edit can be. Drafts are shorter. */
export const messageTextLimit=32_000
/** What is being written for a branch. `sent` is the message it became, while the request for it runs. */
export const saveDraft=z.strictObject({branch:z.string().min(1).max(200),text:z.string().max(messageTextLimit),sent:z.string().min(1).max(200).optional()})
export const action = z.strictObject({
  key:id, guard, op:z.enum(['select','fork','rollback','edit','correct','repair-nexus','hide','unhide','remove','restore','say']), target:id, text:z.string().max(messageTextLimit).default('')
})
export const guidanceLimit=1000
export const start = z.strictObject({
  key:z.uuid(), guard, mode:z.enum(['normal','alternative','regenerate','continue','impersonate']),
  text:z.string().max(8000), retryTurn:id.optional(),configuration:id.optional(),inspectionDigest:z.string().regex(/^[a-f0-9]{64}$/).optional(),
  completeTrackers:z.literal(true).optional(),
  /** Group chats: who replies. Without it, whose turn it is. */
  speaker:z.uuid().optional(),
  /** What the owner asks of the new version of a reply, for that version only. */
  guidance:z.string().trim().min(1).max(guidanceLimit).optional()
}).refine(command=>(!command.guidance||command.mode==='regenerate')&&(!command.speaker||command.mode==='normal')&&(!command.retryTurn||(command.mode==='normal'&&command.text===''))&&
  (!command.completeTrackers||(command.mode==='continue'&&command.text==='')))
export const stop = z.strictObject({ attempt:id })
export type View = {session?:SessionSummary;character?:CharacterSpeaker;persona?:PersonaSpeaker|null;
  openingIssue?:'message-limit'
  manualMemory?:ManualMemoryView
  /** Requests of this chat are told how things stand in the story. */
  worldState?:true
  authorNote?:AuthorNote
  /** The scenario of this chat, in place of the one of the cards. */
  scenario?:string
  background?:ChatBackground
  group?:GroupView
  guard:z.infer<typeof guard>; coins:number
  history:{id:string; role:'system'|'assistant'|'user'; text:string; speaker?:{name:string;avatar:string|null};at?:number;displayEligible?:true;panelEligible?:true;
    /** Stays in the chat, but the AI does not get it. */
    hidden?:true
    /** A summary that the AI gets tells what this message says. */
    summarized?:true
    /** Corrected in place: which correction it is, and what the message said before. */
    edited?:{version:string;original:string}
    /** Edited by the owner or imported: `omp` only says how to draw it, the model did not report it. */
    adopted?:true;omp?:OmpContract;
    repair?:{automatic:boolean;originalText:string}}[]
  alternatives:string[]
  /** Messages the owner took out of this branch. */
  removed?:number
  candidate?:{attempt:string;text:string;partial:boolean;profile:string;speaker?:string;omp?:OmpContract}
  ompContinue?:OmpContinuation
  /** The last message is a greeting or an import, also after an edit: no request wrote it, so nothing was cut off. */
  tailImported?:true
  /** The AI ended the last message by itself, so it was not cut off. */
  tailFinished?:true
  repairNexus?:'continuity-wrappers'|'missing-nexus'
  repairCategory?:string
  retryTurn?:string
  presetStatus?:{hasDisplayRules?:boolean;name:string;strategy:'native'|'compatibility';available:boolean}
  model?:ModelSession|null
}
export type ChatItem = {branch:string; session:string; title:string; branchName:string; created:number
  /** Time and beginning of the last message, or of the greeting. */
  at:number;preview:string;avatar:string|null;pinned?:true
  /** Has a character, so another chat can start the same way. */
  again?:true}
type PathPoint={message:string;text:string;/** How many versions this reply has, when there is more than one. */versions?:number}
/** One branch of a chat in its story map. */
export type StoryPath={branch:string;name:string;
  /** The path it leaves. Null for the main one. */
  parent:string|null
  /** Messages after it leaves the other path, and the time of the last one. */
  messages:number;at:number
  /** The last message it shares, and its number in the chat. Absent when it leaves at the very beginning. */
  split?:PathPoint&{number:number}
  /** The first message of its own. */
  first?:PathPoint;greeting?:string}
/** The main branch stands for the chat. */
const imageId=z.string().regex(/^[a-f0-9]{64}$/)
/** The image behind one chat: its own, or none at all. Absent means the one for all chats. */
export const chatBackground=z.union([imageId,z.literal('none')])
export type ChatBackground=z.infer<typeof chatBackground>
export const chatLabel=z.strictObject({branch:id,title:z.string().trim().min(1).max(120).optional(),pinned:z.boolean().optional(),
  /** Null goes back to the image for all chats. */
  background:chatBackground.nullable().optional()})
export const sessionAgain=z.strictObject({session:id,key:id})
export type Inspection = {
  runtimeLore?:{
    consent:string;pins:{book:string;revision:string}[];budget:number;used:number
    settings?:import('./lorebooks.ts').StudioLoreSettings;inputLimit?:number
    decisions:({book:string;revision:string} & {entry:string;match:string;unsupported:string|null;reason:string;final:string;cost:number|null;order:number
      placement:{position:string;role:string;depth:number|null}|null;position:number|null})[]
  }
  manualMemory?:ManualMemoryProvenance
  messages:{role:string;content:string}[]
  trace:{id:string;reason:string;cost:number;position:number|null;depth:number|null;module?:string;source?:string;
    sourceRole?:'user'|'system'|'assistant'|null;effectiveRole?:'user'|'system'|'assistant'|null;placement?:'relative'|'depth';
    injectionOrder?:number;boundary?:number;sourceIndex?:number;positions?:number[];rule?:string;forbidOverrides?:boolean;
    rawTokens?:number;expandedTokens?:number;evaluationIndex?:number;name?:string;category?:string;
    enabled?:boolean;selected?:boolean;definitionIndex?:number}[]
  status?:'compiled'|'blocked';dispatchEligible?:boolean;binding?:import('./engine.ts').EngineBinding;trigger?:string
  diagnostics?:{code:string;severity:'blocked'|'limited';module?:string}[]
  macroEvents?:{module:string;type:string;offset:number;sequence:number;effect:string;variable?:string}[]
  rawTemplateTokens?:number;expandedTemplateTokens?:number;contracts?:string[]
  ledger?:BudgetLedger;budgetAssessment?:import('@tavern/core/models').BudgetAssessment;effectiveModel?:EffectiveModel|undefined;projectedRoles?:string[]
  projection?:InspectorProjection
  pro?:InspectorArtifact
  usage?:{estimatedInput:number;estimatedOutput:number;reportedInput:number|null;reportedOutput:number|null;reportedReasoning:number|null
    reportedCacheRead?:number|null;reportedCacheWrite?:number|null}
  digest:string; mode:string
  budget:{input:number;output:number;margin:number;contextLimit:number;counter:string}
}
export type StreamItem = {type:'exposed';text:string} | {type:'phase';phase:'connecting'|'waiting'|'reasoning'} |
  /** Group chats: who writes this reply, and who follows. */
  {type:'round';speaker:string;next:string[]} | {type:'omp';contract:OmpContract;prefix:string} | {type:'text';text:string} | {type:'end';status:string;hasInspection?:boolean;
    transport?:import('./inspector.ts').AttemptTransport}
export type Start = z.infer<typeof start>

export const connection = z.strictObject({
  id:z.uuid(), name:z.string().trim().min(1).max(70).regex(/^[^\x00-\x1f]+$/),
  base:z.string().max(256), model:z.string().refine(value=>value===''||modelIdPattern.test(value)),
  auth:z.enum(['required','optional','keyless']).default('required'),
  // Absent means OpenAI-compatible Chat Completions, so profiles saved before protocols existed are unchanged.
  protocol:z.enum(['openai-compatible','anthropic-messages','gemini-generate-content']).optional(),
  // Native prompt caching. Absent means enabled; only an explicit false turns it off.
  promptCache:z.boolean().optional(),
  discovery:z.boolean(), contextLimit:z.int().min(512).max(modelContextLimit),
  modelProfile:modelReference.optional(),
  inputCeiling:z.int().min(1).max(modelContextLimit).optional(),
  maxOutput:z.int().min(1).max(131072), streaming:z.boolean(),
  timeoutMs:z.int().min(1000).max(180000),
  temperature:z.number().min(0).max(2), top_p:z.number().min(0).max(1),
  top_k:z.int().min(1).max(1000).optional(),
  frequency_penalty:z.number().min(-2).max(2), presence_penalty:z.number().min(-2).max(2),
  reasoning_effort:z.enum(['low','medium','high']).optional(),
  supported:z.array(z.enum(parameters)).max(parameters.length),
  custom:z.strictObject({min_p:z.number().min(0).max(1).optional(),
    repetition_penalty:z.number().min(0.1).max(3).optional()}),
  terminal:z.enum(['done','finish-eof']), inline:z.enum(['none','think','reasoning']),
  fields:z.array(z.enum(['reasoning','reasoning_content','reasoning_details','thinking'])).max(4)
}).refine(p=>p.maxOutput+128<p.contextLimit && new Set(p.supported).size===p.supported.length &&
  Object.keys(p.custom).every(k=>p.supported.some(v=>v===k)))
export type Connection = z.infer<typeof connection>
export type Catalog = {practice?:boolean;selected:string;profiles:(Connection & {credentialRef:string; provisioned:boolean})[]}
const credentialTarget={profileId:z.uuid(),base:z.string().max(256),provisioned:z.boolean()}
export const credentialChange=z.discriminatedUnion('operation',[
  z.strictObject({...credentialTarget,operation:z.literal('save'),key:z.string().regex(/^[!-~]{8,1024}$/)}),
  z.strictObject({...credentialTarget,operation:z.literal('delete')})
])
export type CredentialChange=z.infer<typeof credentialChange>
export function defaults(id:string):Connection {
  return {id,name:'',base:'',model:'',auth:'required',discovery:false,contextLimit:4096,maxOutput:512,streaming:true,
    timeoutMs:30000,temperature:0.7,top_p:1,frequency_penalty:0,presence_penalty:0,
    supported:[],custom:{},terminal:'done',inline:'none',fields:['reasoning','reasoning_content']}
}

export const reviewRequest=z.strictObject({profileId:z.uuid(),command:start})
export const approval=z.strictObject({key:z.uuid(),revision:z.string().regex(/^[a-f0-9]{64}$/)})
export type Approval=z.infer<typeof approval>
export type Review=Approval & {inspection:Inspection;profile:Catalog['profiles'][number];parameters:Record<string,unknown>;messagesHash:string;bodyHash:string;expires:number}

export const operations=['normal','continue','regenerate','alternative','impersonate','resume'] as const
export const accessSettings=z.strictObject({
  operations:z.array(z.enum(operations)).min(1).max(6),
  requests:z.int().min(1).max(1000).nullable(),tokens:z.int().min(1).max(100000000).nullable(),
  minutes:z.int().min(1).max(43200).nullable(),remember:z.boolean(),billing:z.enum(['free','paid']),
  transient:z.boolean().optional()
})
const billingConsent=z.enum(['confirmed-free','approve-charges'])
export const activation=z.strictObject({
  profile:connection,provisioned:z.boolean(),settings:accessSettings,
  consent:billingConsent
})
export const directRequest=z.strictObject({version:z.uuid(),profileId:z.uuid(),command:start,resume:id.optional(),exposedReasoning:z.boolean().optional()})
export const resolveCandidate=z.strictObject({key:z.uuid(),attempt:id,decision:z.enum(['accept','discard'])})
export const accessScope=accessSettings.extend({version:z.uuid(),profileId:z.uuid(),expires:z.int().nonnegative().nullable(),
  remaining:z.int().positive().nullable(),available:z.int().positive().nullable(),consent:billingConsent.optional()})
  .refine(s=>(s.minutes===null)===(s.expires===null)&&(s.requests===null?s.remaining===null:s.remaining!==null&&s.remaining<=s.requests)&&
    (s.tokens===null?s.available===null:s.available!==null&&s.available<=s.tokens)&&
    (s.consent===undefined||s.consent===(s.billing==='paid'?'approve-charges':'confirmed-free')))
export type Access=z.infer<typeof accessScope>
export type Direct=z.infer<typeof directRequest>


export type AccessReason = 'not-enabled'|'expired'|'revoked'|'requests-exhausted'|'tokens-exhausted'|'profile-changed'|'credential-changed'|'restricted'
export type AccessState = {scope:Access|null; reason:AccessReason|null}


export const narrativeFonts=['serif','sans','mono'] as const
export const narrativeSizes=['small','default','large','extra-large'] as const
export const narrativeSpacing=['compact','default','relaxed'] as const
const hexColor=z.string().regex(/^#[0-9a-fA-F]{6}$/)
export const appearancePalette=z.strictObject({
  narration:hexColor,dialogue:hexColor,italic:hexColor,bold:hexColor,player:hexColor,speaker:hexColor,
  background:hexColor,panel:hexColor,accent:hexColor,border:hexColor,foreground:hexColor,muted:hexColor
})
export type Palette=z.infer<typeof appearancePalette>
export const readingStyle=z.strictObject({
  narrative:z.enum(['narrow','standard','wide']),narrativeFont:z.enum(narrativeFonts),narrativeSize:z.enum(narrativeSizes),
  narrativeSpacing:z.enum(narrativeSpacing),showAvatars:z.boolean(),showCampaignCovers:z.boolean()
})
export type ReadingStyle=z.infer<typeof readingStyle>
export const appearanceFile=z.strictObject({
  version:z.literal(1),
  name:z.string().min(1).max(40).regex(/^[\p{L}\p{N}][\p{L}\p{M}\p{N} _-]*$/u)
    .refine(value=>value===value.trim()&&!/^(?:sk-|gh[pousr]_|github_pat_|bearer |nvapi-|api[_ -]?key)/i.test(value)),
  palette:appearancePalette,reading:readingStyle
})
export type AppearanceFile=z.infer<typeof appearanceFile>
export const themeIds=['classic','midnight','parchment','arcane'] as const
export const profileLimit=16
export const appearanceLibrary=z.strictObject({
  profiles:z.array(appearanceFile.extend({id:z.uuid()})).max(profileLimit),
  active:z.union([z.enum(themeIds),z.uuid()]),
  // Applying a custom profile snapshots its colors. Later edits require an explicit apply.
  applied:appearancePalette.optional()
}).refine(({profiles,active,applied})=>{
  const ids=new Set(profiles.map(p=>p.id))
  const builtin=themeIds.some(id=>id===active)
  return ids.size===profiles.length&&(builtin?!applied:ids.has(active)&&!!applied)
})
export type AppearanceLibrary=z.infer<typeof appearanceLibrary>
const protectedWordList=z.array(z.string().refine(validWord)).max(wordLimit)
  .refine(words=>new Set(words.map(keyOf)).size===words.length)
const writingDictionary=z.strictObject({'pt-BR':protectedWordList,'en-US':protectedWordList,'en-GB':protectedWordList})
export type WritingDictionary=z.infer<typeof writingDictionary>
/** A saved text the owner can put in the message field with one press. */
export const quickReply=z.strictObject({id:z.uuid(),label:z.string().trim().max(40),text:z.string().trim().min(1).max(2000),send:z.boolean()})
export type QuickReply=z.infer<typeof quickReply>
export const quickReplyLimit=30
export const messageStyles=['lines','bubbles','document'] as const
/** How much of the page color covers the image, in percent, so that the text stays readable. */
export const backdropVeil={min:40,max:95,step:5,usual:75} as const
export const workspacePreferences=z.strictObject({
  // The image behind every chat without one of its own.
  backdrop:z.strictObject({image:imageId.nullable(),veil:z.int().min(backdropVeil.min).max(backdropVeil.max)}).optional(),
  messageStyle:z.enum(messageStyles).optional(),
  quickReplies:z.array(quickReply).max(quickReplyLimit).optional(),
  // The buttons above the message field; absent means shown.
  writingBar:z.boolean().optional(),
  appearance:appearanceLibrary.optional(),
  writingDictionary:writingDictionary.optional(),
  left:z.int().min(0).max(3),right:z.int().min(0).max(3),
  leftOpen:z.boolean(),rightOpen:z.boolean(),focus:z.boolean(),
  narrative:z.enum(['narrow','standard','wide']),accessExpanded:z.boolean(),language:locale,
  // Absent means the language of the interface, as an explicit 'interface' does.
  translateTo:z.enum(['interface',...locale.options]).optional(),
  // First-run welcome: 'pending' only on a fresh install opened by the app; absent means never shown.
  welcome:z.enum(['pending','done']).optional(),
  // Simple hides advanced tools (Inspector, presets, parameters, Engine, lorebook rules); nothing is removed.
  // Absent means Advanced, so existing owners keep what they had; a fresh install starts Simple.
  interfaceMode:z.enum(['simple','advanced']).optional(),
  messageTimes:z.boolean().optional(),
  // A notice when a reply ends and the app is not in front. Absent means on in the phone app and off on a computer.
  replyAlert:z.boolean().optional(),
  // Reading messages aloud: the voice of each language, by the device's own name for it, and the speed.
  speech:z.strictObject({rate:z.number().min(.5).max(2).optional(),
    voices:z.strictObject({pt:z.string().min(1).max(300).optional(),en:z.string().min(1).max(300).optional()}).optional()}).optional(),
  exposedReasoning:z.boolean().optional(),autoRepairNexus:z.boolean().optional(),memoryShadow:z.boolean().optional(),memoryCatalog:z.boolean().optional(),worldShadow:z.boolean().optional(),contextExposure:z.boolean().optional(),
  narrativeFont:z.enum(narrativeFonts).default('serif'),narrativeSize:z.enum(narrativeSizes).default('default'),
  narrativeSpacing:z.enum(narrativeSpacing).default('default'),showAvatars:z.boolean().default(true),showCampaignCovers:z.boolean().default(true),
  ompRendering:z.boolean().default(true),ompRaw:z.boolean().default(false),ompNexusOpen:z.boolean().default(false),
  ompHidden:z.array(z.string().regex(/^obs-T(?:0[1-9]|1[0-6])$/)).max(16).default([]),
  ompDensity:z.enum(['compact','comfortable']).default('comfortable'),
  ompDiegetic:z.enum(['unified','immersive']).default('unified')
})
export type WorkspacePreferences=z.infer<typeof workspacePreferences>
export const workspaceLayoutDefaults={left:1,right:1,leftOpen:true,rightOpen:true,focus:false} as const
export const workspaceDefaults=workspacePreferences.parse({...workspaceLayoutDefaults,narrative:'standard',accessExpanded:true,language:'en'})


export type MemoryShadowContext={session:string;branch:string;head:string;epoch:number;configuration:string}
export const sameMemoryShadowContext=(a:MemoryShadowContext|null,b:MemoryShadowContext|null)=>!!a&&!!b&&
  a.session===b.session&&a.branch===b.branch&&a.head===b.head&&a.epoch===b.epoch&&a.configuration===b.configuration
export const memoryCatalogRequest=z.strictObject({branch:id,rebuild:z.literal(true).optional()})
export type MemoryCatalogReport={
  status:'disabled'|'unsupported'|'stale'|'unavailable'|'ready';context:MemoryShadowContext|null;generation:number;
  integrity:'unchecked'|'incremental'|'canonical'|'repaired';change:'none'|'verified'|'built'|'rebuilt'|'appended';
  count:number;bytes:number;updated:number|null
}
export const memoryShadowRequest=z.strictObject({
  branch:id, query:z.string().trim().max(240).refine(s=>!s.includes('\0')).optional(),
  strategy:z.enum(['hybrid','deterministic']).optional(), rebuild:z.literal(true).optional()
})
export type MemoryShadowReport={
  enabled:boolean;strategy:'hybrid'|'deterministic';reason:'disabled'|'unsupported-scope'|'no-match'|'withheld'|'recovered'|'unavailable'|'stale-view'
  evidence:{kind:'possession'|'location'|'goal';key:string;value:string|null;
    state:'confirmed'|'last-known'|'possibly-stale'|'contradictory';audience:'unverified';assertedInSource:boolean;origin:'prose'|'omp'|'both';revision:string;
    span:{start:number;end:number}}[];
  context:MemoryShadowContext|null;indexGeneration:number;
  tokens:number;elapsedMs:number;window:number
}

const worldPoint={branch:id,at:z.number().int().min(0).max(1_000_000).optional()}
/** The world of a branch after message `at`, or after its last one, and what changed since another point of the same chat. */
export const worldShadowRequest=z.strictObject({...worldPoint,against:z.strictObject(worldPoint).optional()})
export type WorldSource<T>={value:T;message:string;place:number;edited?:true}
export type WorldRelationValue={affinity?:number;trust?:number;bond?:string;dynamic?:string;reason?:string}
export type WorldChangeView=
  | {kind:'date'|'time'|'location';before?:string;after?:string}
  | {kind:'arrived'|'left'|'met'|'unmet';person:string}
  | {kind:'relation';from:string;to:string;before?:WorldRelationValue;after?:WorldRelationValue}
/** Who is recorded as knowing each fact of the automatic memory. `place` counts messages from 1; with `from` the memory did not say which one it was, from there to `place`. */
export type KnowledgeView={
  /** Whether this chat has automatic memory on, which is where facts come from. */
  memory:boolean
  facts:{id:string;kind:MemoryFactView['kind'];title:string;text:string;source:string;place:number;from?:number;owner:boolean;unsure:boolean
    /** `everybody` also covers older records that did not say who knows it. */
    known:'everybody'|'names'|'unstated'}[]
  people:{name:string;knows:{fact:string;place:number;from?:number;owner?:true}[]
    /** Named by an earlier version of the fact only. `text` is that version, when it differs. */
    before:{fact:string;place:number;from?:number;text?:string}[]
    /** Listed in the scene where the fact was written, and not recorded as knowing it. `text` as above. */
    maybe:{fact:string;place:number;text?:string}[]
    /** Other names that may be the same person. */
    similar:string[]}[]}
/** What happened to the facts that changed or are over, the latest first. `text` is the last one, also of a fact that is over. */
export type FactTimelineView={id:string;kind:MemoryFactView['kind'];title:string;text:string;over:boolean
  events:({place:number;from?:number;owner?:true}&(
    |{kind:'new'|'changed';title:string;text:string}
    |{kind:'known';people:string[]|'everybody'}
    /** It was over somewhere from message `from` to `place`. They are the same when the memory named the message. */
    |{kind:'ended';from:number}))[]}[]
export type StatedTextView={text:string;or?:string[]}
/** What the trackers of people, items and quests last said. They said it: the owner has confirmed none of it. */
export type StatedWorldView={entities:{id:string;kind:'person'|'item'|'quest';name:string;owner?:string;first:number;last:number
  /** Two cards or personas have this name. */
  shared?:true
  /** Owners of items with the same name. An empty one was not stated. */
  others?:string[]
  values:{attribute:string;by:string;now:WorldSource<StatedTextView>;last:number;before:WorldSource<StatedTextView>[];changes:number;differs?:true}[]}[]
  /** Blocks that could not be read. */
  damaged:number;limited?:true}
/** What the world engine holds by itself: values it applied, and those in doubt that wait for a later reply. */
export type ActiveWorldView={counts:{applied:number;waited:number;settled:number;dropped:number};held:number
  waiting:{name:string;attribute:string;value?:string;maybe:string;place:number;why:'two-values'|'number'|'not-in-text'|'not-done'|'after-its-end'|'shared-name'}[]
  recent:{name:string;attribute:string;from:string;to:string;place:number}[]
  /** How many values that still hold no reply of the last so many messages repeats. A request that has only those does not say them. */
  quiet:{messages:number;values:number}[]
  unsaid:{name:string;attribute:string;value:string;place:number}[]}
export type StoryWaitReason=ActiveWorldView['waiting'][number]['why']
/** What the app remembers of the story of a chat, for the player to look at. `source`: the message a value comes from. */
export type StoryListView={
  /** Decisions that count no more, because their message was edited. */
  dropped?:number
  /** There is a reply that something can be added to. */
  open?:true
  entries:{id:string;kind:'person'|'item'|'quest'|'pair';name:string;over?:true
  values:{attribute:string;value?:string;source?:string;place?:number
    /** The player can decide about it. */
    open?:true
    /** What the player decided. `was`: what was taken away. `undo`: names the decision. `again`: a later message said the wrong thing once more. */
    player?:{said:'confirmed'|'corrected'|'rejected'|'over'|'added';undo:string;was?:string;source:string;place:number;again?:number}
    /** Only a tracker names it. */
    likely?:true
    /** Another value that a reply gave. Probable, or in conflict with the rest. */
    maybe?:{value:string;source:string;place:number;why:StoryWaitReason;probable?:true}}[]}[]
  /** Entries that are not in the list any more because it would get too long. */
  more:number}
export type WorldShadowReport={status:'disabled'|'stale'}|{
  status:'ready';guard:{branch:string;head:string;epoch:number};length:number;at:number;elapsedMs:number;branches:{id:string;name:string}[]
  /** Replies by what could be read from them. */
  replies:{read:number;partial:number;unreadable:number;none:number;omitted:number}
  world:{
    scene:{date?:WorldSource<string>;time?:WorldSource<string>;location?:WorldSource<string>;present?:WorldSource<{person:string;note?:string}[]>}
    people:{id:string;name:string;names:string[];known:('character'|'persona')[];shared?:true;first?:WorldSource<string>;last?:WorldSource<string>
      seen?:WorldSource<{location?:string;note?:string}>;similar:string[]}[]
    relations:{id:string;from:string;to:string;now:WorldSource<WorldRelationValue>;history:WorldSource<WorldRelationValue>[]
      conflicts:{kind:'values'|'change';message:string;place:number;values:WorldRelationValue[]}[]}[]
    limited?:true
  }
  active:ActiveWorldView
  stated:StatedWorldView
  knowledge:KnowledgeView
  timeline:FactTimelineView
  against?:{branch:string;at:number;length:number};changes?:WorldChangeView[]
}

/** Where a fact reaches a request. `exact`: the fact itself, or the whole message it was noted in. `probable`: something made from that message, a part of it, an older version, or one of several messages that may be it: those from `from` to `place`. */
export type FactExposureView={by:'facts'|'message'|'summary'|'passage';certainty:'exact'|'probable';place:number;from?:number;noted?:true;earlier?:string;at?:number}
export type ExposureComponent={
  kind:'history'|'trackers'|'opening'|'summaries'|'facts'|'passages'|'world'|'manual-memory'|'lorebook'|'character'|'persona'|'preset'|'app'|'note'|'guidance'|'other'
  items:number;tokens:number
  /** Whether the app can point to the messages of the story this comes from. */
  origin:'exact'|'probable'|'unknown'
  /** Messages it has or stands for, from 1. */
  places?:number[];names?:string[]
  /** Counted in the messages already. */
  inside?:true}
/** What of the memory's facts is in the next request, and through which part. It says nothing about what a character learned. */
export type ContextExposureReport={status:'disabled'|'stale'|'blocked'}|{
  status:'ready';guard:{branch:string;head:string;epoch:number};mode:string;elapsedMs:number
  /** Who answers, when that is one character. */
  speaker?:string
  knowledge:KnowledgeView
  sent:Record<string,FactExposureView[]>
  conflicts:{fact:string;summary:number;reason:'changed'|'owner'|'ended';text:string;place:number;from?:number;later:boolean}[]
  components:ExposureComponent[]
  budget:{input:number;limit:number;contextLimit:number;output:number;margin:number;reasoning:number;overhead:number}
}

export const characterKind=z.enum(['character','world','ensemble','narrator'])
export const characterAssetId=z.string().regex(/^[a-f0-9]{64}$/)
const characterText=z.string().max(6000).refine(s=>!s.includes('\0'))
export const cardTextLimit=128*1024
export const greetingLimit=128
export const characterNameLimit=100
/** Who made the card and which version it is. Some cards keep a whole sentence there. */
export const characterLineLimit=500
export const characterRecordLimit=2*1024*1024
const cardText=z.string().max(cardTextLimit).refine(s=>!s.includes('\0'))
const localJson=z.record(z.string().max(180),z.json())
export const characterFields=z.strictObject({
  kind:characterKind,
  name:z.string().trim().min(1).max(characterNameLimit).refine(s=>!s.includes('\0')),
  description:cardText,personality:cardText,scenario:cardText,
  firstMessage:cardText,alternateGreetings:z.array(cardText).max(greetingLimit),
  exampleDialogue:cardText,systemPrompt:cardText,postHistoryInstructions:cardText,
  creatorNotes:cardText,privateNotes:characterText,
  creator:z.string().trim().max(characterLineLimit),characterVersion:z.string().trim().max(characterLineLimit),
  lorebook:localJson.nullable(),extensions:localJson,
  avatar:characterAssetId.nullable(),cover:characterAssetId.nullable()
})
export type CharacterFields=z.infer<typeof characterFields>
export const characterTags=z.array(z.string().trim().min(1).max(48)).max(128)
/** A short idea the connected AI turns into a draft the owner reviews before saving. */
export const characterDraftRequest=z.strictObject({
  description:z.string().trim().min(1).max(4000),language:z.enum(['en','pt-BR'])
})
/** `complete` is false when the reply reached its length limit and later sections may be missing. */
export type CharacterDraft={fields:z.infer<typeof characterFields>;tags:string[];complete:boolean}
export const saveCharacter=z.strictObject({
  id:z.uuid().optional(),expectedRevision:z.uuid().optional(),fields:characterFields,tags:characterTags,
  collections:z.array(z.uuid()).max(100)
})
export const characterSelection=z.strictObject({
  ids:z.array(z.uuid()).min(1).max(100),
  operation:z.enum(['favorite','unfavorite','archive','restore','duplicate','collect','uncollect']),
  collection:z.uuid().optional()
})
/** The other pictures of a character. `photo` makes one its picture and keeps the picture it had in the gallery. */
export const galleryLimit=60
export const characterGallery=z.strictObject({id:z.uuid(),operation:z.enum(['add','remove','photo']),image:characterAssetId})
export const libraryRemoval=z.strictObject({
  kind:z.enum(['characters','personas','presets','lorebooks']),ids:z.array(z.string().min(1).max(160)).min(1).max(100)
})
export type LibraryRemoval=z.infer<typeof libraryRemoval>
export type RemovalResult={removed:number;kept:number}
export const sessionRemoval=z.strictObject({id})
export const saveCollection=z.strictObject({id:z.uuid().optional(),name:z.string().trim().min(1).max(80)})
/** `persona`: absent for the usual default, null for none. */
export const playCharacter=z.strictObject({id:z.uuid(),key:id,title:z.string().trim().min(1).max(120).optional(),presetFree:z.literal(true).optional(),
  persona:z.uuid().nullable().optional(),lorebooks:z.literal(false).optional(),
  /** Another greeting of the card. The revision tells which list the owner chose from. */
  greeting:z.strictObject({revision:z.uuid(),index:z.int().min(0).max(greetingLimit-1)}).optional()})
export type CharacterRevision={
  id:string;character:string;prior:string|null;number:number;created:number;fields:CharacterFields
  source?:{format:'native'|'v2'|'v3';container:'json'|'png';warnings:string[]}
}
export type CharacterCard={
  id:string;revision:string;number:number;name:string;kind:z.infer<typeof characterKind>;description:string
  avatar:string|null;cover:string|null;created:number;updated:number;lastPlayed:number|null
  tags:string[];collections:string[];favorite:boolean;archived:boolean
  /** Its other pictures. They belong to the character, not to one revision. */
  gallery?:string[]
  /** Names of the lorebooks its new chats start with. */
  lorebooks?:string[]
  /** How many other greetings it has. */
  greetings?:number
}
/** The part of a card that cannot be imported. `limit` is set when it is too long. */
export type CardFieldProblem={name:string;length?:number;limit?:number}
export type CharacterLibrary={characters:CharacterCard[];collections:{id:string;name:string}[]}
export type CharacterEditor={character:CharacterCard;revision:CharacterRevision;history:{id:string;number:number;created:number}[]}
export type CharacterSpeaker={id:string;name:string;firstMessage:string;revision:number;avatar:string|null;cover:string|null}


export const personaDescriptionLimit=32_768
export const personaLabelLimit=100
export const personaFields=z.strictObject({
  name:z.string().trim().min(1).max(100).refine(s=>!s.includes('\0')),
  avatar:characterAssetId.nullable(),
  description:z.string().max(personaDescriptionLimit).refine(s=>!s.includes('\0')),background:characterText,appearance:characterText,
  personality:characterText,privateNotes:characterText
})
export const savePersona=z.strictObject({
  id:z.uuid().optional(),expectedRevision:z.uuid().optional(),fields:personaFields,tags:characterTags,
  /** Without it the persona keeps the one it has. */
  label:z.string().trim().max(personaLabelLimit).refine(s=>!s.includes('\0')).optional()
})
export const personaAction=z.strictObject({id:z.uuid(),action:z.enum(['duplicate','archive','restore'])})
/** The persona new chats with a character start with, or none of its own. */
export const connectPersona=z.strictObject({character:z.uuid(),persona:z.uuid().nullable()})
export const setPersonaDefault=z.strictObject({id:z.uuid().nullable()})
export type PersonaFields=z.infer<typeof personaFields>
export type PersonaRevision={
  id:string;persona:string;prior:string|null;number:number;created:number;fields:PersonaFields
  placement?:{mode:'disabled'}|{mode:'depth';depth:number;role:'system'|'user'|'assistant'}
  imported?:{key:string;name:string;descriptor:unknown;defaultPersona:boolean;fingerprint:string}
}
export type PersonaCard={
  id:string;revision:string;number:number;name:string;description:string;avatar:string|null
  created:number;updated:number;archived:boolean;tags:string[]
  /** A second name that tells personas apart in lists. */
  label?:string
  /** Characters whose new chats start with this persona. */
  connectedCharacters?:string[]
}
/** The persona set for a character. Two of them, as an import can bring, count as none. */
export function personaOf<T extends Pick<PersonaCard,'archived'|'connectedCharacters'>>(personas:readonly T[],character:string):T|undefined{
  const found=personas.filter(item=>!item.archived&&item.connectedCharacters?.includes(character))
  return found.length===1?found[0]:undefined
}
/** The name of a persona in a list, with the second one that tells it apart. */
export const personaTitle=({name,label}:{name:string;label?:string|undefined})=>label?name+' · '+label:name
export type PersonaLibrary={personas:PersonaCard[];defaultId:string|null}
export type PersonaEditor={persona:PersonaCard;revision:PersonaRevision;history:{id:string;number:number;created:number}[]}
export type PersonaSpeaker={id:string;name:string;label?:string;avatar:string|null;revision:number;source:'session'|'campaign'|'global'}
/** Who the owner plays in a chat from its next message on: the latest revision of a persona, or nobody. */
export const sessionPersona=z.strictObject({session:id,expectedConfiguration:id,persona:z.uuid().nullable()})


export const campaignSave=z.strictObject({
  id:id.optional(),title:z.string().trim().min(1).max(120),description:z.string().max(4000),
  cover:characterAssetId.nullable(),character:z.uuid().nullable(),
  defaultCharacterRevision:z.uuid().nullable(),defaultPersonaRevision:z.uuid().nullable()
})
export const campaignArchive=z.strictObject({id,archived:z.boolean()})
const openingChoice=z.discriminatedUnion('kind',[
  z.strictObject({kind:z.literal('empty')}),z.strictObject({kind:z.literal('first')}),
  z.strictObject({kind:z.literal('alternate'),index:z.int().min(0).max(greetingLimit-1)})
])
export const sessionCreate=z.strictObject({
  key:id,campaign:id,title:z.string().trim().min(1).max(120),
  characterRevision:z.uuid().nullable().optional(),personaRevision:z.uuid().nullable().optional(),
  provider:z.uuid().nullable(),opening:openingChoice,presetFree:z.literal(true).optional()
})
export const sessionUpdate=z.strictObject({
  id,expectedConfiguration:id,title:z.string().trim().min(1).max(120),campaign:id,
  provider:z.uuid().nullable(),characterRevision:z.uuid().nullable(),personaRevision:z.uuid().nullable().optional()
})
export const sessionResume=z.strictObject({id,branch:id})
export const manualMemorySave=z.strictObject({guard,session:id,expectedConfiguration:id,text:z.string(),enabled:z.boolean(),
  reanchor:z.literal(true).optional()})
export const manualMemoryEstimate=manualMemorySave.pick({guard:true,expectedConfiguration:true,text:true})
export const authorNoteLimit=4000
export const authorNoteDepthLimit=128
export const authorNote=z.strictObject({text:z.string().max(authorNoteLimit),depth:z.int().min(0).max(authorNoteDepthLimit),
  role:z.enum(['system','user','assistant']),enabled:z.boolean()})
export type AuthorNote=z.infer<typeof authorNote>
/** Null removes the note. */
export const chatScenarioLimit=16_000
/** Null goes back to the scenario of the cards. */
export const chatScenarioSave=z.strictObject({session:id,expectedConfiguration:id,scenario:z.string().trim().min(1).max(chatScenarioLimit).nullable()})
export const authorNoteSave=z.strictObject({session:id,expectedConfiguration:id,note:authorNote.nullable()})
export const worldStateSave=z.strictObject({session:id,branch:id,expectedConfiguration:id,enabled:z.boolean()})
export type WorldStateReceipt={configuration:SessionVersion;enabled:boolean}
export const automaticMemorySave=z.strictObject({session:id,branch:id,expectedConfiguration:id,enabled:z.boolean()})
export const memorySummaryLimit=8000
/** `auto` sends the summary while it fits, `always` before the others, and `never` leaves it out with its messages. */
export const memoryUse=z.enum(['auto','always','never'])
export type MemoryUse=z.infer<typeof memoryUse>
/** The owner's version of a summary; `summary` is the version on screen. */
export const memorySummarySave=z.strictObject({branch:id,summary:id,text:z.string().max(memorySummaryLimit),use:memoryUse})
export const memorySummaryRedo=z.strictObject({branch:id,summary:id})
/** `first` is the message it starts at, `from` and `to` count messages from 1. */
export type MemorySummaryView={id:string;first:string;from:number;to:number;text:string;reviewed:boolean;use:MemoryUse
  /** For a chapter, the summaries it joins. */
  parts:{from:number;to:number;text:string}[]}
export const memoryFactLimit=500,memoryFactTitleLimit=80,memoryFactNames=20
const factLine=(most:number)=>z.string().trim().min(1).max(most).regex(/^[^\p{Cc}\p{Surrogate}]*$/u)
/**
 * What the owner decides about a fact; `seen` is the version on screen. A text of the owner stays until the owner
 * changes it, and `release` gives the fact back to the AI.
 */
export const memoryFactSave=z.strictObject({branch:id,fact:id,seen:id,choice:z.union([z.enum(['release','end','restore','pin','unpin']),
  z.strictObject({title:factLine(memoryFactTitleLimit),text:factLine(memoryFactLimit),knows:z.union([z.literal('*'),z.array(factLine(80)).min(1).max(memoryFactNames)])})])})
export type MemoryFactChoice=z.infer<typeof memoryFactSave>['choice']
/** `knows` is `*` for everybody and `['?']` when nobody said who knows it. `message` counts messages from 1, and `source` is that message. With `from` the memory did not say which one it was: one from there to `message`. */
export type MemoryFactView={id:string;seen:string;kind:'object'|'promise'|'threat'|'secret'|'person'|'bond';title:string;text:string;knows:'*'|string[]
  source:string;message:number;from?:number;unsure:boolean;owner:boolean;pinned:boolean;ended:boolean
  /** What the AI wrote after the owner's text. `ended`: that the matter is over. */
  proposal:{text:string;knows:'*'|string[]}|'ended'|null}
/** The longest value a tracker gives, and the longest one the player writes, which has to fit in one line of a prompt. */
export const storyValueLimit=500,storyTextLimit=200,storyNameLimit=120,storyAddLimit=8
/**
 * What the player decides about one value in the list of the story. `value` and `maybe` are what the screen showed: anything else there
 * by now is refused. `over`: it was so, and no longer is. `add`: something nobody said, about an entry of the list or a new one.
 */
export const storyChoiceSave=z.union([z.strictObject({branch:id,undo:id}),z.strictObject({branch:id,entity:z.string().min(1).max(500),attribute:z.string().min(1).max(40),
  value:z.string().max(storyValueLimit).optional(),maybe:z.string().max(storyValueLimit).optional(),
  choice:z.union([z.strictObject({value:factLine(storyValueLimit)}),z.strictObject({not:z.string().min(1).max(storyValueLimit)}),z.strictObject({over:z.literal(true)})])}),
  z.strictObject({branch:id,add:z.union([z.strictObject({entity:z.string().min(1).max(500)}),z.strictObject({kind:z.enum(['person','item','quest']),name:factLine(storyNameLimit)}),
    z.strictObject({kind:z.literal('pair'),from:factLine(storyNameLimit),to:factLine(storyNameLimit)})]),
    values:z.array(z.strictObject({attribute:z.string().min(1).max(40),value:factLine(storyTextLimit)})).min(1).max(storyAddLimit)})])
export type StoryChoiceSave=z.infer<typeof storyChoiceSave>
export type StoryAddition=Omit<Extract<StoryChoiceSave,{add:unknown}>,'branch'>
/** What the player can say of each kind of entry, what is asked for most first. */
export const storyFields={item:['holder','owner','location','condition','quantity','category','rarity'],person:['location','condition','role','party role','rank','level'],
  quest:['state','objective','progress','reward'],pair:['bond']} as const satisfies Record<StoryListView['entries'][number]['kind'],readonly string[]>
/** Reads summarized messages that have no facts yet; `requests` is the most that the owner agreed to on screen. */
export const memoryFactSearch=z.strictObject({branch:id,requests:z.number().int().positive().max(100_000)})
export type MemoryFactSearch={state:'idle'|'reading'|'failed'
  /** It stopped because the model only reasoned and wrote nothing. */
  onlyReasoned?:true
  /** Whether the connected AI can do it now. */
  available:boolean
  /** Messages still without facts, and the most requests that takes. */
  messages:number;requests:number}
export type AutomaticMemoryReceipt={configuration:SessionVersion}
export type AutomaticMemoryStatus={
  /** Null until the owner answers the offer. */
  enabled:boolean|null
  /** Whether the connected AI can write summaries now. */
  available:boolean
  state:'idle'|'writing'|'failed'
  /** It failed because the model only reasoned and wrote nothing. */
  onlyReasoned?:true
  /** Messages the summaries stand for. */
  covered:number
  /** The context limit of the connection has no room for the last two turns beside the instructions, only `room` tokens of messages. */
  tight?:{contextLimit:number;room:number}
  /** The context is filling up: what turning memory on would summarize now. */
  offer:{messages:number;requests:number}|null
}
/** A null message is the opening greeting. */
export const messageTranslation=z.strictObject({branch:id,message:id.nullable(),language:locale})
/** One text for each part of `translatableParts`, or a single one for all of them. */
export type MessageTranslation={texts:string[]}
/** Between two characters and this many in one chat. */
export const groupLimit=16
const replyOrder=z.enum(['list','natural','asked'])
export type ReplyOrder=z.infer<typeof replyOrder>
/** `talk`: how often the character joins in without being called. Without it, it stays as it is. */
const groupMember=z.strictObject({revision:z.uuid(),muted:z.literal(true).optional(),talk:z.int().min(0).max(100).optional()})
/** The whole list in reply order. A single character turns the group back into a normal chat. */
export const groupSave=z.strictObject({session:id,expectedConfiguration:id,members:z.array(groupMember).min(1).max(groupLimit),
  /** Who replies. Without it, as before; a new group starts with who fits. */
  order:replyOrder.optional()})
export const playGroup=z.strictObject({key:id,characters:z.array(z.uuid()).min(2).max(groupLimit),
  /** Who greets. Without it, only the first character. */
  greetings:z.enum(['first','all']).optional()})
export type GroupMemberView={character:string;revision:string;name:string;avatar:string|null;talk:number;muted?:true}
/** `waiting`: revisions still to answer the last message, in order. `talker`: who goes on when they talk among themselves. */
export type GroupView={members:GroupMemberView[];order:ReplyOrder;waiting:string[];talker?:string}
export type AuthorNoteReceipt={configuration:SessionVersion;note:AuthorNote|null}
export type ManualMemorySave=z.infer<typeof manualMemorySave>
export type ManualMemoryProvenance={revision:string;anchor:string;
  reason:'included'|'empty'|'disabled'|'anchor-excluded'|'tracker-repair'}
export type ManualMemoryView={text:string;enabled:boolean;revision:string;anchor:string;anchorExcluded:boolean;replacementExcluded:boolean}
export type ManualMemoryReceipt={configuration:SessionVersion;memory:ManualMemoryView}
export type CampaignCard=z.infer<typeof campaignSave> & {id:string;archived:boolean;recent:number;sessionCount:number}
export type SessionVersion={
  preset?:import('./engine.ts').EngineBinding|null;
  id:string;number:number;created:number;characterRevision:string|null;personaRevision:string|null;personaMode:'legacy'|'pinned'|'none';explicitNoPersona?:true
  /** Character revisions of a group chat, in reply order. */
  group?:string[]
  opening:'original'|'empty'|'first'|'alternate'
}
export type SessionCard={
  id:string;campaign:string;title:string;provider:string|null;lastOpened:number
  configuration:SessionVersion;configurations:SessionVersion[]
  branches:{id:string;name:string}[]
}
export type Chronicles={
  campaigns:CampaignCard[];sessions:SessionCard[]
  characters:{id:string;name:string;archived:boolean;revisions:{id:string;number:number;name:string;firstMessage:string;alternateGreetings:string[]}[]}[]
  personas:{id:string;name:string;label?:string;archived:boolean;revisions:{id:string;number:number;name:string}[]}[]
}
export type SessionSummary={
  id:string;campaign:string;campaignTitle:string;archived:boolean;provider:string|null
  configuration:SessionVersion;generationConfiguration?:SessionVersion
  openingText:string|null;openingSpeaker?:{name:string;avatar:string|null}
}


export const cardTarget=z.enum(['native','v2-json','v2-png','v3-json','v3-png'])
export const cardTicket=z.strictObject({ticket:z.uuid()})
export const confirmCardImport=z.discriminatedUnion('mode',[
  z.strictObject({ticket:z.uuid(),mode:z.literal('new'),lorebook:z.literal(true).optional()}),
  z.strictObject({ticket:z.uuid(),mode:z.literal('revision'),id:z.uuid(),expectedRevision:z.uuid(),lorebook:z.literal(true).optional()})
])
export const reviewCardExport=z.strictObject({id:z.uuid(),revision:z.uuid(),target:cardTarget})
export type CardTarget=z.infer<typeof cardTarget>
export type CardImportPreview={
  ticket:string;format:'native'|'v2'|'v3';container:'json'|'png';name:string;description:string
  greetings:number;loreEntries:number;tags:string[];image:boolean;warnings:string[]
  duplicates:{id:string;revision:string;name:string;archived:boolean;match:'same-file'|'name'}[]
  // Embedded book that can be created (or reused by identical payload) and pinned on confirmation.
  lorebook?:{dialect:'card-v2'|'card-v3';entries:number;diagnostics:{path:string;reason:string}[];existing:string|null;runtime?:{eligible:number;disabled:number;blocked:number}|null}
}
export type CardExportPreview={ticket:string;filename:string;character:string;warnings:string[]}


export * from './engine.ts'

export * from './writing.ts'
const grammarOperation=z.literal('writing-grammar')
export const grammarInput=z.strictObject({
  operation:grammarOperation,profileId:z.uuid(),billing:z.enum(['free','paid']),
  guard,session:id,configuration:id,text:z.string().min(1).max(8000).regex(/^[^\uD800-\uDFFF]+$/u),
  locale:z.enum(['pt-BR','en-US','en-GB']),dictionary:z.array(z.string().min(1).max(48)).max(100)
})
const aiLanguage=z.enum(['pt-BR','en'])
export const writingInput=z.discriminatedUnion('operation',[
  grammarInput,
  grammarInput.extend({operation:z.literal('writing-context-grammar')}),
  grammarInput.extend({operation:z.literal('writing-learning'),explanationLanguage:aiLanguage}),
  grammarInput.extend({operation:z.literal('writing-natural')}),
  grammarInput.extend({operation:z.literal('writing-translation'),sourceLanguage:aiLanguage,targetLanguage:aiLanguage})
]).refine(input=>input.operation!=='writing-translation'||input.sourceLanguage!==input.targetLanguage)
export type WritingInput=z.infer<typeof writingInput>
const writingOperation=z.enum(['writing-grammar','writing-context-grammar','writing-learning','writing-natural','writing-translation'])
export const grammarConfirm=z.strictObject({
  input:writingInput,key:z.uuid(),consent:billingConsent
})
export const grammarCancel=z.strictObject({operation:writingOperation,key:z.uuid()})
export const grammarResponse=z.strictObject({corrections:z.array(z.strictObject({
  original:z.string().min(1).max(120),replacement:z.string().min(1).max(120)
})).max(16)})
const anchoredCorrection=z.strictObject({
  block:z.int().positive(),original:z.string().min(1).max(120),replacement:z.string().min(1).max(120)
})
export const contextualResponse=z.strictObject({corrections:z.array(anchoredCorrection).max(16)})
export const learningResponse=z.strictObject({corrections:z.array(anchoredCorrection.extend({
  explanation:z.string().min(1).max(240).refine(text=>text===text.trim()&&
    /^[\p{Script=Latin}\p{M}0-9 .,!?;:…“”‘’'"—–()-]+$/u.test(text)&&/\p{Script=Latin}/u.test(text))
})).max(16)})
export const blockResponse=z.strictObject({proposals:z.array(z.strictObject({
  block:z.int().positive(),original:z.string().min(1).max(600),replacement:z.string().min(1).max(600)
})).max(16)})
export * from './lorebooks.ts'
