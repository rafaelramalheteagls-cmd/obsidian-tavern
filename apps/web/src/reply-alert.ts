import {phoneApp} from './platform.ts'

/** On unless turned off on the phone, where another app covers this one. On a computer the owner turns it on. */
export const alertsOn=(choice:boolean|undefined)=>choice??phoneApp()
/** The owner is looking at something else: another app, tab or window, or a locked screen. */
const away=()=>document.hidden||!phoneApp()&&!document.hasFocus()

let audio:AudioContext|undefined
/** Two soft notes made here, going up for a reply and down for a failure. */
export function chime(failed=false){
  try{
    audio??=new AudioContext()
    void audio.resume()
    const start=audio.currentTime+.05
    for(const [index,pitch] of (failed?[440,330]:[587,880]).entries()){
      const tone=audio.createOscillator(),volume=audio.createGain(),at=start+index*.16
      tone.frequency.value=pitch
      volume.gain.setValueAtTime(0,at)
      volume.gain.linearRampToValueAtTime(.18,at+.02)
      volume.gain.exponentialRampToValueAtTime(.001,at+.5)
      tone.connect(volume).connect(audio.destination)
      tone.start(at);tone.stop(at+.55)
    }
  }catch{/* No sound device: the reply is in the chat all the same. */}
}
/** Tells an owner who is away that a reply ended. It never carries a word of the story, which a locked screen would show. */
export function alertReply(failed:boolean,t:(en:string,pt:string)=>string){
  if(!away())return
  if(globalThis.tavernAlert)void globalThis.tavernAlert(failed?t('The reply failed','A resposta falhou'):t('Reply ready','Resposta pronta')).catch(()=>undefined)
  else chime(failed)
}
