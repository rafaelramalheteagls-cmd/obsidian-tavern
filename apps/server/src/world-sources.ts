import type {PresetState,Revision,State} from '@tavern/core'
import {readOmp,type SourceReading} from '@tavern/world-engine'
import {contractReader} from './omp-history.ts'
import type {Narrative} from './index.ts'

type ChatView=ReturnType<Narrative['view']>
/** How each accepted message of a chat is read for the world engine. It gets text that is on the path, and gives back only what that text states. */
export type WorldReader=(state:State,view:ChatView,presets:PresetState|undefined)=>(message:Revision)=>SourceReading
/** The trackers of Obsidian RP, by the preset each reply was written with. Every other text gives no observations. */
export const trackerReader:WorldReader=(state,view,presets)=>{
  const contractOf=contractReader(state,view,presets)
  return message=>readOmp(message.text,contractOf(message).omp)
}
