import {randomUUID} from './web.ts'
import {decodeObsidianPreset,decodeSillyTavernPreset,inactiveImport,withGlobalRules,withInactive} from '@tavern/compatibility'
import {unsupportedTemplates} from '@tavern/prompt-engine'
import {sha256Hex,bindingMatches,ensure,type Json,nextConfiguration,selectPresetBinding,type PresetBinding,type PresetRevision,type Repository,type State,withHistoryTrim} from '@tavern/core'

/** The global rules are part of what was imported, so changing them makes a different import. */
export function importDigest(bytes:Uint8Array,rules:readonly Json[]){
  return sha256Hex(rules.length?new TextEncoder().encode(sha256Hex(bytes)+JSON.stringify(rules)):bytes)
}
/** One prompt with an unsupported macro would block every reply, so it is stored switched off and reported. */
function switchOff(revision:PresetRevision):PresetRevision{
  const found=unsupportedTemplates(revision),inactive=inactiveImport(revision)
  if(!found.modules.length&&!found.controls.length)return revision
  const off=new Set(found.modules.map(item=>item.module.id))
  const source={...revision.source},controls={...inactive.controls}
  for(const key of found.controls){controls[key]=source[key]!;delete source[key]}
  return withInactive({...revision,source,orders:revision.orders.map(order=>({...order,
    entries:order.entries.map(entry=>off.has(entry.module)?{...entry,enabled:false}:entry)}))},
  {...inactive,controls,modules:[...inactive.modules,...found.modules.map(({module,macros})=>({id:module.id,name:module.name,macros}))]})
}

/** Host-only persistence. Import never changes any session or provider settings. */
export class PresetLibrary {
  constructor(private repository:Repository,private nextId:()=>string=randomUUID,private now=Date.now){}
  stage(bytes:Uint8Array,rules:readonly Json[]=[]){
    const binding={preset:this.nextId(),revision:this.nextId(),sha256:importDigest(bytes,rules)}
    // Only the Obsidian preset has the modules its own rules name. Any other file is a common SillyTavern preset.
    let revision:PresetRevision|undefined
    try{revision=decodeObsidianPreset(bytes,binding)}catch{/* Not that preset. */}
    return withGlobalRules(revision??switchOff(decodeSillyTavernPreset(bytes,binding)),rules)
  }
  save(name:string,revision:PresetRevision,archived?:boolean){
    ensure(this.repository.writePresets,'preset-storage-unavailable')
    name=name.trim()
    ensure(name.length>0&&name.length<=120,'invalid-preset-name')
    return this.repository.writePresets(state=>{
      const existing=Object.hasOwn(state.presets,revision.preset)?state.presets[revision.preset]:undefined
      ensure((existing?.revision??null)===revision.prior&&!Object.hasOwn(state.presetRevisions,revision.id),'stale')
      const status=archived??existing?.archived
      const preset={id:revision.preset,name,revision:revision.id,...(status!==undefined?{archived:status}:{})}
      state.presets[revision.preset]=preset
      state.presetRevisions[revision.id]={...revision,name}
      return preset
    })
  }
  /** A chat takes another preset only while it can still be written to and no reply is on its way. */
  changeable(state:State,session:State['sessions'][string]){
    ensure(!state.campaigns[session.campaign]!.archived,'campaign-archived')
    ensure(!Object.values(state.attempts).some(attempt=>attempt.status==='running'&&
      state.branches[attempt.branch]?.story===session.id),'session-busy')
  }
  bindSession(sessionId:string,expectedConfiguration:string,selection:PresetBinding|null|undefined,global:PresetBinding|null=null){
    return this.repository.write(state=>{
      const session=state.sessions[sessionId]
      ensure(session&&session.configuration===expectedConfiguration,'stale')
      this.changeable(state,session)
      const campaign=state.campaigns[session.campaign]!
      const current=state.sessionConfigurations[session.configuration]!
      const preset=selectPresetBinding(selection,campaign.defaultPreset??null,global)
      if(preset)ensure(bindingMatches(preset,this.repository.readPresets?.().presetRevisions[preset.revision]),'invalid-preset-binding')
      if(JSON.stringify(current.preset)===JSON.stringify(preset))return current.id
      const id=this.nextId()
      // A chat without a preset already trims; getting its first preset must not start blocking replies.
      const first=preset&&!current.preset&&current.model===undefined
      state.sessionConfigurations[id]={...nextConfiguration(current,id,this.now()),preset,...(first?{model:withHistoryTrim(undefined)}:{})}
      session.configuration=id
      return id
    })
  }
}
