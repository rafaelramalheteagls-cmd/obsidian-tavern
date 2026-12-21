import sharp from 'sharp'
import {ensure} from '@tavern/core'
import type {ImageCodec} from './platform.ts'

/** Desktop image codec backed by sharp (libvips). */
export const sharpCodec:ImageCodec={
  async normalize(input,{format,maxInputDimension,maxDimension}){
    const image=sharp(input,{limitInputPixels:maxInputDimension**2,failOn:'warning',animated:false})
    const meta=await image.metadata()
    ensure(meta.format===format&&meta.width>0&&meta.height>0,'invalid-image')
    ensure(meta.width<=maxInputDimension&&meta.height<=maxInputDimension,'asset-dimensions')
    ensure((meta.pages??1)===1,'animated-image')
    return image.rotate().resize(maxDimension,maxDimension,{fit:'inside',withoutEnlargement:true})
      .webp({quality:88}).toBuffer()
  },
  async png(input){
    const artwork=input instanceof Uint8Array?sharp(input):
      sharp({create:{width:input.size,height:input.size,channels:3,background:input.background}})
    return artwork.png().toBuffer()
  }
}
