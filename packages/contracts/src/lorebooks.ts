import {z} from 'zod'
import {loreBudgetLimit} from '@tavern/core/models'
export {loreBudgetLimit}

const key=z.uuid()
const targetKey=z.string().regex(/^[a-zA-Z0-9-]{1,80}$/)
export const studioDialects=['sillytavern-1.19.1','card-v2','card-v3'] as const
export const studioPositions=['before-character','after-character','authors-note-start','authors-note-end','at-depth','examples-start','examples-end'] as const
export const studioRoles=['system','user','assistant'] as const
export const studioDialect=z.enum(studioDialects)
export const studioTriggers=['normal','continue','impersonate','swipe','regenerate','quiet'] as const
// Generation types that run runtime lore today. Impersonate and quiet are kept on import and export, but Tavern
// does not plan runtime lore for impersonation and has no quiet generations.
export const studioRuntimeTriggers:readonly (typeof studioTriggers)[number][]=['normal','continue','swipe','regenerate']
/** True when an entry restricts itself to generation types that never run runtime lore. */
export const unavailableTriggers=(triggers:readonly string[]|undefined)=>
  !!triggers?.length&&triggers.every(item=>!(studioRuntimeTriggers as readonly string[]).includes(item))
export const studioSources=['matchPersonaDescription','matchCharacterDescription','matchCharacterPersonality',
  'matchCharacterDepthPrompt','matchScenario','matchCreatorNotes'] as const
const timed=z.int().min(0).max(100000).nullable()
// Advanced activation rules, named as in SillyTavern 1.19.1 world files. Omitted keys stay as imported.
export const studioRules=z.strictObject({
  caseSensitive:z.boolean().nullable(),matchWholeWords:z.boolean().nullable(),selectiveLogic:z.int().min(0).max(3),
  scanDepth:z.int().min(0).max(128).nullable(),useProbability:z.boolean(),probability:z.number().min(0).max(100),
  group:z.string().max(1024),groupOverride:z.boolean(),groupWeight:z.number().min(0).max(1000000),useGroupScoring:z.boolean().nullable(),
  sticky:timed,cooldown:timed,delay:timed,excludeRecursion:z.boolean(),preventRecursion:z.boolean(),
  delayUntilRecursion:z.union([z.boolean(),z.int().min(0).max(100000)]),ignoreBudget:z.boolean(),
  triggers:z.array(z.enum(studioTriggers)).max(6),
  matchPersonaDescription:z.boolean(),matchCharacterDescription:z.boolean(),matchCharacterPersonality:z.boolean(),
  matchCharacterDepthPrompt:z.boolean(),matchScenario:z.boolean(),matchCreatorNotes:z.boolean()
}).partial()
export const studioFilterKinds=['character','tag','persona'] as const
export const studioFilterStates=['oneOf','required','excluded'] as const
/** Limits an entry to some characters, tags or personas, as in SillyTavern 1.20. */
export const studioFilter=z.array(z.strictObject({type:z.enum(studioFilterKinds),name:z.string().min(1).max(512),
  state:z.enum(studioFilterStates)})).max(256)
export type StudioFilterItem=z.infer<typeof studioFilter>[number]
export const studioRuleNames=Object.keys(studioRules.shape) as (keyof StudioRules)[]
export type StudioRules=z.infer<typeof studioRules>
const settingsBudget=z.int().min(0).max(loreBudgetLimit)
export const loreSettings=z.strictObject({
  budget:z.discriminatedUnion('kind',[z.strictObject({kind:z.literal('tokens'),tokens:settingsBudget}),
    z.strictObject({kind:z.literal('percent'),percent:z.int().min(0).max(100),cap:settingsBudget})]),
  scanDepth:z.int().min(0).max(128).nullable(),
  recursion:z.strictObject({enabled:z.boolean(),maxSteps:z.int().min(0).max(10)})
}).refine(value=>!value.recursion.enabled||value.recursion.maxSteps>0)
export type StudioLoreSettings=z.infer<typeof loreSettings>
export const defaultStudioLoreSettings:StudioLoreSettings={budget:{kind:'percent',percent:10,cap:4096},scanDepth:null,recursion:{enabled:false,maxSteps:3}}
const entry=z.strictObject({
  id:key.optional(),keys:z.array(z.string()).max(1024),secondaryKeys:z.array(z.string()).max(1024).optional(),
  content:z.string(),comment:z.string().optional(),enabled:z.boolean().optional(),constant:z.boolean().optional(),
  selective:z.boolean().optional(),order:z.number().optional(),position:z.enum(studioPositions).optional(),
  role:z.enum(studioRoles).optional(),depth:z.int().nonnegative().optional(),
  rules:studioRules.optional(),filter:studioFilter.optional(),useRegex:z.boolean().optional()
})
export const lorebookHead=z.strictObject({book:key,expectedRevision:key,epoch:z.int().nonnegative()})
export const lorebookRead=z.strictObject({book:key,revision:key.optional()})
export const lorebookSave=z.strictObject({
  target:lorebookHead.optional(),name:z.string().optional(),description:z.string().optional(),entries:z.array(entry).max(1024)
})
export const lorebookRevert=lorebookHead.extend({revision:key})
export const lorebookArchive=lorebookHead.extend({archived:z.boolean()})
// `name` names a file whose JSON has none, as SillyTavern's worlds/*.json do (the file name is the book name).
export const lorebookImport=z.strictObject({dialect:studioDialect,text:z.string().max(1024*1024),name:z.string().trim().min(1).max(120).optional()})
export const lorebookExtract=z.strictObject({character:targetKey,revision:targetKey,dialect:studioDialect})
export const lorebookConfirm=z.strictObject({ticket:key,accept:z.literal(true),target:lorebookHead.optional(),attach:z.literal(true).optional()})
export const lorebookExport=z.strictObject({book:key,revision:key,dialect:studioDialect,accept:z.boolean().optional()})
export const lorebookTarget=z.strictObject({kind:z.enum(['character','session']),id:targetKey})
const pin=z.strictObject({book:key,revision:key})
export const lorebookBind=lorebookTarget.extend({expectedRevision:targetKey,pins:z.array(pin).max(32),runtime:z.boolean().optional(),
  settings:loreSettings.optional()})
export const lorebookUse=lorebookTarget.extend({expectedRevision:targetKey,book:key,on:z.boolean()})
export const simulationBudgetLimit=65536
const budget=z.int().min(0).max(simulationBudgetLimit)
export const loreSimulation=z.discriminatedUnion('mode',[
  z.strictObject({mode:z.literal('synthetic'),budget,pins:z.array(pin).min(1).max(32),text:z.string().max(8192),recursion:z.boolean().optional()}),
  z.strictObject({mode:z.literal('branch'),budget,session:targetKey,expectedConfiguration:targetKey,
    guard:z.strictObject({branch:targetKey,head:targetKey,epoch:z.int().nonnegative()})})
])
export type SimulationInput=z.infer<typeof loreSimulation>
export type SimulationResult={
  budget:number;used:number;included:number;excluded:number
  trace:(StudioPin & {entry:string;number:number;order:number;cost:number|null
    placement:{position:StudioRuntimePosition;role:'system'|'assistant'|'user';depth:number|null}|null
    reason:StudioLoreReason
    match:'constant'|'keyword'|'sticky'|'recursion'|null
    step:number|null
    unsupported:'placement'|'regex'|'metadata'|'rule'|null
    blocking:readonly string[]
    evidence:{constant:boolean;selective:boolean;logic:number;caseSensitive:boolean;whole:boolean;scanDepth:number
      primaryMatched:boolean|null;secondaryMatches:number|null;secondaryCount:number}
  })[]
}

export type StudioRuntimePosition=(typeof studioPositions)[number]
export type StudioLoreReason='disabled'|'unsupported'|'trigger-mismatch'|'filtered'|'delayed'|'cooldown'|'recursion-delayed'|'no-match'|
  'selective-mismatch'|'probability'|'group-lost'|'included'|'budget-excluded'
export type StudioDialect=z.infer<typeof studioDialect>
export type StudioEntry=z.infer<typeof entry>
export type StudioPin=z.infer<typeof pin>
export type StudioTarget=z.infer<typeof lorebookTarget>
export type StudioHead=z.infer<typeof lorebookHead>
export type StudioNotice={path:string;reason:string}
export type StudioSummary={
  id:string;revision:string;epoch:number;archived:boolean;number:number;name:string;description:string;
  count:number;dialect:StudioDialect
}
export type StudioEditor={
  summary:StudioSummary
  revision:string
  name?:string
  description?:string
  dialect:StudioDialect
  entries:(StudioEntry & {id:string;advanced:Record<string,unknown>})[]
  // Per entry id: whether the saved entry can activate at runtime, and the exact fields that keep it inactive.
  runtime:Record<string,{unsupported:'placement'|'regex'|'metadata'|'rule'|null;blocking:readonly string[]}>
  advanced:Record<string,unknown>
  diagnostics:StudioNotice[]
  history:{id:string;number:number}[]
  /** After an edit: how many chats now use it, and how many keep the previous revision because a reply is not finished. */
  chats?:{updated:number;waiting:number}
}
export type StudioCatalog={
  // Names an entry's filter can use. `value` is what is saved: the avatar file for a persona that came from SillyTavern.
  filters:Record<StudioFilterItem['type'],{value:string;label:string}[]>
  revisionBooks:Record<string,string>
  branches:{session:string;name:string;guard:Extract<SimulationInput,{mode:'branch'}>['guard']}[]
  books:StudioSummary[]
  revisions:Record<string,number>
  characters:{id:string;name:string;revision:string;dialect:StudioDialect|null;embedded:boolean}[]
  sessions:{id:string;name:string;revision:string;pins:StudioPin[]}[]
}
export type StudioReview={
  ticket:string;name:string;description:string;count:number;dialect:StudioDialect;diagnostics:StudioNotice[]
  targetCandidates:StudioSummary[]
  existing?:string // book already holding this exact payload
  attachable?:boolean // character extraction: may pin the book to that character revision in the same commit
}
export type StudioExport={diagnostics:StudioNotice[];text?:string}
/** The lorebooks a chat, or the new chats of a character, can use. `older` means a chat keeps a revision from before the latest edit. */
export type LorebookChoices={revision:string;books:{id:string;name:string;count:number;on:boolean;older?:true;archived?:true}[]}
export type StudioBinding={runtime?:true;revision:string;pins:StudioPin[];settings?:StudioLoreSettings}
