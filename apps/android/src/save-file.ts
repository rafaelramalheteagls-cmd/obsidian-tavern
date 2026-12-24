// "Save as" on the phone: the WebView has no downloads, so the native plugin asks for a place and writes the file.
export type SaveNative={
  saveOpen(args:{name:string;type:string}):Promise<{open:boolean}>
  saveWrite(args:{data:string}):Promise<void>
  saveClose(args:{complete:boolean}):Promise<void>
}
// The bridge carries text. A multiple of 3 bytes keeps every piece a whole Base64 text.
export const piece=768*1024
export const base64=(bytes:Uint8Array)=>{
  let text=''
  for(let at=0;at<bytes.length;at+=0x6000)text+=btoa(String.fromCharCode(...bytes.subarray(at,at+0x6000)))
  return text
}

export const saver=(native:SaveNative)=>async(file:Blob,name:string)=>{
  const {open}=await native.saveOpen({name,type:file.type||'application/octet-stream'})
  if(!open)return false
  try{
    for(let at=0;at<file.size;at+=piece)
      await native.saveWrite({data:base64(new Uint8Array(await file.slice(at,at+piece).arrayBuffer()))})
  }catch(error){
    await native.saveClose({complete:false}).catch(()=>{/* Already failing; report the first error. */})
    throw error
  }
  await native.saveClose({complete:true})
  return true
}
