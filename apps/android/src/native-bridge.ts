import {registerPlugin} from '@capacitor/core'
import {saver,type SaveNative} from './save-file.ts'
import type {HostAnswer,HostCall,NativeHttpEvent,NativeMethod} from './protocol.ts'

// Page side of the native relay: the worker cannot reach Capacitor plugins, so the page calls them
// and forwards results and streamed HTTP events. Only these five methods are reachable from the worker.
type TavernNative={[method in NativeMethod]:(args:Record<string,unknown>)=>Promise<unknown>}&{
  addListener(event:'http',listener:(event:NativeHttpEvent)=>void):Promise<{remove:()=>Promise<void>}>
}
const plugin=registerPlugin<TavernNative&SaveNative>('TavernNative')
/** "Save as" for the page only; the worker cannot call it. */
export const saveFile=saver(plugin)
const methods=new Set<NativeMethod>(['seal','open','resolve','request','cancel'])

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
