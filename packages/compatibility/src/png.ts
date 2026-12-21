import {ensure} from '@tavern/core'
export const cardJsonLimit=2*1024*1024
export type Inflate=(bytes:Uint8Array,limit:number)=>Uint8Array
function cardText(type:string,bytes:Uint8Array,inflate?:Inflate){
  const limit=4*Math.ceil(cardJsonLimit/3)
  let compressed=type==='zTXt'
  if(compressed){
    ensure(bytes[0]===0,'card-png-metadata')
    bytes=bytes.subarray(1)
  }else if(type==='iTXt'){
    ensure((bytes[0]===0||bytes[0]===1)&&bytes[1]===0,'card-png-metadata')
    compressed=bytes[0]===1
    const language=bytes.indexOf(0,2),translated=bytes.indexOf(0,language+1)
    ensure(language>=2&&translated>language,'card-png-metadata')
    bytes=bytes.subarray(translated+1)
  }
  if(compressed){
    ensure(inflate,'card-png-metadata')
    try{bytes=inflate(bytes,limit)}catch{throw Error('card-png-metadata')}
  }
  ensure(bytes.length<=limit,'card-json-size')
  return ascii.decode(bytes)
}

export const cardFileLimit=32*1024*1024
export const pngSignature=Uint8Array.from([137,80,78,71,13,10,26,10])
export const isPng=(bytes:Uint8Array)=>pngSignature.every((value,i)=>bytes[i]===value)
const ascii=new TextDecoder('latin1')
const crcTable=Uint32Array.from({length:256},(_,value)=>{
  for(let bit=0;bit<8;bit++)value=(value>>>1)^((value&1)?0xedb88320:0)
  return value>>>0
})
function crc(bytes:Uint8Array){
  let value=0xffffffff
  for(const byte of bytes)value=(value>>>8)^crcTable[(value^byte)&255]!
  return (value^0xffffffff)>>>0
}
export type CardChunk='chara'|'ccv3'
type PngResult={duplicate:boolean;invalid:Partial<Record<CardChunk,string>>;payloads:Partial<Record<CardChunk,string>>;end:number;extraMetadata:boolean;imageRanges:[number,number][]}
export function scanPng(bytes:Uint8Array,inflate?:Inflate):PngResult {
  ensure(bytes.length<=cardFileLimit&&isPng(bytes),'card-png')
  const view=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength)
  const payloads:Partial<Record<CardChunk,string>>={}
  const invalid:PngResult['invalid']={}
  const imageRanges:[number,number][]=[[0,8]]
  let duplicate=false,offset=8,count=0,header=false,data=false,dataFinished=false,palette=false,extraMetadata=false
  while(offset+12<=bytes.length){
    const length=view.getUint32(offset)
    const next=offset+12+length
    ensure(++count<=4096&&next<=bytes.length,'card-png')
    const type=ascii.decode(bytes.subarray(offset+4,offset+8))
    const start=offset+8,end=start+length
    ensure(/^[A-Za-z]{2}[A-Z][A-Za-z]$/.test(type)&&crc(bytes.subarray(offset+4,end))===view.getUint32(end),'card-png-crc')
    ensure(header||type==='IHDR','card-png')
    ensure(!['acTL','fcTL','fdAT'].includes(type),'card-animation')
    if(['IHDR','PLTE','tRNS','IDAT','IEND'].includes(type))imageRanges.push([offset,next])
    if(type==='IHDR'){
      ensure(!header&&length===13,'card-png')
      const width=view.getUint32(start),height=view.getUint32(start+4)
      ensure(width>0&&height>0&&width<=8192&&height<=8192,'asset-dimensions')
      header=true
    }else if(type==='IDAT'){
      ensure(!dataFinished,'card-png')
      data=true
    }else if(type==='IEND'){
      ensure(length===0&&data&&next===bytes.length,'card-png')
      return {invalid,duplicate,payloads,end:offset,extraMetadata,imageRanges}
    }else{
      if(data)dataFinished=true
      if(type==='PLTE'){
        ensure(!palette&&!data&&length>0&&length<=768&&length%3===0,'card-png')
        palette=true
      }else{
        ensure(type[0]===type[0]?.toLowerCase(),'card-png')
        if(type==='tEXt'||type==='zTXt'||type==='iTXt'){
          const chunk=bytes.subarray(start,end)
          const zero=chunk.subarray(0,80).indexOf(0)
          ensure(zero>=1,'card-png-metadata')
          const keyword=ascii.decode(chunk.subarray(0,zero))
          ensure(/^[\x20-\x7e\xa1-\xff]+$/.test(keyword)&&keyword.trim()===keyword&&!keyword.includes('  '),'card-png-metadata')
          const name=keyword.toLowerCase()
          if(name==='chara'||name==='ccv3'){
            // First occurrence per keyword wins. Never inflate ignored duplicates.
            if(payloads[name]!==undefined)duplicate=true
            else {
              try{payloads[name]=cardText(type,chunk.subarray(zero+1),inflate)}
              catch(error){invalid[name]=error instanceof Error?error.message:'card-png-metadata';payloads[name]=''}
            }
          }else extraMetadata=true
        }else extraMetadata=true
      }
    }
    offset=next
  }
  throw Error('card-png')
}
export type AsyncInflate=(bytes:Uint8Array,limit:number)=>Promise<Uint8Array>
/**
 * For hosts whose zlib is asynchronous (the Android WebView): inflates up front exactly the compressed card
 * chunks `scanPng` reads, then returns a synchronous Inflate that serves those results. The first scan only
 * records requests, so the chunk rules, limits and first-occurrence choice stay in one place.
 */
export async function prefetchInflate(bytes:Uint8Array,inflate:AsyncInflate):Promise<Inflate>{
  const key=(chunk:Uint8Array)=>chunk.byteOffset+':'+chunk.byteLength
  const wanted:{chunk:Uint8Array;limit:number}[]=[]
  try{scanPng(bytes,(chunk,limit)=>{wanted.push({chunk,limit});throw Error('deferred')})}catch{/* decodeCard reports it */}
  const done=new Map<string,Uint8Array|null>()
  for(const {chunk,limit} of wanted){
    try{done.set(key(chunk),await inflate(chunk,limit))}catch{done.set(key(chunk),null)}
  }
  return (chunk,limit)=>{
    const result=done.get(key(chunk))
    ensure(result&&result.length<=limit,'card-png-metadata')
    return result
  }
}
export function strictBase64(text:string):Uint8Array {
  ensure(text.length>0&&text.length%4===0&&/^[A-Za-z0-9+/]*={0,2}$/.test(text),'card-base64')
  const raw=atob(text)
  ensure(btoa(raw)===text,'card-base64')
  return Uint8Array.from(raw,letter=>letter.charCodeAt(0))
}
export function attachCard(png:Uint8Array,keyword:CardChunk,payload:string) {
  const {end,payloads}=scanPng(png)
  ensure(!Object.keys(payloads).length,'card-png-duplicate')
  const bytes=new TextEncoder().encode(payload)
  ensure(bytes.length<=cardJsonLimit,'card-json-size')
  // Chunk-boundary slices avoid a large spread or a giant function argument list.
  let raw=''
  for(let i=0;i<bytes.length;i+=4096)raw+=String.fromCharCode(...bytes.subarray(i,i+4096))
  const data=new TextEncoder().encode(keyword+'\0'+btoa(raw))
  const chunk=new Uint8Array(data.length+12)
  const view=new DataView(chunk.buffer)
  view.setUint32(0,data.length)
  chunk.set([116,69,88,116],4)
  chunk.set(data,8)
  view.setUint32(8+data.length,crc(chunk.subarray(4,-4)))
  const output=new Uint8Array(png.length+chunk.length)
  output.set(png.subarray(0,end))
  output.set(chunk,end)
  output.set(png.subarray(end),end+chunk.length)
  ensure(output.length<=cardFileLimit,'card-png')
  return output
}


/** Forward only raster-critical chunks and transparency to the bounded image decoder. */
export function rasterPng(bytes:Uint8Array,ranges:[number,number][]){
  const result=new Uint8Array(ranges.reduce((total,[start,end])=>total+end-start,0))
  let position=0
  for(const [start,end] of ranges){
    result.set(bytes.subarray(start,end),position)
    position+=end-start
  }
  return result
}
