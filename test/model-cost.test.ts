import {expect,test} from 'vitest'
import {costLabel,hundredReplies} from '../apps/web/src/model-offers.ts'

const en=(text:string)=>text,pt=(_text:string,text:string)=>text
test('the cost of 100 replies follows the size of the chat',()=>{
  const offer={id:'a',input:1,output:2}
  expect(hundredReplies(offer,16000)).toBeCloseTo(1.8)
  expect(hundredReplies(offer,32000)).toBeCloseTo(3.4)
  expect(costLabel(offer,16000,en)).toBe('≈ US$ 1.80')
  expect(costLabel(offer,16000,pt)).toBe('≈ US$ 1,80')
})
test('free, tiny and unknown prices are told apart',()=>{
  expect(costLabel({id:'a',input:0,output:0},16000,pt)).toBe('grátis')
  expect(costLabel({id:'a',input:.0001,output:0},16000,pt)).toBe('menos de US$ 0,01')
  expect(costLabel({id:'a'},16000,pt)).toBe('')
})
