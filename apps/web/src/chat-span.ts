import {useCallback,useState} from 'react'

/** The part of a long chat that is on screen, as places in its history. An `end` of Infinity goes on with the chat. */
export type Span={start:number;end:number}
/** Messages drawn at first, added at a time, and the most that stay drawn while the reader moves through the chat. */
const first=40,step=8,most=100

const span=(start:number,end:number,count:number):Span=>({start:Math.max(0,start),end:end>=count?Infinity:end})
export const latest=(count:number)=>span(count-first,count,count)
export const around=(index:number,count:number)=>span(index-first/2,index+first/2,count)
/** The side the reader leaves lets go of what is over the limit, unless `keep`. */
export const older=({start,end}:Span,count:number,keep=false)=>{
  const from=Math.max(0,start-step)
  return span(from,keep?end:Math.min(end,from+most),count)
}
export const newer=({start,end}:Span,count:number,keep=false)=>{
  const to=Math.min(count,end+step)
  return span(keep?start:Math.max(start,to-most),to,count)
}
export const overgrown=({start,end}:Span,count:number)=>end===Infinity&&count-start>most
/** The same part once the chat got shorter, as after going back to an earlier message. */
export const fitted=(value:Span,count:number)=>value.start>0&&value.start>count-first/2?latest(count):span(value.start,value.end,count)

/** Each branch opens at its newest messages. */
export function useChatSpan(branch:string|undefined,count:number){
  const [held,hold]=useState<{branch:string;span:Span}>()
  const same=held?.branch===branch?held:undefined
  // Fixed from the first drawing on, or each new message would push the oldest one out under the reader.
  if(branch!==undefined&&!same)hold({branch,span:latest(count)})
  const {start,end}=same?fitted(same.span,count):latest(count)
  const move=useCallback((span:Span)=>{if(branch!==undefined)hold({branch,span})},[branch])
  return {start,end,move}
}
