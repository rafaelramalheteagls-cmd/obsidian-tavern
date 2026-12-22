import {ensure,presetTriggers,validatePreset,type ImportProvenance,type Json,type ModuleRevision,type PresetRevision} from '@tavern/core'
import {isObject,object,readJson,safeTree,type JsonObject} from './json.ts'

// SillyTavern 1.19.1 resolves every Chat Completion preset through one global order.
const activeOrder='100001'
const contextMarkers=['worldInfoBefore','personaDescription','charDescription','charPersonality','scenario','worldInfoAfter',
  'dialogueExamples','chatHistory']
const defaultOrder=['main','worldInfoBefore','personaDescription','charDescription','charPersonality','scenario',
  'enhanceDefinitions','nsfw','worldInfoAfter','dialogueExamples','chatHistory','jailbreak']
// Presets older than the prompt manager kept their three texts at the root.
const legacyTexts={main:'main_prompt',nsfw:'nsfw_prompt',jailbreak:'jailbreak_prompt'} as const
// Connection data. Never imported: a preset is not a provider profile.
const connectionKeys=new Set(['reverse_proxy','proxy_password','custom_url','custom_include_body','custom_exclude_body',
  'custom_include_headers','azure_base_url','azure_deployment_name','azure_api_version','vertexai_auth_mode','vertexai_region',
  'vertexai_express_project_id','workers_ai_account_id'])
const moduleId=/^[A-Za-z0-9_.-]{1,100}$/

/** Parts of an imported preset that would block or change generation. They stay stored and switched off. */
export type InactiveImport={
  modules:{id:string;name:string;macros:string[]}[]
  rules:{id:string;name:string;reason:'prompt'|'both'}[]
  controls:Record<string,Json>
}
export function inactiveImport(revision:PresetRevision):InactiveImport{
  const saved=revision.source.imported_inactive
  const empty:InactiveImport={modules:[],rules:[],controls:{}}
  return isObject(saved)?{...empty,...saved as unknown as InactiveImport}:empty
}
export function withInactive(revision:PresetRevision,inactive:InactiveImport):PresetRevision{
  const {imported_inactive:_old,...source}=revision.source
  const used=inactive.modules.length||inactive.rules.length||Object.keys(inactive.controls).length
  return {...revision,source:used?{...source,imported_inactive:inactive as unknown as Json}:source}
}

const whole=(value:Json|undefined,fallback:number)=>Number.isSafeInteger(value)&&Number(value)>=0?Number(value):fallback
const text=(value:Json|undefined)=>typeof value==='string'?value:''

/**
 * Rules in execution order (global before preset), each complete and with its own ID.
 * Rules that change the prompt are switched off. A rule for both display and prompt keeps only its display half.
 */
function prepareRules(rows:readonly Json[],taken:Set<string>,rules:InactiveImport['rules']){
  return rows.flatMap(value=>{
    if(!isObject(value)||typeof value.findRegex!=='string'||!value.findRegex)return []
    let id=text(value.id).trim()
    if(!id||id.length>200||/[\u0000-\u001f\u007f]/u.test(id))id='rule'
    for(let base=id,n=2;taken.has(id);n++)id=base+'-'+n
    taken.add(id)
    const disabled=value.disabled===true,display=value.markdownOnly===true,prompt=value.promptOnly===true||!display
    if(prompt&&!disabled)rules.push({id,name:text(value.scriptName).slice(0,256),reason:display?'both':'prompt'})
    return [{...value,id,scriptName:text(value.scriptName),replaceString:text(value.replaceString),
      trimStrings:Array.isArray(value.trimStrings)?value.trimStrings.filter(item=>typeof item==='string'&&item):[],
      placement:Array.isArray(value.placement)?value.placement.filter(item=>Number.isSafeInteger(item)):[],
      disabled:disabled||prompt&&!display,markdownOnly:display,promptOnly:display?false:value.promptOnly===true,
      runOnEdit:value.runOnEdit===true,substituteRegex:whole(value.substituteRegex,0),
      minDepth:Number.isSafeInteger(value.minDepth)?value.minDepth!:null,
      maxDepth:Number.isSafeInteger(value.maxDepth)?value.maxDepth!:null} satisfies JsonObject]
  })
}

/** Global SillyTavern rules run before the preset's own. The preset is their only home here. */
export function withGlobalRules(revision:PresetRevision,globals:readonly Json[]):PresetRevision{
  if(!globals.length)return revision
  const safe=safeTree([...globals]).value as Json[]
  const extensions=isObject(revision.source.extensions)?revision.source.extensions:{}
  const own=Array.isArray(extensions.regex_scripts)?extensions.regex_scripts:[]
  const inactive=inactiveImport(revision),rules=[...inactive.rules]
  const taken=new Set(own.flatMap(item=>isObject(item)&&typeof item.id==='string'?[item.id]:[]))
  const added=prepareRules(safe,taken,rules)
  ensure(added.length+own.length<=1024,'regex-count')
  return withInactive({...revision,source:{...revision.source,extensions:{...extensions,regex_scripts:[...added,...own]}}},{...inactive,rules})
}

/** Stage any SillyTavern Chat Completion preset. No prompt or extension is executed. */
export function decodeSillyTavernPreset(bytes:Uint8Array,binding:{preset:string;revision:string;sha256:string}):PresetRevision{
  ensure(/^[a-f0-9]{64}$/.test(binding.sha256),'invalid-source-digest')
  const input=object(readJson(bytes,1024*1024),'preset-source-shape')
  // Every exported preset carries empty connection fields; leaving them out is not a redaction worth a warning.
  const safe=safeTree(Object.fromEntries(Object.entries(input).filter(([key])=>!connectionKeys.has(key))))
  const root=object(safe.value,'preset-source-shape')
  const legacy=Object.entries(legacyTexts).flatMap(([id,key])=>typeof root[key]==='string'?[{identifier:id,name:id,content:root[key]} as JsonObject]:[])
  ensure(Array.isArray(root.prompts)||legacy.length,'preset-source-shape')
  const inactive:InactiveImport={modules:[],rules:[],controls:{}}
  const ids=new Map<string,string>(),used=new Set<string>(),never=new Set<string>()
  const modules:ModuleRevision[]=[]
  function add(source:JsonObject){
    const identifier=text(source.identifier)
    if(!identifier||ids.has(identifier))return
    let id=moduleId.test(identifier)?identifier:'st-'+(modules.length+1)
    while(used.has(id))id+='-2'
    used.add(id);ids.set(identifier,id)
    const {role,content,injection_trigger,injection_position,injection_depth,injection_order,forbid_overrides}=source
    const context=contextMarkers.includes(identifier)
    const name=text(source.name).trim().slice(0,150)||identifier.slice(0,150)
    if(source.marker===true&&!context){
      // An extension's slot: there is nothing here to fill it.
      never.add(id);inactive.modules.push({id,name,macros:[]})
    }
    const requested=Array.isArray(injection_trigger)?injection_trigger:[]
    const triggers=presetTriggers.filter(trigger=>requested.includes(trigger))
    // Only background ("quiet") generations asked for it, and those do not exist here.
    if(requested.length&&!triggers.length)never.add(id)
    modules.push({id,name,revision:binding.revision,category:context?'context':identifier==='main'?'foundation':'uncategorized',
      ...(context?{kind:'marker' as const,marker:{slot:identifier}}:{kind:'template' as const,template:text(content),
        role:role==='assistant'||role==='user'?role:'system' as const,
        placement:{position:injection_position===1?'depth' as const:'relative' as const,
          depth:Math.min(8192,whole(injection_depth,4)),order:Math.min(65535,whole(injection_order,100))}}),
      ...(triggers.length?{triggers}:{}),...(typeof forbid_overrides==='boolean'?{forbidOverrides:forbid_overrides}:{}),
      dependencies:[],source:Object.fromEntries(Object.entries(source).filter(([key])=>key!=='content'))})
  }
  for(const value of Array.isArray(root.prompts)?root.prompts:legacy)if(isObject(value))add(value)
  const scopes=(Array.isArray(root.prompt_order)?root.prompt_order:[]).flatMap(value=>{
    if(!isObject(value)||!Array.isArray(value.order))return []
    const id=String(value.character_id)
    return moduleId.test(id)?[{id,rows:value.order.filter(isObject),source:value}]:[]
  }).filter((scope,index,all)=>all.findIndex(other=>other.id===scope.id)===index)
    .sort((a,b)=>Number(b.id===activeOrder)-Number(a.id===activeOrder)).slice(0,32)
  if(!scopes.length)scopes.push({id:activeOrder,source:{},
    rows:defaultOrder.map(identifier=>({identifier,enabled:identifier!=='enhanceDefinitions'}))})
  // An order may name a standard slot whose definition the file leaves out. SillyTavern adds it back.
  for(const scope of scopes)for(const row of scope.rows){
    const identifier=text(row.identifier)
    if(contextMarkers.includes(identifier))add({identifier,name:identifier,marker:true})
  }
  const orders=scopes.map(scope=>{
    const listed=new Set<string>()
    const entries=scope.rows.flatMap(row=>{
      const module=ids.get(text(row.identifier))
      if(!module||listed.has(module))return []
      listed.add(module)
      return [{module,enabled:row.enabled===true&&!never.has(module),source:row}]
    })
    // Prompts outside the order exist in SillyTavern but are not sent.
    for(const module of modules)if(!listed.has(module.id))entries.push({module:module.id,enabled:false,source:{}})
    return {id:scope.id,entries,source:Object.fromEntries(Object.entries(scope.source).filter(([key])=>key!=='order'))}
  })
  const source=Object.fromEntries(Object.entries(root).filter(([key])=>
    !['prompts','prompt_order','imported_inactive',...Object.values(legacyTexts)].includes(key)))
  function park(key:string){inactive.controls[key]=source[key]!;delete source[key]}
  for(const key of ['assistant_prefill','assistant_impersonation'])if(source[key]!==undefined&&source[key]!=='')park(key)
  if(source.continue_prefill!==undefined&&source.continue_prefill!==false)park('continue_prefill')
  if(source.continue_postfix!==undefined&&!['',' ','\n','\n\n'].includes(source.continue_postfix as string))park('continue_postfix')
  if(isObject(source.extensions)&&source.extensions.regex_scripts!==undefined){
    const rows=Array.isArray(source.extensions.regex_scripts)?source.extensions.regex_scripts:[]
    ensure(rows.length<=1024,'regex-count')
    source.extensions={...source.extensions,regex_scripts:prepareRules(rows,new Set(),inactive.rules)}
  }
  const provenance:ImportProvenance={dialect:'sillytavern',version:'1.19.1',sha256:binding.sha256,
    warnings:['inert-import',...(safe.redacted?['private-material-filtered']:[])]}
  const revision=withInactive({id:binding.revision,preset:binding.preset,prior:null,number:1,
    modules,orders,conflicts:[],outputs:[],provenance,source},inactive)
  validatePreset(revision)
  return revision
}
