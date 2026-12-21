import {ensure} from '@tavern/core'

/**
 * zlib inflate for compressed PNG card chunks, using the WebView's DecompressionStream. It stops reading as
 * soon as the output passes `limit`, so a small compressed chunk cannot expand without bound.
 */
export async function streamInflate(bytes:Uint8Array,limit:number):Promise<Uint8Array>{
  const reader=new Blob([bytes as BlobPart]).stream().pipeThrough(new DecompressionStream('deflate')).getReader()
  const parts:Uint8Array[]=[]
  let size=0
  try{
    for(;;){
      const {done,value}=await reader.read()
      if(done)break
      size+=value.byteLength
      ensure(size<=limit,'card-json-size')
      parts.push(value)
    }
  }finally{reader.cancel().catch(()=>{})}
  const out=new Uint8Array(size)
  let at=0
  for(const part of parts){out.set(part,at);at+=part.byteLength}
  return out
}
