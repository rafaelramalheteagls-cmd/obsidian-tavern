import {randomUUID} from './web.ts'
import {ensure,fallback,type Completion} from '@tavern/core'
import {projectRequest} from '@tavern/provider-gateway'
import {hash} from './index.ts'
import type {OwnerAccess} from './access.ts'
import {modelEstimator,type LocalTokenizer,type ModelLibrary} from './models.ts'
import {production} from './production.ts'
import type {Profiles} from './profiles.ts'
import type {CredentialVault} from './platform.ts'

// One-off requests beside the roleplay, such as a character draft or a summary. They go to the selected connection only.
export type Auxiliary={profiles:Profiles;access:OwnerAccess;models?:ModelLibrary|undefined;tokenizers:readonly LocalTokenizer[];vault:CredentialVault}

/** The selected connection and what fits in one request to it. */
export function auxiliaryConnection({profiles,models,tokenizers}:Auxiliary){
  const catalog=profiles.catalog()
  const profile=catalog.profiles.find(item=>item.id===catalog.selected)
  ensure(profile&&profile.id!=='demo','authorization-required')
  ensure(profile.model,'model-required')
  ensure(profile.auth!=='required'||profile.provisioned,'credential-unavailable')
  const model=profile.modelProfile?models?.find(profile.modelProfile)?.fields:undefined
  if(profile.modelProfile)ensure(model&&model.model===profile.model&&(model.scope===profile.id||model.scope==='compatible'),'unsupported')
  const normalization=model?.normalization??'exact'
  const contextLimit=Math.min(profile.contextLimit,model?.context??Infinity)
  const reasoning=model&&model.reasoning!=='none'&&model.reasoningAccounting!=='included'?model.reasoningReserve:0
  return {profile,normalization,contextLimit,reasoning,
    systemRole:!model||model.roles.includes(normalization==='system-as-developer'?'developer':'system'),
    counter:model?modelEstimator(model,tokenizers).estimator:fallback,
    maxOutput:Math.min(profile.maxOutput,model?.maxOutput??Infinity),streaming:profile.streaming&&model?.streaming!==false,
    /** Tokens for the request and its reply together. */
    space:contextLimit-reasoning-(model?.margin??128)}
}

/** Sends one request and returns its text. `replyLimit` bounds the characters read. */
export async function auxiliaryText(auxiliary:Auxiliary,owner:string,connection:ReturnType<typeof auxiliaryConnection>,
  messages:Completion['messages'],minimumOutput:number,replyLimit:number,signal:AbortSignal){
  const {profiles,access,vault}=auxiliary,{profile,counter,contextLimit,streaming}=connection
  const input=counter.input(messages)
  const output=Math.min(connection.maxOutput,connection.space-input)
  ensure(output>=minimumOutput&&input<=(profile.inputCeiling??Infinity),'context-overflow')
  const request:Completion={id:randomUUID(),mode:'normal',model:profile.model,output,stream:streaming,reasoning:'disabled',
    normalization:connection.normalization,messages}
  const effective={...profile,contextLimit,maxOutput:output,streaming}
  ensure(access.status(owner)?.profileId===profile.id,'authorization-required')
  const gateway=production(profiles,{operation:'chat',profileId:profile.id,base:profile.base,model:profile.model,expires:Date.now()+120000,
    bodyHash:hash(projectRequest(effective,request))},undefined,effective,counter,vault)
  signal.throwIfAborted()
  access.reserve(owner,profile.id,'normal',input+output+connection.reasoning)
  let text='',finish=''
  for await(const event of gateway.generate(request,signal)){
    if(event.type==='failed')throw Error(event.code,{cause:event.retryAt})
    if(event.type==='cancelled')throw Error('cancelled')
    if(event.type==='textDelta'){
      text+=event.text
      ensure(text.length<=replyLimit,'unusable-draft')
    }
    if(event.type==='choiceEnd')finish=event.reason
  }
  ensure(text.trim(),finish==='length'?'reasoning-only':'empty')
  return {text,finish}
}
