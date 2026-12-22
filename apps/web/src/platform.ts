/**
 * True inside the Android app. Its entry marks the page before the UI loads. The phone refuses plain
 * HTTP, so local backends (Ollama, LM Studio and the like on http://) cannot be reached from it.
 */
export const phoneApp=()=>document.documentElement.dataset.platform==='android'

declare global{
  /** Set by the Android app, whose WebView has no downloads: asks where to save and writes the file. False when the owner cancels. */
  var tavernSaveFile:((file:Blob,name:string)=>Promise<boolean>)|undefined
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
