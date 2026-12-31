import {bindingMatches,type Attempt,type OmpContract,type PresetRevision,type PresetState,type Revision,type SessionConfiguration,type State} from '@tavern/core'
import {ompContract,resolvePresetPlan} from '@tavern/prompt-engine'
import {importedReply} from './local-display.ts'

export function ompSource(state:State,revision:Revision|undefined):Attempt|undefined {
  const origin=revision?.kind==='repair-nexus'&&revision.derived?state.revisions[revision.derived]:revision
  return origin?.attempt?state.attempts[origin.attempt]:undefined
}

export function historicalOmp(attempt:Attempt|undefined,presets:PresetState|undefined):OmpContract|undefined {
  const plan=attempt?.compilation
  if(!plan||attempt?.mode==='impersonate')return
  if(plan.omp)return plan.omp.version===1&&plan.omp.revision===plan.binding.revision?plan.omp:undefined
  // Older fresh responses can be interpreted from the exact immutable revision.
  // Phase 3.4 did not preserve enough evidence to reconstruct every resumed boundary.
  if(plan.policy!=='preset-3.4'||attempt?.mode==='continue'||attempt?.resumedFrom)return
  const revision=presets?.presetRevisions[plan.binding.revision]
  if(!revision||!bindingMatches(plan.binding,revision))return
  const mode=attempt!.mode
  return ompContract(revision,resolvePresetPlan(revision,plan.binding,mode,plan.trigger==='group_chat'),mode)
}

/** The message an edited one came from, before every edit. */
export function unedited(state:State,revision:Revision|undefined):Revision|undefined {
  while(revision?.kind==='edit'&&revision.derived)revision=state.revisions[revision.derived]
  return revision
}

/**
 * How to read the trackers of each message of a chat. Text the owner edited or imported has no generation of its own:
 * an edit is read like the reply it came from and an import like a new reply of the chat's preset, both as `adopted`.
 */
export function contractReader(state:State,{configuration,preset}:{configuration:SessionConfiguration|undefined;preset:PresetRevision|undefined},presets:PresetState|undefined){
  const binding=configuration?.preset
  let chat:OmpContract|undefined|null=null
  const adoptedOmp=(revision:Revision)=>{
    if(!/<obs_/i.test(revision.text))return
    const own=historicalOmp(ompSource(state,unedited(state,revision)),presets)
    if(own)return own
    if(chat===null)chat=binding?.strategy==='native'&&preset?
      ompContract(preset,resolvePresetPlan(preset,binding,'normal'),'normal'):undefined
    return chat
  }
  return (revision:Revision):{omp?:OmpContract|undefined;adopted?:true|undefined}=>revision.role==='assistant'&&(revision.kind==='edit'||importedReply(revision))?
    {omp:adoptedOmp(revision),adopted:true}:{omp:historicalOmp(ompSource(state,revision),presets)}
}
