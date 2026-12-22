import type {Message} from './index.ts'
import type {JsonRecord} from './presets.ts'

export const loreBudgetLimit=65_536 // user-entered fixed budget or optional percentage cap
export const modelContextLimit=2_000_000

export type WireRole=Message['role']|'developer'
export type ModelRef={id:string;revision:string}
export type BudgetCategory='history'|'lorebook'|'examples'|'optional-modules'
export type BudgetPolicy={kind:'strict'|'history-priority'|'adaptive';protect:number;priorities:BudgetCategory[]}
export type SessionModel={profile?:ModelRef|undefined;output?:number|undefined;budget?:BudgetPolicy|undefined;
  usePreset?:boolean|undefined;temperature?:number|undefined;longCampaign?:{protect:number;
  /** Set by the app, not the owner: a model profile with a budget policy of its own comes first. */
  auto?:true|undefined}|undefined}
export type ProjectionPolicy={
  roles:WireRole[];system:'allow'|'leading-only';consecutive:'allow'|'block'|'merge';
  normalization:'exact'|'system-as-developer';continuation:'allow'|'block'
}
export type BudgetConfig={
  policy:BudgetPolicy;projection:ProjectionPolicy;reasoning:number;uncertainty:string;longCampaign?:true
}
export type BudgetCost='protocol'|'modules'|'character'|'persona'|'lorebook'|'state'|'history'|'overhead'
export type BudgetBlocker='context-overflow'|'input-ceiling-overflow'|'output-reservation-overflow'
export type BudgetAssessment={
  blocker:BudgetBlocker|null;contextInputLimit:number;configuredInputCeiling?:number;maximumOutput?:number;
  requiredContentTokens:number;requiredInput?:number;retainedBlocks:number;prunedBlocks:number;
  manualMemoryTokens:number;withoutManualMemory?:{input:number;fits:boolean;retainedBlocks?:number;prunedBlocks?:number}
}
export type BudgetLedger={
  policy:BudgetPolicy['kind'];contextLimit:number;output:number;margin:number;reasoning:number;
  input:number;remaining:number;inputLimit:number;compiled:number;projected:number;
  counter:string;uncertainty:string;costs:Record<BudgetCost,number>;
  removed:{id:string;reason:string;cost:number;policy:BudgetPolicy['kind'];category?:BudgetCategory;group?:string}[];
  excluded:{id:string;reason:string;cost:number}[];
  transformations:{kind:string;positions:number[]}[];
  overflow:boolean;outputReserved:boolean;assessment?:BudgetAssessment
  historyTurns?:{total:number;included:number;removed:number;minimumRecent:number}
}
export type EffectiveModel={
  profile:ModelRef;label:string;evidence:'configured'|'verified-local';evidenceNote:string;settings:JsonRecord;
  sources:Record<string,string>;warnings:string[];projection:ProjectionPolicy;budget:BudgetPolicy;
}
export type ModelPlanProvenance={
  profile:ModelRef;configuration:string;digest:string;effective:EffectiveModel;budget:BudgetLedger
}

export const projectRoles=(messages:readonly Message[],normalization?:ProjectionPolicy['normalization'])=>
  messages.map(({role,content})=>({role:normalization==='system-as-developer'&&role==='system'?'developer' as const:role,content}))

/**
 * A model id as providers publish it. It only travels inside the JSON request body (native protocols that put
 * it in a URL check it again), so any printable ASCII is accepted, including spaces, colons and backslashes:
 * community networks such as BeaverAI publish ids like "Meus Artis/Gemma 4 31B GemClone". No control
 * characters, no space at either end, at most 128 characters. A leading "~" marks OpenRouter's
 * floating "~vendor/name-latest" aliases, which stay out of model settings.
 */
export const modelIdPattern=/^[!-}](?:[ -~]{0,126}[!-~])?$/
/** True for ids that look like an API key or token, which are never kept as a model setting. */
export const keyShapedModelId=(id:string)=>/(?:^|[/.: \\])(?:bn-|sk-|nvapi-|hf_|gh[pousr]_)/i.test(id)

/** A model the provider lists. Prices are US$ per million tokens, only when the provider publishes a fixed one. */
export type ModelOffer={id:string;input?:number;output?:number}
