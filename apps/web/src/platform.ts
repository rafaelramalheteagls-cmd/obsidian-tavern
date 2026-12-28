/**
 * True inside the Android app. Its entry marks the page before the UI loads. The phone refuses plain
 * HTTP, so local backends (Ollama, LM Studio and the like on http://) cannot be reached from it.
 */
export const phoneApp=()=>document.documentElement.dataset.platform==='android'

/** True only in tests and the practice commands, where scripted replies stand in for an AI. Set once, before the first page. */
export const scriptedReplies=()=>document.documentElement.dataset.replies==='scripted'
export const markScriptedReplies=()=>{document.documentElement.dataset.replies='scripted'}
/** What the app calls having no connection selected. */
export const noConnection=(t:(en:string,pt:string)=>string)=>scriptedReplies()?t('Offline demo','Demonstração offline'):t('No AI connected','Sem IA conectada')

declare global{
  /** Set by the Android app, whose WebView has no downloads: asks where to save and writes the file. False when the owner cancels. */
  var tavernSaveFile:((file:Blob,name:string)=>Promise<boolean>)|undefined
  /** Set by the Android app: opens the system screen to pick a folder for automatic copies. Null when the owner cancels. */
  var tavernPickFolder:(()=>Promise<string|null>)|undefined
  /**
   * Set by the Android app: system notifications. `arm` when a reply starts leaves the texts with the app, which shows one
   * itself if Android paused this page; `end` settles it, with a text to show or none. Pressing the notification brings the
   * app back and sends the page a `tavernreply` event.
   */
  var tavernAlerts:{arm:(ready:string,failed:string)=>Promise<unknown>;end:(text?:string)=>Promise<unknown>}|undefined
  /** Set by the Android app, whose WebView has no speech: the voices of the phone that work without the internet. */
  var tavernVoice:{voices:()=>Promise<{id:string;name:string;language:string}[]>
    speak:(reading:{texts:string[];voice:string;rate:number},ended:(outcome:'done'|'failed')=>void)=>void;stop:()=>void}|undefined
  /** Set by the Android app after a library was lost: the part of the settings to open first. */
  var tavernStart:'backup'|undefined
  /** Set by the Android app for the system Back button: closes the open dialog or drawer, false when there is none. */
  var tavernBack:(()=>boolean)|undefined
}
/** Saves a file for the owner: a download in the browser, or the system's "save as" screen on the phone. */
export async function saveFile(file:Blob,name:string){
  if(globalThis.tavernSaveFile)return globalThis.tavernSaveFile(file,name)
  const url=URL.createObjectURL(file)
  const link=document.createElement('a')
  link.href=url;link.download=name;link.click()
  setTimeout(()=>URL.revokeObjectURL(url),60000)
  return true
}
