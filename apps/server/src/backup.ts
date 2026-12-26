import {backupFormat,backupManifest,workspacePreferences,type BackupManifest,type BackupStart,type RestoreStart,type ModelRevision,type WorkspacePreferences} from '@tavern/contracts'
import {ensure,type BackupRecord,type BackupRepository,type Repository} from '@tavern/core'
import type {CharacterAssets} from './character-assets.ts'
import {parseModels} from './models.ts'
import type {DocumentStore} from './platform.ts'
import {randomUUID} from './web.ts'

const partTarget=4*1024*1024
const stagedLimit=1024*1024*1024
const lifetime=15*60*1000
const modelsFile='model-profiles.json',workspaceFile='workspace-preferences.json'
const encoder=new TextEncoder()

type Export={ticket:string;used:number;parts:Uint8Array[]}
type Settings={models:ModelRevision[];workspace:WorkspacePreferences|null}
type Restore={ticket:string;used:number;manifest:BackupManifest;records:BackupRecord[];settings:Settings|undefined;
  parts:number;bytes:number;added:Set<string>}

export const hasBackup=(repo:Repository):repo is Repository&BackupRepository=>
  typeof repo.exportRecords==='function'&&typeof repo.replaceRecords==='function'

type Look=Pick<WorkspacePreferences,'backdrop'>|null|undefined
/** Every image the saved library, campaigns and chats mention, in any revision, and the one behind all chats. */
export function referencedAssets(repo:Repository,look?:Look){
  const ids=new Set<string>()
  const add=(id:unknown)=>{if(typeof id==='string'&&/^[a-f0-9]{64}$/.test(id))ids.add(id)}
  const library=repo.readLibrary?.()
  for(const {fields} of Object.values(library?.characterRevisions??{})){add(fields.avatar);add(fields.cover)}
  // A deleted character may stay for its chats, but nothing can open its gallery.
  for(const character of Object.values(library?.characters??{}))if(!character.deleted)character.gallery?.forEach(add)
  for(const {fields} of Object.values(repo.readPersonas?.().personaRevisions??{}))add(fields.avatar)
  const state=repo.read()
  for(const campaign of Object.values(state.campaigns))add(campaign.cover)
  for(const session of Object.values(state.sessions))add(session.background)
  add(look?.backdrop?.image)
  return ids
}

/**
 * Backup and restore of everything the owner made. The UI packs the parts into one ZIP and unpacks it again,
 * so no request carries the whole library. API keys and connections are never part of it.
 */
export class LibraryBackup{
  private exported:Export|undefined
  private staged:Restore|undefined
  constructor(private repo:Repository&BackupRepository,private documents:DocumentStore,private assets:CharacterAssets,private now=Date.now){}
  private look():Look{
    try{return workspacePreferences.safeParse(JSON.parse(this.documents.read(workspaceFile)??'null')).data}catch{return null}
  }
  private expire(){
    if(this.exported&&this.now()-this.exported.used>lifetime)this.exported=undefined
    if(this.staged&&this.now()-this.staged.used>lifetime)this.discard()
  }
  /** Everything the owner made, as it is now. Images are content-addressed and read separately. */
  snapshot(){
    const {schema,records}=this.repo.exportRecords()
    const parts:Uint8Array<ArrayBuffer>[]=[]
    let rows:string[]=[],size=0
    const flush=()=>{
      if(rows.length)parts.push(encoder.encode('{"records":[\n'+rows.join(',\n')+'\n]}'))
      rows=[];size=0
    }
    const counts={chats:0,characters:0,personas:0,lorebooks:0,presets:0}
    for(const {table,id,data} of records){
      const row='['+JSON.stringify(table)+','+JSON.stringify(id)+','+data+']'
      rows.push(row);size+=row.length
      if(size>=partTarget)flush()
      const counted=table==='sessions'?'chats':table
      if(counted in counts&&(JSON.parse(data) as {deleted?:true}).deleted!==true)counts[counted as keyof typeof counts]++
    }
    flush()
    const names=parts.map((_,index)=>'data/records-'+String(index+1).padStart(4,'0')+'.json')
    const read=(name:string)=>JSON.parse(this.documents.read(name)??'null') as unknown
    parts.push(encoder.encode(JSON.stringify({settings:{models:read(modelsFile)??[],workspace:read(workspaceFile)}})))
    names.push('data/settings.json')
    const wanted=[...referencedAssets(this.repo,this.look())],images=wanted.filter(id=>this.assets.has(id))
    const manifest=backupManifest.parse({format:backupFormat,version:1,schema,created:this.now(),records:records.length,
      counts,parts:names,images,missing:wanted.length-images.length})
    return {manifest,parts}
  }
  /** Keeps a snapshot for the UI, which reads the images from the usual route. */
  start():BackupStart{
    this.expire()
    const {manifest,parts}=this.snapshot(),ticket=randomUUID()
    this.exported={ticket,used:this.now(),parts}
    return {ticket,manifest}
  }
  part(ticket:string,index:string){
    this.expire()
    const part=this.exported?.ticket===ticket?this.exported.parts[Number(index)]:undefined
    ensure(part&&this.exported,'backup-expired')
    this.exported.used=this.now()
    return part
  }
  finish(ticket:string){if(this.exported?.ticket===ticket)this.exported=undefined}

  begin(input:unknown):RestoreStart{
    this.expire()
    const head=input as {format?:unknown;version?:unknown}|null
    ensure(head?.format===backupFormat,'backup-format')
    ensure(head.version===1,'backup-version')
    const parsed=backupManifest.safeParse(input)
    ensure(parsed.success,'backup-damaged')
    // Older records are converted in the last step; only a newer app knows a newer schema.
    ensure(parsed.data.schema<=this.repo.recordSchema,'backup-version')
    this.discard()
    const ticket=randomUUID()
    this.staged={ticket,used:this.now(),manifest:parsed.data,records:[],settings:undefined,parts:0,bytes:0,added:new Set()}
    return {ticket,images:parsed.data.images.filter(id=>!this.assets.has(id))}
  }
  /** One unpacked part or image of the restore in progress. Nothing the owner sees changes yet. */
  receive(bytes:Uint8Array){
    this.expire()
    const stage=this.staged
    ensure(stage,'backup-expired')
    stage.used=this.now()
    if(bytes[0]===0x52){
      const {id,created}=this.assets.storeCopy(bytes)
      if(created)stage.added.add(id)
      ensure(stage.manifest.images.includes(id),'backup-damaged')
      return
    }
    stage.bytes+=bytes.length;stage.parts++
    ensure(stage.bytes<=stagedLimit,'backup-damaged')
    try{
      const part=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(bytes)) as {records?:unknown;settings?:unknown}
      if(part.settings!==undefined){
        const {models,workspace}=part.settings as {models:unknown;workspace:unknown}
        stage.settings={models:parseModels(models).revisions,
          // Interface settings a different app version cannot read are left out; they never block the stories.
          workspace:workspacePreferences.safeParse(workspace).data??null}
        return
      }
      for(const row of part.records as unknown[]){
        const [table,id,data]=row as [unknown,unknown,unknown]
        if(typeof table!=='string'||typeof id!=='string'||!data||typeof data!=='object'||Array.isArray(data))throw Error('row')
        stage.records.push({table,id,data:JSON.stringify(data)})
      }
    }catch{throw Error('backup-damaged')}
  }
  /**
   * Replaces the library in one transaction, after checking that everything arrived. The new records must pass
   * the same checks as a database being opened, or the current library stays exactly as it was.
   */
  commit(ticket:unknown){
    this.expire()
    const stage=this.staged
    ensure(stage&&stage.ticket===ticket,'backup-expired')
    const {manifest,records,settings}=stage
    ensure(settings&&stage.parts===manifest.parts.length&&records.length===manifest.records&&
      manifest.images.every(id=>this.assets.has(id)),'backup-damaged')
    const before=referencedAssets(this.repo,this.look())
    try{this.repo.replaceRecords(records,manifest.schema)}
    catch{
      this.discard()
      throw Error('backup-damaged')
    }
    this.staged=undefined
    // The restored settings replace the ones here right after this; without them, the ones here stay.
    const after=referencedAssets(this.repo,settings.workspace??this.look())
    for(const id of new Set([...before,...stage.added]))if(!after.has(id))this.assets.remove(id,()=>false)
    this.documents.write(modelsFile,JSON.stringify(this.models(settings.models)))
    return {counts:manifest.counts,workspace:settings.workspace}
  }
  /** Connections stay on the device and can name its model profiles, so those are kept beside the restored ones. */
  private models(restored:ModelRevision[]){
    let local:ModelRevision[]=[]
    try{local=parseModels(JSON.parse(this.documents.read(modelsFile)??'[]')).revisions}catch{/* Unreadable here; the restored ones replace it. */}
    const chains=new Map<string,ModelRevision[]>()
    for(const source of [restored,local]){
      const own=new Map<string,ModelRevision[]>()
      for(const item of source)own.set(item.id,[...own.get(item.id)??[],item])
      for(const [id,chain] of own)if(chain.length>(chains.get(id)?.length??0))chains.set(id,chain)
    }
    return [...chains.values()].flat()
  }
  cancel(ticket:unknown){if(this.staged?.ticket===ticket)this.discard()}
  private discard(){
    const added=this.staged?.added
    this.staged=undefined
    if(!added?.size)return
    const used=referencedAssets(this.repo,this.look())
    for(const id of added)if(!used.has(id))this.assets.remove(id,()=>false)
  }
}
