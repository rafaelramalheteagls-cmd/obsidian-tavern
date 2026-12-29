import {expect,it} from 'vitest'
import {around,fitted,latest,newer,older,overgrown} from '../apps/web/src/chat-span.ts'

it('opens at the newest messages, and draws a short chat whole',()=>{
  expect(latest(0)).toEqual({start:0,end:Infinity})
  expect(latest(30)).toEqual({start:0,end:Infinity})
  expect(latest(5000)).toEqual({start:4960,end:Infinity})
})
it('goes through a long chat in both directions without a gap or an overgrown part',()=>{
  const count=500,seen=new Set<number>()
  let span=latest(count)
  const see=()=>{for(let i=span.start;i<Math.min(span.end,count);i++)seen.add(i)}
  see()
  for(let turns=0;span.start>0;turns++){
    const next=older(span,count)
    expect(next.start).toBeLessThan(span.start)
    expect(next.end).toBeGreaterThan(span.start)
    expect(Math.min(next.end,count)-next.start).toBeLessThanOrEqual(100)
    span=next;see()
    expect(turns).toBeLessThan(100)
  }
  expect(seen.size).toBe(count)
  while(span.end<count){
    const next=newer(span,count)
    expect(next.end).toBeGreaterThan(span.end)
    expect(next.start).toBeLessThan(span.end)
    expect(Math.min(next.end,count)-next.start).toBeLessThanOrEqual(100)
    span=next
  }
  expect(span).toEqual({start:400,end:Infinity})
})
it('keeps the far side when it is in use',()=>{
  expect(older({start:400,end:Infinity},500,true)).toEqual({start:392,end:Infinity})
  expect(newer({start:0,end:100},500,true)).toEqual({start:0,end:108})
})
it('draws both sides of a message to go to',()=>{
  expect(around(10,5000)).toEqual({start:0,end:30})
  expect(around(2500,5000)).toEqual({start:2480,end:2520})
  expect(around(4995,5000)).toEqual({start:4975,end:Infinity})
})
it('follows a chat that grows or gets shorter',()=>{
  expect(overgrown({start:0,end:Infinity},100)).toBe(false)
  expect(overgrown({start:0,end:Infinity},101)).toBe(true)
  expect(overgrown({start:0,end:30},5000)).toBe(false)
  expect(fitted({start:4960,end:Infinity},5002)).toEqual({start:4960,end:Infinity})
  expect(fitted({start:4960,end:Infinity},100)).toEqual({start:60,end:Infinity})
  expect(fitted({start:40,end:80},60)).toEqual({start:40,end:Infinity})
})
