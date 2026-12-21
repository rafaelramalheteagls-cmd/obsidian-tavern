import {expect,test} from 'vitest'
import {createHash,randomBytes} from 'node:crypto'
import {sha256Hex} from './src/sha256.ts'

const node=(input:string|Uint8Array)=>createHash('sha256').update(input).digest('hex')

test('matches the FIPS vectors and node:crypto on text and bytes of every padding length',()=>{
  expect(sha256Hex('')).toBe('e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855')
  expect(sha256Hex('abc')).toBe('ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad')
  for(let length=0;length<200;length++){
    const bytes=randomBytes(length)
    expect(sha256Hex(bytes)).toBe(node(bytes))
  }
  for(const text of ['é','Olá, “Mira” 🌊','\u0000\ud7ff\ue000','x'.repeat(100_000)])expect(sha256Hex(text)).toBe(node(text))
})
