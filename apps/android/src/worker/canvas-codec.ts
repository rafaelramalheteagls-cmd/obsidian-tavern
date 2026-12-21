import {ensure} from '@tavern/core'
import type {ImageCodec,ImageFormat} from '@tavern/server/platform'

// Image codec for the Android WebView worker: header checks, createImageBitmap and OffscreenCanvas.
// Dimensions and animation are read from the file header before decoding, so an oversized image is
// refused without allocating its pixels (the desktop codec does the same with sharp's pixel limit).

type Header={width:number;height:number;animated:boolean}
const u16be=(b:Uint8Array,i:number)=>b[i]!<<8|b[i+1]!
const u32be=(b:Uint8Array,i:number)=>(b[i]!<<24>>>0)+(b[i+1]!<<16)+(b[i+2]!<<8)+b[i+3]!
const u24le=(b:Uint8Array,i:number)=>b[i]!|b[i+1]!<<8|b[i+2]!<<16
const ascii=(b:Uint8Array,i:number,n:number)=>String.fromCharCode(...b.subarray(i,i+n))

function pngHeader(b:Uint8Array):Header{
  ensure(b.length>=33&&ascii(b,12,4)==='IHDR','invalid-image')
  let animated=false
  // An acTL chunk before the first IDAT marks an animated PNG.
  for(let i=8;i+8<=b.length;){
    const size=u32be(b,i),type=ascii(b,i+4,4)
    if(type==='acTL')animated=true
    if(type==='IDAT'||type==='IEND')break
    i+=12+size
  }
  return {width:u32be(b,16),height:u32be(b,20),animated}
}
function webpHeader(b:Uint8Array):Header{
  ensure(b.length>=30&&ascii(b,0,4)==='RIFF'&&ascii(b,8,4)==='WEBP','invalid-image')
  const chunk=ascii(b,12,4)
  if(chunk==='VP8X')return {width:1+u24le(b,24),height:1+u24le(b,27),animated:(b[20]!&2)!==0}
  if(chunk==='VP8L'){
    // Byte 20 is the 0x2f signature; then 14 bits width-1 and 14 bits height-1, little-endian.
    ensure(b[20]===0x2f,'invalid-image')
    const b1=b[21]!,b2=b[22]!,b3=b[23]!,b4=b[24]!
    return {width:1+((b2&0x3f)<<8|b1),height:1+((b4&0xf)<<10|b3<<2|b2>>6),animated:false}
  }
  ensure(chunk==='VP8 ','invalid-image')
  return {width:(b[26]!|b[27]!<<8)&0x3fff,height:(b[28]!|b[29]!<<8)&0x3fff,animated:false}
}
function jpegHeader(b:Uint8Array):Header{
  for(let i=2;i+9<b.length;){
    if(b[i]!==0xff){i++;continue}
    const marker=b[i+1]!
    if(marker===0xff){i++;continue}
    if(marker===0xd8||marker===0x01||(marker>=0xd0&&marker<=0xd7)){i+=2;continue}
    const length=u16be(b,i+2)
    if(marker>=0xc0&&marker<=0xcf&&![0xc4,0xc8,0xcc].includes(marker))
      return {width:u16be(b,i+7),height:u16be(b,i+5),animated:false}
    i+=2+length
  }
  throw Error('invalid-image')
}
export function imageHeader(bytes:Uint8Array,format:ImageFormat):Header{
  return format==='png'?pngHeader(bytes):format==='webp'?webpHeader(bytes):jpegHeader(bytes)
}

async function decode(bytes:Uint8Array,type:string){
  try{return await createImageBitmap(new Blob([bytes as BlobPart],{type}),{imageOrientation:'from-image'})}
  catch{throw Error('invalid-image')}
}
async function encode(bitmap:ImageBitmap|null,width:number,height:number,type:string,background?:string){
  const canvas=new OffscreenCanvas(width,height)
  const context=canvas.getContext('2d')
  ensure(context,'invalid-image')
  if(background){context.fillStyle=background;context.fillRect(0,0,width,height)}
  if(bitmap)context.drawImage(bitmap,0,0,width,height)
  const blob=await canvas.convertToBlob(type==='image/webp'?{type,quality:0.88}:{type})
  ensure(blob.type===type,'invalid-image')
  return new Uint8Array(await blob.arrayBuffer())
}

export const canvasCodec:ImageCodec={
  async normalize(input,{format,maxInputDimension,maxDimension}){
    const header=imageHeader(input,format)
    ensure(header.width>0&&header.height>0,'invalid-image')
    ensure(header.width<=maxInputDimension&&header.height<=maxInputDimension,'asset-dimensions')
    ensure(!header.animated,'animated-image')
    const bitmap=await decode(input,'image/'+format)
    try{
      const scale=Math.min(1,maxDimension/Math.max(bitmap.width,bitmap.height))
      return await encode(bitmap,Math.max(1,Math.round(bitmap.width*scale)),Math.max(1,Math.round(bitmap.height*scale)),'image/webp')
    }finally{bitmap.close()}
  },
  async png(input){
    if(!(input instanceof Uint8Array))return encode(null,input.size,input.size,'image/png',input.background)
    const bitmap=await decode(input,'image/webp')
    try{return await encode(bitmap,bitmap.width,bitmap.height,'image/png')}
    finally{bitmap.close()}
  }
}
