import {guardOf,move,snapshot,type Repository} from '../../packages/core/src/index.ts'

/** Adds messages to the end of a branch, the owner first. Each one is a list of versions, and the first is the one that stays. */
export function playOn(repo:Repository,branch:string,at:()=>number,lines:readonly (readonly string[])[]){
  repo.write(state=>{
    const target=state.branches[branch]!
    let parent=target.head
    for(const [index,texts] of lines.entries()){
      const slot=branch+'-'+at(),role=index%2?'assistant' as const:'user' as const
      texts.forEach((text,version)=>{
        const id=version?slot+'-'+version:slot
        state.revisions[id]={id,story:target.story,parent,slot,derived:version?slot:null,kind:role==='user'?'send':version?'alternative':'normal',role,actor:role==='user'?'traveler':'guide',text,at:at(),attempt:null}
        state.snapshots[id]=snapshot(id,0)
      })
      parent=slot
    }
    move(state,guardOf(target),parent)
  })
}
