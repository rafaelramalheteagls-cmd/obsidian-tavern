import {registerPlugin} from '@capacitor/core'
import {saver,type SaveNative} from './save-file.ts'
import type {HostAnswer,HostCall,NativeHttpEvent,NativeMethod} from './protocol.ts'

// Page side of the native relay: the worker cannot reach Capacitor plugins, so the page calls them
// and forwards results and streamed HTTP events. Only the methods listed here are reachable from the worker.
type TavernNative={[method in NativeMethod]:(args:Record<string,unknown>)=>Promise<unknown>}&{
  addListener(event:'http',listener:(event:NativeHttpEvent)=>void):Promise<{remove:()=>Promise<void>}>
  addListener(event:'speech',listener:(event:{id:string;outcome:'done'|'failed'})=>void):Promise<{remove:()=>Promise<void>}>
  addListener(event:'alert',listener:()=>void):Promise<{remove:()=>Promise<void>}>
}
type PickNative={copiesPick():Promise<{folder?:string}>}
type VoiceNative={speechVoices():Promise<{voices:{id:string;name:string;language:string}[]}>
  speechStart(args:{id:string;texts:string[];voice:string;rate:number}):Promise<void>;speechStop():Promise<void>}
type AlertNative={alertArm(args:{ready:string;failed:string}):Promise<void>;alertEnd(args:{text?:string}):Promise<void>}
const plugin=registerPlugin<TavernNative&SaveNative&PickNative&AlertNative&VoiceNative>('TavernNative')
/** "Save as" for the page only; the worker cannot call it. */
export const saveFile=saver(plugin)
/** Only the owner can pick a folder, so this too stays out of the worker's reach. */
export const pickFolder=async()=>(await plugin.copiesPick()).folder??null
const methods=new Set<NativeMethod>(['seal','open','resolve','request','cancel',
  'copiesCheck','copiesKeep','copiesList','copiesBegin','copiesWrite','copiesEnd','copiesRead','copiesRemove','libraryTrace','libraryNote','libraryKeep'])

/** System notifications with fixed texts, for the page only. */
export const replyAlerts={arm:(ready:string,failed:string)=>plugin.alertArm({ready,failed}),end:(text?:string)=>plugin.alertEnd(text?{text}:{})}
export const onAlertPressed=(listener:()=>void)=>void plugin.addListener('alert',listener)

let reading:{id:string;ended:(outcome:'done'|'failed')=>void}|undefined
/** The voices of the phone, for the page only. The app tells how a reading ended by its id. */
export const voice:NonNullable<typeof globalThis.tavernVoice>={
  voices:async()=>(await plugin.speechVoices()).voices,
  speak(args,ended){
    const id=crypto.randomUUID()
    reading={id,ended}
    plugin.speechStart({id,...args}).catch(()=>settle(id,'failed'))
  },
  stop(){reading=undefined;void plugin.speechStop().catch(()=>undefined)}
}
function settle(id:string,outcome:'done'|'failed'){
  if(reading?.id!==id)return
  const {ended}=reading
  reading=undefined
  ended(outcome)
}
export const listenToVoice=()=>void plugin.addListener('speech',({id,outcome})=>settle(id,outcome))

export function bridgeNative(worker:Worker){
  void plugin.addListener('http',event=>worker.postMessage({kind:'native-event',event} satisfies HostCall))
  return (answer:HostAnswer)=>{
    if(answer.kind!=='native')return false
    const reply=(value:Omit<Extract<HostCall,{kind:'native-reply'}>,'kind'|'id'>)=>
      worker.postMessage({kind:'native-reply',id:answer.id,...value} satisfies HostCall)
    if(!methods.has(answer.method))reply({error:'unsupported'})
    else plugin[answer.method](answer.args).then(value=>reply({value:value??null}),
      (error:unknown)=>reply({error:error instanceof Error?error.message:'native'}))
    return true
  }
}
