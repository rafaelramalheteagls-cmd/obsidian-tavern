import type {View,WorkspacePreferences} from '@tavern/contracts'
import {nexusEvidence,ompLimits,parseOmp,type OmpElement} from '@tavern/contracts/omp'

type Message=View['history'][number]
type Panel=Extract<OmpElement,{kind:'tracker'|'diegetic'}>
export type SceneGroup={id:string;placement:Panel['schema']['placement'];panels:Panel[]}
export type Absence='empty'|'unbound'|'absent'|'incomplete'|'invalid'|'uncertain'
type Source={
  branch:string;position:number;message:string;revision:string;later:number
  repaired:boolean;groups:SceneGroup[];hidden:boolean
}
type Projection={source?:Source;reason?:Absence;limited?:true;disabled?:true}
export const sceneScan={rows:512,units:ompLimits.bytes*4}

function readReport(message:Message):SceneGroup[]|Absence{
  const {text,omp}=message
  if(!omp||message.adopted)return 'unbound'
  const parsed=parseOmp(text,omp)
  if(parsed.structure!=='valid')return parsed.structure
  if(parsed.diagnostics.length)return 'invalid'
  if(parsed.uncertainty)return parsed.uncertainty==='roleplay-or-ooc'?'absent':'uncertain'
  const evidence=nexusEvidence(text,omp,parsed)
  if(evidence==='absent'||evidence==='missing-required')return 'incomplete'
  if(evidence!=='recognized'&&evidence!=='not-required')return 'invalid'

  const groups:SceneGroup[]=[]
  for(const node of parsed.elements){
    if(node.kind==='prose')continue
    if(node.kind==='diegetic'&&!node.invalid)continue
    if(node.kind==='tracker'&&!node.invalid&&node.schema.id==='obs-T01'&&omp.trackers.includes(node.schema.id)){
      const group={id:node.schema.id,placement:node.schema.placement,panels:[node]}
      if(group.placement==='closing')groups.unshift(group)
      else groups.push(group)
      continue
    }
    if(node.kind!=='nexus'||node.invalid)return 'invalid'
    const footer=new Map<string,SceneGroup>()
    for(const child of node.elements){
      if(child.kind!=='tracker'||child.invalid||child.schema.placement!=='nexus')return 'invalid'
      const {id,placement}=child.schema
      if(!omp.trackers.includes(id))return 'invalid'
      if(id==='obs-T02')continue
      const group=footer.get(id)??{id,placement,panels:[]}
      group.panels.push(child)
      footer.set(id,group)
    }
    groups.push(...footer.values())
  }
  if(!groups.length)return 'absent'
  if(omp.opening==='required'&&!groups.some(group=>group.placement==='opening'))return 'incomplete'
  if(omp.worldEnd==='required'&&!groups.some(group=>group.placement==='closing'))return 'incomplete'
  return groups
}

// A new View replaces the entire ancestry. Never walk candidates or other swipes.
export function sceneReport(view:Pick<View,'guard'|'history'>,prefs:Pick<WorkspacePreferences,'ompRendering'|'ompRaw'|'ompHidden'>):Projection{
  if(!prefs.ompRendering||prefs.ompRaw)return {disabled:true}
  const {history,guard}=view
  let later=0,units=0
  let reason:Absence='empty'
  for(let index=history.length-1;index>=0;index--){
    if(history.length-index>sceneScan.rows)return {limited:true,reason}
    const row=history[index]!
    if(row.role!=='assistant')continue
    if(row.omp&&!row.adopted)units+=row.text.length
    if(units>sceneScan.units)return {limited:true,reason}
    const result=readReport(row)
    if(typeof result==='string'){
      if(!later)reason=result
      later++
      continue
    }
    const groups=result.filter(group=>!prefs.ompHidden.includes(group.id))
    return {
      ...(later?{reason}:{}),
      source:{branch:guard.branch,position:index+1,message:row.id,revision:row.omp!.revision,later,
        repaired:!!row.repair,groups,hidden:groups.length!==result.length}
    }
  }
  return {reason}
}
