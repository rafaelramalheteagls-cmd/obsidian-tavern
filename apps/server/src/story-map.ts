import {id,type StoryPath} from '@tavern/contracts'
import {branchPath,ensure,storyState,type PathMessage,type Repository} from '@tavern/core'
import {preview} from './chat-list.ts'
import {openings} from './message-search.ts'

/** The branches of a chat as paths: where each one leaves the others, and how far it goes. Main first, and a path after the one it left. */
export function storyMap(repo:Repository,input:unknown):StoryPath[]{
  const key=id.parse(input),state=storyState(repo,key),story=Object.hasOwn(state.branches,key)?state.branches[key]!.story:undefined
  ensure(story!==undefined,'unknown-branch')
  const branches=Object.values(state.branches).filter(branch=>branch.story===story),placed=new Set<string>(),order:typeof branches=[]
  for(const branch of branches){
    const line=[]
    for(let next:typeof branch|undefined=branch;next&&!placed.has(next.branch);next=next.source===null?undefined:state.branches[next.source]){
      placed.add(next.branch)
      line.unshift(next)
    }
    order.push(...line)
  }
  const swipe=({slot,parent}:Pick<PathMessage,'slot'|'parent'>)=>slot+' '+parent,replies=new Map<string,number>()
  for(const row of Object.values(state.revisions))if(row.role==='assistant'&&row.story===story)replies.set(swipe(row),(replies.get(swipe(row))??0)+1)
  const about=(row:PathMessage)=>{
    const versions=row.role==='assistant'?replies.get(swipe(row))!:1
    return {message:row.id,text:preview(row.text),...(versions>1?{versions}:{})}
  }
  // A message belongs to the first path that has it.
  const owner=new Map<string,string>(),opening=openings(repo,state)
  return order.map((branch):StoryPath=>{
    const path=branchPath(state,branch).slice(1),fork=path.findIndex(row=>!owner.has(row.id)),shared=fork<0?path.length:fork
    const visible=(rows:typeof path)=>rows.filter(row=>branch.omitted?.[row.id]!=='removed')
    const before=visible(path.slice(0,shared)),own=visible(path.slice(shared)),split=before.at(-1),first=own[0]
    const parent=branch.branch===order[0]!.branch?null:owner.get(path[shared-1]?.id??'')??order[0]!.branch
    for(const row of path.slice(shared))owner.set(row.id,branch.branch)
    return {branch:branch.branch,name:branch.label??branch.name,parent,messages:own.length,at:(own.at(-1)??split)?.at??state.stories[story]!.created,
      ...(parent!==null&&split?{split:{...about(split),number:before.length}}:{}),
      ...(first?{first:about(first)}:parent===null?{greeting:preview(opening(story).text||'')}:{})}
  })
}
