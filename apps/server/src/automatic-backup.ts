import {automaticBackupSettings,automaticCopyName,automaticCopyRestore,backupEntry,backupImage,openBackup,packBackup,
  type AutomaticBackupStatus,type AutomaticCopy,type BackupManifest,type FileSource} from '@tavern/contracts'
import {ensure,sha256Hex} from '@tavern/core'
import type {LibraryBackup} from './backup.ts'
import type {BackupFolder,DocumentStore} from './platform.ts'
import {randomHex} from './web.ts'

const stateFile='automatic-backup.json'
const minute=60*1000,day=24*60*minute
/** A little under a day, so that opening the app at about the same time each day makes a copy each day. */
const interval=20*60*minute
const keptDays=7,keptWeeks=4,keptBeforeRestore=3

type State={id:string;enabled:boolean;folder:string|null
  last:{time:number;name:string;library:string}|null
  problem:{code:'folder'|'write';since:number}|null}
type Own={name:string;kind:'auto'|'before-restore';date:string;stamp:string}
type Read=Pick<BackupManifest,'created'|'counts'|'records'>|null

/**
 * The copies to remove among those of this installation: it keeps the newest of each of the last 7 days that
 * have one, the newest of each of the 4 weeks before them, and the last 3 made before a restore. When the
 * library suddenly shrank to less than half, the fullest copy stays too.
 */
export function outdated(copies:readonly (Own&{records:number})[]){
  const order=copies.toSorted((a,b)=>a.stamp<b.stamp?1:-1),kept=new Set<string>()
  const days=new Set<string>(),weeks=new Set<number>()
  for(const {name,kind,date} of order)if(kind==='auto'&&!days.has(date)){
    if(days.size<keptDays){days.add(date);kept.add(name);continue}
    const week=Math.floor(Date.parse(date+'T00:00:00Z')/day/7)
    if(weeks.size<keptWeeks&&!weeks.has(week)){weeks.add(week);kept.add(name)}
  }
  for(const {name} of order.filter(copy=>copy.kind==='before-restore').slice(0,keptBeforeRestore))kept.add(name)
  const fullest=order.toSorted((a,b)=>b.records-a.records)[0]
  if(fullest&&order[0]!.records*2<fullest.records)kept.add(fullest.name)
  return order.filter(copy=>!kept.has(copy.name)).map(copy=>copy.name)
}

/** Makes, checks and thins out copies of the library in a folder, while the app is open. Nothing leaves the device. */
export class AutomaticBackups{
  private state:State
  private timer:ReturnType<typeof setTimeout>|undefined
  private running:Promise<unknown>=Promise.resolve()
  private closed=false
  /** An unchanged library is not read again before this time. */
  private quietUntil=0
  private manifests=new Map<string,Read>()
  constructor(private library:LibraryBackup,private image:(id:string)=>Uint8Array,private folder:BackupFolder,
    private documents:DocumentStore,private busy:()=>boolean,private now=Date.now){
    this.state=this.load()
  }
  private load():State{
    try{
      const {id,enabled,folder,last,problem}=JSON.parse(this.documents.read(stateFile)??'null') as State
      if(/^[a-f0-9]{8}$/.test(id))return {id,...automaticBackupSettings.parse({enabled,folder}),
        last:last&&Number.isFinite(last.time)&&typeof last.name==='string'&&typeof last.library==='string'?last:null,
        problem:problem&&Number.isFinite(problem.since)&&['folder','write'].includes(problem.code)?problem:null}
    }catch{/* Absent or unreadable: a new start, which never removes copies made under the previous id. */}
    return {id:randomHex(4),enabled:true,folder:null,last:null,problem:null}
  }
  private save(change:Partial<State>){
    this.state={...this.state,...change}
    this.documents.write(stateFile,JSON.stringify(this.state))
  }
  private get place(){return this.state.folder??this.folder.usual}

  start(wait=minute){
    clearTimeout(this.timer)
    if(this.closed||!this.state.enabled)return
    this.timer=setTimeout(()=>{void this.check().finally(()=>this.start(5*minute))},wait)
  }
  /** One look at whether a copy is due. It never throws: a failure is kept for the owner to see. */
  async check(){
    await this.alone(async()=>{
      const {last,enabled}=this.state,now=this.now()
      if(this.closed||!enabled||this.busy()||now<this.quietUntil)return
      const age=last?now-last.time:Infinity
      // A clock that went back must not stop the copies.
      if(age>=0&&age<interval&&await this.present(last!.name))return
      await this.copy('auto')
    }).catch(()=>{/* Recorded by copy(). */})
  }
  private async present(name:string){
    try{return (await this.folder.list(this.place)).some(file=>file.name===name)}catch{return false}
  }
  private alone<T>(work:()=>Promise<T>):Promise<T>{
    const next=this.running.then(work,work)
    this.running=next.catch(()=>{})
    return next
  }
  /** Returns the fingerprint of the library it saved. */
  private async copy(kind:Own['kind']){
    const {manifest,parts}=this.library.snapshot()
    const library=fingerprint(manifest,parts)
    if(!Object.values(manifest.counts).some(Boolean))return library
    const {last}=this.state
    if(kind==='auto'&&last?.library===library&&await this.present(last.name)){
      this.quietUntil=this.now()+60*minute
      if(this.state.problem)this.save({problem:null})
      return library
    }
    let step:'folder'|'write'='folder'
    try{
      const place=await this.folder.check(this.place)
      step='write'
      const file=await packBackup(manifest,index=>{this.open();return parts[index]!},id=>{this.open();return this.image(id).slice()})
      const taken=new Set((await this.folder.list(place)).map(file=>file.name))
      const named=(time:number)=>'obsidian-tavern-'+kind+'-'+stamp(time)+'-'+this.state.id+'.zip'
      // Two copies in the same second take the next free one.
      let time=manifest.created
      while(taken.has(named(time)))time+=1000
      const name=named(time)
      await this.folder.write(place,name,file,written=>this.verify(written,manifest.records))
      this.save({problem:null,...kind==='auto'?{last:{time:manifest.created,name,library}}:{}})
    }catch(error){
      if(!this.closed)this.save({problem:{code:step,since:this.state.problem?.since??this.now()}})
      throw error
    }
    // The new copy is safe by now; not being able to tidy up is not a failed copy.
    try{await this.tidy()}catch{/* Tried again after the next copy. */}
    return library
  }
  private async verify(written:Blob|FileSource,records:number){
    const backup=await openBackup(written),{manifest}=backup
    for(const entry of [...manifest.parts,...manifest.images.map(backupImage)]){this.open();await backupEntry(backup,entry)}
    ensure(manifest.records===records,'backup-damaged')
  }
  private open(){if(this.closed)throw Error('closed')}
  private async tidy(){
    // Left behind when the app was stopped in the middle of a copy.
    for(const {name} of await this.folder.list(this.place))
      if(name.endsWith('.partial')&&automaticCopyName.exec(name.slice(0,-'.partial'.length))?.[4]===this.state.id)await this.folder.remove(this.place,name)
    const own=[]
    for(const {copy,manifest} of await this.read())
      if(copy.id===this.state.id&&manifest)own.push({...copy,records:manifest.records})
    for(const name of outdated(own)){await this.folder.remove(this.place,name);this.manifests.delete(name)}
  }
  private async read(){
    const found=[]
    for(const {name,bytes} of await this.folder.list(this.place)){
      const [,kind,date,time,id]=automaticCopyName.exec(name)??[]
      if(!id)continue
      const key=name+' '+bytes
      if(!this.manifests.has(key)){
        let read:Read=null
        try{
          const {created,counts,records}=(await openBackup(await this.folder.open(this.place,name))).manifest
          read={created,counts,records}
        }catch{/* Listed as unreadable, never removed. */}
        this.manifests.set(key,read)
      }
      found.push({copy:{name,kind:kind as Own['kind'],date:date!,stamp:date!+time!,id},bytes,manifest:this.manifests.get(key)!})
    }
    return found.toSorted((a,b)=>a.copy.stamp<b.copy.stamp?1:-1)
  }

  /** Copies kept inside the app would be out of the owner's reach after a folder is picked. A copy that cannot move stays, and the owner can try again. */
  private async moveOut(place:string){
    const {usual}=this.folder
    for(const {name} of await this.folder.list(usual))if(automaticCopyName.test(name))try{
      this.open()
      const from=await this.folder.open(usual,name)
      const whole=from instanceof Blob?from:new Blob([await from.read(0,from.size)])
      const {records}=(await openBackup(whole)).manifest
      // One that was written before and could not be removed here is there already.
      if((await this.folder.list(place)).some(file=>file.name===name))await this.verify(await this.folder.open(place,name),records)
      else await this.folder.write(place,name,whole,written=>this.verify(written,records))
      await this.folder.remove(usual,name)
    }catch{/* Still listed when the owner goes back to the usual place. */}
  }

  /** How many copies are still inside the app although the owner picked a folder. */
  private async left(){
    if(!this.folder.inside||this.state.folder===null)return 0
    try{return (await this.folder.list(this.folder.usual)).filter(({name})=>automaticCopyName.test(name)).length}catch{return 0}
  }
  /** Tries again to take the copies out of the app. */
  async move(){
    const {folder}=this.state
    if(folder!==null&&this.folder.inside)await this.alone(()=>this.moveOut(folder)).catch(()=>{})
    return this.status()
  }

  async status():Promise<AutomaticBackupStatus>{
    let copies:AutomaticCopy[]=[],missing=false
    try{copies=(await this.read()).map(({copy:{name,kind},bytes,manifest})=>
      ({name,kind,bytes,manifest:manifest&&{created:manifest.created,counts:manifest.counts}}))}catch{missing=true}
    const {enabled,problem,last}=this.state,left=await this.left()
    // Before the first copy the usual folder does not exist yet, which is not a problem.
    const shown=problem??(missing&&(last||this.state.folder!==null)?{code:'folder' as const,since:this.now()}:null)
    return {enabled,folder:this.place,usualFolder:this.folder.usual,copies,
      ...this.folder.name?{picked:{name:this.state.folder===null?null:this.folder.name(this.state.folder)}}:{},...left?{left}:{},
      problem:enabled&&shown?{code:shown.code,long:this.now()-(last?.time??shown.since)>=7*day}:null}
  }
  async configure(input:unknown){
    const {enabled,folder}=automaticBackupSettings.parse(input)
    return this.alone(async()=>{
      let chosen=folder
      // Turning copies off must work even when the folder is gone.
      if(folder!==null&&(enabled||folder!==this.state.folder))
        try{chosen=await this.folder.check(folder)}catch{throw Error('backup-folder')}
      const moved=chosen!==this.state.folder
      this.save({enabled,folder:chosen,...moved?{last:null}:{},...moved||!enabled?{problem:null}:{}})
      if(moved){
        // The folder is already saved, so neither of these can undo the choice.
        if(this.folder.inside&&chosen!==null)await this.moveOut(chosen).catch(()=>{})
        await Promise.resolve(this.folder.settled?.(this.place)).catch(()=>{})
      }
      this.quietUntil=0
      this.start(1000)
    }).then(()=>this.status())
  }
  /** A copy the owner asked for. Without changes since the last one, that one is enough. */
  async copyNow(){
    await this.alone(async()=>{
      ensure(!this.busy(),'session-busy')
      try{await this.copy('auto')}catch{throw Error('backup-copy')}
    })
    return this.status()
  }
  /**
   * Saves what is here before `replace` changes it. Without that copy nothing is replaced, unless the owner
   * turned the copies off.
   */
  async beforeRestore<T>(replace:()=>T):Promise<T>{
    if(!this.state.enabled)return replace()
    return this.alone(async()=>{
      let saved
      try{saved=await this.copy('before-restore')}catch{throw Error('backup-copy')}
      const {manifest,parts}=this.library.snapshot()
      ensure(fingerprint(manifest,parts)===saved,'session-busy')
      this.quietUntil=0
      return replace()
    })
  }
  /** Hands a listed copy to the same staged restore a file from the owner goes through. Returns its ticket. */
  async stage(input:unknown){
    const {name}=automaticCopyRestore.parse(input)
    let file
    try{file=await this.folder.open(this.place,name)}catch{throw Error('backup-folder')}
    const backup=await openBackup(file)
    const {ticket,images}=this.library.begin(backup.manifest)
    try{
      for(const entry of [...backup.manifest.parts,...images.map(backupImage)])this.library.receive(await backupEntry(backup,entry))
    }catch(error){this.library.cancel(ticket);throw error}
    return ticket
  }
  async close(){
    this.closed=true
    clearTimeout(this.timer)
    await this.running
  }
}

/** Changes with the content of the library and not with the time of the snapshot. */
const fingerprint=(manifest:BackupManifest,parts:readonly Uint8Array[])=>
  sha256Hex(JSON.stringify([...parts.map(part=>sha256Hex(part)),...manifest.images]))
function stamp(time:number){
  const at=new Date(time),two=(value:number)=>String(value).padStart(2,'0')
  return at.getFullYear()+'-'+two(at.getMonth()+1)+'-'+two(at.getDate())+'-'+two(at.getHours())+two(at.getMinutes())+two(at.getSeconds())
}
