import type {CharacterLibrary,Chronicles,EngineLibraryItem,PersonaLibrary} from '@tavern/contracts'
import type {Translator} from './workspace.tsx'
import {campaignTitle} from './campaign-title.ts'

export const sources=['characters','personas','engine','chronicles'] as const
export type Source=typeof sources[number]
export const kinds=['character','persona','preset','campaign','session','branch'] as const
export type Kind=typeof kinds[number]
export const queryLimit=120
export const pageSize=24
type Destination=
  | {kind:'character'|'persona'|'preset';revision:string;number:number}
  | {kind:'campaign'}
  | {kind:'session'|'branch';session:string;campaign:string;configuration:string}
export type SearchRow=Destination & {
  id:string;name:string;archived:boolean;labels:string[];avatar?:string|null
  description?:string;terms?:string[]
}

export function characters(data:CharacterLibrary,label:(kind:CharacterLibrary['characters'][number]['kind'])=>string=kind=>kind):SearchRow[]{
  const collections=new Map(data.collections.map(item=>[item.id,item.name]))
  return data.characters.map(({id,name,revision,number,archived,tags,avatar,description,collections:ids,kind})=>({
    kind:'character',id,name,revision,number,archived,avatar,description,terms:[kind,label(kind)],
    labels:[...tags,...ids.flatMap(key=>collections.get(key)??[])]
  }))
}
export function personas(data:PersonaLibrary):SearchRow[]{
  return data.personas.map(({id,name,revision,number,archived,tags,avatar,description})=>({
    kind:'persona',id,name,revision,number,archived,avatar,description,labels:tags
  }))
}
export function presets(items:EngineLibraryItem[]):SearchRow[]{
  return items.map(({id,name,revision,number,archived,format})=>({
    kind:'preset',id,name,revision,number,archived,labels:format?[format]:[]
  }))
}
export function chronicles(data:Chronicles,t:Translator):SearchRow[]{
  const names=new Map([['Main',t('Main','Principal')],['Branch',t('Branch','Ramificação')],
    ['Recovery',t('Recovery','Recuperação')],['Edit',t('Edit','Edição')]])
  const campaigns=new Map(data.campaigns.map(item=>[item.id,item]))
  const rows:SearchRow[]=data.campaigns.map(({id,title,archived,description})=>({
    kind:'campaign',id,name:campaignTitle(id,title,t),archived,description,labels:[]
  }))
  for(const session of data.sessions){
    const parent=campaigns.get(session.campaign)
    if(!parent)throw Error('unavailable-campaign')
    const scope={session:session.id,campaign:parent.id,archived:parent.archived,configuration:session.configuration.id}
    rows.push({...scope,kind:'session',name:session.title,id:session.id,labels:[campaignTitle(parent.id,parent.title,t)]})
    for(const branch of session.branches){
      rows.push({...scope,kind:'branch',name:names.get(branch.name)??branch.name,id:branch.id,
        labels:[campaignTitle(parent.id,parent.title,t),session.title],terms:[branch.name]})
    }
  }
  return rows
}

// Remove Latin accents without dropping meaningful marks in other scripts.
function fold(value:string){
  return value.normalize('NFD').toLowerCase().replace(/(\p{Script=Latin})\p{M}+/gu,'$1')
    .replace(/ß/g,'ss').replace(/ς/g,'σ').replace(/\s+/gu,' ').trim()
}
const compare=(a:string,b:string)=>a<b?-1:a>b?1:0
export function prepareRows(items:SearchRow[]){
  const shortIds=new Set<string>()
  const collisions=new Set<string>()
  const rows=items.map(item=>{
    const name=fold(item.name)
    const fields=[item.id,...item.labels,...(item.terms??[]),item.description??'']
    if('revision' in item)fields.push(item.revision)
    if('session' in item)fields.push(item.session,item.campaign)
    const short=item.id.slice(0,8)
    const key=item.kind+':'+short
    if(shortIds.has(key))collisions.add(key)
    shortIds.add(key)
    return {item,name,fields:fold(fields.join('\n')),short,key}
  })
  for(const row of rows)if(collisions.has(row.key))row.short=row.item.id
  return rows.sort((a,b)=>compare(a.name,b.name)||compare(a.item.kind,b.item.kind)||compare(a.item.id,b.item.id))
}
export function searchRows(rows:ReturnType<typeof prepareRows>,query:string,category:Kind|'all',archived:boolean,page:number){
  const words=fold(query.slice(0,queryLimit)).split(' ')
  const matches=rows.filter(({item,name,fields})=>item.archived===archived&&(category==='all'||item.kind===category)&&
    words.every(word=>name.includes(word)||fields.includes(word)))
  const last=Math.max(0,Math.ceil(matches.length/pageSize)-1)
  const current=Math.min(last,Math.max(0,page))
  const start=current*pageSize
  return {total:matches.length,current,last,start,results:matches.slice(start,start+pageSize)}
}
