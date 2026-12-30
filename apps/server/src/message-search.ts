import {foldText,messageQueryMinimum,messageSearch,messageSearchLimit,textExcerpt,type MessageHit,type MessageHits} from '@tavern/contracts'
import {asEdited,ensure,tipOf,type CharacterRevision,type PersonaRevision,type Repository,type Revision,type State} from '@tavern/core'
import {project} from '@tavern/character-engine'
import {identityNames,projectOpening} from './character-identity.ts'
import {historicalSpeakers} from './chronicles.ts'

/** The opening greeting as the chat shows it, with the names it uses. */
export const openings=(repo:Repository,state:State)=>{
  const characters=repo.readLibrary?.().characterRevisions,personas=repo.readPersonas?.().personaRevisions
  return (sessionId:string)=>sessionOpening(state,sessionId,characters,personas)
}
function sessionOpening(state:State,sessionId:string,characters?:Record<string,CharacterRevision>,personas?:Record<string,PersonaRevision>){
  const configuration=state.sessionConfigurations[state.sessions[sessionId]!.configuration]!
  const character=configuration.characterRevision?characters?.[configuration.characterRevision]:undefined
  const revision=configuration.persona&&personas?.[configuration.persona.revision]
  const inputs={configuration,character,persona:revision?{source:configuration.persona!.source,revision}:configuration.persona===undefined?undefined:null}
  const names=identityNames(inputs,project('guide'))
  return {names,text:projectOpening(inputs,names)??null}
}

/** Finds messages in the visible path of every branch. Each message appears once, in the open branch when it is there. */
export function searchMessages(repo:Repository,input:unknown):MessageHits{
  const {query,scope,branch}=messageSearch.parse(input),state=repo.read()
  const open=Object.hasOwn(state.branches,branch)?state.branches[branch]:undefined
  if(scope==='chat')ensure(open,'unknown-branch')
  const folded=foldText(query),words=folded.split(' ')
  if(folded.length<messageQueryMinimum)return {total:0,results:[]}
  const matches=(text:string)=>{const value=foldText(text);return words.every(word=>value.includes(word))}

  type Found={branch:string;session:string;at:number;depth:number;text:string;revision?:Revision}
  const openingOf=openings(repo,state)
  const found:Found[]=[],seen=new Set<string>()
  const branches=Object.values(state.branches).sort((a,b)=>Number(b.branch===branch)-Number(a.branch===branch))
  const corrected=new Set(branches.flatMap(item=>item.edited?[item.story]:[]))
  for(const item of branches){
    const session=state.sessions[item.story]
    if(!session||(scope==='chat'?item.story!==open!.story:
      state.campaigns[session.campaign]?.archived!==(scope==='archived')))continue
    let depth=0
    // Older messages shared with a branch already read were read with it, unless one of the two corrected some of them.
    const apart=corrected.has(item.story)
    for(let id:string|null=item.head;id!==null;){
      const revision:Revision=asEdited(state,state.revisions[id]!,item.edited),version=tipOf(item.edited,id)
      if(seen.has(version)){
        if(!apart)break
        depth--;id=revision.parent
        continue
      }
      seen.add(version)
      if(revision.kind!=='root'&&item.omitted?.[id]!=='removed'&&matches(revision.text))
        found.push({branch:item.branch,session:session.id,at:revision.at,depth:depth--,text:revision.text,revision})
      else depth--
      id=revision.parent
    }
    if(!seen.has('opening '+session.id)){
      seen.add('opening '+session.id)
      const {text}=openingOf(session.id)
      if(text&&matches(text))found.push({branch:item.branch,session:session.id,at:state.stories[item.story]!.created,depth:-Infinity,text})
    }
  }
  found.sort((a,b)=>b.at-a.at||(a.depth===b.depth?0:b.depth-a.depth))
  const page=found.slice(0,messageSearchLimit)
  const speakers=new Map(historicalSpeakers(repo,state,page.flatMap(item=>item.revision??[])).map(row=>[row.id,row]))
  return {total:found.length,results:page.map((item):MessageHit=>{
    const speaker=item.revision&&speakers.get(item.revision.id)
    return {session:item.session,branch:item.branch,title:state.sessions[item.session]!.title,branchName:state.branches[item.branch]!.label??state.branches[item.branch]!.name,
      revision:item.revision?.id??null,role:item.revision?.role==='user'?'user':'assistant',at:item.at,
      speaker:item.revision?(speaker&&'speaker' in speaker&&speaker.speaker?speaker.speaker.name:null):openingOf(item.session).names.char,
      excerpt:textExcerpt(item.text,words)}
  })}
}
