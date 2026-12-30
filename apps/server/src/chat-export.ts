import {id,chatExportFormats,type ChatExportFormat} from '@tavern/contracts'
import {branchPath,ensure,type Repository,type Revision,type State} from '@tavern/core'
import {noteMetadata} from './author-note.ts'
import {historicalSpeakers} from './chronicles.ts'
import {openings} from './message-search.ts'

/** One branch as the reader sees it: the opening and every message on the path. The SillyTavern file also has the author's note. No other prompts, settings or connections. */
/** Text the owner wrote into a reply, also when the reply was then continued or repaired. Nothing records on which branch that was. */
function editedText(state:State,revision:Revision){
  let row:Revision|undefined=revision
  while(row&&(row.kind==='continue'||row.kind==='repair-nexus')&&row.derived)row=state.revisions[row.derived]
  return row?.kind==='edit'
}
export function exportChat(repo:Repository,branchId:string,format:string){
  ensure(chatExportFormats.includes(format as ChatExportFormat),'invalid-request')
  const state=repo.read(),key=id.parse(branchId)
  const branch=Object.hasOwn(state.branches,key)?state.branches[key]:undefined
  const session=branch&&state.sessions[branch.story]
  ensure(branch&&session,'unknown-branch')
  const {names,text:opening}=openings(repo,state)(session.id),created=state.stories[branch.story]!.created
  const path=branchPath(state,branch).slice(1).filter(row=>branch.omitted?.[row.id]!=='removed'),speakers=historicalSpeakers(repo,state,path)
  const rows=path.map((revision,index)=>{
    const row=speakers[index]!,user=revision.role==='user'
    return {revision,user,text:revision.text,at:revision.at,
      name:('speaker' in row&&row.speaker?row.speaker.name:undefined)??(user?names.user:names.char)}
  })
  if(format==='text')
    return [session.title,...(opening?[names.char+':\n'+opening]:[]),...rows.map(row=>row.name+':\n'+row.text)].join('\n\n')+'\n'

  // SillyTavern: a header line, then one message per line. Other replies in the same place are its swipes, except edits that this branch does not show.
  const swipes=new Map<string,string[]>(),shown=new Set(path.map(row=>row.edited??row.id))
  const place=(slot:string,parent:string|null)=>slot+'\n'+parent
  for(const revision of Object.values(state.revisions))if(revision.story===branch.story&&revision.role==='assistant'&&(shown.has(revision.id)||!editedText(state,revision))){
    const at=place(revision.slot,revision.parent)
    swipes.set(at,[...swipes.get(at)??[],revision.id])
  }
  const date=(at:number)=>new Date(at).toISOString()
  const lines:unknown[]=[{user_name:names.user,character_name:names.char,create_date:date(created),chat_metadata:noteMetadata(state.sessionConfigurations[session.configuration]!)}]
  if(opening)lines.push({name:names.char,is_user:false,is_system:false,send_date:date(created),mes:opening,extra:{}})
  for(const {revision,user,name,text,at} of rows){
    const options=user?[]:swipes.get(place(revision.slot,revision.parent))!
    // `/hide` in SillyTavern sets the same mark.
    lines.push({name,is_user:user,is_system:branch.omitted?.[revision.id]==='hidden',send_date:date(at),mes:text,extra:{},...(options.length>1?{
      swipe_id:options.indexOf(revision.edited??revision.id),swipes:options.map(option=>state.revisions[option]!.text),
      swipe_info:options.map(option=>({send_date:date(state.revisions[option]!.at),extra:{}}))}:{})})
  }
  return lines.map(line=>JSON.stringify(line)).join('\n')+'\n'
}
