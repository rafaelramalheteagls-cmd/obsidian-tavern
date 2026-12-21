import {expect,test} from 'vitest'
import {mkdtempSync} from 'node:fs'
import {join} from 'node:path'
import {CharacterAssets} from './src/character-assets.ts'
import type {ImageCodec} from './src/platform.ts'

const root=()=>mkdtempSync(join(process.env.TAVERN_TEST_ROOT!,'codec-'))
const pngHeader=Uint8Array.from([137,80,78,71,13,10,26,10,0,0,0,0])
const webp=(body:string)=>Uint8Array.from(Buffer.concat([Buffer.from('RIFF'),Buffer.alloc(4),Buffer.from('WEBP'),Buffer.from(body)]))

// Shaped like the Android Canvas codec: the host passes the limits and keeps every check of its own.
function fake(output=webp('pixels')){
  const calls:Parameters<ImageCodec['normalize']>[1][]=[],exported:unknown[]=[]
  const codec:ImageCodec={
    async normalize(_input,options){calls.push(options);return output},
    async png(input){exported.push(input instanceof Uint8Array?'asset':input);return pngHeader}
  }
  return {codec,calls,exported}
}

test('uploads go through the injected codec with the host limits, and the stored asset is content-addressed',async()=>{
  const {codec,calls,exported}=fake()
  const assets=new CharacterAssets(root(),codec)
  const {id}=await assets.upload(Buffer.from(pngHeader))
  expect(calls).toEqual([{format:'png',maxInputDimension:8192,maxDimension:2560}])
  expect(assets.has(id)).toBe(true)
  expect(Buffer.from(assets.read(id))).toEqual(Buffer.from(webp('pixels')))
  expect(Buffer.from(await assets.png(id))).toEqual(Buffer.from(pngHeader))
  expect(Buffer.from(await assets.png(null))).toEqual(Buffer.from(pngHeader))
  expect(exported).toEqual(['asset',{size:192,background:'#332a33'}])
})

test('the host refuses unknown signatures before decoding and anything but WebP from the codec',async()=>{
  const {codec,calls}=fake(Uint8Array.from(pngHeader))
  const assets=new CharacterAssets(root(),codec)
  await expect(assets.upload(Buffer.from('GIF89a-not-allowed'))).rejects.toThrow('invalid-image')
  expect(calls).toHaveLength(0)
  await expect(assets.upload(Buffer.from(pngHeader))).rejects.toThrow('invalid-image')
  const failing:ImageCodec={async normalize(){throw Error('asset-dimensions')},async png(){return pngHeader}}
  await expect(new CharacterAssets(root(),failing).upload(Buffer.from(pngHeader))).rejects.toThrow('asset-dimensions')
  const leaking:ImageCodec={async normalize(){throw Error('private decoder detail')},async png(){return pngHeader}}
  await expect(new CharacterAssets(root(),leaking).upload(Buffer.from(pngHeader))).rejects.toThrow('invalid-image')
})

test('one decode at a time, even with a slow codec',async()=>{
  let finish=()=>{}
  const slow:ImageCodec={normalize:()=>new Promise(resolve=>{finish=()=>resolve(webp('slow'))}),async png(){return pngHeader}}
  const assets=new CharacterAssets(root(),slow)
  const first=assets.upload(Buffer.from(pngHeader))
  await expect(assets.upload(Buffer.from(pngHeader))).rejects.toThrow('asset-busy')
  finish()
  expect((await first).id).toMatch(/^[0-9a-f]{64}$/)
})
