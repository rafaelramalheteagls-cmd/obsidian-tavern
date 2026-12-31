import {z} from 'zod'

const key=z.string().regex(/^[A-Za-z0-9_.-]{1,100}$/)
const ref=z.strictObject({id:key,tag:z.string().regex(/^[a-z][a-z0-9_]{0,79}$/),version:z.literal(1)})
export const engineCategories=['context','foundation','style','length','character','world','genre','mature','gameplay',
  'special-mode','protocol','reasoning','compatibility','creativity','tracker','diegetic','generation-mode','uncategorized'] as const
export const engineTriggers=['normal','continue','swipe','regenerate','group_chat','impersonate'] as const
export const engineModes=['normal','continue','regenerate','alternative','impersonate'] as const
export const engineStrategies=['native','compatibility'] as const
const strategy=z.enum(engineStrategies)
export const engineModule=z.strictObject({
  id:key,name:z.string().trim().min(1).max(150),category:z.enum(engineCategories),kind:z.enum(['separator','marker','template']),
  marker:z.strictObject({slot:key}).optional(),role:z.enum(['system','user','assistant']).optional(),template:z.string().max(32768).optional(),
  triggers:z.array(z.enum(engineTriggers)).max(6).optional(),
  placement:z.strictObject({position:z.enum(['relative','depth']),depth:z.int().min(0).max(8192),order:z.int().min(0).max(65535)}).optional(),
  forbidOverrides:z.boolean().optional(),dependencies:z.array(z.strictObject({module:key,kind:z.enum(['requires','after'])})).max(64),
  tracker:ref.optional(),diegetic:ref.optional(),budgetOptional:z.boolean().optional()
})
export const engineConflicts=z.array(z.discriminatedUnion('kind',[
  z.strictObject({id:key,kind:z.literal('prefer'),winner:key,suppress:z.array(key).min(1).max(64)}),
  z.strictObject({id:key,kind:z.literal('rank'),shortestFirst:z.array(key).min(2).max(64)}),
  z.strictObject({id:key,kind:z.literal('requires-active'),required:key,suppress:z.array(key).min(1).max(64)})
])).max(128)
const order=z.strictObject({id:key,entries:z.array(z.strictObject({module:key,enabled:z.boolean()})).max(512)})
const name=z.string().trim().min(1).max(120)
export const engineDraft=z.strictObject({name,modules:z.array(engineModule).min(1).max(512),
  orders:z.array(order).min(1).max(32),conflicts:engineConflicts})
export const engineRevision=z.strictObject({preset:key,revision:key})
export const engineSave=z.strictObject({base:engineRevision,draft:engineDraft})

const regexId=z.string().min(1).max(256)
export const regexSimulation=z.strictObject({
  base:engineRevision,consent:z.literal(true),input:z.string().min(1).max(16384),
  selection:z.union([z.strictObject({id:regexId}),z.literal('all')]),
  placement:z.union([z.literal(1),z.literal(2)]),depth:z.int().min(0),operation:z.enum(['display','edit'])
})
type RegexSimulationFailure='budget-exceeded'|'cancelled'|'timeout'|'internal-failure'|'queue-full'|'invalid-request'
export type RegexSimulationResult={
  status:'ok'|RegexSimulationFailure;text:string
  trace:{index:number;matches:number;reason:RegexSimulationFailure|'applied'|'no-match'|'disabled'|'unknown-intent'|
    'unsupported-scope'|'prompt-only'|'dual-scope'|'unsupported-placement'|'other-placement'|'unsupported-flags'|
    'unsupported-syntax'|'unsupported-substitution'|'unsupported-trim'|'unsupported-replacement'|'depth'|'edit'}[]
}

// A distinct patch path prevents module drafts from replacing source metadata.
const regexFields=z.strictObject({
  name:z.string().max(256),pattern:z.string().min(1).max(4608),flags:z.string().max(5).nullable(),
  replacement:z.string().max(11264),enabled:z.boolean().nullable(),edit:z.boolean().nullable(),
  placement:z.array(z.union([z.literal(1),z.literal(2)])).min(1).max(2),
  min:z.int().min(-1).nullable(),max:z.int().min(0).nullable()
})
export const regexSave=z.strictObject({
  base:engineRevision,remove:z.array(regexId).max(1024),
  rows:z.array(z.union([
    z.strictObject({id:regexId,changes:regexFields.partial().optional()}),
    z.strictObject({copy:regexId,changes:regexFields.partial()}),
    z.strictObject({create:regexFields})
  ])).max(1024)
})
export type RegexInspection={
  rules:{
    id:string;authored:boolean;protected:boolean
    /** A protected rule can still be turned on or off. */
    switchable:boolean;scope:'display'|'prompt'|'both'|'message'
    index:number;name:string;pattern:string;flags:string|null;replacement:string
    enabled:boolean|null;placement:number[];min:number|null;max:number|null;edit:boolean|null
    literal:boolean;trims:number
  }[]
  diagnostics:{index:number|null;code:string}[]
}
export const engineCreate=z.strictObject({name})
export const engineConfirm=z.strictObject({name,ticket:z.uuid()})
export const engineArchive=z.strictObject({base:engineRevision,archived:z.boolean()})
export const engineRestore=z.strictObject({base:engineRevision,source:key})
export const engineBinding=engineRevision.extend({order:key,strategy})
export const engineBind=z.strictObject({kind:z.enum(['campaign','session']),target:key,expected:key,binding:engineBinding.nullable()})
/** Switches and texts changed from the chat. They are kept in that chat alone, in one step. */
export const engineAdjust=z.strictObject({session:key,expected:key,
  switches:z.array(z.strictObject({module:key,enabled:z.boolean()})).max(512),
  texts:z.array(z.strictObject({module:key,template:z.string().max(32768)})).max(32)})
/** Writes the changes of a chat into its preset. `replace` accepts that the preset has newer texts than the chat. */
export const engineKeep=z.strictObject({session:key,expected:key,replace:z.literal(true).optional()})
export const enginePlan=z.strictObject({base:engineRevision,draft:engineDraft.optional(),order:key,strategy,mode:z.enum(engineModes),group:z.boolean()})

export type EngineModule=z.infer<typeof engineModule>
export type EngineDraft=z.infer<typeof engineDraft>
export type EngineRevision=z.infer<typeof engineRevision>
export type EngineBinding=z.infer<typeof engineBinding>&{changes?:{switches?:Record<string,boolean>;texts?:Record<string,string>}}
export type EngineLibraryItem={id:string;name:string;revision:string;number:number;archived:boolean;format?:string}
export type EngineEditor={base:EngineRevision;draft:EngineDraft;number:number;head:string;archived:boolean;source?:string;
  verified:Record<string,EngineModule['category']>;history:{id:string;number:number;name:string}[]
  /** Modules with macros the app cannot fill in. Turned on, they would block every reply. */
  unsupported?:Record<string,string[]>}
export type EngineTarget={id:string;name:string;expected:string;campaign?:string;archived:boolean;binding:EngineBinding|null;presetName?:string;revisionNumber?:number}
export type EngineBindings={campaigns:EngineTarget[];sessions:EngineTarget[]}
export type EngineImport={ticket:string;format:string;hash:string;modules:number;separators:number;categories:{name:string;count:number}[];
  orders:{id:string;enabled:number;total:number}[];settings:Record<string,string|number|boolean>;macros:string[];
  trackers:{id:string;name:string;tag:string}[];diegetic:{id:string;name:string;tag:string}[];scripts:number;warnings:readonly string[];
  off:import('./migration.ts').SillyTavernPresetReceipt['off']}
export type EnginePreview={status:'activation-only';dispatchEligible:false;trigger:string;ordered:string[];trace:{module:string;index:number;reason:string;rule?:string}[];review:readonly string[]}
