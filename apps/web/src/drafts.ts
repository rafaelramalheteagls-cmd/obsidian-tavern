import {api,keepDraft} from './api.ts'

/** Texts still to be saved, by branch. `sent` is the message a text became, while the request for it runs. */
const waiting=new Map<string,{text:string;sent?:string}>()
let timer:ReturnType<typeof setTimeout>|undefined
let saving:Promise<unknown>=Promise.resolve()

/** Keeps what is being written for a branch, shortly after the typing stops. */
export function saveDraft(branch:string,text:string,sent?:string){
  waiting.set(branch,{text,...(sent?{sent}:{})})
  clearTimeout(timer)
  if(sent)void flushDrafts()
  else timer=setTimeout(()=>void flushDrafts(),400)
}
export function flushDrafts(){
  clearTimeout(timer)
  for(const [branch,draft] of waiting){
    waiting.delete(branch)
    // One at a time, so an older text never lands last. The field still has it if one fails.
    saving=saving.then(()=>keepDraft({branch,...draft})).catch(()=>{})
  }
  return saving
}
export async function readDraft(branch:string){
  await flushDrafts()
  try{return (await api<{text:string}>('drafts/'+encodeURIComponent(branch))).text}catch{return ''}
}
