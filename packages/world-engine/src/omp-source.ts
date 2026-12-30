import {ompTrackers,type OmpContract} from '@tavern/core'
import {readWorld,type StateTracker,type WorldClaims} from './claims.ts'
import type {EndKind,Observation,ObservationSource,Scale,SourceReading,Subject} from './observations.ts'

// Everything the world engine has to know about the trackers of Obsidian RP. The engine itself knows none of it.

export const ompSource:ObservationSource={contract:1,id:'omp',version:1,authority:'keeper'}
/** The scale of T03, and the largest step the preset allows. */
const relationship:Scale={least:0,most:100,step:20}
/** Two of these trackers can speak of one person in one reply, in other words. The first one here counts. */
const trackerOrder:readonly StateTracker[]=['T04','T15','T12','T05','T06']
const passing=new Set(['activity','availability'])
const moving=new Set(['location','condition','objective','progress','notes','hp','mp','stamina','xp'])
const endable=new Set(['state','condition','quantity'])
const ending=/^(?:completed?|failed|closed|abandoned|paid|dead|lost|destroyed|used up|0|conclu[ií]d[oa]|complet(?:a|o|ad[oa])|falhou|fracassad[oa]|encerrad[oa]|abandonad[oa]|pag[oa]|mort[oa]|perdid[oa]|destru[ií]d[oa])$/iu
const failing=/^(?:failed|abandoned|lost|falhou|fracassad[oa]|abandonad[oa]|perdid[oa])$/iu
/** Whether a value means that it is over. */
export function endOf(kind:'person'|'item'|'quest',attribute:string,value:string):EndKind|undefined{
  const text=value.trim()
  if(!endable.has(attribute)||!ending.test(text))return
  return kind==='quest'?failing.test(text)?'failed':'done':kind==='item'?'gone':'dead'
}

const tags=ompTrackers.flatMap(schema=>schema.id==='obs-T01'?[schema.tag,schema.tag+'_end']:[schema.tag])
const trackerBlock=new RegExp('<(obs_nexus|'+tags.join('|')+')>[\\s\\S]*?(?:</\\1>|$)','g')
/** The text of the story, without the trackers and thoughts. A block that never ends takes the rest with it. */
export const proseOf=(text:string)=>text.replace(trackerBlock,' ')

/** What the trackers of one reply state, for the engine. */
export function ompObservations({scenes,states,relations}:WorldClaims):Pick<SourceReading,'observations'|'people'>{
  const observations:Observation[]=[]
  const add=(subject:Subject,attribute:string,value:string,span:Observation['span'],rest:Partial<Observation>={})=>
    observations.push({source:ompSource,subject,attribute,value,modality:'fact',time:'lasting',span,...rest})
  // The newest scene of a reply is where it ends.
  for(const [attribute,of] of [['location',row=>row.location],['date',row=>row.date],['time',row=>row.time],
    ['present',row=>row.present?.map(person=>person.name).join('; ')]] as const satisfies readonly (readonly [string,(row:typeof scenes[number])=>string|undefined])[]){
    const row=scenes.findLast(row=>of(row)!==undefined)
    if(row)add({kind:'scene'},attribute,of(row)!,row.span,{time:'moving'})
  }
  for(const {span,kind,by,name,owner,values} of states){
    const subject:Subject={kind,name,...(owner?{owner}:{})},rank=trackerOrder.indexOf(by)
    if(owner)add(subject,'owner',owner,span,{rank})
    for(const [field,value] of Object.entries(values)){
      const ends=endOf(kind,field,value)
      // A role in a party is not a role in life. Notes can hold what only one character knows.
      add(subject,by==='T12'&&field==='role'?'party role':field,value,span,{rank,time:passing.has(field)?'passing':moving.has(field)?'moving':'lasting',
        ...(ends?{ends}:{}),...(field==='notes'?{audience:'doubtful' as const}:{})})
    }
  }
  for(const {span,from,to,affinity,trust,affinityChange,trustChange,bond} of relations){
    const subject:Subject={kind:'pair',from,to}
    for(const [attribute,value,change] of [['affinity',affinity,affinityChange],['trust',trust,trustChange]] as const)
      if(value!==undefined)add(subject,attribute,String(value),span,{number:{scale:relationship,...(change===undefined?{}:{change})}})
    if(bond)add(subject,'bond',bond,span)
  }
  return {observations,people:[...scenes.flatMap(scene=>scene.present?.map(person=>person.name)??[]),
    ...states.flatMap(row=>row.kind==='person'?[row.name]:row.owner?[row.owner]:[])]}
}
/** Reads one reply by the contract it was written with. Without one nothing is observed: the text may only look like a tracker. */
export const readOmp=(text:string,contract:OmpContract|undefined):SourceReading=>({...ompObservations(readWorld(text,contract)),prose:proseOf(text)})
