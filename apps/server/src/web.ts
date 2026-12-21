// Small Web API helpers shared by host modules, so the same code runs on Node and in the Android WebView.
export const randomUUID=()=>globalThis.crypto.randomUUID()
const encoder=new TextEncoder()
/** UTF-8 bytes of a string. */
export const utf8=(text:string)=>encoder.encode(text)
/** UTF-8 length in bytes. */
export const byteLength=(text:string)=>encoder.encode(text).length
/** Random bytes as lowercase hex. */
export function randomHex(bytes:number){
  return Array.from(globalThis.crypto.getRandomValues(new Uint8Array(bytes)),b=>b.toString(16).padStart(2,'0')).join('')
}
