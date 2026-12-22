import {characterAssetId} from '@tavern/contracts'
import {ensure,sha256Hex} from '@tavern/core'
import type {AssetFiles,ImageCodec} from './platform.ts'

export const assetLimit=32*1024*1024
const dimensionLimit=8192
const storedDimension=2560
const ascii=(input:Uint8Array,start:number,end:number)=>String.fromCharCode(...input.subarray(start,end))
function imageSignature(input:Uint8Array){
  if([137,80,78,71,13,10,26,10].every((byte,i)=>input[i]===byte))return 'png'
  if(input[0]===255&&input[1]===216&&input[2]===255)return 'jpeg'
  if(ascii(input,0,4)==='RIFF'&&ascii(input,8,12)==='WEBP')return 'webp'
  return null
}

/** Character images: validated, normalized to WebP by the codec, and stored under their SHA-256. */
export class CharacterAssets {
  private decoding=false
  constructor(private readonly files:AssetFiles,private readonly codec:ImageCodec){}
  has(id:string){return this.files.size(characterAssetId.parse(id))!==null}
  async normalize(input:Uint8Array){
    ensure(input instanceof Uint8Array&&input.length>0&&input.length<=assetLimit,'asset-size')
    const format=imageSignature(input)
    ensure(format,'invalid-image')
    ensure(!this.decoding,'asset-busy')
    this.decoding=true
    let pixels:Uint8Array
    try {
      pixels=await this.codec.normalize(input,{format,maxInputDimension:dimensionLimit,maxDimension:storedDimension})
    }catch(error){
      const known=error instanceof Error?error.message:''
      throw Error(['asset-dimensions','animated-image'].includes(known)?known:'invalid-image')
    }finally{this.decoding=false}
    ensure(pixels instanceof Uint8Array&&pixels.length<=assetLimit,'asset-size')
    // The codec is a platform adapter. Store only what is recognizably WebP.
    ensure(imageSignature(pixels)==='webp','invalid-image')
    return pixels
  }
  async upload(input:Uint8Array){return {id:this.storeNormalized(await this.normalize(input)).id}}
  /** Stores an image from a backup as it is: it was already normalized, and its id is the hash of these bytes. */
  storeCopy(pixels:Uint8Array){
    ensure(pixels.length<=assetLimit&&imageSignature(pixels)==='webp','invalid-image')
    return this.storeNormalized(pixels)
  }
  storeNormalized(pixels:Uint8Array){
    const id=sha256Hex(pixels)
    return {id,created:this.files.create(id,pixels)}
  }
  read(input:string){
    const id=characterAssetId.parse(input)
    const size=this.files.size(id)
    ensure(size!==null&&size<=assetLimit,'unknown-asset')
    const bytes=this.files.read(id)
    ensure(sha256Hex(bytes)===id,'unsafe-asset-path')
    return bytes
  }
  /** PNG artwork for card export: the stored avatar, or a plain placeholder. */
  async png(id?:string|null){
    return this.codec.png(id?this.read(id):{size:192,background:'#332a33'})
  }
  remove(input:string,referenced:(id:string)=>boolean){
    const id=characterAssetId.parse(input)
    ensure(!referenced(id),'asset-in-use')
    this.files.remove(id)
  }
}
